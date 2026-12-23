// Sign in with PointClickCare, then post progress notes (or strike one out) under the
// signed-in person's own PointClickCare account. PointClickCare approved POST Progress
// Notes and PATCH Strikeout Progress Notes for validation on 2026-12-01; because the
// staff who write these notes have PointClickCare logins, PointClickCare requires
// 3-legged OAuth for them (Sign In With PointClickCare + OpenID).
//
// Flow (20261201_pcc_author_send.sql):
//   1. The author presses Send (or Strike out, or Send my unsent notes). The app calls pcc_queue_note /
//      pcc_queue_strikeout, which checks they're allowed and prepares a pcc_outbound row
//      (status 'ready'), then POSTs { outbound_ids, return_origin } here with their
//      ElderLoop session. We check it again, store a one-time state + PKCE verifier
//      (pcc_oauth_states, 10 minutes) and return PointClickCare's sign-in address.
//   2. The app opens that address in a small window. After they sign in, PointClickCare
//      redirects back here (GET ?code&state). We exchange the code for an access token,
//      post the note or the strikeout at once, REVOKE the token, record the result and
//      send the window to <return_origin>/pcc-done.html, which tells the app and closes.
// ElderLoop never stores a PointClickCare token: it lives only inside step 2.
//
// Nothing is posted unless PCC_CLIENT_ID / PCC_CLIENT_SECRET exist AND PCC_WRITES_ENABLED
// is 'true'. Keep writes off until the addresses below are checked in the developer
// portal and tested in the sandbox.
//
// Checked against the developer portal 2026-12-01 ("3-Legged OAuth", "Sign In With PointClickCare"):
//   sign-in  https://connect.pointclickcare.com/auth/login  (client_id, response_type=code, redirect_uri, state, scope=openid)
//   token    https://connect.pointclickcare.com/auth/token  (Basic key:secret; grant_type=authorization_code, code, redirect_uri)
//            -> access_token (2 h), refresh_token (15 days), metadata.orgUuid, id_token. The code is single use, 60 seconds.
//   revoke   https://connect.pointclickcare.com/auth/revoke (token, token_type_hint): we revoke BOTH tokens at once.
//   id_token must be validated: iss "PointClickCare", aud = our key, exp, HS256 signed with "key:secret".
//   userinfo GET /api/public/preview1/orgs/{orgUuid}/userinfo; use it only if its sub matches the id_token's.
// Overridable (env) in case PointClickCare changes them: PCC_OAUTH_BASE, PCC_OAUTH_AUTHORIZE_PATH, PCC_OAUTH_TOKEN_PATH,
// PCC_OAUTH_REVOKE_PATH, PCC_OAUTH_SCOPE, PCC_API_3L_BASE, PCC_OAUTH_PKCE ('true' adds PKCE; not in their docs).
// Strikeout (PointClickCare support, 2026-12-23): PATCH /api/public/preview1/orgs/{orgUuid}/progress-encounter-notes/{progressNoteId}
//   body { providerName } (required, the provider's name); 204 = done; 403 = note in a status that can't be struck out.
//   Only the user who created the note can strike it out, so we refuse a sign-in by a different PointClickCare user.
//   PCC_STRIKEOUT_PATH / PCC_STRIKEOUT_METHOD still override it.
// The redirect address registered with PointClickCare must be this function's URL:
//   <SUPABASE_URL>/functions/v1/pcc-note-signin
// Deploy with verify_jwt = false (PointClickCare's redirect carries no Supabase token; the
// POST checks the caller's session itself).
import { createClient } from 'jsr:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}
const json = (data: object, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

const env = (k: string, d = '') => (Deno.env.get(k) ?? d).trim()
const OAUTH_BASE = env('PCC_OAUTH_BASE', 'https://connect.pointclickcare.com').replace(/\/$/, '')
const API_BASE = env('PCC_API_3L_BASE', OAUTH_BASE).replace(/\/$/, '')
const AUTHORIZE = OAUTH_BASE + env('PCC_OAUTH_AUTHORIZE_PATH', '/auth/login')
const TOKEN = OAUTH_BASE + env('PCC_OAUTH_TOKEN_PATH', '/auth/token')
const REVOKE = OAUTH_BASE + env('PCC_OAUTH_REVOKE_PATH', '/auth/revoke')
const SCOPE = env('PCC_OAUTH_SCOPE', 'openid')
const STRIKEOUT_PATH = env('PCC_STRIKEOUT_PATH', '/api/public/preview1/orgs/{orgUuid}/progress-encounter-notes/{progressNoteId}')
const STRIKEOUT_METHOD = env('PCC_STRIKEOUT_METHOD', 'PATCH')
const USE_PKCE = env('PCC_OAUTH_PKCE') === 'true'
const SITE_URL = env('SITE_URL', 'https://elderloop.xyz').replace(/\/$/, '')
const STUCK_MINUTES = 15
const MAX_PER_SIGNIN = 25 // notes sent with one sign-in

// Where the sign-in window may return to.
const allowedOrigins = () => new Set([
  SITE_URL, 'https://elderloop.xyz', 'https://www.elderloop.xyz', 'http://localhost:5192', 'http://localhost:5180',
  ...env('PCC_RETURN_ORIGINS').split(',').map(s => s.trim()).filter(Boolean),
])

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const randomString = (n = 48) => b64url(crypto.getRandomValues(new Uint8Array(n)))
const sha256 = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))

function redirectUri() {
  return `${env('SUPABASE_URL').replace(/\/$/, '')}/functions/v1/pcc-note-signin`
}
const basicAuth = () => `Basic ${btoa(`${env('PCC_CLIENT_ID')}:${env('PCC_CLIENT_SECRET')}`)}`

// PointClickCare wants a UTC date-time; ElderLoop notes carry a date.
function utcDateTime(v: unknown): string {
  const t = String(v ?? '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return `${t}T12:00:00.000Z`
  const d = new Date(t)
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString()
}
const cleanNoteType = (v: unknown) => String(v ?? '').replace(/[<>&"']/g, '').trim().slice(0, 75)

const b64urlDecode = (p: string) => {
  const s = p.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(s + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0))
}
// Validate the OpenID id_token as PointClickCare requires (Sign In With PointClickCare, Step 2).
// Returns its claims, or throws.
async function validateIdToken(idToken: string | undefined): Promise<{ sub: string; [k: string]: unknown }> {
  if (!idToken) throw new Error('PointClickCare didn\'t return an identity token.')
  const [h, p, sig] = idToken.split('.')
  if (!h || !p || !sig) throw new Error('PointClickCare identity token is malformed.')
  const header = JSON.parse(new TextDecoder().decode(b64urlDecode(h)))
  if (header.alg !== 'HS256') throw new Error('PointClickCare identity token uses an unexpected algorithm.')
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(`${env('PCC_CLIENT_ID')}:${env('PCC_CLIENT_SECRET')}`),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  const ok = await crypto.subtle.verify('HMAC', key, b64urlDecode(sig), new TextEncoder().encode(`${h}.${p}`))
  if (!ok) throw new Error('PointClickCare identity token signature is invalid.')
  const c = JSON.parse(new TextDecoder().decode(b64urlDecode(p)))
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud]
  if (c.iss !== 'PointClickCare') throw new Error('PointClickCare identity token has the wrong issuer.')
  if (!aud.includes(env('PCC_CLIENT_ID'))) throw new Error('PointClickCare identity token is for a different app.')
  if (!c.exp || c.exp * 1000 < Date.now()) throw new Error('PointClickCare identity token has expired.')
  if (c.iat && Date.now() - c.iat * 1000 > 10 * 60 * 1000) throw new Error('PointClickCare sign-in is too old. Please try again.')
  if (!c.sub) throw new Error('PointClickCare identity token has no user.')
  return c
}

// Who signed in: userinfo, used only if its sub matches the id_token's. `label` goes in the send log
// ("Name (sub)", or the sub alone); `name` is the plain name, blank if PointClickCare didn't give one.
async function pccUser(token: string, orgUuid: string, sub: string): Promise<{ label: string; name: string }> {
  try {
    const res = await fetch(`${API_BASE}/api/public/preview1/orgs/${encodeURIComponent(orgUuid)}/userinfo`, {
      headers: { 'Authorization': `Bearer ${token}`, 'Accept': 'application/json' }, signal: AbortSignal.timeout(15000),
    })
    if (res.ok) {
      const u = await res.json()
      if (String(u?.sub ?? '') === sub) {
        const name = [u.firstName ?? u.given_name, u.lastName ?? u.family_name].filter(Boolean).join(' ')
          || u.name || u.userName || u.username || u.preferred_username
        if (name) return { label: `${String(name).slice(0, 150)} (${sub})`, name: String(name).slice(0, 150) }
      }
    }
  } catch (e) { console.error('pcc-note-signin userinfo', e) }
  return { label: sub, name: '' } // {orgId}.{userId}
}
const pccUserName = async (token: string, orgUuid: string, sub: string) => (await pccUser(token, orgUuid, sub)).label

async function pccCall(token: string, method: string, path: string, body: unknown, strikeout = false): Promise<any> {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  })
  const text = await res.text()
  if (res.status === 429) throw new Error('PointClickCare is busy right now (too many requests). Please try again in a minute.')
  // Strikeout: 403 means the note is in a status PointClickCare can't strike out (their spec), not a role problem.
  if (strikeout && res.status === 403) throw new Error('PointClickCare can\'t strike out this note: it\'s in a status that can\'t be struck out (403). Check the note in PointClickCare.')
  if (strikeout && res.status === 404) throw new Error('PointClickCare couldn\'t find this note (404). It may already be struck out or removed.')
  if (res.status === 401 || res.status === 403) throw new Error(`PointClickCare refused this (${res.status}). Check that your PointClickCare role allows progress notes at this facility.`)
  if (res.status === 409) throw new Error('PointClickCare already has this note (409).')
  if (!res.ok) throw new Error(`PointClickCare returned ${res.status}: ${text.slice(0, 300)}`)
  try { return JSON.parse(text) } catch { return { location: res.headers.get('location') } }
}

function done(origin: string, result: string, id?: string, message?: string) {
  const u = new URL(`${origin}/pcc-done.html`)
  u.searchParams.set('result', result)
  if (id) u.searchParams.set('id', id)
  if (message) u.searchParams.set('message', message.slice(0, 300))
  return new Response(null, { status: 302, headers: { Location: u.toString(), 'Cache-Control': 'no-store' } })
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
  const configured = !!(env('PCC_CLIENT_ID') && env('PCC_CLIENT_SECRET'))
  const writesOn = env('PCC_WRITES_ENABLED') === 'true'

  // ── Step 1: start a sign-in for one or more prepared items ──────────────────
  // Body: { outbound_ids: string[] } (several notes, one sign-in) or { outbound_id }.
  if (req.method === 'POST') {
    try {
      const asCaller = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
        global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      })
      const { data: { user } } = await asCaller.auth.getUser()
      if (!user) return json({ success: false, error: 'Not signed in' }, 401)
      const { data: mfaOk } = await asCaller.rpc('mfa_ok')
      if (!mfaOk) return json({ success: false, error: 'Two-factor sign-in required' }, 403)

      const body = await req.json().catch(() => ({}))

      // Sandbox check (20261222_pcc_test_signin.sql): ElderLoop support signs in only, to prove the
      // handshake works. Nothing is prepared or posted; the tokens are revoked straight away.
      if (body.test_signin) {
        const { data: me } = await admin.from('profiles').select('role').eq('id', user.id).single()
        if (me?.role !== 'super_admin') return json({ success: false, error: 'Only ElderLoop support can run a test sign-in' }, 403)
        const origin = String(body.return_origin ?? '').replace(/\/$/, '')
        if (!allowedOrigins().has(origin)) return json({ success: false, error: 'Unknown return address' }, 400)
        const testOrg = String(body.org_uuid ?? '').trim().toLowerCase()
        if (!/^[0-9a-f-]{36}$/.test(testOrg)) return json({ success: false, error: 'org_uuid is required' }, 400)
        if (!configured) return json({ success: false, error: 'PointClickCare keys are not set' }, 409)
        const { data: demo } = await admin.from('organizations').select('id').eq('is_demo', true).limit(1).single()
        if (!demo) return json({ success: false, error: 'No demo community' }, 500)
        const state = randomString(32)
        await admin.from('pcc_oauth_states').delete().lt('expires_at', new Date().toISOString())
        const { error: stErr } = await admin.from('pcc_oauth_states').insert({
          state, outbound_id: null, outbound_ids: [], test_org_uuid: testOrg, user_id: user.id,
          organization_id: demo.id, code_verifier: randomString(48), return_origin: origin,
        })
        if (stErr) throw stErr
        const u = new URL(AUTHORIZE)
        u.searchParams.set('response_type', 'code')
        u.searchParams.set('client_id', env('PCC_CLIENT_ID'))
        u.searchParams.set('redirect_uri', redirectUri())
        u.searchParams.set('scope', SCOPE)
        u.searchParams.set('state', state)
        return json({ success: true, url: u.toString() })
      }

      const ids: string[] = [...new Set((Array.isArray(body.outbound_ids) ? body.outbound_ids : [body.outbound_id]).filter(Boolean).map(String))]
      const origin = String(body.return_origin ?? '').replace(/\/$/, '')
      if (!allowedOrigins().has(origin)) return json({ success: false, error: 'Unknown return address' }, 400)
      if (!ids.length) return json({ success: false, error: 'Nothing to send' }, 400)
      if (ids.length > MAX_PER_SIGNIN) return json({ success: false, error: `Send at most ${MAX_PER_SIGNIN} at a time.` }, 400)

      // Read them as the caller first (RLS), then load the full rows.
      const { data: visible } = await asCaller.from('pcc_outbound').select('id').in('id', ids)
      if ((visible ?? []).length !== ids.length) return json({ success: false, error: 'Not found' }, 404)
      const { data: items } = await admin.from('pcc_outbound').select('*').in('id', ids)
      if (!items?.length || items.some(i => i.created_by !== user.id)) {
        return json({ success: false, error: 'Only the person who prepared these can sign in and send them.' }, 403)
      }
      if (items.some(i => i.status !== 'ready')) return json({ success: false, error: 'Some of these are not waiting to be sent.' }, 409)
      const orgId = items[0].organization_id
      if (items.some(i => i.organization_id !== orgId)) return json({ success: false, error: 'Not allowed' }, 403)

      // Self-recovery: anything of this community stuck in 'sending' is marked failed
      // (never re-sent automatically; it may already be in PointClickCare).
      await admin.from('pcc_outbound').update({
        status: 'failed', updated_at: new Date().toISOString(),
        error: 'Sending was interrupted. Check the resident in PointClickCare before sending again, so it isn\'t added twice.',
      }).eq('organization_id', orgId).eq('status', 'sending')
        .lt('updated_at', new Date(Date.now() - STUCK_MINUTES * 60000).toISOString())

      if (!configured || !writesOn) {
        return json({
          success: false, configured, writes_enabled: writesOn,
          error: !configured
            ? 'PointClickCare isn\'t connected yet. Your notes are saved in ElderLoop; send them once the connection is set up.'
            : 'Sending to PointClickCare is switched off until the integration is verified in the sandbox. Your notes are saved in ElderLoop.',
        }, 409)
      }
      const { data: org } = await admin.from('organizations').select('pcc_org_uuid, pcc_facility_id, phi_allowed').eq('id', orgId).single()
      if (!org?.phi_allowed || !org?.pcc_org_uuid || !org?.pcc_facility_id) {
        return json({ success: false, error: 'This community needs health data on and its PointClickCare Facility ID and Org UUID entered first.' }, 400)
      }

      const state = randomString(32)
      const verifier = randomString(48)
      const challenge = b64url(await sha256(verifier))
      await admin.from('pcc_oauth_states').delete().lt('expires_at', new Date().toISOString())
      const { error: stErr } = await admin.from('pcc_oauth_states').insert({
        state, outbound_id: ids[0], outbound_ids: ids, user_id: user.id, organization_id: orgId,
        code_verifier: verifier, return_origin: origin,
      })
      if (stErr) throw stErr

      const u = new URL(AUTHORIZE)
      u.searchParams.set('response_type', 'code')
      u.searchParams.set('client_id', env('PCC_CLIENT_ID'))
      u.searchParams.set('redirect_uri', redirectUri())
      u.searchParams.set('scope', SCOPE)
      u.searchParams.set('state', state)
      if (USE_PKCE) {
        u.searchParams.set('code_challenge', challenge)
        u.searchParams.set('code_challenge_method', 'S256')
      }
      return json({ success: true, url: u.toString() })
    } catch (e) {
      console.error('pcc-note-signin start', e)
      return json({ success: false, error: String((e as Error).message ?? e) }, 500)
    }
  }

  // ── Step 2: PointClickCare sends the browser back here ───────────────────────
  if (req.method === 'GET') {
    const q = new URL(req.url).searchParams
    const state = q.get('state') ?? ''
    // Single use: take the state row and delete it in one go.
    const { data: rows } = await admin.from('pcc_oauth_states').delete().eq('state', state).select('*')
    const st = rows?.[0]
    if (!st) return done(SITE_URL, 'expired', undefined, 'This sign-in link was already used or has expired. Press Send again.')

    // Test sign-in: exchange the code, check the identity token and the user, revoke, post nothing.
    if (st.test_org_uuid) {
      if (q.get('error')) return done(st.return_origin, 'cancelled', undefined, `Test sign-in cancelled (${q.get('error')}).`)
      if (new Date(st.expires_at).getTime() < Date.now()) return done(st.return_origin, 'expired', undefined, 'The test sign-in took too long.')
      let at = '', rt = ''
      try {
        const tokRes = await fetch(TOKEN, {
          method: 'POST',
          headers: { 'Authorization': basicAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ grant_type: 'authorization_code', code: q.get('code') ?? '', redirect_uri: redirectUri() }).toString(),
          signal: AbortSignal.timeout(20000),
        })
        const raw = await tokRes.text()
        let tok: any = {}
        try { tok = JSON.parse(raw) } catch { /* not JSON */ }
        if (!tokRes.ok || !tok?.access_token) {
          const why = [tok?.error, tok?.error_description].filter(Boolean).join(': ') || raw.replace(/\s+/g, ' ').slice(0, 160)
          throw new Error(`Token exchange failed (${tokRes.status}${why ? `, ${why}` : ''})`)
        }
        at = tok.access_token; rt = tok.refresh_token ?? ''
        const claims = await validateIdToken(tok.id_token)
        const tokOrg = String(tok.metadata?.orgUuid ?? '').toLowerCase()
        const orgNote = !tokOrg ? 'no org in token' : tokOrg === st.test_org_uuid ? 'org matches' : 'DIFFERENT org'
        const who = await pccUserName(at, st.test_org_uuid, String(claims.sub))
        return done(st.return_origin, 'test_ok', undefined, `Signed in as ${who}; identity token valid; ${orgNote}; tokens revoked; nothing posted.`)
      } catch (e) {
        console.error('pcc-note-signin test', e)
        return done(st.return_origin, 'test_failed', undefined, String((e as Error).message ?? e))
      } finally {
        for (const [token, hint] of [[rt, 'refresh_token'], [at, 'access_token']]) {
          if (!token) continue
          await fetch(REVOKE, {
            method: 'POST',
            headers: { 'Authorization': basicAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ token, token_type_hint: hint }).toString(),
            signal: AbortSignal.timeout(10000),
          }).then(r => { if (!r.ok) console.error('pcc-note-signin test revoke', hint, r.status) })
            .catch(err => console.error('pcc-note-signin test revoke', hint, err))
        }
      }
    }

    const ids: string[] = st.outbound_ids?.length ? st.outbound_ids : [st.outbound_id]
    if (new Date(st.expires_at).getTime() < Date.now()) {
      return done(st.return_origin, 'expired', ids[0], 'The sign-in took too long. Press Send again.')
    }
    const now = () => new Date().toISOString()
    const failAll = async (msg: string) => {
      await admin.from('pcc_outbound').update({ status: 'failed', error: msg.slice(0, 1000), updated_at: now() })
        .in('id', ids).in('status', ['ready', 'sending'])
      return done(st.return_origin, 'failed', ids[0], msg)
    }
    if (q.get('error')) {
      // Signing in was cancelled or refused: leave the items ready so they can try again.
      return done(st.return_origin, 'cancelled', ids[0], 'PointClickCare sign-in was cancelled. Nothing was sent.')
    }
    if (!configured || !writesOn) return await failAll('Sending to PointClickCare is switched off.')

    // Claim the items so each can only go once.
    const { data: claimed } = await admin.from('pcc_outbound')
      .update({ status: 'sending', attempts: 1, updated_at: now() })
      .in('id', ids).eq('status', 'ready').eq('created_by', st.user_id).select('*')
    const items = (claimed ?? []).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
    if (!items.length) return done(st.return_origin, 'failed', ids[0], 'These were already sent or cancelled.')

    let accessToken = '', refreshToken = ''
    try {
      const { data: org } = await admin.from('organizations').select('pcc_org_uuid').eq('id', st.organization_id).single()
      const tokRes = await fetch(TOKEN, {
        method: 'POST',
        headers: { 'Authorization': basicAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code', code: q.get('code') ?? '', redirect_uri: redirectUri(),
          ...(USE_PKCE ? { code_verifier: st.code_verifier } : {}),
        }).toString(),
        signal: AbortSignal.timeout(20000),
      })
      const tok = await tokRes.json().catch(() => ({}))
      if (!tokRes.ok || !tok?.access_token) throw new Error(`PointClickCare sign-in didn't complete (${tokRes.status}).`)
      accessToken = tok.access_token
      refreshToken = tok.refresh_token ?? ''
      const claims = await validateIdToken(tok.id_token)
      // The person must have signed in to this community's PointClickCare organization.
      const tokOrg = String(tok.metadata?.orgUuid ?? '').toLowerCase()
      if (tokOrg && tokOrg !== String(org!.pcc_org_uuid).toLowerCase()) {
        throw new Error('That PointClickCare login belongs to a different organization. Sign in with your login for this community.')
      }
      const pccSub = String(claims.sub)
      const signedIn = await pccUser(accessToken, org!.pcc_org_uuid, pccSub)
      const pccUserLabel = signedIn.label
      const { data: who } = await admin.from('profiles').select('first_name, last_name').eq('id', st.user_id).single()
      const sentByName = [who?.first_name, who?.last_name].filter(Boolean).join(' ') || null
      const orgPath = `/api/public/preview1/orgs/${encodeURIComponent(org!.pcc_org_uuid)}`

      // Post them one after another. A refused sign-in role or rate limit stops the rest
      // (they're marked failed with the reason); any other error fails only that note.
      let sent = 0, failed = 0, stopReason = ''
      for (const item of items) {
        if (stopReason) {
          await admin.from('pcc_outbound').update({ status: 'failed', error: stopReason, updated_at: now() }).eq('id', item.id)
          failed++; continue
        }
        try {
          const p = item.payload ?? {}
          if (item.kind === 'progress_note') {
            const r = await pccCall(accessToken, 'POST', `${orgPath}/progress-notes`, {
              patientId: Number(p.pcc_patient_id) || p.pcc_patient_id,
              noteType: cleanNoteType(p.note_type),
              effectiveDate: utcDateTime(p.effective_date),
              externalId: item.id,          // PointClickCare refuses a second note with the same one (409)
              isEncounterNote: false,       // PointClickCare defaults to true; these are not encounter notes
              sections: [{ name: 'Note', value: p.text }],
            })
            const ref = String(r?.progressNoteId ?? r?.id ?? r?.location ?? 'created')
            await admin.from('pcc_outbound').update({
              status: 'sent', pcc_ref: ref, sent_at: now(), sent_by: st.user_id, sent_by_name: sentByName,
              pcc_user: pccUserLabel, pcc_user_sub: pccSub, error: null, updated_at: now(),
            }).eq('id', item.id)
            if (item.source_id && ['ss_case_notes', 'ss_discharge_plans'].includes(item.source_table)) {
              await admin.from(item.source_table).update({ documented_in_emr: true, pcc_document_id: ref }).eq('id', item.source_id)
            }
          } else if (item.kind === 'progress_note_strikeout') {
            // PointClickCare: only the user who created the note can strike it out.
            if (p.pcc_user_sub && String(p.pcc_user_sub) !== pccSub) {
              throw new Error('This note was posted under a different PointClickCare login. Sign in with the login that sent it.')
            }
            const path = STRIKEOUT_PATH
              .replace('{orgUuid}', encodeURIComponent(org!.pcc_org_uuid))
              .replace('{progressNoteId}', encodeURIComponent(String(p.progress_note_id)))
            // providerName is required; the signed-in PointClickCare user's name, else their ElderLoop name.
            // The reason stays on ElderLoop's record (PointClickCare's strikeout takes none).
            const providerName = (signedIn.name || sentByName || 'ElderLoop user').slice(0, 150)
            await pccCall(accessToken, STRIKEOUT_METHOD, path, { providerName }, true)
            await admin.from('pcc_outbound').update({
              status: 'sent', sent_at: now(), sent_by: st.user_id, sent_by_name: sentByName, pcc_user: pccUserLabel,
              pcc_user_sub: pccSub, error: null, updated_at: now(),
            }).eq('id', item.id)
            if (item.original_id) {
              await admin.from('pcc_outbound').update({ struck_out_at: now(), struck_out_by_name: sentByName, updated_at: now() })
                .eq('id', item.original_id)
            }
          } else {
            throw new Error('Unknown item')
          }
          sent++
        } catch (e) {
          const msg = String((e as Error).message ?? e)
          await admin.from('pcc_outbound').update({ status: 'failed', error: msg.slice(0, 1000), updated_at: now() }).eq('id', item.id)
          failed++
          if (/\((401|403)\)|too many requests/i.test(msg)) stopReason = `Not sent: ${msg}`
        }
      }
      if (!failed) return done(st.return_origin, 'sent', ids[0], items.length > 1 ? `Sent ${sent} notes to PointClickCare.` : undefined)
      if (!sent) return done(st.return_origin, 'failed', ids[0], items.length > 1 ? `None of the ${failed} could be sent. Open them to see why.` : undefined)
      return done(st.return_origin, 'partial', ids[0], `Sent ${sent} of ${items.length}. ${failed} could not be sent; open them to see why.`)
    } catch (e) {
      console.error('pcc-note-signin callback', e)
      return await failAll(String((e as Error).message ?? e))
    } finally {
      // Never keep PointClickCare access: revoke both tokens as soon as we're done.
      for (const [token, hint] of [[refreshToken, 'refresh_token'], [accessToken, 'access_token']]) {
        if (!token) continue
        await fetch(REVOKE, {
          method: 'POST',
          headers: { 'Authorization': basicAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token, token_type_hint: hint }).toString(),
          signal: AbortSignal.timeout(10000),
        }).then(r => { if (!r.ok) console.error('pcc-note-signin revoke', hint, r.status) })
          .catch(err => console.error('pcc-note-signin revoke', hint, err))
      }
    }
  }
  return json({ success: false, error: 'Method not allowed' }, 405)
})
