// Guest stay approved / declined / cancelled email to the person who asked for it
// (20261207_short_term_rentals.sql), and the entry-instructions email the day before arrival
// (20261210_str_guest_stay_feedback.sql: pg_cron str-arrival-emails, or staff "Email entry
// instructions now"), which also goes to the guest's own email (recipient_email, no login). Called through pg_net
// right after a stay request is decided. Sends every pending str_stay_emails row, claiming each first so a
// second call or a retry never sends twice. Never includes staff notes: rental, dates, guests,
// times, the price and the reason given.
//
// Testing: { "test_to": "delivered@resend.dev" } sends to that address instead, only for rows in
// the demo community and only to @resend.dev addresses (Resend's test inboxes).
import { createClient } from 'jsr:@supabase/supabase-js@2'

const SITE_URL = Deno.env.get('SITE_URL') ?? 'https://elderloop.xyz'
const FROM = 'ElderLoop Support <info@elderloop.xyz>'
const PORTAL_ROLES = ['resident', 'family']

const respond = (data: object, status = 200) =>
  new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' }, status })
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

type Row = { id: string; organization_id: string; stay_id: string; status: 'confirmed' | 'declined' | 'cancelled' | 'arrival'; recipient_id: string | null; recipient_email: string | null }
type Stay = {
  status: string; check_in: string; check_out: string; nights: number; guest_names: string | null; guest_count: number | null
  billing: string; nightly_rate: number | null; total: number | null; decline_reason: string | null; cancel_reason: string | null
  paid_at: string | null; arrival_note: string | null
  rental: { name: string; check_in_time: string; check_out_time: string; arrival_instructions: string | null } | null
}

const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
const time = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }
const money = (n: number) => `$${Number(n).toFixed(2)}`

function compose(r: Row, s: Stay, person: { first_name: string | null; role: string }, orgName: string, payUrl: string | null) {
  const rental = s.rental?.name ?? 'the guest apartment'
  if (r.status === 'arrival') return composeArrival(r, s, person, orgName, payUrl)
  const portal = PORTAL_ROLES.includes(person.role)
  const link = portal ? `${SITE_URL}/login` : `${SITE_URL}/app/property-management?tab=rentals`
  const hi = person.first_name ? `Hi ${person.first_name},` : 'Hello,'
  const subject = r.status === 'confirmed' ? `Your guest stay at ${rental} is approved`
    : r.status === 'declined' ? `Your guest stay request for ${rental} was declined`
    : `Your guest stay at ${rental} was cancelled`
  const badge = r.status === 'confirmed' ? 'Approved' : r.status === 'declined' ? 'Declined' : 'Cancelled'
  const color = r.status === 'confirmed' ? '#15803d' : r.status === 'declined' ? '#b91c1c' : '#64748b'
  const reason = r.status === 'declined' ? s.decline_reason : r.status === 'cancelled' ? s.cancel_reason : null

  const rows: [string, string][] = [
    ['Apartment', rental],
    ['Arrive', `${day(s.check_in)}${s.rental?.check_in_time ? ` after ${time(s.rental.check_in_time)}` : ''}`],
    ['Leave', `${day(s.check_out)}${s.rental?.check_out_time ? ` by ${time(s.rental.check_out_time)}` : ''}`],
    ['Nights', String(s.nights)],
  ]
  if (s.guest_names) rows.push(['Guests', s.guest_names + (s.guest_count ? ` (${s.guest_count})` : '')])
  if (r.status === 'confirmed' && s.billing !== 'none' && s.nightly_rate != null) {
    rows.push(['Cost', `${s.nights} × ${money(s.nightly_rate)} = ${money(s.total ?? 0)}`])
    rows.push(['Payment', s.billing === 'resident' ? 'Added to the resident\'s monthly statement' : 'Paid to the office'])
  }
  if (reason) rows.push(['Reason', reason])

  const lead = r.status === 'confirmed' ? 'Good news: your guest stay is approved.'
    : r.status === 'declined' ? 'We\'re sorry, we couldn\'t approve this guest stay.'
    : 'This guest stay was cancelled.'
  const payNow = r.status === 'confirmed' && s.billing === 'outside' && !s.paid_at && payUrl
  const follow = r.status === 'confirmed' ? 'Entry instructions (door codes) will be emailed the day before arrival. Please call the front desk if your plans change.'
    : 'Please call the front desk with any questions, or sign in to request other dates.'
  const button = portal ? 'Sign in to ElderLoop' : 'Open Short-Term Rentals'

  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;color:#0c2340">
  <p style="font-size:14px;color:#5b6b79;margin:0 0 8px">${esc(orgName)} · Guest stays</p>
  <h2 style="font-size:22px;margin:0 0 6px">${esc(subject)}</h2>
  <p style="display:inline-block;font-size:14px;font-weight:700;color:#fff;background:${color};padding:3px 10px;border-radius:999px;margin:0 0 16px">${badge}</p>
  <p style="font-size:17px;line-height:1.5;margin:0 0 12px">${esc(hi)}</p>
  <p style="font-size:17px;line-height:1.5;margin:0 0 14px">${esc(lead)}</p>
  <table style="font-size:16px;line-height:1.5;border-collapse:collapse;margin:0 0 18px">
    ${rows.map(([k, v]) => `<tr><td style="padding:3px 16px 3px 0;color:#5b6b79;vertical-align:top">${esc(k)}</td><td style="padding:3px 0;font-weight:600">${esc(v)}</td></tr>`).join('')}
  </table>
  <p style="font-size:17px;line-height:1.5;margin:0 0 22px">${esc(follow)}</p>
  ${payNow ? `<p style="margin:0 0 18px"><a href="${esc(payUrl!)}" style="display:inline-block;background:#15803d;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600;font-size:16px">Pay online</a></p>` : ''}
  <a href="${link}" style="display:inline-block;background:#0c90e1;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600;font-size:16px">${button}</a>
  <p style="font-size:12px;color:#8b9bab;margin:24px 0 0">You get this because you asked for this guest stay in ElderLoop. Turn off email notifications in your profile settings.</p>
</div>`
  const text = `${hi}\n\n${lead}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${follow}${payNow ? `\n\nPay online: ${payUrl}` : ''}\n\n${button}: ${link}`
  return { subject: `${orgName}: ${subject}`, html, text }
}

// Entry instructions: building and apartment codes. Sent only for approved stays.
function composeArrival(r: Row, s: Stay, person: { first_name: string | null; role: string } | null, orgName: string, payUrl: string | null) {
  const rental = s.rental?.name ?? 'the guest apartment'
  const hi = person?.first_name ? `Hi ${person.first_name},` : 'Hello,'
  const subject = `Entry instructions for your stay at ${rental}`
  const instructions = [s.rental?.arrival_instructions, s.arrival_note].map(x => (x ?? '').trim()).filter(Boolean).join('\n\n')
  const rows: [string, string][] = [
    ['Apartment', rental],
    ['Arrive', `${day(s.check_in)}${s.rental?.check_in_time ? ` after ${time(s.rental.check_in_time)}` : ''}`],
    ['Leave', `${day(s.check_out)}${s.rental?.check_out_time ? ` by ${time(s.rental.check_out_time)}` : ''}`],
  ]
  if (s.guest_names) rows.push(['Guests', s.guest_names])
  const payNow = s.billing === 'outside' && !s.paid_at && payUrl
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;color:#0c2340">
  <p style="font-size:14px;color:#5b6b79;margin:0 0 8px">${esc(orgName)} · Guest stays</p>
  <h2 style="font-size:22px;margin:0 0 14px">${esc(subject)}</h2>
  <p style="font-size:17px;line-height:1.5;margin:0 0 12px">${esc(hi)}</p>
  <p style="font-size:17px;line-height:1.5;margin:0 0 14px">We look forward to welcoming your guests. Here is how to get in.</p>
  <table style="font-size:16px;line-height:1.5;border-collapse:collapse;margin:0 0 16px">
    ${rows.map(([k, v]) => `<tr><td style="padding:3px 16px 3px 0;color:#5b6b79;vertical-align:top">${esc(k)}</td><td style="padding:3px 0;font-weight:600">${esc(v)}</td></tr>`).join('')}
  </table>
  <div style="font-size:17px;line-height:1.55;background:#f1f5f9;border-radius:10px;padding:14px 16px;margin:0 0 18px;white-space:pre-wrap">${esc(instructions)}</div>
  ${payNow ? `<p style="margin:0 0 18px"><a href="${esc(payUrl!)}" style="display:inline-block;background:#15803d;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600;font-size:16px">Pay online</a></p>` : ''}
  <p style="font-size:15px;line-height:1.5;margin:0 0 10px">Please keep these codes private. Call the front desk if anything doesn't work.</p>
  <p style="font-size:12px;color:#8b9bab;margin:24px 0 0">You get this because this guest stay was booked with ${esc(orgName)}.</p>
</div>`
  const text = `${hi}\n\nHere is how to get in.\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${instructions}\n\n${payNow ? `Pay online: ${payUrl}\n\n` : ''}Please keep these codes private. Call the front desk if anything doesn't work.`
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
  const { data: pending, error } = await admin.from('str_stay_emails')
    .select('id, organization_id, stay_id, status, recipient_id, recipient_email')
    .is('email_claimed_at', null).gte('created_at', since).order('created_at').limit(100)
  if (error) return respond({ error: error.message }, 500)

  let sent = 0, skipped = 0, failed = 0
  for (const r of (pending ?? []) as Row[]) {
    const { data: claimed } = await admin.from('str_stay_emails').update({ email_claimed_at: new Date().toISOString() })
      .eq('id', r.id).is('email_claimed_at', null).select('id')
    if (!claimed?.length) continue

    const [{ data: stay }, { data: person }, { data: org }] = await Promise.all([
      admin.from('str_stays').select('status, check_in, check_out, nights, guest_names, guest_count, billing, nightly_rate, total, decline_reason, cancel_reason, paid_at, arrival_note, rental:str_rentals(name, check_in_time, check_out_time, arrival_instructions)')
        .eq('id', r.stay_id).maybeSingle(),
      r.recipient_id
        ? admin.from('profiles').select('first_name, email, role, notify_email, is_active').eq('id', r.recipient_id).maybeSingle()
        : Promise.resolve({ data: null }),
      admin.from('organizations').select('name, is_demo, online_payment_url').eq('id', r.organization_id).maybeSingle(),
    ])
    const finish = (patch: Record<string, unknown>) => admin.from('str_stay_emails').update(patch).eq('id', r.id)

    let skip = ''
    const arrival = r.status === 'arrival'
    if (!stay) skip = 'Stay no longer exists'
    else if (arrival && !['confirmed', 'checked_in'].includes(stay.status)) skip = `Stay is ${stay.status}`
    // an approval still goes out if the guests were already checked in or out since
    else if (!arrival && stay.status !== r.status && !(r.status === 'confirmed' && ['checked_in', 'checked_out'].includes(stay.status)))
      skip = `Status changed again (now ${stay.status})`
    else if (r.recipient_id && !person?.email) skip = 'No email address'
    else if (r.recipient_id && person!.is_active === false) skip = 'Login turned off'
    else if (r.recipient_id && !arrival && person!.notify_email === false) skip = 'Email notifications off'
    else if (!r.recipient_id && !r.recipient_email) skip = 'No email address'
    if (skip) { await finish({ email_error: skip }); skipped++; continue }

    const to = testTo && org?.is_demo ? testTo : (r.recipient_id ? person!.email as string : r.recipient_email!)
    const mail = compose(r, stay as unknown as Stay, person ?? { first_name: null, role: 'guest' }, org?.name ?? 'ElderLoop', org?.online_payment_url ?? null)
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
    })
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 500)
      console.error('send-guest-stay-email: Resend rejected', res.status, detail)
      await finish({ email_error: `Resend ${res.status}: ${detail}` })
      failed++
      continue
    }
    await finish({ emailed_at: new Date().toISOString(), email_error: testTo && org?.is_demo ? `Test: sent to ${to}` : null })
    sent++
  }
  return respond({ success: true, sent, skipped, failed })
})
