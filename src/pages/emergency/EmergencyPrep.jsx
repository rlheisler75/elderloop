// Emergency Preparedness (20261209_emergency_prep.sql). The federal rule, 42 CFR 483.73,
// applied to every level of care, plus each community's own requirements; state rules
// (organizations.compliance_state) come in step 2. Requirement list and starter plan
// sections live in src/lib/emergencyPrepRefs.js.
// Permissions (emergency_prep): view = read; create = log exercises and "done on"
// entries, see contacts; edit = plan, hazards, contacts, requirement list; approve =
// sign the yearly review; delete = delete; settings = custom requirements.
import { useState, useEffect, useMemo, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { ALL_STATES } from '../../lib/complianceStates'
import {
  FEDERAL_REQUIREMENTS, STATE_PACKS, CATEGORIES, PLAN_SECTIONS, PARTS, CONTACT_CATEGORIES, EXERCISE_KINDS,
  HAZARD_CATEGORIES, SUGGESTED_HAZARDS, EP_TOPIC, EVENT_KINDS, hazardRisk,
} from '../../lib/emergencyPrepRefs'
import Evacuation from './Evacuation'
import { LifeBuoy, ListChecks, AlertTriangle, FileText, Phone, Siren, GraduationCap, Plus, X, Printer, Pencil, Trash2, Check, Settings2, PenLine, Users } from 'lucide-react'

const field = 'px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100'
const input = `w-full ${field}`
const label = 'block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5'
const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800'
const btn = 'px-4 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50'
const btnPrimary = `${btn} bg-brand-600 text-white hover:bg-brand-700`
const btnGhost = `${btn} border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800`
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

const todayIso = () => new Date().toLocaleDateString('en-CA')
const day = d => d ? String(d).slice(0, 10) : null
const fmtDay = d => { if (!d) return ''; const [y, m, x] = day(d).split('-').map(Number); return new Date(y, m - 1, x).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) }
const addMonths = (iso, n) => { const [y, m, x] = iso.split('-').map(Number); const d = new Date(y, m - 1 + n, x); return d.toLocaleDateString('en-CA') }
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 86400000)
const maxDate = (...ds) => ds.filter(Boolean).map(day).sort().pop() || null

const STATE = {
  met:      { label: 'Current',     cls: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-950/50 dark:text-green-300 dark:border-green-900' },
  due_soon: { label: 'Due soon',    cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900' },
  overdue:  { label: 'Overdue',     cls: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900' },
  missing:  { label: 'Not started', cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
  info:     { label: 'Reference',   cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900' },
  action:   { label: 'Needs review', cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900' },
  off:      { label: "Doesn't apply", cls: 'bg-slate-50 text-slate-400 border-slate-200 dark:bg-slate-900 dark:text-slate-500 dark:border-slate-800' },
}
const Badge = ({ state }) => <span className={`inline-block whitespace-nowrap text-xs font-semibold px-2 py-0.5 rounded-full border ${STATE[state]?.cls}`}>{STATE[state]?.label}</span>

function Modal({ title, onClose, children, wide }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 overflow-y-auto" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={`${card} w-full ${wide ? 'max-w-3xl' : 'max-w-xl'} my-8 shadow-xl`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-display text-lg font-semibold text-slate-800 dark:text-slate-100">{title}</h2>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600" aria-label="Close"><X size={20} /></button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  )
}

// ── Requirement status ────────────────────────────────────────────────────────
// What each requirement's `proof` looks for; see the header of emergencyPrepRefs.js.
function proofDate(req, d, periodStart) {
  const review = d.reviews[0]?.reviewed_on
  const p = req.proof || 'attest'
  if (p.startsWith('section:')) {
    const s = d.sections[p.slice(8)]
    return s && s.body.trim().length >= 20 ? { last: maxDate(s.updated_at, review) } : { last: null }
  }
  if (p === 'hazards') return d.hazards.length ? { last: maxDate(...d.hazards.map(h => h.updated_at), review) } : { last: null }
  if (p.startsWith('contacts:')) {
    const cats = p.slice(9).split(',')
    const ok = cats.every(c => d.contacts.some(x => x.category === c))
    return ok ? { last: maxDate(...d.contacts.filter(x => cats.includes(x.category)).map(x => x.updated_at), review) } : { last: null, missing: cats.filter(c => !d.contacts.some(x => x.category === c)) }
  }
  if (p === 'review') return { last: review || null }
  if (p.startsWith('exercise:')) {
    const kinds = p.slice(9).split(',')
    return { last: d.exercises.find(e => kinds.includes(e.kind))?.held_on || null }
  }
  if (p === 'exercises2') return { last: d.exercises[1]?.held_on || null }
  if (p === 'unannounced') return { last: d.exercises.find(e => e.unannounced)?.held_on || null }
  if (p === 'aar') {
    const inPeriod = d.exercises.filter(e => !periodStart || e.held_on >= periodStart)
    if (!inPeriod.length) return { last: null }
    const open = inPeriod.filter(e => !(e.to_improve?.trim() || e.actions?.trim()))
    return open.length ? { last: inPeriod[0].held_on, open: open.length } : { last: inPeriod[0].held_on }
  }
  if (p === 'training') return { last: d.sessions[0]?.session_date || null }
  if (p.startsWith('training:')) {
    const topic = p.slice(9).toLowerCase()
    return { last: d.allSessions.find(s => (s.topics || []).some(t => t.toLowerCase() === topic))?.session_date || null }
  }
  // Fire drills (state packs); the federal exercise proofs above use d.exercises, which leaves fire drills out.
  const yearAgo = periodStart || addMonths(todayIso(), -12)
  const fires = d.fireDrills.filter(e => e.held_on >= yearAgo)
  const nth = (list, n) => list.length >= n ? list[n - 1].held_on : null
  if (p.startsWith('fire_count:')) return { last: nth(fires, Number(p.slice(11))), have: fires.length, need: Number(p.slice(11)) }
  if (p.startsWith('fire_unannounced:')) { const u = fires.filter(e => e.unannounced); return { last: nth(u, Number(p.slice(17))), have: u.length, need: Number(p.slice(17)) } }
  if (p === 'fire_evac') return { last: d.fireDrills.find(e => e.resident_evacuation)?.held_on || null }
  if (p === 'fire_records') {
    if (!fires.length) return { last: null }
    const open = fires.filter(e => !e.held_at || e.duration_minutes == null || !(e.participant_names?.trim() || e.participants))
    return { last: fires[0].held_on, open: open.length || undefined, openWhat: 'fire drill' }
  }
  return { last: null }
}

// Calendar quarter helpers for "a fire drill on every shift every quarter".
const quarterOf = iso => { const [y, m] = iso.split('-').map(Number); const q = Math.floor((m - 1) / 3); return { start: `${y}-${String(q * 3 + 1).padStart(2, '0')}-01`, end: addMonths(`${y}-${String(q * 3 + 1).padStart(2, '0')}-01`, 3) } }
const norm = s => (s || '').trim().toLowerCase()
export function fireQuarter(d, today) {
  const shifts = d.settings_ep.shifts
  const cur = quarterOf(today)
  const prev = quarterOf(addMonths(cur.start, -3))
  const doneIn = q => shifts.filter(s => d.fireDrills.some(e => e.held_on >= q.start && e.held_on < q.end && norm(e.shift) === norm(s)))
  return { shifts, cur, prev, curDone: doneIn(cur), prevDone: doneIn(prev), hadEarlier: d.fireDrills.some(e => e.held_on < cur.start) }
}

const pmLast = (setting, d) => maxDate(...(setting?.pm_schedule_ids || []).map(id => d.pmLog.find(p => p.id === id)?.completions?.[0]))

export function requirementStatus(req, setting, d, today) {
  const enabled = setting ? setting.enabled : !req.optional
  const frequency = setting?.frequency_months ?? req.frequency
  if (!enabled) return { state: 'off', frequency }
  if (req.proof === 'info') return { state: 'info', frequency: null }
  if (req.proof === 'fire_quarter') {
    const fq = fireQuarter(d, today)
    const last = d.fireDrills[0]?.held_on || null
    const detail = `This quarter: ${fq.shifts.map(s => `${s} ${fq.curDone.includes(s) ? '✓' : '–'}`).join(', ')}`
    if (!last) return { state: 'missing', frequency, detail }
    if (fq.hadEarlier && fq.prevDone.length < fq.shifts.length) return { state: 'overdue', last, frequency, detail: `${detail}. Last quarter missed: ${fq.shifts.filter(s => !fq.prevDone.includes(s)).join(', ')}` }
    if (fq.curDone.length === fq.shifts.length) return { state: 'met', last, due: addMonths(fq.cur.end, 3), frequency, detail }
    const left = daysBetween(today, fq.cur.end)
    return { state: left <= 30 ? 'due_soon' : 'met', last, due: fq.cur.end, frequency, detail }
  }
  const periodStart = frequency ? addMonths(today, -frequency) : null
  const proof = proofDate(req, d, periodStart)
  const attested = d.attestations.find(a => a.req_key === req.key)?.done_on
  const pm = pmLast(setting, d)
  const last = maxDate(proof.last, attested, pm)
  const detail = proof.need ? `${proof.have} of ${proof.need} in the last 12 months` : undefined
  if (!last) return { state: 'missing', frequency, missing: proof.missing, detail, pm: !!setting?.pm_schedule_ids?.length }
  if (proof.open && !attested) return { state: 'action', last, frequency, open: proof.open, openWhat: proof.openWhat, detail }
  if (!frequency) return { state: 'met', last, frequency, detail }
  const due = addMonths(last, frequency)
  const left = daysBetween(today, due)
  return { state: left < 0 ? 'overdue' : left <= 30 ? 'due_soon' : 'met', last, due, frequency, detail, pm: !!pm }
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function EmergencyPrep() {
  const { organization, profile, can, hasModule } = useAuth()
  const orgId = organization?.id
  const perms = {
    create: can('emergency_prep', 'create'), edit: can('emergency_prep', 'edit'), approve: can('emergency_prep', 'approve'),
    del: can('emergency_prep', 'delete'), settings: can('emergency_prep', 'settings'),
  }
  const [tab, setTab] = useState('overview')
  const [d, setD] = useState(null)
  const [err, setErr] = useState(null)
  const today = todayIso()

  const load = useCallback(async () => {
    if (!orgId) return
    const q = t => supabase.from(t).select('*').eq('organization_id', orgId)
    const [req, att, haz, sec, rev, con, ex, ses, set, pm, ev] = await Promise.all([
      q('ep_requirements'), q('ep_attestations').order('done_on', { ascending: false }),
      q('ep_hazards').order('sort').order('created_at'), q('ep_plan_sections').order('sort').order('created_at'),
      q('ep_reviews').order('reviewed_on', { ascending: false }),
      perms.create ? q('ep_contacts').order('sort').order('name') : Promise.resolve({ data: [] }),
      q('ep_exercises').order('held_on', { ascending: false }),
      hasModule('education')
        ? supabase.from('edu_sessions').select('id, title, session_date, hours, topics, session_type').eq('organization_id', orgId).eq('is_active', true).order('session_date', { ascending: false })
        : Promise.resolve({ data: [] }),
      supabase.from('ep_settings').select('*').eq('organization_id', orgId).maybeSingle(),
      supabase.rpc('ep_pm_log'),
      q('ep_events').order('started_at', { ascending: false }),
    ])
    const bad = [req, att, haz, sec, rev, con, ex, set, pm, ev].find(r => r.error)
    if (bad) { setErr(bad.error.message); return }
    const sections = {}
    for (const s of sec.data) if (s.section_key) sections[s.section_key] = s
    setD({
      settings: Object.fromEntries(req.data.filter(r => !r.is_custom).map(r => [r.req_key, r])),
      custom: req.data.filter(r => r.is_custom),
      attestations: att.data, hazards: haz.data, sectionRows: sec.data, sections, reviews: rev.data,
      contacts: con.data,
      allExercises: ex.data,
      exercises: ex.data.filter(e => e.kind !== 'fire_drill'),
      fireDrills: ex.data.filter(e => e.kind === 'fire_drill'),
      allSessions: ses.data || [],
      sessions: (ses.data || []).filter(s => (s.topics || []).some(t => t.toLowerCase() === EP_TOPIC.toLowerCase())),
      settings_ep: { shifts: ['Day', 'Evening', 'Night'], ...(set.data || {}) },
      pmLog: pm.data || [],
      events: ev.data,
    })
    setErr(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, perms.create])
  useEffect(() => { load() }, [load])

  const rows = useMemo(() => {
    if (!d) return []
    const fed = FEDERAL_REQUIREMENTS.map(r => ({ ...r, ...requirementStatus(r, d.settings[r.key], d, today), setting: d.settings[r.key] }))
    const pack = STATE_PACKS[organization?.compliance_state]
    const st = (pack?.requirements || []).map(r => ({ ...r, category: 'state', ...requirementStatus(r, d.settings[r.key], d, today), setting: d.settings[r.key] }))
    const own = d.custom.map(c => {
      const r = { key: c.req_key, citation: c.citation, title: c.title, summary: c.summary, category: 'custom', frequency: c.frequency_months, proof: 'attest', custom: c }
      return { ...r, ...requirementStatus(r, c, d, today), setting: c }
    })
    return [...fed, ...st, ...own]
  }, [d, today, organization?.compliance_state])

  const state = ALL_STATES.find(s => s.code === organization?.compliance_state)

  const TABS = [
    { key: 'overview', label: 'Overview', icon: LifeBuoy },
    { key: 'requirements', label: 'Requirements', icon: ListChecks },
    { key: 'hazards', label: 'Hazards', icon: AlertTriangle },
    { key: 'plan', label: 'Plan', icon: FileText },
    ...(perms.create ? [{ key: 'contacts', label: 'Contacts', icon: Phone }] : []),
    { key: 'exercises', label: 'Drills & Exercises', icon: Siren },
    { key: 'evacuation', label: 'Evacuation', icon: Users },
    { key: 'training', label: 'Training', icon: GraduationCap },
  ]

  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-semibold text-slate-800 dark:text-slate-100">Emergency Preparedness</h1>
        <p className="text-slate-500 text-sm mt-0.5">
          Federal rule 42 CFR 483.73 for every level of care{state && state.code !== 'OTHER' ? `, plus ${state.label} rules` : ''}
        </p>
      </div>
      <div className="flex gap-1 mb-6 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl w-fit max-w-full overflow-x-auto">
        {TABS.map(t => {
          const Icon = t.icon
          return (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${tab === t.key ? 'bg-white dark:bg-slate-900 text-brand-700 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}>
              <Icon size={15} />{t.label}
            </button>
          )
        })}
      </div>
      {err && <p className="mb-4 text-sm text-red-600">{err}</p>}
      {!d ? <div className="text-center py-16 text-slate-400">Loading...</div> : (
        <>
          {tab === 'overview' && <Overview rows={rows} d={d} state={state} perms={perms} orgId={orgId} profile={profile} today={today} onChanged={load} go={setTab} orgName={organization?.name} />}
          {tab === 'requirements' && <Requirements rows={rows} d={d} perms={perms} orgId={orgId} onChanged={load} today={today} state={state} />}
          {tab === 'hazards' && <Hazards d={d} perms={perms} orgId={orgId} onChanged={load} />}
          {tab === 'plan' && <Plan d={d} perms={perms} orgId={orgId} onChanged={load} orgName={organization?.name} stateCode={organization?.compliance_state} />}
          {tab === 'contacts' && perms.create && <Contacts d={d} perms={perms} orgId={orgId} onChanged={load} />}
          {tab === 'exercises' && <Exercises d={d} perms={perms} orgId={orgId} onChanged={load} profile={profile} stateCode={organization?.compliance_state} />}
          {tab === 'evacuation' && <Evacuation d={d} perms={perms} orgId={orgId} onChanged={load} orgName={organization?.name} />}
          {tab === 'training' && <Training d={d} rows={rows} hasEducation={hasModule('education')} />}
        </>
      )}
    </div>
  )
}

// ── Overview ──────────────────────────────────────────────────────────────────
function Overview({ rows, d, state, perms, orgId, profile, today, onChanged, go, orgName }) {
  const [signing, setSigning] = useState(false)
  const counts = Object.fromEntries(Object.keys(STATE).map(k => [k, rows.filter(r => r.state === k).length]))
  const attention = rows.filter(r => ['overdue', 'missing', 'action', 'due_soon'].includes(r.state))
    .sort((a, b) => ['overdue', 'action', 'missing', 'due_soon'].indexOf(a.state) - ['overdue', 'action', 'missing', 'due_soon'].indexOf(b.state))
  const lastReview = d.reviews[0]
  const yearAgo = addMonths(today, -12)
  const exYear = d.exercises.filter(e => e.held_on >= yearAgo)
  const topHazards = [...d.hazards].sort((a, b) => hazardRisk(b) - hazardRisk(a)).slice(0, 5)
  const tile = (n, text, cls) => (
    <div className={`${card} p-4`}><p className={`text-2xl font-semibold ${cls}`}>{n}</p><p className="text-xs text-slate-500 mt-1">{text}</p></div>
  )
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50 dark:bg-sky-950/40 p-4 text-sm text-sky-900 dark:text-sky-200">
        <p><b>Federal baseline:</b> 42 CFR 483.73 (CMS emergency preparedness rule for nursing homes) applied across independent living, assisted living and skilled nursing.</p>
        <p className="mt-1"><b>State rules:</b> {STATE_PACKS[state?.code]
          ? <>{STATE_PACKS[state.code].label} ({STATE_PACKS[state.code].authority}): {STATE_PACKS[state.code].sources.map((s, i) => <span key={s.url}>{i ? '; ' : ''}<a href={s.url} target="_blank" rel="noreferrer" className="underline">{s.label}</a></span>)}. Turn off anything that doesn't apply to your levels of care.</>
          : state && state.code !== 'OTHER'
            ? <>{state.label}'s rules aren't built in yet. Add them on the Requirements tab with "Add our own requirement".</>
            : <>No state picked. Org Admins choose the state in Admin Panel → Org Settings.</>}</p>
      </div>
      {d.events.filter(e => e.status === 'active').map(e => (
        <button key={e.id} onClick={() => go('evacuation')} className="w-full text-left rounded-xl border-2 border-red-400 bg-red-50 dark:bg-red-950/40 p-4 text-red-800 dark:text-red-200">
          <b>{EVENT_KINDS[e.kind]} in progress:</b> {e.title} (started {new Date(e.started_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}). Open the roster.
        </button>
      ))}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {tile(counts.met, 'Current', 'text-green-600')}
        {tile(counts.due_soon, 'Due within 30 days', 'text-amber-600')}
        {tile(counts.overdue + counts.action, 'Overdue or needs review', 'text-red-600')}
        {tile(counts.missing, 'Not started', 'text-slate-600 dark:text-slate-300')}
        {tile(exYear.length, 'Drills and exercises in the last 12 months', 'text-brand-600')}
      </div>
      <div className="grid md:grid-cols-2 gap-6">
        <div className={`${card} p-5`}>
          <h2 className="font-semibold text-slate-800 dark:text-slate-100 mb-3">Needs attention</h2>
          {!attention.length ? <p className="text-sm text-slate-500">Everything is current.</p> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {attention.slice(0, 10).map(r => (
                <li key={r.key} className="py-2 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{r.title}</p>
                    <p className="text-xs text-slate-400">{r.citation}{r.due ? ` · due ${fmtDay(r.due)}` : ''}</p>
                  </div>
                  <Badge state={r.state} />
                </li>
              ))}
            </ul>
          )}
          {attention.length > 10 && <button onClick={() => go('requirements')} className="mt-2 text-sm text-brand-600 hover:underline">See all {attention.length}</button>}
        </div>
        <div className="space-y-6">
          <div className={`${card} p-5`}>
            <div className="flex items-center justify-between gap-3 mb-2">
              <h2 className="font-semibold text-slate-800 dark:text-slate-100">Yearly review</h2>
              {perms.approve && <button onClick={() => setSigning(true)} className={btnPrimary}><PenLine size={14} className="inline -mt-0.5 mr-1" />Sign review</button>}
            </div>
            {lastReview ? (
              <p className="text-sm text-slate-600 dark:text-slate-300">Last signed {fmtDay(lastReview.reviewed_on)} by {lastReview.signed_name}. Next due {fmtDay(addMonths(day(lastReview.reviewed_on), 12))}.</p>
            ) : <p className="text-sm text-slate-500">Not signed yet. The plan, policies, communication plan and training program must be reviewed every year.</p>}
            {d.reviews.length > 1 && (
              <details className="mt-2 text-sm"><summary className="cursor-pointer text-slate-500">Earlier reviews</summary>
                <ul className="mt-1 text-slate-600 dark:text-slate-300">{d.reviews.slice(1).map(r => <li key={r.id}>{fmtDay(r.reviewed_on)}: {r.signed_name}{r.significant ? ' (significant update)' : ''}</li>)}</ul>
              </details>
            )}
          </div>
          <LifeSafetyCard rows={rows} d={d} />
          <div className={`${card} p-5`}>
            <h2 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">Highest-risk hazards</h2>
            {!topHazards.length ? <p className="text-sm text-slate-500">No hazards assessed yet. <button onClick={() => go('hazards')} className="text-brand-600 hover:underline">Start the assessment</button></p> : (
              <ul className="text-sm space-y-1">{topHazards.map(h => <li key={h.id} className="flex justify-between"><span className="text-slate-700 dark:text-slate-200">{h.name}</span><RiskChip h={h} /></li>)}</ul>
            )}
          </div>
        </div>
      </div>
      {signing && <ReviewModal d={d} orgId={orgId} profile={profile} onClose={() => setSigning(false)} onSaved={() => { setSigning(false); onChanged() }} orgName={orgName} />}
    </div>
  )
}

// Generator, alarm, sprinkler and emergency-light tests from Maintenance PMs linked to
// any requirement (42 CFR 483.73(e)(2) and the state's test schedules).
function LifeSafetyCard({ rows, d }) {
  const linked = [...new Set(rows.flatMap(r => r.setting?.pm_schedule_ids || []))]
    .map(id => d.pmLog.find(p => p.id === id)).filter(Boolean)
  return (
    <div className={`${card} p-5`}>
      <h2 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">Generator and life-safety tests</h2>
      {!linked.length ? (
        <p className="text-sm text-slate-500">No Maintenance PMs linked yet. On the Requirements tab, open the gear on "Generator inspection, testing and maintenance" (and the alarm, sprinkler and emergency light items) and tick the PMs that do those tests.</p>
      ) : (
        <ul className="text-sm divide-y divide-slate-100 dark:divide-slate-800">{linked.map(p => (
          <li key={p.id} className="py-1.5">
            <div className="flex justify-between gap-2"><span className="text-slate-700 dark:text-slate-200">{p.title}</span><span className="text-slate-500 whitespace-nowrap">{p.completions[0] ? `last ${fmtDay(p.completions[0])}` : 'never done'}</span></div>
            {p.completions.length > 1 && <p className="text-xs text-slate-400">Earlier: {p.completions.slice(1, 6).map(fmtDay).join(', ')}</p>}
          </li>
        ))}</ul>
      )}
    </div>
  )
}

function ReviewModal({ d, orgId, profile, onClose, onSaved }) {
  const [f, setF] = useState({ reviewed_on: todayIso(), parts: ['plan', 'policies', 'communication', 'training'], significant: false, summary: '', signed_name: `${profile?.first_name || ''} ${profile?.last_name || ''}`.trim() })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const partNames = { plan: 'Emergency plan and risk assessment', policies: 'Policies and procedures', communication: 'Communication plan', training: 'Training and testing program' }
  const save = async () => {
    setBusy(true); setMsg(null)
    const snapshot = { sections: d.sectionRows.map(s => ({ key: s.section_key, part: s.part, title: s.title, body: s.body, updated_at: s.updated_at })), hazards: d.hazards.map(h => ({ name: h.name, risk: hazardRisk(h) })) }
    const { error } = await supabase.from('ep_reviews').insert({ organization_id: orgId, ...f, summary: f.summary || null, snapshot })
    setBusy(false)
    if (error) setMsg(error.message); else onSaved()
  }
  return (
    <Modal title="Sign the yearly review" onClose={onClose}>
      <div className="space-y-4">
        <div><label className={label}>Reviewed on</label><input type="date" className={input} value={f.reviewed_on} max={todayIso()} onChange={e => setF({ ...f, reviewed_on: e.target.value })} /></div>
        <div><label className={label}>What was reviewed</label>
          {Object.entries(partNames).map(([k, v]) => (
            <label key={k} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 py-0.5">
              <input type="checkbox" checked={f.parts.includes(k)} onChange={e => setF({ ...f, parts: e.target.checked ? [...f.parts, k] : f.parts.filter(p => p !== k) })} />{v}
            </label>
          ))}
        </div>
        <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
          <input type="checkbox" className="mt-1" checked={f.significant} onChange={e => setF({ ...f, significant: e.target.checked })} />
          <span>Significant changes were made (staff need training on what changed)</span>
        </label>
        <div><label className={label}>What changed</label><textarea rows={3} className={input} value={f.summary} onChange={e => setF({ ...f, summary: e.target.value })} placeholder="Updated evacuation receiving sites; added cyberattack hazard..." /></div>
        <div><label className={label}>Signed by</label><input className={input} value={f.signed_name} onChange={e => setF({ ...f, signed_name: e.target.value })} /></div>
        <p className="text-xs text-slate-500">A copy of the plan as it stands now is kept with this review.</p>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className={btnGhost}>Cancel</button>
          <button onClick={save} disabled={busy || !f.signed_name.trim() || !f.parts.length} className={btnPrimary}>Sign</button>
        </div>
      </div>
    </Modal>
  )
}

// ── Requirements ──────────────────────────────────────────────────────────────
function Requirements({ rows, d, perms, orgId, onChanged, state }) {
  const [attest, setAttest] = useState(null)
  const [editing, setEditing] = useState(null)
  const [adding, setAdding] = useState(false)
  const [filter, setFilter] = useState('all')
  const groups = [...Object.keys(CATEGORIES), 'state', 'custom']
  const shown = rows.filter(r => filter === 'all' || (filter === 'open' ? ['overdue', 'missing', 'action', 'due_soon'].includes(r.state) : r.state === filter))
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <select value={filter} onChange={e => setFilter(e.target.value)} className={field}>
          <option value="all">All requirements</option>
          <option value="open">Needs attention</option>
          {Object.entries(STATE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        {perms.settings && <button onClick={() => setAdding(true)} className={btnPrimary}><Plus size={14} className="inline -mt-0.5 mr-1" />Add our own requirement</button>}
      </div>
      {groups.map(g => {
        const list = shown.filter(r => r.category === g)
        if (!list.length) return null
        return (
          <div key={g} className={`${card} mb-4 overflow-hidden`}>
            <h2 className="px-5 py-3 bg-slate-50 dark:bg-slate-800/60 font-semibold text-sm text-slate-700 dark:text-slate-200">
              {g === 'custom' ? 'Our own requirements' : g === 'state' ? `${STATE_PACKS[state?.code]?.label} requirements` : CATEGORIES[g]}
            </h2>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {list.map(r => (
                <li key={r.key} className={`px-5 py-3 ${r.state === 'off' ? 'opacity-60' : ''}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{r.title}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{r.citation || 'Community requirement'}{r.state === 'info' ? ' · when it happens' : r.frequency ? ` · every ${r.frequency === 1 ? 'month' : `${r.frequency} months`}` : ' · once, kept current'}{r.setting?.pm_schedule_ids?.length ? ` · tracked from ${r.setting.pm_schedule_ids.length} Maintenance PM${r.setting.pm_schedule_ids.length > 1 ? 's' : ''}` : ''}</p>
                      <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{r.summary}</p>
                      {r.setting?.note && <p className="text-sm text-slate-500 italic mt-1">Note: {r.setting.note}</p>}
                      <p className="text-xs text-slate-500 mt-1">
                        {r.last ? `Last done ${fmtDay(r.last)}` : ''}{r.due ? ` · due ${fmtDay(r.due)}` : ''}
                        {r.open ? ` · ${r.open} ${r.openWhat || 'exercise'}${r.open > 1 ? 's' : ''} ${r.openWhat ? 'missing time, people or minutes' : 'without an after-action review'}` : ''}
                        {r.detail ? `${r.last || r.open ? " · " : ""}${r.detail}` : ""}
                        {r.missing?.length ? ` · missing: ${r.missing.map(m => CONTACT_CATEGORIES[m]?.label).join(', ')}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge state={r.state} />
                      {perms.create && !['off', 'info'].includes(r.state) && <button onClick={() => setAttest(r)} className="p-1.5 text-slate-400 hover:text-green-600" title="Mark done on a date"><Check size={16} /></button>}
                      {perms.edit && <button onClick={() => setEditing(r)} className="p-1.5 text-slate-400 hover:text-brand-600" title="Change for our community"><Settings2 size={16} /></button>}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
      {attest && <AttestModal req={attest} d={d} orgId={orgId} perms={perms} onClose={() => setAttest(null)} onSaved={() => { setAttest(null); onChanged() }} />}
      {editing && <RequirementModal req={editing} d={d} orgId={orgId} perms={perms} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged() }} />}
      {adding && <RequirementModal orgId={orgId} perms={perms} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); onChanged() }} />}
    </div>
  )
}

function AttestModal({ req, d, orgId, perms, onClose, onSaved }) {
  const { profile } = useAuth()
  const [doneOn, setDoneOn] = useState(todayIso())
  const [note, setNote] = useState('')
  const [msg, setMsg] = useState(null)
  const history = d.attestations.filter(a => a.req_key === req.key)
  const save = async () => {
    const { error } = await supabase.from('ep_attestations').insert({ organization_id: orgId, req_key: req.key, done_on: doneOn, note: note || null })
    if (error) setMsg(error.message); else onSaved()
  }
  const remove = async id => {
    const { error } = await supabase.from('ep_attestations').delete().eq('id', id)
    if (error) setMsg(error.message); else onSaved()
  }
  return (
    <Modal title="Mark done" onClose={onClose}>
      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{req.title}</p>
      <p className="text-xs text-slate-400 mb-4">{req.citation}</p>
      <div className="space-y-3">
        <div><label className={label}>Done on</label><input type="date" className={input} max={todayIso()} value={doneOn} onChange={e => setDoneOn(e.target.value)} /></div>
        <div><label className={label}>Where the proof is</label><input className={input} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. orientation checklist in HR file; generator vendor report" /></div>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <div className="flex justify-end gap-2"><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={save} disabled={!doneOn} className={btnPrimary}>Save</button></div>
      </div>
      {!!history.length && (
        <div className="mt-5 border-t border-slate-100 dark:border-slate-800 pt-3">
          <p className={label}>History</p>
          <ul className="text-sm space-y-1">{history.map(a => (
            <li key={a.id} className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
              <span>{fmtDay(a.done_on)}: {a.entered_by_name}{a.note ? `, ${a.note}` : ''}</span>
              {(perms.del || a.entered_by === profile?.id) && <button onClick={() => remove(a.id)} className="text-slate-400 hover:text-red-600" title="Remove"><Trash2 size={14} /></button>}
            </li>
          ))}</ul>
        </div>
      )}
    </Modal>
  )
}

function RequirementModal({ req, d, orgId, perms, onClose, onSaved }) {
  const custom = !req || !!req.custom
  const s = req?.setting
  const [f, setF] = useState({
    title: req?.custom?.title || '', citation: req?.custom?.citation || '', summary: req?.custom?.summary || '',
    pm: s?.pm_schedule_ids || [],
    enabled: s ? s.enabled : !req?.optional, frequency: s?.frequency_months ?? req?.frequency ?? 12, once: req ? (s?.frequency_months ?? req.frequency) == null : false, note: s?.note || '',
  })
  const [msg, setMsg] = useState(null)
  const save = async () => {
    const row = {
      organization_id: orgId, enabled: f.enabled, note: f.note || null, pm_schedule_ids: f.pm,
      frequency_months: f.once ? null : Math.max(1, Math.min(60, Number(f.frequency) || 12)),
    }
    let res
    if (custom) {
      Object.assign(row, { is_custom: true, title: f.title.trim(), citation: f.citation || null, summary: f.summary || null, category: 'custom' })
      res = req ? await supabase.from('ep_requirements').update(row).eq('id', req.custom.id)
        : await supabase.from('ep_requirements').insert({ ...row, req_key: `custom-${crypto.randomUUID()}` })
    } else {
      res = await supabase.from('ep_requirements').upsert({ ...row, req_key: req.key }, { onConflict: 'organization_id,req_key' })
    }
    if (res.error) setMsg(res.error.message); else onSaved()
  }
  const remove = async () => {
    const { error } = await supabase.from('ep_requirements').delete().eq('id', req.custom.id)
    if (error) setMsg(error.message); else onSaved()
  }
  const reset = async () => {
    const { error } = await supabase.from('ep_requirements').delete().eq('organization_id', orgId).eq('req_key', req.key)
    if (error) setMsg(error.message); else onSaved()
  }
  return (
    <Modal title={req ? (custom ? 'Edit our requirement' : 'Change for our community') : 'Add our own requirement'} onClose={onClose}>
      <div className="space-y-4">
        {custom ? (
          <>
            <div><label className={label}>Requirement</label><input className={input} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="e.g. Quarterly fire drill on each shift" /></div>
            <div><label className={label}>Citation (optional)</label><input className={input} value={f.citation} onChange={e => setF({ ...f, citation: e.target.value })} placeholder="e.g. 19 CSR 30-85.022 or company policy" /></div>
            <div><label className={label}>What it requires</label><textarea rows={3} className={input} value={f.summary} onChange={e => setF({ ...f, summary: e.target.value })} /></div>
          </>
        ) : (
          <div><p className="text-sm font-medium text-slate-700 dark:text-slate-200">{req.title}</p><p className="text-xs text-slate-400">{req.citation}</p></div>
        )}
        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
          <input type="checkbox" checked={f.enabled} onChange={e => setF({ ...f, enabled: e.target.checked })} />Applies to our community
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200"><input type="checkbox" checked={f.once} onChange={e => setF({ ...f, once: e.target.checked })} />Once (kept current)</label>
          {!f.once && <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">Due every <input type="number" min={1} max={60} className={`${field} w-20`} value={f.frequency} onChange={e => setF({ ...f, frequency: e.target.value })} /> months</label>}
        </div>
        {!custom && req.frequency && !f.once && Number(f.frequency) > req.frequency && <p className="text-xs text-amber-600">The federal rule requires at least every {req.frequency} months.</p>}
        {d?.pmLog?.length > 0 && req?.proof !== 'info' && (
          <div>
            <label className={label}>Tracked from Maintenance PMs (optional)</label>
            <p className="text-xs text-slate-500 mb-1">Completing a linked PM work order counts as done (e.g. generator tests, alarm tests, emergency lights).</p>
            <div className="max-h-40 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg p-2 space-y-1">
              {d.pmLog.map(p => (
                <label key={p.id} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <input type="checkbox" checked={f.pm.includes(p.id)} onChange={e => setF({ ...f, pm: e.target.checked ? [...f.pm, p.id] : f.pm.filter(x => x !== p.id) })} />
                  <span className="truncate">{p.title}</span>
                  <span className="text-xs text-slate-400 ml-auto whitespace-nowrap">{p.completions?.[0] ? `last ${fmtDay(p.completions[0])}` : 'never done'}{p.is_active ? '' : ' · paused'}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        <div><label className={label}>Our note</label><textarea rows={2} className={input} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} placeholder="How we meet this, where the binder is, who owns it" /></div>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <div className="flex justify-between gap-2">
          <div>
            {req?.custom && perms.settings && <button onClick={remove} className={`${btnGhost} text-red-600`}>Delete</button>}
            {req && !custom && s && <button onClick={reset} className={btnGhost} disabled={!perms.settings}>Back to the default</button>}
          </div>
          <div className="flex gap-2"><button onClick={onClose} className={btnGhost}>Cancel</button>
            <button onClick={save} disabled={custom && !f.title.trim()} className={btnPrimary}>Save</button></div>
        </div>
      </div>
    </Modal>
  )
}

// ── Hazards ───────────────────────────────────────────────────────────────────
const RiskChip = ({ h }) => {
  const r = hazardRisk(h)
  const cls = r >= 50 ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' : r >= 25 ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' : 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300'
  return <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${cls}`}>{r}%</span>
}
const FACTORS = [
  ['probability', 'Likelihood', ['N/A', 'Low', 'Moderate', 'High']],
  ['human_impact', 'Harm to people', ['None', 'Low', 'Moderate', 'High']],
  ['property_impact', 'Damage to buildings', ['None', 'Low', 'Moderate', 'High']],
  ['business_impact', 'Disruption to care', ['None', 'Low', 'Moderate', 'High']],
  ['preparedness', 'Our preparedness', ['N/A', 'Strong', 'Fair', 'Weak']],
  ['internal_response', 'Our response resources', ['N/A', 'Strong', 'Fair', 'Weak']],
  ['external_response', 'Outside help available', ['N/A', 'Strong', 'Fair', 'Weak']],
]

function Hazards({ d, perms, orgId, onChanged }) {
  const [rows, setRows] = useState(d.hazards)
  const [newName, setNewName] = useState('')
  const [newCat, setNewCat] = useState('natural')
  const [msg, setMsg] = useState(null)
  useEffect(() => setRows(d.hazards), [d.hazards])
  const update = async (h, patch) => {
    setRows(rs => rs.map(r => r.id === h.id ? { ...r, ...patch } : r))
    const { error } = await supabase.from('ep_hazards').update(patch).eq('id', h.id)
    if (error) setMsg(error.message)
  }
  // Stays busy until the reloaded list is in, so a double-click can't add the same hazards twice.
  const [adding, setAdding] = useState(false)
  const add = async (list) => {
    if (adding) return
    setAdding(true); setMsg(null)
    try {
      const { error } = await supabase.from('ep_hazards').insert(list.map(([name, category], i) => ({ organization_id: orgId, name, category, sort: rows.length + i })))
      if (error) setMsg(error.message); else { setNewName(''); await onChanged() }
    } finally { setAdding(false) }
  }
  const remove = async h => {
    const { error } = await supabase.from('ep_hazards').delete().eq('id', h.id)
    if (error) setMsg(error.message); else onChanged()
  }
  const missingSuggested = SUGGESTED_HAZARDS.filter(([n]) => !rows.some(r => r.name.toLowerCase() === n.toLowerCase()))
  const sorted = [...rows].sort((a, b) => hazardRisk(b) - hazardRisk(a))
  return (
    <div>
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 mb-4 text-sm text-slate-600 dark:text-slate-300">
        All-hazards risk assessment, 42 CFR 483.73(a)(1): rate each hazard for your community and the surrounding area. Risk = likelihood × severity
        (the Kaiser Permanente hazard vulnerability model). Missing residents must be included. Changes save as you pick.
      </div>
      {perms.edit && (
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <input value={newName} onChange={e => setNewName(e.target.value)} className={`${field} flex-1 min-w-[200px]`} placeholder="Add a hazard (e.g. Train derailment)" onKeyDown={e => e.key === 'Enter' && newName.trim() && add([[newName.trim(), newCat]])} />
          <select value={newCat} onChange={e => setNewCat(e.target.value)} className={field}>{Object.entries(HAZARD_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <button onClick={() => add([[newName.trim(), newCat]])} disabled={adding || !newName.trim()} className={btnPrimary}>Add</button>
          {!!missingSuggested.length && <button onClick={() => add(missingSuggested)} disabled={adding} className={btnGhost}>{adding ? 'Adding…' : `Add ${missingSuggested.length} common hazards`}</button>}
        </div>
      )}
      {msg && <p className="mb-3 text-sm text-red-600">{msg}</p>}
      {!rows.length ? <p className="text-sm text-slate-500">No hazards yet.</p> : (
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100 dark:border-slate-800">
              <th className="px-3 py-2">Hazard</th>{FACTORS.map(([k, l]) => <th key={k} className="px-2 py-2">{l}</th>)}<th className="px-3 py-2">Risk</th><th />
            </tr></thead>
            <tbody>{sorted.map(h => (
              <tr key={h.id} className="border-b border-slate-50 dark:border-slate-800 align-top">
                <td className="px-3 py-2">
                  <p className="font-medium text-slate-700 dark:text-slate-200">{h.name}</p>
                  <p className="text-xs text-slate-400">{HAZARD_CATEGORIES[h.category]}</p>
                  {perms.edit
                    ? <input defaultValue={h.notes || ''} onBlur={e => e.target.value !== (h.notes || '') && update(h, { notes: e.target.value || null })} className={`${field} mt-1 w-48 text-xs py-1`} placeholder="Notes" />
                    : h.notes && <p className="text-xs text-slate-500 mt-1">{h.notes}</p>}
                </td>
                {FACTORS.map(([k, , opts]) => (
                  <td key={k} className="px-2 py-2">
                    {perms.edit
                      ? <select value={h[k]} onChange={e => update(h, { [k]: Number(e.target.value) })} className={`${field} py-1 text-xs`}>{opts.map((o, i) => <option key={i} value={i}>{i} {o}</option>)}</select>
                      : <span className="text-slate-600 dark:text-slate-300">{opts[h[k]]}</span>}
                  </td>
                ))}
                <td className="px-3 py-2"><RiskChip h={h} /></td>
                <td className="px-2 py-2">{perms.del && <button onClick={() => remove(h)} className="text-slate-400 hover:text-red-600" title="Delete"><Trash2 size={14} /></button>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ── Plan ──────────────────────────────────────────────────────────────────────
function Plan({ d, perms, orgId, onChanged, orgName, stateCode }) {
  const [editing, setEditing] = useState(null)
  const stateSections = (STATE_PACKS[stateCode]?.sections || []).map(([key, title, cite, prompt]) => ({ key, part: 'state', title, citation: `${STATE_PACKS[stateCode].label} ${cite}`, prompt }))
  const entries = [
    ...PLAN_SECTIONS.map(t => ({ ...t, row: d.sections[t.key] })),
    ...stateSections.map(t => ({ ...t, row: d.sections[t.key] })),
    ...d.sectionRows.filter(s => !s.section_key).map(s => ({ key: s.id, part: 'custom', title: s.title, citation: s.citation, row: s })),
  ]
  const written = entries.filter(e => e.row?.body?.trim()).length
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <p className="text-sm text-slate-500">{written} of {entries.length} sections written</p>
        <div className="flex gap-2">
          <button onClick={() => printPlan(entries, d, orgName)} className={btnGhost}><Printer size={14} className="inline -mt-0.5 mr-1" />Print plan</button>
          {perms.edit && <button onClick={() => setEditing({ part: 'custom', title: '', citation: '' })} className={btnPrimary}><Plus size={14} className="inline -mt-0.5 mr-1" />Add a section</button>}
        </div>
      </div>
      {Object.entries(PARTS).map(([part, partLabel]) => {
        const list = entries.filter(e => e.part === part)
        if (!list.length) return null
        return (
          <div key={part} className="mb-6">
            <h2 className="font-semibold text-slate-700 dark:text-slate-200 mb-2">{partLabel}</h2>
            <div className="space-y-3">{list.map(e => (
              <div key={e.key} className={`${card} p-4`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-800 dark:text-slate-100">{e.title}</p>
                    <p className="text-xs text-slate-400">{e.citation}{e.row?.updated_at && e.row.body?.trim() ? ` · updated ${fmtDay(e.row.updated_at)}${e.row.updated_by_name ? ` by ${e.row.updated_by_name}` : ''}` : ''}</p>
                  </div>
                  {perms.edit && <button onClick={() => setEditing(e)} className="p-1.5 text-slate-400 hover:text-brand-600" title="Edit"><Pencil size={15} /></button>}
                </div>
                {e.row?.body?.trim()
                  ? <p className="mt-2 text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{e.row.body}</p>
                  : <p className="mt-2 text-sm text-slate-400 italic">{e.prompt || 'Not written yet.'}</p>}
              </div>
            ))}</div>
          </div>
        )
      })}
      {editing && <SectionModal entry={editing} orgId={orgId} perms={perms} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged() }} />}
    </div>
  )
}

function SectionModal({ entry, orgId, perms, onClose, onSaved }) {
  const isCustom = entry.part === 'custom'
  const [title, setTitle] = useState(entry.title || '')
  const [citation, setCitation] = useState(entry.citation || '')
  const [body, setBody] = useState(entry.row?.body || '')
  const [msg, setMsg] = useState(null)
  const save = async () => {
    let res
    if (entry.row) res = await supabase.from('ep_plan_sections').update({ body, ...(isCustom ? { title: title.trim(), citation: citation || null } : {}) }).eq('id', entry.row.id)
    else res = await supabase.from('ep_plan_sections').insert({
      organization_id: orgId, section_key: isCustom ? null : entry.key, part: entry.part,
      title: title.trim(), citation: citation || null, body,
    })
    if (res.error) setMsg(res.error.message); else onSaved()
  }
  const remove = async () => {
    const { error } = await supabase.from('ep_plan_sections').delete().eq('id', entry.row.id)
    if (error) setMsg(error.message); else onSaved()
  }
  return (
    <Modal title={entry.row || !isCustom ? entry.title || 'Edit section' : 'Add a section'} onClose={onClose} wide>
      <div className="space-y-4">
        {isCustom && (
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className={label}>Title</label><input className={input} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Memory care evacuation" /></div>
            <div><label className={label}>Citation (optional)</label><input className={input} value={citation} onChange={e => setCitation(e.target.value)} /></div>
          </div>
        )}
        {entry.prompt && <p className="text-sm text-slate-500 bg-slate-50 dark:bg-slate-800 rounded-lg p-3">{entry.prompt}</p>}
        <textarea rows={16} className={`${input} font-mono text-[13px]`} value={body} onChange={e => setBody(e.target.value)} />
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <div className="flex justify-between gap-2">
          <div>{isCustom && entry.row && perms.del && <button onClick={remove} className={`${btnGhost} text-red-600`}>Delete section</button>}</div>
          <div className="flex gap-2"><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={save} disabled={!title.trim()} className={btnPrimary}>Save</button></div>
        </div>
      </div>
    </Modal>
  )
}

function printPlan(entries, d, orgName) {
  const w = window.open('', '_blank')
  if (!w) return
  const rev = d.reviews[0]
  const parts = Object.entries(PARTS).map(([part, name]) => {
    const list = entries.filter(e => e.part === part)
    if (!list.length) return ''
    return `<h2>${esc(name)}</h2>` + list.map(e => `<h3>${esc(e.title)} <span>${esc(e.citation || '')}</span></h3>
      <div class="body">${e.row?.body?.trim() ? esc(e.row.body).replace(/\n/g, '<br>') : '<i>Not written yet.</i>'}</div>`).join('')
  }).join('')
  const haz = [...d.hazards].sort((a, b) => hazardRisk(b) - hazardRisk(a))
  const hazards = haz.length ? `<h2>Hazard vulnerability assessment</h2><table><tr><th>Hazard</th><th>Type</th><th>Risk</th><th>Notes</th></tr>
    ${haz.map(h => `<tr><td>${esc(h.name)}</td><td>${esc(HAZARD_CATEGORIES[h.category])}</td><td>${hazardRisk(h)}%</td><td>${esc(h.notes || '')}</td></tr>`).join('')}</table>` : ''
  const contacts = d.contacts.length ? `<h2>Emergency contacts</h2>${Object.entries(CONTACT_CATEGORIES).map(([k, c]) => {
    const list = d.contacts.filter(x => x.category === k)
    return list.length ? `<h3>${esc(c.label)}</h3><table>${list.map(x => `<tr><td>${esc(x.name)}${x.organization_name ? `, ${esc(x.organization_name)}` : ''}${x.role_title ? ` (${esc(x.role_title)})` : ''}</td><td>${esc(x.phone || '')}${x.alt_phone ? ` / ${esc(x.alt_phone)}` : ''}</td><td>${esc(x.email || '')}</td></tr>`).join('')}</table>` : ''
  }).join('')}` : ''
  w.document.write(`<!doctype html><html><head><title>Emergency Preparedness Plan - ${esc(orgName)}</title>
<style>body{font-family:Arial,sans-serif;color:#111;margin:32px;font-size:12.5px;line-height:1.45}h1{font-size:22px;margin:0}h2{font-size:16px;margin:26px 0 8px;border-bottom:2px solid #333;padding-bottom:3px}
h3{font-size:13.5px;margin:14px 0 4px}h3 span{font-weight:normal;color:#666;font-size:11px}.body{margin-left:2px}.sub{color:#555;margin:4px 0 0}table{width:100%;border-collapse:collapse;margin-top:4px}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eee}
@media print{body{margin:0}h2{page-break-after:avoid}h3{page-break-after:avoid}}</style></head><body>
<h1>${esc(orgName)}: Emergency Preparedness Plan</h1>
<p class="sub">42 CFR 483.73 · printed ${esc(fmtDay(todayIso()))}${rev ? ` · last reviewed ${esc(fmtDay(rev.reviewed_on))} by ${esc(rev.signed_name)}` : ' · not yet reviewed'}</p>
${hazards}${parts}${contacts}
<script>window.onload=()=>window.print()</script></body></html>`)
  w.document.close()
}

// ── Contacts ──────────────────────────────────────────────────────────────────
function Contacts({ d, perms, orgId, onChanged }) {
  const [editing, setEditing] = useState(null)
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <p className="text-sm text-slate-500">Communication plan contacts, 42 CFR 483.73(c)(1)-(2). Staff phone numbers also live in Staff Directory.</p>
        {perms.edit && <button onClick={() => setEditing({ category: 'agencies' })} className={btnPrimary}><Plus size={14} className="inline -mt-0.5 mr-1" />Add contact</button>}
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        {Object.entries(CONTACT_CATEGORIES).map(([k, c]) => {
          const list = d.contacts.filter(x => x.category === k)
          return (
            <div key={k} className={`${card} p-4`}>
              <div className="flex items-center justify-between gap-2 mb-2">
                <p className="font-semibold text-sm text-slate-700 dark:text-slate-200">{c.label} <span className="font-normal text-xs text-slate-400">{c.cite}</span></p>
                {perms.edit && <button onClick={() => setEditing({ category: k })} className="text-slate-400 hover:text-brand-600" title="Add"><Plus size={16} /></button>}
              </div>
              {!list.length ? <p className="text-sm text-slate-400">None yet</p> : (
                <ul className="space-y-2">{list.map(x => (
                  <li key={x.id} className="flex justify-between gap-2 text-sm">
                    <div className="min-w-0">
                      <p className="text-slate-700 dark:text-slate-200">{x.name}{x.organization_name ? <span className="text-slate-500">, {x.organization_name}</span> : ''}{x.role_title ? <span className="text-slate-400"> ({x.role_title})</span> : ''}</p>
                      <p className="text-xs text-slate-500">{[x.phone, x.alt_phone && `alt ${x.alt_phone}`, x.email].filter(Boolean).join(' · ')}</p>
                      {x.notes && <p className="text-xs text-slate-400">{x.notes}</p>}
                    </div>
                    {perms.edit && <button onClick={() => setEditing(x)} className="text-slate-400 hover:text-brand-600 self-start" title="Edit"><Pencil size={14} /></button>}
                  </li>
                ))}</ul>
              )}
            </div>
          )
        })}
      </div>
      {editing && <ContactModal c={editing} orgId={orgId} perms={perms} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged() }} />}
    </div>
  )
}

function ContactModal({ c, orgId, perms, onClose, onSaved }) {
  const keys = ['category', 'name', 'organization_name', 'role_title', 'phone', 'alt_phone', 'email', 'notes']
  const [f, setF] = useState(Object.fromEntries(keys.map(k => [k, c[k] || ''])))
  const [msg, setMsg] = useState(null)
  const set = k => e => setF({ ...f, [k]: e.target.value })
  const save = async () => {
    const row = Object.fromEntries(keys.map(k => [k, k === 'category' || k === 'name' ? f[k].trim() : (f[k].trim() || null)]))
    const res = c.id ? await supabase.from('ep_contacts').update(row).eq('id', c.id) : await supabase.from('ep_contacts').insert({ ...row, organization_id: orgId })
    if (res.error) setMsg(res.error.message); else onSaved()
  }
  const remove = async () => {
    const { error } = await supabase.from('ep_contacts').delete().eq('id', c.id)
    if (error) setMsg(error.message); else onSaved()
  }
  return (
    <Modal title={c.id ? 'Edit contact' : 'Add contact'} onClose={onClose}>
      <div className="space-y-3">
        <div><label className={label}>List</label><select className={input} value={f.category} onChange={set('category')}>{Object.entries(CONTACT_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div><label className={label}>Name</label><input className={input} value={f.name} onChange={set('name')} placeholder="Person or office" /></div>
          <div><label className={label}>Organization</label><input className={input} value={f.organization_name} onChange={set('organization_name')} /></div>
          <div><label className={label}>Role</label><input className={input} value={f.role_title} onChange={set('role_title')} /></div>
          <div><label className={label}>Email</label><input className={input} value={f.email} onChange={set('email')} /></div>
          <div><label className={label}>Phone</label><input className={input} value={f.phone} onChange={set('phone')} /></div>
          <div><label className={label}>Alternate phone</label><input className={input} value={f.alt_phone} onChange={set('alt_phone')} /></div>
        </div>
        <div><label className={label}>Notes</label><input className={input} value={f.notes} onChange={set('notes')} placeholder="24-hour line, account number, what they provide" /></div>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <div className="flex justify-between gap-2">
          <div>{c.id && perms.del && <button onClick={remove} className={`${btnGhost} text-red-600`}>Delete</button>}</div>
          <div className="flex gap-2"><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={save} disabled={!f.name.trim()} className={btnPrimary}>Save</button></div>
        </div>
      </div>
    </Modal>
  )
}

// ── Exercises and fire drills ─────────────────────────────────────────────────
function Exercises({ d, perms, orgId, onChanged, profile, stateCode }) {
  const [editing, setEditing] = useState(null)
  const [view, setView] = useState('all')
  const [shiftEdit, setShiftEdit] = useState(false)
  const yearAgo = addMonths(todayIso(), -12)
  const yr = d.exercises.filter(e => e.held_on >= yearAgo)
  const fires = d.fireDrills.filter(e => e.held_on >= yearAgo)
  const hasMain = yr.some(e => ['full_scale', 'functional', 'actual_event'].includes(e.kind))
  const fq = fireQuarter(d, todayIso())
  const hasState = !!STATE_PACKS[stateCode]
  const list = d.allExercises.filter(e => view === 'all' || (view === 'fire' ? e.kind === 'fire_drill' : e.kind !== 'fire_drill'))
  return (
    <div>
      <div className="grid md:grid-cols-2 gap-4 mb-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-600 dark:text-slate-300">
          <p className="font-semibold text-slate-700 dark:text-slate-200 mb-1">Emergency exercises, 42 CFR 483.73(d)(2)</p>
          Two a year, including unannounced staff drills; one full-scale community exercise (or a facility functional exercise when none is available; a real emergency counts). Every drill and real event needs an after-action review. Fire drills are tracked separately.
          <p className="mt-2 font-medium">Last 12 months: {yr.length} · {hasMain ? 'full-scale/functional done' : 'full-scale/functional still needed'} · {yr.some(e => e.unannounced) ? 'unannounced done' : 'unannounced still needed'}</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-600 dark:text-slate-300">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold text-slate-700 dark:text-slate-200 mb-1">Fire drills{hasState ? ` (${STATE_PACKS[stateCode].label})` : ''}</p>
            {perms.settings && <button onClick={() => setShiftEdit(true)} className="text-xs text-brand-600 hover:underline">Shifts</button>}
          </div>
          {hasState ? 'One per shift every quarter, 12 a year, 4 unannounced, one with resident evacuation each year.' : 'Log fire drills here; add your state\'s schedule on the Requirements tab.'}
          <p className="mt-2 font-medium">This quarter: {fq.shifts.map(s => <span key={s} className={`mr-2 ${fq.curDone.includes(s) ? 'text-green-600' : 'text-amber-600'}`}>{s} {fq.curDone.includes(s) ? '✓' : '–'}</span>)}</p>
          <p className="font-medium">Last 12 months: {fires.length} drills · {fires.filter(e => e.unannounced).length} unannounced · {d.fireDrills.some(e => e.resident_evacuation && e.held_on >= yearAgo) ? 'resident evacuation done' : 'resident evacuation still needed'}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <select value={view} onChange={e => setView(e.target.value)} className={field}>
          <option value="all">All drills and events</option><option value="fire">Fire drills</option><option value="ex">Exercises and real events</option>
        </select>
        {perms.create && <div className="flex gap-2">
          <button onClick={() => setEditing({ kind: 'fire_drill', title: 'Fire drill' })} className={btnGhost}><Plus size={14} className="inline -mt-0.5 mr-1" />Log a fire drill</button>
          <button onClick={() => setEditing({})} className={btnPrimary}><Plus size={14} className="inline -mt-0.5 mr-1" />Log an exercise or event</button>
        </div>}
      </div>
      {!list.length ? <p className="text-sm text-slate-500">Nothing logged yet.</p> : (
        <div className="space-y-3">{list.map(e => {
          const fire = e.kind === 'fire_drill'
          const done = fire ? (e.held_at && e.duration_minutes != null && (e.participant_names?.trim() || e.participants)) : (e.to_improve?.trim() || e.actions?.trim())
          const canEdit = perms.edit || (perms.create && e.entered_by === profile?.id)
          return (
            <div key={e.id} className={`${card} p-4`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-slate-800 dark:text-slate-100">{e.title}</p>
                  <p className="text-xs text-slate-500">{fmtDay(e.held_on)}{e.held_at ? ` ${fmtTime(e.held_at)}` : ''} · {EXERCISE_KINDS[e.kind]}{e.shift ? ` · ${e.shift}` : ''}{e.unannounced ? ' · unannounced' : ''}{e.resident_evacuation ? ' · residents evacuated' : ''}{e.community_based ? (fire ? ' · fire department took part' : ' · with the community') : ''}{e.duration_minutes != null ? ` · ${e.duration_minutes} min` : ''}{e.participants ? ` · ${e.participants} took part` : ''}</p>
                  {e.hazard_id && <p className="text-xs text-slate-400">Hazard: {d.hazards.find(h => h.id === e.hazard_id)?.name}</p>}
                </div>
                <div className="flex items-center gap-2">
                  {done ? <Badge state="met" /> : <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded-full border ${STATE.action.cls}`}>{fire ? 'Record incomplete' : 'Needs review'}</span>}
                  <button onClick={() => printExercise(e, d)} className="p-1.5 text-slate-400 hover:text-brand-600" title="Print report"><Printer size={15} /></button>
                  {canEdit && <button onClick={() => setEditing(e)} className="p-1.5 text-slate-400 hover:text-brand-600" title="Edit"><Pencil size={15} /></button>}
                </div>
              </div>
              {!fire && (e.to_improve?.trim() || e.actions?.trim()) && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 line-clamp-2"><b>To improve:</b> {e.to_improve || '-'} <b className="ml-2">Actions:</b> {e.actions || '-'}</p>}
              {fire && e.scenario && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 line-clamp-2">{e.scenario}</p>}
            </div>
          )
        })}</div>
      )}
      {editing && <ExerciseModal e={editing} d={d} orgId={orgId} perms={perms} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged() }} />}
      {shiftEdit && <ShiftsModal d={d} orgId={orgId} onClose={() => setShiftEdit(false)} onSaved={() => { setShiftEdit(false); onChanged() }} />}
    </div>
  )
}

const fmtTime = t => { if (!t) return ''; const [hh, mm] = t.split(':').map(Number); return new Date(2000, 0, 1, hh, mm).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) }

function ShiftsModal({ d, orgId, onClose, onSaved }) {
  const [text, setText] = useState(d.settings_ep.shifts.join('\n'))
  const [msg, setMsg] = useState(null)
  const save = async () => {
    const shifts = [...new Set(text.split('\n').map(s => s.trim()).filter(Boolean))]
    if (!shifts.length) { setMsg('Add at least one shift.'); return }
    const { error } = await supabase.from('ep_settings').upsert({ organization_id: orgId, shifts, updated_at: new Date().toISOString() }, { onConflict: 'organization_id' })
    if (error) setMsg(error.message); else onSaved()
  }
  return (
    <Modal title="Shifts for fire drills" onClose={onClose}>
      <p className="text-sm text-slate-500 mb-3">One per line. Each shift needs a fire drill every quarter.</p>
      <textarea rows={5} className={input} value={text} onChange={e => setText(e.target.value)} />
      {msg && <p className="text-sm text-red-600 mt-2">{msg}</p>}
      <div className="flex justify-end gap-2 mt-4"><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={save} className={btnPrimary}>Save</button></div>
    </Modal>
  )
}

function ExerciseModal({ e, d, orgId, perms, onClose, onSaved }) {
  const [f, setF] = useState({
    kind: e.kind || 'mock_drill', title: e.title || '', hazard_id: e.hazard_id || '', held_on: e.held_on || todayIso(),
    held_at: e.held_at?.slice(0, 5) || '', duration_minutes: e.duration_minutes ?? '', participant_names: e.participant_names || '',
    resident_evacuation: !!e.resident_evacuation,
    community_based: !!e.community_based, unannounced: !!e.unannounced, shift: e.shift || '', participants: e.participants ?? '',
    scenario: e.scenario || '', went_well: e.went_well || '', to_improve: e.to_improve || '', actions: e.actions || '', plan_updated: !!e.plan_updated,
  })
  const [msg, setMsg] = useState(null)
  const fire = f.kind === 'fire_drill'
  const set = k => ev => setF({ ...f, [k]: ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value })
  const save = async () => {
    const row = { ...f, hazard_id: f.hazard_id || null, participants: f.participants === '' ? null : Number(f.participants), shift: f.shift || null,
      held_at: f.held_at || null, duration_minutes: f.duration_minutes === '' ? null : Number(f.duration_minutes), participant_names: f.participant_names.trim() || null,
      scenario: f.scenario || null, went_well: f.went_well || null, to_improve: f.to_improve || null, actions: f.actions || null, title: f.title.trim() }
    const res = e.id ? await supabase.from('ep_exercises').update(row).eq('id', e.id) : await supabase.from('ep_exercises').insert({ ...row, organization_id: orgId })
    if (res.error) setMsg(res.error.message); else onSaved()
  }
  const remove = async () => {
    const { error } = await supabase.from('ep_exercises').delete().eq('id', e.id)
    if (error) setMsg(error.message); else onSaved()
  }
  const shifts = d.settings_ep.shifts
  return (
    <Modal title={e.id ? EXERCISE_KINDS[f.kind] : fire ? 'Log a fire drill' : 'Log an exercise or event'} onClose={onClose} wide>
      <div className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-3">
          <div><label className={label}>Type</label><select className={input} value={f.kind} onChange={set('kind')}>{Object.entries(EXERCISE_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={label}>Date</label><input type="date" className={input} max={todayIso()} value={f.held_on} onChange={set('held_on')} /></div>
            <div><label className={label}>Time</label><input type="time" className={input} value={f.held_at} onChange={set('held_at')} /></div>
          </div>
          <div className="sm:col-span-2"><label className={label}>Title</label><input className={input} value={f.title} onChange={set('title')} placeholder={fire ? 'e.g. Fire drill, Manor 2nd floor' : 'e.g. Night-shift tornado drill, Manor'} /></div>
          <div><label className={label}>Shift</label>
            <select className={input} value={f.shift} onChange={set('shift')}>
              <option value="">-</option>{shifts.map(s => <option key={s} value={s}>{s}</option>)}
              {f.shift && !shifts.includes(f.shift) && <option value={f.shift}>{f.shift}</option>}
            </select>
          </div>
          {fire
            ? <div><label className={label}>Minutes to complete</label><input type="number" min={0} className={input} value={f.duration_minutes} onChange={set('duration_minutes')} /></div>
            : <div><label className={label}>Hazard</label><select className={input} value={f.hazard_id} onChange={set('hazard_id')}><option value="">-</option>{d.hazards.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}</select></div>}
          <div><label className={label}>Number who took part</label><input type="number" min={0} className={input} value={f.participants} onChange={set('participants')} /></div>
          {!fire && <div><label className={label}>Minutes (optional)</label><input type="number" min={0} className={input} value={f.duration_minutes} onChange={set('duration_minutes')} /></div>}
        </div>
        <div><label className={label}>Staff who took part</label><textarea rows={2} className={input} value={f.participant_names} onChange={set('participant_names')} placeholder="Names, or the attendance sheet reference" /></div>
        <div className="flex flex-wrap gap-5 text-sm text-slate-700 dark:text-slate-200">
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.unannounced} onChange={set('unannounced')} />Unannounced</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.resident_evacuation} onChange={set('resident_evacuation')} />Residents evacuated (or simulated evacuation)</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.community_based} onChange={set('community_based')} />{fire ? 'Fire department / emergency service took part' : 'With community partners'}</label>
        </div>
        <div><label className={label}>{fire ? 'Narrative: what happened and any problems' : 'Scenario / what happened'}</label><textarea rows={3} className={input} value={f.scenario} onChange={set('scenario')} /></div>
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 pt-1">{fire ? 'Follow-up' : 'After-action review'}</p>
        <div><label className={label}>What went well</label><textarea rows={2} className={input} value={f.went_well} onChange={set('went_well')} /></div>
        <div><label className={label}>What to improve{fire ? ' (training needs)' : ''}</label><textarea rows={2} className={input} value={f.to_improve} onChange={set('to_improve')} /></div>
        <div><label className={label}>Actions, who and by when</label><textarea rows={2} className={input} value={f.actions} onChange={set('actions')} /></div>
        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200"><input type="checkbox" checked={f.plan_updated} onChange={set('plan_updated')} />The plan was updated because of this</label>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <div className="flex justify-between gap-2">
          <div>{e.id && perms.del && <button onClick={remove} className={`${btnGhost} text-red-600`}>Delete</button>}</div>
          <div className="flex gap-2"><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={save} disabled={!f.title.trim() || !f.held_on} className={btnPrimary}>Save</button></div>
        </div>
      </div>
    </Modal>
  )
}

function printExercise(e, d) {
  const w = window.open('', '_blank')
  if (!w) return
  const fire = e.kind === 'fire_drill'
  const row = (k, v) => `<tr><th>${esc(k)}</th><td>${v ? esc(v).replace(/\n/g, '<br>') : ''}</td></tr>`
  w.document.write(`<!doctype html><html><head><title>${esc(e.title)}</title><style>body{font-family:Arial,sans-serif;margin:32px;font-size:13px}h1{font-size:19px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:6px;text-align:left;vertical-align:top}th{width:200px;background:#f2f2f2}</style></head><body>
<h1>${fire ? 'Fire drill record' : 'Drill / exercise report'}: ${esc(e.title)}</h1><table>
${row('Date', fmtDay(e.held_on))}${row('Time', fmtTime(e.held_at))}${row('Type', EXERCISE_KINDS[e.kind])}${fire ? '' : row('Hazard', d.hazards.find(h => h.id === e.hazard_id)?.name)}${row('Shift', e.shift)}${row('Unannounced', e.unannounced ? 'Yes' : 'No')}${row('Residents evacuated', e.resident_evacuation ? 'Yes' : 'No')}${row(fire ? 'Fire department took part' : 'With community partners', e.community_based ? 'Yes' : 'No')}
${row('Minutes to complete', e.duration_minutes != null ? String(e.duration_minutes) : '')}${row('Number who took part', e.participants != null ? String(e.participants) : '')}${row('Staff who took part', e.participant_names)}
${row(fire ? 'Narrative / problems' : 'Scenario', e.scenario)}${row('What went well', e.went_well)}${row('What to improve', e.to_improve)}${row('Actions', e.actions)}${row('Plan updated', e.plan_updated ? 'Yes' : 'No')}${row('Logged by', e.entered_by_name)}</table>
<p style="margin-top:40px">Reviewed by: ______________________________ Date: ____________</p>
<script>window.onload=()=>window.print()</script></body></html>`)
  w.document.close()
}

// ── Training ──────────────────────────────────────────────────────────────────
function Training({ d, rows, hasEducation }) {
  const train = rows.filter(r => r.category === 'training')
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-600 dark:text-slate-300">
        Training is kept in Education. Any in-service with the topic <b>{EP_TOPIC}</b> counts here, with its attendance. Initial training and showing staff know the procedures are marked done on the Requirements tab.
      </div>
      <div className={`${card} divide-y divide-slate-100 dark:divide-slate-800`}>
        {train.map(r => (
          <div key={r.key} className="px-5 py-3 flex items-start justify-between gap-3">
            <div><p className="text-sm font-medium text-slate-700 dark:text-slate-200">{r.title}</p><p className="text-xs text-slate-400">{r.citation}{r.last ? ` · last ${fmtDay(r.last)}` : ''}{r.due ? ` · due ${fmtDay(r.due)}` : ''}</p></div>
            <Badge state={r.state} />
          </div>
        ))}
      </div>
      {!hasEducation ? <p className="text-sm text-slate-500">Education isn't turned on for this community.</p> : (
        <div className={`${card} p-5`}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-slate-800 dark:text-slate-100">Emergency preparedness in-services</h2>
            <Link to="/app/education" className="text-sm text-brand-600 hover:underline">Open Education</Link>
          </div>
          {!d.sessions.length ? <p className="text-sm text-slate-500">None yet. In Education, add a session with the topic "{EP_TOPIC}".</p> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">{d.sessions.map(s => (
              <li key={s.id} className="py-2 flex justify-between gap-3"><span className="text-slate-700 dark:text-slate-200">{s.title}</span><span className="text-slate-500 whitespace-nowrap">{fmtDay(s.session_date)}{s.hours ? ` · ${s.hours} h` : ''}</span></li>
            ))}</ul>
          )}
        </div>
      )}
    </div>
  )
}
