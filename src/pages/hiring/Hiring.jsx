// Hiring (20261207_hiring_and_website.sql): job postings that show on the community's
// website, applications sent from it (job-apply edge function, with an optional resume),
// interview notes, and a Hired / Not hired decision with the reason.
// Permissions: view = see applications, create = post jobs, edit = work applications and
// add notes, approve = Hired / Not hired, delete = delete, settings = website settings.
import { useState, useEffect, useMemo, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { Briefcase, Inbox, Globe, Plus, X, Search, Printer, FileText, Star, Trash2, Copy, Check } from 'lucide-react'
import { useSortable, SortTh } from '../../hooks/useSortable'

const STATUS = {
  new:       { label: 'New',        cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900' },
  reviewing: { label: 'Reviewing',  cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-900' },
  interview: { label: 'Interview',  cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900' },
  offered:   { label: 'Offered',    cls: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-900' },
  hired:     { label: 'Hired',      cls: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-950/50 dark:text-green-300 dark:border-green-900' },
  not_hired: { label: 'Not hired',  cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
  withdrawn: { label: 'Withdrew',   cls: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700' },
}
const OPEN_STATUSES = ['new', 'reviewing', 'interview', 'offered']
const TYPES = { full_time: 'Full-time', part_time: 'Part-time', prn: 'PRN / as needed', temporary: 'Temporary' }
const NOT_HIRED_REASONS = ['Hired someone else', 'Not enough experience', 'License or certification missing', 'Schedule doesn\'t fit',
  'Pay expectations', 'Didn\'t come to the interview', 'Couldn\'t reach them', 'References', 'Background check', 'Withdrew', 'Other']

const field = 'px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100'
const input = `w-full ${field}`
const label = 'block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5'
const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800'
const btn = 'px-4 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50'
const btnPrimary = `${btn} bg-brand-600 text-white hover:bg-brand-700`
const btnGhost = `${btn} border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800`
const fmtDate = d => d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''
const fmtDay = d => { if (!d) return ''; const [y, m, day] = d.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) }
const fmtWhen = d => d ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

const Badge = ({ status }) => (
  <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded-full border ${STATUS[status]?.cls}`}>{STATUS[status]?.label ?? status}</span>
)

function Modal({ title, onClose, children, wide }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 overflow-y-auto" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={`${card} w-full ${wide ? 'max-w-4xl' : 'max-w-xl'} my-8 shadow-xl`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-display text-lg font-semibold text-slate-800 dark:text-slate-100">{title}</h2>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600" aria-label="Close"><X size={20} /></button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  )
}

// ── Print ──────────────────────────────────────────────────────────────────────
function printApplication(a, notes, orgName) {
  const row = (k, v) => v ? `<tr><th>${esc(k)}</th><td>${esc(v).replace(/\n/g, '<br>')}</td></tr>` : ''
  const w = window.open('', '_blank')
  if (!w) return
  w.document.write(`<!doctype html><html><head><title>Application ${a.app_no} - ${esc(a.first_name)} ${esc(a.last_name)}</title>
<style>body{font-family:Arial,sans-serif;color:#111;margin:32px;font-size:13px}h1{font-size:20px;margin:0}h2{font-size:14px;margin:22px 0 6px;border-bottom:1px solid #999;padding-bottom:3px}
.sub{color:#555;margin:4px 0 0}table{width:100%;border-collapse:collapse}th{text-align:left;width:190px;vertical-align:top;padding:4px 8px 4px 0;color:#444}td{padding:4px 0;vertical-align:top}
.note{margin:0 0 10px}.note b{display:block}@media print{body{margin:0}}</style></head><body>
<p class="sub">${esc(orgName)} · Employment application #${a.app_no}</p>
<h1>${esc(a.first_name)} ${esc(a.last_name)}</h1>
<p class="sub">${esc(a.position_title)} · Applied ${esc(fmtDate(a.submitted_at))} · Status: ${esc(STATUS[a.status]?.label)}${a.decision_reason ? ` (${esc(a.decision_reason)})` : ''}</p>
<h2>Contact</h2><table>${row('Email', a.email)}${row('Phone', a.phone)}${row('Address', [a.address, [a.city, a.state].filter(Boolean).join(', '), a.zip].filter(Boolean).join(' '))}</table>
<h2>Availability</h2><table>${row('Can start', fmtDay(a.available_start))}${row('Days and shifts', a.availability)}${row('Desired pay', a.desired_pay)}
${row('18 or older', a.over_18 ? 'Yes' : 'No')}${row('Authorized to work in the U.S.', a.authorized_to_work ? 'Yes' : 'No')}</table>
<h2>Background</h2><table>${row('Licenses and certifications', a.licenses)}${row('Work experience', a.experience)}${row('Education', a.education)}${row('References', a.references_text)}${row('Why here', a.why_here)}${row('Resume', a.resume_name ? `Attached: ${a.resume_name}` : 'None attached')}</table>
${notes.length ? `<h2>Notes</h2>${notes.map(n => `<div class="note"><b>${esc(n.kind === 'interview' ? 'Interview' : n.kind === 'status' ? 'Status' : n.kind === 'reference' ? 'Reference check' : 'Note')}${n.interview_at ? ' · ' + esc(fmtWhen(n.interview_at)) : ''}${n.rating ? ' · ' + n.rating + '/5' : ''} · ${esc(n.author_name || '')}, ${esc(fmtWhen(n.created_at))}</b>${esc(n.body).replace(/\n/g, '<br>')}</div>`).join('')}` : ''}
<script>window.onload=()=>window.print()</script></body></html>`)
  w.document.close()
}

// ── Application detail ─────────────────────────────────────────────────────────
function ApplicationModal({ app, postings, perms, orgName, onClose, onChanged }) {
  const { profile } = useAuth()
  const [a, setA] = useState(app)
  const [notes, setNotes] = useState([])
  const [noteKind, setNoteKind] = useState('interview')
  const [noteBody, setNoteBody] = useState('')
  const [noteWhen, setNoteWhen] = useState('')
  const [rating, setRating] = useState(0)
  const [deciding, setDeciding] = useState(null)       // 'hired' | 'not_hired'
  const [reason, setReason] = useState('')
  const [reasonPick, setReasonPick] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const loadNotes = useCallback(async () => {
    const { data } = await supabase.from('job_application_notes').select('*').eq('application_id', app.id).order('created_at')
    setNotes(data || [])
  }, [app.id])
  useEffect(() => { loadNotes() }, [loadNotes])

  const setStatus = async (status, why = null) => {
    setBusy(true); setErr('')
    const { data, error } = await supabase.from('job_applications')
      .update({ status, decision_reason: why }).eq('id', a.id).select().single()
    setBusy(false)
    if (error) { setErr(error.message); return false }
    setA(data); setDeciding(null); setReason(''); setReasonPick('')
    loadNotes(); onChanged()
    return true
  }

  const addNote = async () => {
    if (!noteBody.trim()) return
    setBusy(true); setErr('')
    const { error } = await supabase.from('job_application_notes').insert({
      organization_id: a.organization_id, application_id: a.id, kind: noteKind, body: noteBody.trim(),
      interview_at: noteKind === 'interview' && noteWhen ? new Date(noteWhen).toISOString() : null,
      rating: noteKind === 'interview' && rating ? rating : null, author_id: profile.id,
    })
    setBusy(false)
    if (error) { setErr(error.message); return }
    setNoteBody(''); setNoteWhen(''); setRating(0)
    if (noteKind === 'interview' && ['new', 'reviewing'].includes(a.status)) await setStatus('interview')
    else loadNotes()
  }

  const openResume = async () => {
    const { data, error } = await supabase.storage.from('job-resumes').createSignedUrl(a.resume_path, 300)
    if (error) { setErr('Could not open the resume.'); return }
    window.open(data.signedUrl, '_blank', 'noopener')
  }

  const remove = async () => {
    if (!window.confirm(`Delete ${a.first_name} ${a.last_name}'s application? This can't be undone.`)) return
    if (a.resume_path) await supabase.storage.from('job-resumes').remove([a.resume_path])
    const { error } = await supabase.from('job_applications').delete().eq('id', a.id)
    if (error) { setErr(error.message); return }
    onChanged(); onClose()
  }

  const Field = ({ k, v }) => v ? (
    <div className="mb-3">
      <div className={label}>{k}</div>
      <div className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{v}</div>
    </div>
  ) : null

  const decided = ['hired', 'not_hired'].includes(a.status)

  return (
    <Modal title={`${a.first_name} ${a.last_name}`} onClose={onClose} wide>
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <Badge status={a.status} />
        <span className="text-sm text-slate-500">#{a.app_no} · {a.position_title} · Applied {fmtDate(a.submitted_at)}</span>
        {a.decision_reason && <span className="text-sm text-slate-500">Reason: {a.decision_reason}</span>}
        <div className="ml-auto flex gap-2">
          {a.resume_path && <button onClick={openResume} className={`${btnGhost} flex items-center gap-1.5`}><FileText size={15} />Resume</button>}
          <button onClick={() => printApplication(a, notes, orgName)} className={`${btnGhost} flex items-center gap-1.5`}><Printer size={15} />Print</button>
        </div>
      </div>

      {err && <div className="mb-4 text-sm text-red-700 bg-red-50 dark:bg-red-950/40 dark:text-red-300 rounded-lg px-3 py-2">{err}</div>}

      {/* Workflow */}
      {perms.edit && (
        <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-4 mb-6">
          <div className="flex flex-wrap gap-2 items-center">
            <span className="text-sm font-semibold text-slate-600 dark:text-slate-300 mr-1">Move to:</span>
            {['reviewing', 'interview', 'offered', 'withdrawn'].filter(s => s !== a.status && (!decided || perms.approve)).map(s => (
              <button key={s} disabled={busy} onClick={() => setStatus(s)} className={btnGhost}>{STATUS[s].label}</button>
            ))}
            {perms.approve && <>
              <button disabled={busy} onClick={() => { setDeciding('hired'); setReason('') }} className={`${btn} bg-green-600 text-white hover:bg-green-700`}>Hired</button>
              <button disabled={busy} onClick={() => { setDeciding('not_hired'); setReason(''); setReasonPick('') }} className={`${btn} bg-slate-600 text-white hover:bg-slate-700`}>Not hired</button>
            </>}
          </div>
          {!perms.approve && <p className="text-xs text-slate-500 mt-2">A supervisor or manager marks Hired or Not hired.</p>}
          {deciding && (
            <div className="mt-4 border-t border-slate-200 dark:border-slate-700 pt-4">
              <div className={label}>{deciding === 'hired' ? 'Hired: position, start date, pay' : 'Why not hired?'}</div>
              {deciding === 'not_hired' && (
                <div className="flex flex-wrap gap-2 mb-2">
                  {NOT_HIRED_REASONS.map(r => (
                    <button key={r} type="button" onClick={() => { setReasonPick(r); setReason(r === 'Other' ? '' : r) }}
                      className={`px-3 py-1.5 rounded-full text-sm border ${reasonPick === r ? 'bg-brand-600 text-white border-brand-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}>{r}</button>
                  ))}
                </div>
              )}
              <textarea className={input} rows={2} value={reason} onChange={e => setReason(e.target.value)}
                placeholder={deciding === 'hired' ? 'e.g. CNA days, starts Jan 12, $18.50/hr' : 'Add details (required)'} />
              <div className="flex gap-2 mt-2">
                <button disabled={busy || !reason.trim()} onClick={() => setStatus(deciding, reason.trim())} className={btnPrimary}>
                  Save {deciding === 'hired' ? 'Hired' : 'Not hired'}
                </button>
                <button onClick={() => setDeciding(null)} className={btnGhost}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-x-8">
        <div>
          <h3 className="font-semibold text-slate-800 dark:text-slate-100 mb-3">Application</h3>
          <Field k="Email" v={a.email} />
          <Field k="Phone" v={a.phone} />
          <Field k="Address" v={[a.address, [a.city, a.state].filter(Boolean).join(', '), a.zip].filter(Boolean).join(' ')} />
          <Field k="Can start" v={fmtDay(a.available_start)} />
          <Field k="Days and shifts" v={a.availability} />
          <Field k="Desired pay" v={a.desired_pay} />
          <Field k="18 or older / authorized to work" v={`${a.over_18 ? 'Yes' : 'No'} / ${a.authorized_to_work ? 'Yes' : 'No'}`} />
          <Field k="Licenses and certifications" v={a.licenses} />
          <Field k="Work experience" v={a.experience} />
          <Field k="Education" v={a.education} />
          <Field k="References" v={a.references_text} />
          <Field k="Why here" v={a.why_here} />
          {perms.edit && postings.length > 0 && (
            <div className="mb-3">
              <div className={label}>Job</div>
              <select className={input} value={a.posting_id || ''} onChange={async e => {
                const p = postings.find(x => x.id === e.target.value)
                const { data, error } = await supabase.from('job_applications').update({ posting_id: p?.id ?? null, position_title: p?.title ?? 'General application' }).eq('id', a.id).select().single()
                if (error) setErr(error.message); else { setA(data); onChanged() }
              }}>
                <option value="">General application</option>
                {postings.map(p => <option key={p.id} value={p.id}>{p.title}{p.is_open ? '' : ' (closed)'}</option>)}
              </select>
            </div>
          )}
        </div>

        <div>
          <h3 className="font-semibold text-slate-800 dark:text-slate-100 mb-3">Interview notes</h3>
          {perms.edit && (
            <div className="border border-slate-100 dark:border-slate-800 rounded-xl p-3 mb-4">
              <div className="flex gap-1 mb-2">
                {[['interview', 'Interview'], ['reference', 'Reference check'], ['note', 'Note']].map(([k, l]) => (
                  <button key={k} onClick={() => setNoteKind(k)}
                    className={`px-3 py-1 rounded-lg text-sm ${noteKind === k ? 'bg-brand-50 text-brand-700 font-semibold dark:bg-brand-950/50' : 'text-slate-500'}`}>{l}</button>
                ))}
              </div>
              {noteKind === 'interview' && (
                <div className="flex flex-wrap gap-3 items-center mb-2">
                  <input type="datetime-local" className={field} value={noteWhen} onChange={e => setNoteWhen(e.target.value)} aria-label="Interview date and time" />
                  <div className="flex items-center gap-0.5" aria-label="Rating">
                    {[1, 2, 3, 4, 5].map(n => (
                      <button key={n} type="button" onClick={() => setRating(rating === n ? 0 : n)} aria-label={`${n} of 5`}>
                        <Star size={20} className={n <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <textarea className={input} rows={3} value={noteBody} onChange={e => setNoteBody(e.target.value)}
                placeholder={noteKind === 'interview' ? 'Who interviewed, how it went, strengths, concerns' : noteKind === 'reference' ? 'Who you spoke with and what they said' : 'Note'} />
              <button disabled={busy || !noteBody.trim()} onClick={addNote} className={`${btnPrimary} mt-2`}>Save note</button>
            </div>
          )}
          {notes.length === 0 && <p className="text-sm text-slate-400">No notes yet.</p>}
          <div className="space-y-3">
            {[...notes].reverse().map(n => (
              <div key={n.id} className={`text-sm rounded-lg p-3 ${n.kind === 'status' ? 'bg-slate-50 dark:bg-slate-800/50 text-slate-500' : 'border border-slate-100 dark:border-slate-800'}`}>
                <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">{n.kind === 'interview' ? 'Interview' : n.kind === 'reference' ? 'Reference check' : n.kind === 'status' ? 'Status' : 'Note'}</span>
                  {n.interview_at && <span>{fmtWhen(n.interview_at)}</span>}
                  {n.rating && <span className="text-amber-500">{'★'.repeat(n.rating)}{'☆'.repeat(5 - n.rating)}</span>}
                  <span className="ml-auto">{n.author_name} · {fmtWhen(n.created_at)}</span>
                </div>
                <div className="whitespace-pre-wrap text-slate-700 dark:text-slate-200">{n.body}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {perms.delete && (
        <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
          <button onClick={remove} className="text-sm text-red-600 hover:text-red-700 flex items-center gap-1.5"><Trash2 size={14} />Delete application</button>
        </div>
      )}
    </Modal>
  )
}

// ── Applications tab ───────────────────────────────────────────────────────────
function ApplicationsTab({ apps, postings, perms, orgName, reload, openId, setOpenId }) {
  const [show, setShow] = useState('open')
  const [job, setJob] = useState('')
  const [q, setQ] = useState('')
  const list = useMemo(() => apps.filter(a =>
    (show === 'all' || (show === 'open' ? OPEN_STATUSES.includes(a.status) : a.status === show)) &&
    (!job || (job === 'general' ? !a.posting_id : a.posting_id === job)) &&
    (!q || `${a.first_name} ${a.last_name} ${a.email} ${a.phone}`.toLowerCase().includes(q.toLowerCase()))
  ), [apps, show, job, q])
  const appSort = useSortable(list, {
    name: a => `${a.last_name} ${a.first_name}`,
    job: a => a.position_title,
    applied: a => a.submitted_at,
    status: a => a.status,
    resume: a => a.resume_path ? 0 : 1,
  })
  const open = apps.find(a => a.id === openId)

  return (
    <div>
      <div className="flex flex-wrap gap-3 mb-4">
        <select className={field} value={show} onChange={e => setShow(e.target.value)} aria-label="Status">
          <option value="open">Still open</option>
          <option value="all">All</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <select className={field} value={job} onChange={e => setJob(e.target.value)} aria-label="Job">
          <option value="">Every job</option>
          <option value="general">General applications</option>
          {postings.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
        <div className="relative flex-1 min-w-48">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className={`${input} pl-9`} placeholder="Search name, email, phone" value={q} onChange={e => setQ(e.target.value)} />
        </div>
      </div>
      <div className={`${card} overflow-hidden`}>
        {list.length === 0 ? (
          <div className="text-center py-14 text-slate-400">
            <Inbox size={32} className="mx-auto mb-2 opacity-50" />
            {apps.length === 0 ? 'No applications yet. They show up here when someone applies on your website.' : 'No applications match.'}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr><SortTh sort={appSort} col="name" className="px-4 py-3">Applicant</SortTh><SortTh sort={appSort} col="job" className="px-4 py-3">Job</SortTh><SortTh sort={appSort} col="applied" className="px-4 py-3 hidden md:table-cell">Applied</SortTh><SortTh sort={appSort} col="status" className="px-4 py-3">Status</SortTh><SortTh sort={appSort} col="resume" className="px-4 py-3 hidden md:table-cell">Resume</SortTh></tr>
            </thead>
            <tbody>
              {appSort.rows.map(a => (
                <tr key={a.id} onClick={() => setOpenId(a.id)} className="border-t border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer">
                  <td className="px-4 py-3"><div className="font-semibold text-slate-800 dark:text-slate-100">{a.first_name} {a.last_name}</div><div className="text-xs text-slate-500">{a.phone}</div></td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{a.position_title}</td>
                  <td className="px-4 py-3 text-slate-500 hidden md:table-cell">{fmtDate(a.submitted_at)}</td>
                  <td className="px-4 py-3"><Badge status={a.status} /></td>
                  <td className="px-4 py-3 hidden md:table-cell">{a.resume_path ? <FileText size={16} className="text-slate-400" /> : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {open && <ApplicationModal key={open.id} app={open} postings={postings} perms={perms} orgName={orgName} onClose={() => setOpenId(null)} onChanged={reload} />}
    </div>
  )
}

// ── Job postings tab ───────────────────────────────────────────────────────────
const BLANK = { title: '', department: '', employment_type: 'full_time', shift: '', pay: '', description: '', requirements: '', closes_on: '', is_open: true }

function PostingModal({ posting, orgId, onClose, onSaved, canDelete }) {
  const [f, setF] = useState(posting ? { ...BLANK, ...posting, closes_on: posting.closes_on || '' } : BLANK)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const save = async () => {
    if (!f.title.trim()) { setErr('Give the job a title.'); return }
    setBusy(true); setErr('')
    const row = { organization_id: orgId, title: f.title.trim(), department: f.department.trim() || null, employment_type: f.employment_type,
      shift: f.shift.trim() || null, pay: f.pay.trim() || null, description: f.description.trim() || null,
      requirements: f.requirements.trim() || null, closes_on: f.closes_on || null, is_open: f.is_open }
    const { error } = posting ? await supabase.from('job_postings').update(row).eq('id', posting.id)
                              : await supabase.from('job_postings').insert(row)
    setBusy(false)
    if (error) { setErr(error.message); return }
    onSaved(); onClose()
  }
  const remove = async () => {
    if (!window.confirm('Delete this job? Applications for it are kept and become general applications.')) return
    const { error } = await supabase.from('job_postings').delete().eq('id', posting.id)
    if (error) { setErr(error.message); return }
    onSaved(); onClose()
  }
  return (
    <Modal title={posting ? 'Edit job' : 'Post a job'} onClose={onClose}>
      {err && <div className="mb-4 text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2">{err}</div>}
      <div className="space-y-4">
        <div><label className={label}>Job title</label><input className={input} value={f.title} onChange={e => set('title', e.target.value)} placeholder="Certified Nursing Assistant (CNA)" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={label}>Department</label><input className={input} value={f.department} onChange={e => set('department', e.target.value)} placeholder="Nursing" /></div>
          <div><label className={label}>Type</label><select className={input} value={f.employment_type} onChange={e => set('employment_type', e.target.value)}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={label}>Shift / hours</label><input className={input} value={f.shift} onChange={e => set('shift', e.target.value)} placeholder="Days 6a–2p" /></div>
          <div><label className={label}>Pay</label><input className={input} value={f.pay} onChange={e => set('pay', e.target.value)} placeholder="$17–$20 an hour" /></div>
        </div>
        <div><label className={label}>What the job is</label><textarea className={input} rows={4} value={f.description} onChange={e => set('description', e.target.value)} /></div>
        <div><label className={label}>What you need</label><textarea className={input} rows={3} value={f.requirements} onChange={e => set('requirements', e.target.value)} placeholder="Licenses, experience, schedule" /></div>
        <div className="grid grid-cols-2 gap-3 items-end">
          <div><label className={label}>Take down on (optional)</label><input type="date" className={input} value={f.closes_on} onChange={e => set('closes_on', e.target.value)} /></div>
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 pb-2"><input type="checkbox" checked={f.is_open} onChange={e => set('is_open', e.target.checked)} />Show on the website</label>
        </div>
      </div>
      <div className="flex items-center gap-2 mt-6">
        <button disabled={busy} onClick={save} className={btnPrimary}>{posting ? 'Save' : 'Post job'}</button>
        <button onClick={onClose} className={btnGhost}>Cancel</button>
        {posting && canDelete && <button onClick={remove} className="ml-auto text-sm text-red-600 hover:text-red-700">Delete</button>}
      </div>
    </Modal>
  )
}

function PostingsTab({ postings, apps, perms, orgId, reload }) {
  const [edit, setEdit] = useState(null)   // posting | 'new'
  const count = id => apps.filter(a => a.posting_id === id && OPEN_STATUSES.includes(a.status)).length
  return (
    <div>
      {perms.create && <button onClick={() => setEdit('new')} className={`${btnPrimary} flex items-center gap-1.5 mb-4`}><Plus size={16} />Post a job</button>}
      {postings.length === 0 && <div className={`${card} text-center py-14 text-slate-400`}>No jobs posted yet.</div>}
      <div className="grid md:grid-cols-2 gap-4">
        {postings.map(p => (
          <div key={p.id} className={`${card} p-5`}>
            <div className="flex items-start gap-2">
              <div className="flex-1">
                <div className="font-semibold text-slate-800 dark:text-slate-100">{p.title}</div>
                <div className="text-sm text-slate-500">{[p.department, TYPES[p.employment_type], p.shift].filter(Boolean).join(' · ')}</div>
                {p.pay && <div className="text-sm text-slate-500">{p.pay}</div>}
              </div>
              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${p.is_open ? 'bg-green-50 text-green-700 dark:bg-green-950/50 dark:text-green-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'}`}>{p.is_open ? 'On website' : 'Closed'}</span>
            </div>
            <div className="flex items-center gap-3 mt-4 text-sm">
              <span className="text-slate-500">{count(p.id)} open application{count(p.id) === 1 ? '' : 's'}</span>
              {perms.create && <>
                <button onClick={() => setEdit(p)} className="ml-auto text-brand-600 font-semibold">Edit</button>
                <button onClick={async () => { await supabase.from('job_postings').update({ is_open: !p.is_open }).eq('id', p.id); reload() }} className="text-slate-500 font-semibold">{p.is_open ? 'Close' : 'Reopen'}</button>
              </>}
            </div>
          </div>
        ))}
      </div>
      {edit && <PostingModal posting={edit === 'new' ? null : edit} orgId={orgId} canDelete={perms.delete} onClose={() => setEdit(null)} onSaved={reload} />}
    </div>
  )
}

// ── Website tab ────────────────────────────────────────────────────────────────
function WebsiteTab({ settings, orgId, canEdit, reload }) {
  const [s, setS] = useState(settings)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => setS(settings), [settings])
  const save = async (patch) => {
    setBusy(true); setMsg('')
    const next = { ...s, ...patch }
    const { error } = s?.site_key
      ? await supabase.from('website_settings').update(patch).eq('organization_id', orgId)
      : await supabase.from('website_settings').insert({ organization_id: orgId, ...patch })
    setBusy(false)
    if (error) { setMsg(error.message); return }
    setS(next); reload()
  }
  if (!s?.site_key) return (
    <div className={`${card} p-6 max-w-xl`}>
      <p className="text-slate-600 dark:text-slate-300 mb-4">Connect your community's website to ElderLoop to show open jobs, take applications, show chapel services and events, and add people to the waiting list in Marketing.</p>
      {canEdit ? <button disabled={busy} onClick={() => save({ show_chapel: true })} className={btnPrimary}>Turn on the website connection</button>
               : <p className="text-sm text-slate-500">Ask an HR manager to turn this on.</p>}
    </div>
  )
  const Toggle = ({ k, children }) => (
    <label className="flex items-start gap-3 py-2">
      <input type="checkbox" className="mt-1" disabled={!canEdit || busy} checked={!!s[k]} onChange={e => save({ [k]: e.target.checked })} />
      <span className="text-sm text-slate-700 dark:text-slate-200">{children}</span>
    </label>
  )
  return (
    <div className="max-w-2xl space-y-4">
      <div className={`${card} p-6`}>
        <h3 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">What the website shows</h3>
        <Toggle k="show_jobs">Open jobs and the online application</Toggle>
        <Toggle k="show_waitlist">Waiting list sign-up (goes to Marketing as a Waitlisted lead)</Toggle>
        <Toggle k="show_chapel">Chapel service times and recent recordings</Toggle>
        <Toggle k="show_events">Events that Activities marks "Show on website"</Toggle>
      </div>
      <div className={`${card} p-6`}>
        <h3 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">New application email</h3>
        <p className="text-sm text-slate-500 mb-3">When someone applies, we email this address the job and the person's name. Their answers stay in ElderLoop.</p>
        <div className="flex gap-2">
          <input type="email" className={input} disabled={!canEdit} value={s.hiring_email || ''} onChange={e => setS(x => ({ ...x, hiring_email: e.target.value }))} placeholder="hr@yourcommunity.org" />
          {canEdit && <button disabled={busy} onClick={() => save({ hiring_email: (s.hiring_email || '').trim() || null })} className={btnPrimary}>Save</button>}
        </div>
      </div>
      <div className={`${card} p-6`}>
        <h3 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">Site key</h3>
        <p className="text-sm text-slate-500 mb-3">Your web designer puts this in the website so it can show your jobs and send applications here.</p>
        <div className="flex gap-2 items-center">
          <code className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-800 rounded-lg text-sm">{s.site_key}</code>
          <button onClick={() => { navigator.clipboard.writeText(s.site_key); setCopied(true); setTimeout(() => setCopied(false), 1500) }} className={`${btnGhost} flex items-center gap-1.5`}>
            {copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
      {msg && <p className="text-sm text-red-600">{msg}</p>}
    </div>
  )
}

// ── Page ───────────────────────────────────────────────────────────────────────
export default function Hiring() {
  const { organization, can } = useAuth()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState('apps')
  const [apps, setApps] = useState([])
  const [postings, setPostings] = useState([])
  const [settings, setSettings] = useState(null)
  const [loading, setLoading] = useState(true)
  const perms = useMemo(() => Object.fromEntries(['view', 'create', 'edit', 'approve', 'delete', 'settings'].map(a => [a, !!can?.('hiring', a)])), [can])
  const openId = params.get('app')
  const setOpenId = id => setParams(p => { const n = new URLSearchParams(p); if (id) n.set('app', id); else n.delete('app'); return n }, { replace: true })

  const load = useCallback(async () => {
    if (!organization) return
    const [a, p, s] = await Promise.all([
      supabase.from('job_applications').select('*').eq('organization_id', organization.id).order('submitted_at', { ascending: false }),
      supabase.from('job_postings').select('*').eq('organization_id', organization.id).order('is_open', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('website_settings').select('*').eq('organization_id', organization.id).maybeSingle(),
    ])
    setApps(a.data || []); setPostings(p.data || []); setSettings(s.data || null); setLoading(false)
  }, [organization])
  useEffect(() => { load() }, [load])

  const fresh = apps.filter(a => a.status === 'new').length
  const TABS = [
    { key: 'apps', label: 'Applications', icon: Inbox },
    { key: 'jobs', label: 'Job Postings', icon: Briefcase },
    { key: 'site', label: 'Website', icon: Globe },
  ]
  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-semibold text-slate-800 dark:text-slate-100">Hiring</h1>
        <p className="text-slate-500 text-sm mt-0.5">Jobs on your website, applications and resumes, interview notes, and who was hired and why.</p>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <div className="bg-sky-50 dark:bg-sky-950/30 rounded-2xl p-4"><div className="text-2xl font-display font-bold text-sky-700">{fresh}</div><div className="text-xs text-slate-500 mt-1">New applications</div></div>
        <div className="bg-amber-50 dark:bg-amber-950/30 rounded-2xl p-4"><div className="text-2xl font-display font-bold text-amber-700">{apps.filter(a => a.status === 'interview').length}</div><div className="text-xs text-slate-500 mt-1">Interviewing</div></div>
        <div className="bg-green-50 dark:bg-green-950/30 rounded-2xl p-4"><div className="text-2xl font-display font-bold text-green-700">{apps.filter(a => a.status === 'hired').length}</div><div className="text-xs text-slate-500 mt-1">Hired</div></div>
        <div className="bg-slate-100 dark:bg-slate-800 rounded-2xl p-4"><div className="text-2xl font-display font-bold text-slate-700 dark:text-slate-200">{postings.filter(p => p.is_open).length}</div><div className="text-xs text-slate-500 mt-1">Jobs on website</div></div>
      </div>
      <div className="flex gap-1 mb-6 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl w-fit flex-wrap">
        {TABS.map(t => {
          const Icon = t.icon
          return (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${tab === t.key ? 'bg-white dark:bg-slate-900 text-brand-700 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'}`}>
              <Icon size={15} />{t.label}
              {t.key === 'apps' && fresh > 0 && <span className="ml-1 text-xs bg-sky-600 text-white rounded-full px-1.5">{fresh}</span>}
            </button>
          )
        })}
      </div>
      {loading ? <div className="text-center py-16 text-slate-400">Loading…</div> : <>
        {tab === 'apps' && <ApplicationsTab apps={apps} postings={postings} perms={perms} orgName={organization?.name} reload={load} openId={openId} setOpenId={setOpenId} />}
        {tab === 'jobs' && <PostingsTab postings={postings} apps={apps} perms={perms} orgId={organization.id} reload={load} />}
        {tab === 'site' && <WebsiteTab settings={settings} orgId={organization.id} canEdit={perms.settings} reload={load} />}
      </>}
    </div>
  )
}
