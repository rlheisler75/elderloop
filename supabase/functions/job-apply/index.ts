// Job application from a community's public website (20261207_hiring_and_website.sql).
// The website posts a multipart form with its site key, the answers and an optional
// resume file. We check the key, the job and the answers, store the resume in the
// private job-resumes bucket (<org>/<application>/<file>), save the application, and
// email the community's hiring addresses (website_settings.hiring_email, comma separated) a short notice
// with no personal details beyond the name and job. Never asks for an SSN or birth date.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const SITE_URL = Deno.env.get('SITE_URL') ?? 'https://elderloop.xyz'
const FROM = 'ElderLoop Hiring <info@elderloop.xyz>'
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, apikey, authorization', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const MAX_FILE = 5 * 1024 * 1024

const respond = (data: object, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

// File type by its first bytes, not by the name the browser sent.
function sniff(b: Uint8Array): { mime: string; ext: string } | null {
  const starts = (...xs: number[]) => xs.every((x, i) => b[i] === x)
  if (starts(0x25, 0x50, 0x44, 0x46)) return { mime: 'application/pdf', ext: 'pdf' }
  if (starts(0x50, 0x4b, 0x03, 0x04)) return { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx' }
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) return { mime: 'application/msword', ext: 'doc' }
  if (starts(0x7b, 0x5c, 0x72, 0x74, 0x66)) return { mime: 'application/rtf', ext: 'rtf' }
  if (starts(0xff, 0xd8, 0xff)) return { mime: 'image/jpeg', ext: 'jpg' }
  if (starts(0x89, 0x50, 0x4e, 0x47)) return { mime: 'image/png', ext: 'png' }
  // Plain text: no NUL bytes in the first 4 KB
  if (b.length > 0 && !b.subarray(0, 4096).includes(0)) return { mime: 'text/plain', ext: 'txt' }
  return null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return respond({ error: 'Method not allowed' }, 405)

  let form: FormData
  try { form = await req.formData() } catch { return respond({ error: 'Please fill in the form and try again.' }, 400) }
  const val = (k: string, max = 200) => {
    const v = form.get(k)
    return typeof v === 'string' ? v.trim().slice(0, max) : ''
  }
  if (val('website')) return respond({ ok: true })   // spam trap field, filled only by bots

  const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    { auth: { persistSession: false } })

  const { data: site } = await admin.from('website_settings').select('organization_id, show_jobs, hiring_email')
    .eq('site_key', val('site_key', 64)).maybeSingle()
  if (!site?.show_jobs) return respond({ error: 'Applications are not open on this site.' }, 403)
  const org = site.organization_id
  const { data: mod } = await admin.from('organization_modules').select('is_enabled')
    .eq('organization_id', org).eq('module_key', 'hiring').maybeSingle()
  if (!mod?.is_enabled) return respond({ error: 'Applications are not open on this site.' }, 403)

  // The job: an open posting in this community, or a general application
  let postingId: string | null = null
  let position = 'General application'
  const pid = val('posting_id', 64)
  if (pid) {
    const { data: p } = await admin.from('job_postings').select('id, title, is_open, closes_on')
      .eq('id', pid).eq('organization_id', org).maybeSingle()
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })
    if (!p || !p.is_open || (p.closes_on && p.closes_on < today)) return respond({ error: 'That job is no longer open. Please choose another.' }, 400)
    postingId = p.id
    position = p.title
  }

  const first = val('first_name', 60), last = val('last_name', 60)
  const email = val('email', 200).toLowerCase(), phone = val('phone', 30)
  if (!first || !last) return respond({ error: 'Please enter your first and last name.' }, 400)
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return respond({ error: 'Please check your email address.' }, 400)
  if (phone.replace(/\D/g, '').length < 10) return respond({ error: 'Please enter a phone number with area code.' }, 400)
  if (val('over_18') !== 'yes') return respond({ error: 'Applicants must be 18 or older.' }, 400)
  const start = val('available_start', 10)
  if (start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) return respond({ error: 'Please check the start date.' }, 400)

  // At most 3 applications a day from one email, and 200 a day per community
  const dayAgo = new Date(Date.now() - 86400000).toISOString()
  const [{ count: mine }, { count: all }] = await Promise.all([
    admin.from('job_applications').select('id', { count: 'exact', head: true }).eq('organization_id', org).eq('email', email).gte('submitted_at', dayAgo),
    admin.from('job_applications').select('id', { count: 'exact', head: true }).eq('organization_id', org).gte('submitted_at', dayAgo),
  ])
  if ((mine ?? 0) >= 3) return respond({ error: 'We already have your application. Thank you! We\'ll be in touch.' }, 429)
  if ((all ?? 0) >= 200) return respond({ error: 'We can\'t take applications online right now. Please call us.' }, 429)

  // Resume (optional)
  let file: { bytes: Uint8Array; mime: string; name: string } | null = null
  const f = form.get('resume')
  if (f instanceof File && f.size > 0) {
    if (f.size > MAX_FILE) return respond({ error: 'The resume file is too large. Please keep it under 5 MB.' }, 400)
    const bytes = new Uint8Array(await f.arrayBuffer())
    const kind = sniff(bytes)
    if (!kind) return respond({ error: 'Please attach your resume as a PDF, Word document, or picture.' }, 400)
    const base = (f.name || 'resume').replace(/\.[^.]*$/, '').replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 60) || 'resume'
    file = { bytes, mime: kind.mime, name: `${base}.${kind.ext}` }
  }

  const id = crypto.randomUUID()
  const { error: insErr } = await admin.from('job_applications').insert({
    id, organization_id: org, posting_id: postingId, position_title: position,
    first_name: first, last_name: last, email, phone,
    address: val('address', 200) || null, city: val('city', 80) || null, state: val('state', 30) || null, zip: val('zip', 10) || null,
    available_start: start || null, availability: val('availability', 500) || null, desired_pay: val('desired_pay', 80) || null,
    licenses: val('licenses', 1000) || null, experience: val('experience', 4000) || null, education: val('education', 1000) || null,
    references_text: val('references', 2000) || null, why_here: val('why_here', 2000) || null,
    over_18: true, authorized_to_work: val('authorized') === 'yes',
  })
  if (insErr) { console.error(insErr); return respond({ error: 'Something went wrong. Please try again or call us.' }, 500) }

  if (file) {
    const path = `${org}/${id}/${file.name}`
    const { error: upErr } = await admin.storage.from('job-resumes').upload(path, file.bytes, { contentType: file.mime, upsert: false })
    if (upErr) console.error(upErr)
    else await admin.from('job_applications').update({ resume_path: path, resume_name: file.name }).eq('id', id)
  }

  // Notice to the community's hiring addresses (one or more; WebsiteSettings.jsx saves them comma separated)
  const to = [...new Set((site.hiring_email ?? '').split(/[\s,;]+/).filter((e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)))].slice(0, 10)
  const key = Deno.env.get('RESEND_API_KEY')
  if (to.length && key) {
    const { data: o } = await admin.from('organizations').select('name').eq('id', org).single()
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px;color:#0c2340">
  <p style="font-size:14px;color:#5b6b79;margin:0 0 8px">${esc(o?.name ?? '')} · Hiring</p>
  <h2 style="font-size:22px;margin:0 0 12px">New application: ${esc(position)}</h2>
  <p style="font-size:16px;margin:0 0 18px">${esc(first)} ${esc(last.charAt(0))}. applied on your website${file ? ' and attached a resume' : ''}.</p>
  <a href="${SITE_URL}/app/hiring?app=${id}" style="display:inline-block;background:#0072bf;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px">Open in ElderLoop</a>
</div>`
    const sent = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to, subject: `New application: ${position}`, html }),
    }).catch(e => { console.error(e); return null })
    if (sent && !sent.ok) console.error('Application email failed:', sent.status, await sent.text())
  }

  return respond({ ok: true })
})
