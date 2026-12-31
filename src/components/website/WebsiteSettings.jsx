// Website connection settings (website_settings): what the community's public website shows from
// ElderLoop, the new-application email, the site key and the paste-in code for the webmaster.
// Lives in Admin Panel -> Website; Hiring shows it too for people with Hiring settings who aren't
// Org Admins (they can't open the Admin Panel). Writes need can('hiring','settings'), which Org
// Admins always have (RLS website_settings_write).
import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { Copy, Check, BookOpen } from 'lucide-react'

const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800'
const btn = 'px-4 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50'
const btnPrimary = `${btn} bg-brand-600 text-white hover:bg-brand-700`
const btnGhost = `${btn} border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800`
const input = 'w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100'

export const EMBED_URL = 'https://elderloop.xyz/embed/elderloop-website.js'

// website_settings.hiring_email holds one or more addresses, saved as "a@x.org, b@x.org"
// (the job-apply function splits it the same way).
const splitEmails = (text) => [...new Set((text || '').split(/[\s,;]+/).map(e => e.trim().toLowerCase()).filter(Boolean))]
const isEmail = (e) => /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(e)
const MAX_EMAILS = 10

// The code a webmaster pastes in: the script once, then a spot for each part that's turned on.
export function embedSnippet(s) {
  const parts = [
    s?.show_jobs && ['jobs', 'Open jobs'],
    s?.show_jobs && ['apply', 'Job application form'],
    s?.show_chapel && ['chapel', 'Chapel services and recordings'],
    s?.show_events && ['events', 'Upcoming events'],
    s?.show_waitlist && ['waitlist', 'Waiting list sign-up'],
  ].filter(Boolean)
  return [
    '<!-- ElderLoop: put this once on each page that shows ElderLoop information -->',
    `<script src="${EMBED_URL}" data-site-key="${s?.site_key || 'YOUR-SITE-KEY'}" data-phone="" defer></script>`,
    '',
    ...(parts.length ? parts.flatMap(([k, label]) => [`<!-- ${label} -->`, `<div data-elderloop="${k}"></div>`, ''])
      : ['<!-- Turn on at least one part in ElderLoop: Admin Panel -> Website -->']),
  ].join('\n').trim()
}

function CopyButton({ text, label = 'Copy' }) {
  const [copied, setCopied] = useState(false)
  return (
    <button type="button" onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
      className={`${btnGhost} flex items-center gap-1.5 flex-shrink-0`}>
      {copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Copied' : label}
    </button>
  )
}

export default function WebsiteSettings({ orgId, canEdit, hiringOn = true }) {
  const [s, setS] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [loadError, setLoadError] = useState('')
  const [emailMsg, setEmailMsg] = useState(null)   // { ok, text } under the application email box

  const load = useCallback(async () => {
    if (!orgId) return
    const { data, error } = await supabase.from('website_settings').select('*').eq('organization_id', orgId).maybeSingle()
    setLoading(false)
    // Never show "Turn on" when the settings just couldn't be read: they may already exist.
    if (error) { console.error('Website settings failed to load:', error); setLoadError(error.message); return }
    setLoadError(''); setS(data || null)
  }, [orgId])
  useEffect(() => { load() }, [load])

  const save = async (patch) => {
    setBusy(true); setMsg('')
    const { error } = s?.site_key
      ? await supabase.from('website_settings').update(patch).eq('organization_id', orgId)
      : await supabase.from('website_settings').insert({ organization_id: orgId, ...patch })
    setBusy(false)
    if (error) { setMsg(error.message); return false }
    load()
    return true
  }

  const saveEmails = async () => {
    setEmailMsg(null)
    const list = splitEmails(s.hiring_email)
    const bad = list.filter(e => !isEmail(e))
    if (bad.length) { setEmailMsg({ ok: false, text: `Please check: ${bad.join(', ')}` }); return }
    if (list.length > MAX_EMAILS) { setEmailMsg({ ok: false, text: `Please use ${MAX_EMAILS} addresses or fewer.` }); return }
    if (await save({ hiring_email: list.join(', ') || null })) {
      setEmailMsg({ ok: true, text: list.length ? `Saved. New applications go to ${list.length} ${list.length === 1 ? 'address' : 'addresses'}.` : 'Saved. No email will be sent.' })
    }
  }

  if (loading) return <div className="text-center py-16 text-slate-400">Loading…</div>
  if (loadError && !s) return (
    <div className={`${card} p-6 max-w-xl`}>
      <p className="text-slate-600 dark:text-slate-300 mb-4">The website settings couldn't be loaded. Your website isn't affected. Try again, or sign out and back in.</p>
      <button onClick={load} className={btnPrimary}>Try again</button>
    </div>
  )
  if (!s?.site_key) return (
    <div className={`${card} p-6 max-w-xl`}>
      <p className="text-slate-600 dark:text-slate-300 mb-4">Connect your community's website to ElderLoop to show open jobs, take applications, show chapel services and events, and add people to the waiting list in Marketing.</p>
      {canEdit ? <button disabled={busy} onClick={() => save({ show_chapel: true })} className={btnPrimary}>Turn on the website connection</button>
               : <p className="text-sm text-slate-500">Ask an Org Admin to turn this on.</p>}
      {msg && <p className="text-sm text-red-600 mt-3">{msg}</p>}
    </div>
  )

  const Toggle = ({ k, children, note }) => (
    <label className="flex items-start gap-3 py-2">
      <input type="checkbox" className="mt-1" disabled={!canEdit || busy} checked={!!s[k]} onChange={e => save({ [k]: e.target.checked })} />
      <span className="text-sm text-slate-700 dark:text-slate-200">{children}{note && <span className="block text-xs text-amber-600 mt-0.5">{note}</span>}</span>
    </label>
  )
  const snippet = embedSnippet(s)
  return (
    <div className="max-w-3xl space-y-4">
      <div className={`${card} p-6`}>
        <h3 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">What the website shows</h3>
        <Toggle k="show_jobs" note={!hiringOn && s.show_jobs ? 'Hiring is turned off for this community, so jobs and the application won\'t show.' : null}>Open jobs and the online application (applications go to Hiring)</Toggle>
        <Toggle k="show_waitlist">Waiting list sign-up (goes to Marketing as a Waitlisted lead)</Toggle>
        <Toggle k="show_chapel">Chapel service times and recent recordings</Toggle>
        <Toggle k="show_events">Events that Activities marks "Show on website"</Toggle>
        <p className="text-xs text-slate-400 mt-2">Changes show on the website the next time a page is opened. Nothing about residents or health is ever sent to the website.</p>
      </div>
      <div className={`${card} p-6`}>
        <h3 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">New application email</h3>
        <p className="text-sm text-slate-500 mb-3">When someone applies, we email these addresses the job and the person's name. Their answers stay in ElderLoop. For more than one address, put a comma between them.</p>
        <div className="flex gap-2">
          <input type="text" inputMode="email" autoComplete="off" aria-label="New application email addresses" className={input} disabled={!canEdit} value={s.hiring_email || ''} onChange={e => { setEmailMsg(null); setS(x => ({ ...x, hiring_email: e.target.value })) }} placeholder="hr@yourcommunity.org, office@yourcommunity.org" />
          {canEdit && <button disabled={busy} onClick={saveEmails} className={btnPrimary}>Save</button>}
        </div>
        {emailMsg && <p className={`text-sm mt-2 ${emailMsg.ok ? 'text-green-700 dark:text-green-400' : 'text-red-600'}`}>{emailMsg.text}</p>}
      </div>
      <div className={`${card} p-6`}>
        <h3 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">Site key</h3>
        <p className="text-sm text-slate-500 mb-3">Your webmaster puts this in the website so it can show your information and send applications here. It isn't a password: it only lets a website read what you turned on above.</p>
        <div className="flex gap-2 items-center">
          <code className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-800 rounded-lg text-sm break-all">{s.site_key}</code>
          <CopyButton text={s.site_key} />
        </div>
      </div>
      <div className={`${card} p-6`}>
        <div className="flex items-start justify-between gap-3 mb-2 flex-wrap">
          <h3 className="font-semibold text-slate-800 dark:text-slate-100">Code for your webmaster</h3>
          <div className="flex gap-2">
            <Link to="/training/website" className={`${btnGhost} flex items-center gap-1.5`}><BookOpen size={15} />Webmaster guide</Link>
            <CopyButton text={snippet} label="Copy code" />
          </div>
        </div>
        <p className="text-sm text-slate-500 mb-3">Send this to whoever looks after your website. The script goes in once; each <code>&lt;div&gt;</code> goes where that part should appear. The guide shows what each part looks like and how to test it.</p>
        <pre className="text-xs bg-slate-900 text-slate-100 rounded-lg p-4 overflow-x-auto whitespace-pre">{snippet}</pre>
      </div>
      {msg && <p className="text-sm text-red-600">{msg}</p>}
    </div>
  )
}
