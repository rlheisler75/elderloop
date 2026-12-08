// Work order closed / cancelled email to the person who submitted it (20261206_wo_status_emails.sql),
// and to the resident the job is for when they have a resident portal login (reason 'resident',
// 20261208_wo_status_email_resident.sql). Called by trg_wo_status_email through pg_net right
// after a work order's status changes. Sends every pending wo_status_emails row, claiming
// each first so a second call or a retry never sends twice. Safe to call any time: it only
// sends what's pending. Never includes staff notes, only number, title, status and date.
//
// Testing: { "test_to": "delivered@resend.dev" } sends to that address instead, only for
// rows in the demo community and only to @resend.dev addresses (Resend's test inboxes).
import { createClient } from 'jsr:@supabase/supabase-js@2'

const SITE_URL = Deno.env.get('SITE_URL') ?? 'https://elderloop.xyz'
const FROM = 'ElderLoop Support <info@elderloop.xyz>'
const PORTAL_ROLES = ['resident', 'family']

const respond = (data: object, status = 200) =>
  new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' }, status })
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

type Row = { id: string; organization_id: string; work_order_id: string; status: 'closed' | 'cancelled'; recipient_id: string; created_at: string; reason: 'submitter' | 'resident' }

function compose(r: Row, wo: { title: string; wo_number: number | null }, person: { first_name: string | null; role: string }, orgName: string) {
  const done = r.status === 'closed'
  const num = wo.wo_number != null ? ` #${wo.wo_number}` : ''
  const when = new Date(r.created_at).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' })
  const portal = PORTAL_ROLES.includes(person.role)
  const link = portal ? `${SITE_URL}/login` : `${SITE_URL}/app/maintenance?wo=${r.work_order_id}`
  const forYou = r.reason === 'resident'
  const subject = done ? `Your work order${num} is complete` : `Your work order${num} was cancelled`
  const hi = person.first_name ? `Hi ${person.first_name},` : 'Hello,'
  const what = forYou ? 'A maintenance request for you' : 'Your request'
  const lead = done
    ? `${what} "${wo.title}"${num ? ` (${num.trim()})` : ''} was marked complete on ${when}.`
    : `${what} "${wo.title}"${num ? ` (${num.trim()})` : ''} was cancelled on ${when}.`
  const follow = done
    ? 'If something still isn\'t right, please submit a new request or call the front desk.'
    : 'If you still need help, please submit a new request or call the front desk.'
  const button = portal ? 'Sign in to ElderLoop' : 'Open work order'
  const color = done ? '#15803d' : '#64748b'
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;color:#0c2340">
  <p style="font-size:14px;color:#5b6b79;margin:0 0 8px">${esc(orgName)} · Maintenance</p>
  <h2 style="font-size:22px;margin:0 0 6px">${esc(subject)}</h2>
  <p style="display:inline-block;font-size:14px;font-weight:700;color:#fff;background:${color};padding:3px 10px;border-radius:999px;margin:0 0 16px">${done ? 'Completed' : 'Cancelled'}</p>
  <p style="font-size:17px;line-height:1.5;margin:0 0 12px">${esc(hi)}</p>
  <p style="font-size:17px;line-height:1.5;margin:0 0 12px">${esc(lead)}</p>
  <p style="font-size:17px;line-height:1.5;margin:0 0 22px">${esc(follow)}</p>
  <a href="${link}" style="display:inline-block;background:#0c90e1;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600;font-size:16px">${button}</a>
  <p style="font-size:12px;color:#8b9bab;margin:24px 0 0">${forYou ? 'You get this because this work order was entered for you in ElderLoop.' : 'You get this because you submitted this work order in ElderLoop.'} Turn off email notifications in your profile settings.</p>
</div>`
  const text = `${hi}\n\n${lead}\n\n${follow}\n\n${button}: ${link}`
  return { subject: `${orgName}: ${subject}`, html, text }
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return respond({ error: 'POST only' }, 405)
  const resendKey = Deno.env.get('RESEND_API_KEY')
  if (!resendKey) return respond({ error: 'RESEND_API_KEY not set' }, 500)

  let testTo: string | null = null
  try {
    const body = await req.json()
    if (typeof body?.test_to === 'string' && /^[^@\s]+@resend\.dev$/i.test(body.test_to)) testTo = body.test_to
  } catch { /* no body */ }

  const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    { auth: { autoRefreshToken: false, persistSession: false } })

  const since = new Date(Date.now() - 3 * 86400000).toISOString()
  const { data: pending, error } = await admin.from('wo_status_emails')
    .select('id, organization_id, work_order_id, status, recipient_id, created_at, reason')
    .is('email_claimed_at', null).gte('created_at', since).order('created_at').limit(100)
  if (error) return respond({ error: error.message }, 500)

  let sent = 0, skipped = 0, failed = 0
  for (const r of (pending ?? []) as Row[]) {
    const { data: claimed } = await admin.from('wo_status_emails').update({ email_claimed_at: new Date().toISOString() })
      .eq('id', r.id).is('email_claimed_at', null).select('id')
    if (!claimed?.length) continue

    const [{ data: wo }, { data: person }, { data: org }] = await Promise.all([
      admin.from('work_orders').select('title, wo_number, status').eq('id', r.work_order_id).maybeSingle(),
      admin.from('profiles').select('first_name, email, role, notify_email, is_active').eq('id', r.recipient_id).maybeSingle(),
      admin.from('organizations').select('name, is_demo').eq('id', r.organization_id).maybeSingle(),
    ])
    const finish = (patch: Record<string, unknown>) => admin.from('wo_status_emails').update(patch).eq('id', r.id)

    let skip = ''
    if (!wo) skip = 'Work order no longer exists'
    else if (wo.status !== r.status) skip = `Status changed again (now ${wo.status})`
    else if (!person?.email) skip = 'No email address'
    else if (person.is_active === false) skip = 'Login turned off'
    else if (person.notify_email === false) skip = 'Email notifications off'
    if (skip) { await finish({ email_error: skip }); skipped++; continue }

    const to = testTo && org?.is_demo ? testTo : person!.email as string
    const mail = compose(r, wo!, person!, org?.name ?? 'ElderLoop')
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
    })
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 500)
      console.error('send-wo-status-email: Resend rejected', res.status, detail)
      await finish({ email_error: `Resend ${res.status}: ${detail}` })
      failed++
      continue
    }
    await finish({ emailed_at: new Date().toISOString(), email_error: testTo && org?.is_demo ? `Test: sent to ${to}` : null })
    sent++
  }
  return respond({ success: true, sent, skipped, failed })
})
