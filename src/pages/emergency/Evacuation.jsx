// Evacuation / shelter-in-place tracking (20261210_emergency_prep_step2.sql), 42 CFR
// 483.73(b)(2): track on-duty staff and residents during and after an emergency and
// where anyone relocated was taken; (c)(7) occupancy reporting via the printed census.
// Starting an event (ep_start_event) loads active residents and the staff on duty; every
// staff member with Emergency Prep view can update people. Locations only, no health
// information.
import { useState, useEffect, useCallback, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import { PERSON_STATUS, RESIDENT_STATUSES, STAFF_STATUSES, EVENT_KINDS } from '../../lib/emergencyPrepRefs'
import { Plus, X, Printer, Search, ExternalLink } from 'lucide-react'

const field = 'px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100'
const input = `w-full ${field}`
const label = 'block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5'
const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800'
const btn = 'px-4 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50'
const btnPrimary = `${btn} bg-brand-600 text-white hover:bg-brand-700`
const btnGhost = `${btn} border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800`
const btnDanger = `${btn} bg-red-600 text-white hover:bg-red-700`
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const fmtWhen = d => d ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''
const TONE = {
  red: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900',
  amber: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900',
  green: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-950/50 dark:text-green-300 dark:border-green-900',
  slate: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
}
const CARE_LEVELS = [['independent', 'Independent living'], ['assisted', 'Assisted living'], ['memory_care', 'Memory care'], ['skilled_nursing', 'Skilled nursing'], ['rehab', 'Rehab']]
// PointClickCare's emergency preparedness and response product page (Care Response IQ).
const CARE_RESPONSE_IQ_URL = 'https://pointclickcare.com/products/emergency-preparedness-and-response/'

function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 overflow-y-auto" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={`${card} w-full max-w-xl my-8 shadow-xl`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-display text-lg font-semibold text-slate-800 dark:text-slate-100">{title}</h2>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600" aria-label="Close"><X size={20} /></button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  )
}

export default function Evacuation({ d, perms, orgId, onChanged, orgName }) {
  const active = d.events.filter(e => e.status === 'active')
  const [selected, setSelected] = useState(active[0]?.id || null)
  const [starting, setStarting] = useState(false)
  const event = d.events.find(e => e.id === selected)
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-600 dark:text-slate-300">
        Tracks every resident and on-duty staff member during an evacuation or shelter in place, and where anyone relocated was taken (42 CFR 483.73(b)(2)). Anyone on staff can update the roster from a phone. The printed census covers reporting occupancy and needs to the incident command (c)(7).
      </div>
      <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50 dark:bg-indigo-950/40 p-4 text-sm text-indigo-900 dark:text-indigo-200">
        <b>PointClickCare Care Response IQ:</b> if your county, state or health care coalition uses PointClickCare's Care Response IQ for emergency census and patient location during a regional event, report through it as they ask; ElderLoop's roster is your community's own record.{' '}
        <a href={CARE_RESPONSE_IQ_URL} target="_blank" rel="noreferrer" className="underline inline-flex items-center gap-1">About Care Response IQ <ExternalLink size={12} /></a>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {d.events.length > 0 && (
          <select value={selected || ''} onChange={e => setSelected(e.target.value || null)} className={field}>
            <option value="">Choose an event</option>
            {d.events.map(e => <option key={e.id} value={e.id}>{e.status === 'active' ? '● ' : ''}{e.title} ({fmtWhen(e.started_at)})</option>)}
          </select>
        )}
        {perms.create && <button onClick={() => setStarting(true)} className={btnDanger}><Plus size={14} className="inline -mt-0.5 mr-1" />Start an evacuation or shelter in place</button>}
      </div>
      {!d.events.length && <p className="text-sm text-slate-500">No events yet. Starting one loads every active resident and the staff on duty, so you can account for each person. Use "Drill" to practise.</p>}
      {event && <Board key={event.id} event={event} d={d} perms={perms} orgId={orgId} onChanged={onChanged} orgName={orgName} />}
      {starting && <StartModal d={d} onClose={() => setStarting(false)} onStarted={async id => { await onChanged(); setSelected(id); setStarting(false) }} />}
    </div>
  )
}

function StartModal({ d, onClose, onStarted }) {
  const [f, setF] = useState({ kind: 'evacuation', title: '', hazard: '', levels: [], staff: true })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const start = async () => {
    setBusy(true); setMsg(null)
    const { data, error } = await supabase.rpc('ep_start_event', {
      p_kind: f.kind, p_title: f.title.trim() || EVENT_KINDS[f.kind], p_hazard: f.hazard || null, p_care_levels: f.levels, p_staff: f.staff,
    })
    if (error) { setBusy(false); setMsg(error.message) } else await onStarted(data)
  }
  return (
    <Modal title="Start an event" onClose={onClose}>
      <div className="space-y-4">
        <div><label className={label}>Type</label><select className={input} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}>{Object.entries(EVENT_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className={label}>Title</label><input className={input} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="e.g. Manor evacuation, gas leak" /></div>
        <div><label className={label}>Hazard</label><select className={input} value={f.hazard} onChange={e => setF({ ...f, hazard: e.target.value })}><option value="">-</option>{d.hazards.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}</select></div>
        <div><label className={label}>Residents to load (none ticked = everyone)</label>
          <div className="grid grid-cols-2 gap-1">{CARE_LEVELS.map(([k, v]) => (
            <label key={k} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200"><input type="checkbox" checked={f.levels.includes(k)} onChange={e => setF({ ...f, levels: e.target.checked ? [...f.levels, k] : f.levels.filter(x => x !== k) })} />{v}</label>
          ))}</div>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200"><input type="checkbox" checked={f.staff} onChange={e => setF({ ...f, staff: e.target.checked })} />Load staff on duty (clocked in or scheduled today)</label>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <div className="flex justify-end gap-2"><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={start} disabled={busy} className={f.kind === 'drill' ? btnPrimary : btnDanger}>{busy ? 'Starting…' : 'Start'}</button></div>
      </div>
    </Modal>
  )
}

function Board({ event, d, perms, orgId, onChanged, orgName }) {
  const [people, setPeople] = useState([])
  const [kind, setKind] = useState('resident')
  const [filter, setFilter] = useState('open')
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [msg, setMsg] = useState(null)
  const [ending, setEnding] = useState(false)
  const live = event.status === 'active'
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('ep_event_people').select('*').eq('event_id', event.id).order('name')
    if (error) setMsg(error.message); else setPeople(data)
  }, [event.id])
  useEffect(() => {
    load()
    if (!live) return
    const t = setInterval(load, 15000)
    return () => clearInterval(t)
  }, [load, live])
  const save = async (p, patch) => {
    setPeople(ps => ps.map(x => x.id === p.id ? { ...x, ...patch } : x))
    const { error } = await supabase.from('ep_event_people').update(patch).eq('id', p.id)
    if (error) { setMsg(error.message); load() }
  }
  const counts = useMemo(() => {
    const c = {}
    for (const p of people) { c[p.person_kind] ??= {}; c[p.person_kind][p.status] = (c[p.person_kind][p.status] || 0) + 1 }
    return c
  }, [people])
  const open = s => s === 'unaccounted' || s === 'missing'
  const shown = people.filter(p => (kind === 'all' || p.person_kind === kind || (kind === 'staff' && p.person_kind === 'visitor'))
    && (filter === 'all' || (filter === 'open' ? open(p.status) : p.status === filter))
    && (!q || `${p.name} ${p.home_location || ''} ${p.location || ''} ${p.group_label || ''}`.toLowerCase().includes(q.toLowerCase())))
  const unacc = people.filter(p => open(p.status)).length
  const close = async () => {
    setMsg(null); setEnding(true)
    const summary = summaryText(people)
    const { data: ex, error: e1 } = await supabase.from('ep_exercises').insert({
      organization_id: orgId, kind: event.kind === 'drill' ? 'mock_drill' : 'actual_event', title: event.title,
      hazard_id: event.hazard_id, held_on: event.started_at.slice(0, 10), scenario: `${EVENT_KINDS[event.kind]} started ${fmtWhen(event.started_at)}. ${summary}`,
      participants: people.filter(p => p.person_kind === 'staff').length || null,
    }).select('id').single()
    if (e1) { setMsg(e1.message); setEnding(false); return }
    const { error } = await supabase.from('ep_events').update({ status: 'closed', exercise_id: ex.id }).eq('id', event.id)
    if (error) setMsg(error.message); else await onChanged()
    setEnding(false)
  }
  const total = k => Object.values(counts[k] || {}).reduce((a, b) => a + b, 0)
  return (
    <div className={`${card} p-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <p className="font-semibold text-slate-800 dark:text-slate-100">{event.title} <span className={`ml-2 text-xs px-2 py-0.5 rounded-full border ${live ? TONE.red : TONE.slate}`}>{live ? 'In progress' : 'Closed'}</span></p>
          <p className="text-xs text-slate-500">{EVENT_KINDS[event.kind]} · started {fmtWhen(event.started_at)} by {event.created_by_name}{event.ended_at ? ` · ended ${fmtWhen(event.ended_at)}` : ''}{live ? ' · refreshes every 15 seconds' : ''}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => printRoster(event, people, orgName)} className={btnGhost}><Printer size={14} className="inline -mt-0.5 mr-1" />Print roster and census</button>
          {live && perms.create && <button onClick={() => setAdding(true)} className={btnGhost}><Plus size={14} className="inline -mt-0.5 mr-1" />Add person</button>}
          {live && perms.create && <button onClick={close} disabled={ending} className={btnPrimary} title="Ends the event and logs it on the Drills tab for the after-action review">{ending ? 'Ending…' : 'End event'}</button>}
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        <Tile n={unacc} text="Not accounted for or missing" cls={unacc ? 'text-red-600' : 'text-green-600'} />
        <Tile n={`${total('resident') - Object.entries(counts.resident || {}).filter(([s]) => open(s)).reduce((a, [, n]) => a + n, 0)} / ${total('resident')}`} text="Residents accounted for" />
        <Tile n={`${total('staff') - Object.entries(counts.staff || {}).filter(([s]) => open(s)).reduce((a, [, n]) => a + n, 0)} / ${total('staff')}`} text="Staff accounted for" />
        <Tile n={(counts.resident?.evacuated || 0) + (counts.resident?.hospital || 0) + (counts.resident?.with_family || 0)} text="Residents off site" />
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <select value={kind} onChange={e => setKind(e.target.value)} className={field}><option value="resident">Residents</option><option value="staff">Staff and visitors</option><option value="all">Everyone</option></select>
        <select value={filter} onChange={e => setFilter(e.target.value)} className={field}>
          <option value="open">Not accounted for / missing</option><option value="all">All statuses</option>
          {Object.entries(PERSON_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <div className="relative flex-1 min-w-[180px]"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={q} onChange={e => setQ(e.target.value)} className={`${input} pl-8`} placeholder="Search name, room, location" /></div>
      </div>
      {msg && <p className="text-sm text-red-600 mb-2">{msg}</p>}
      {!shown.length ? <p className="text-sm text-slate-500 py-4">{filter === 'open' ? 'Everyone in this list is accounted for.' : 'Nobody matches.'}</p> : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">{shown.map(p => <PersonRow key={p.id} p={p} live={live} onSave={save} />)}</ul>
      )}
      {adding && <AddPersonModal event={event} orgId={orgId} onClose={() => setAdding(false)} onAdded={() => { setAdding(false); load() }} />}
    </div>
  )
}

const Tile = ({ n, text, cls = 'text-slate-800 dark:text-slate-100' }) => (
  <div className="rounded-xl border border-slate-100 dark:border-slate-800 p-3"><p className={`text-xl font-semibold ${cls}`}>{n}</p><p className="text-xs text-slate-500">{text}</p></div>
)

function PersonRow({ p, live, onSave }) {
  const st = PERSON_STATUS[p.status]
  const statuses = p.person_kind === 'resident' ? RESIDENT_STATUSES : STAFF_STATUSES
  const offsite = ['evacuated', 'hospital', 'with_family'].includes(p.status)
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-[180px] flex-1">
          <p className="font-medium text-slate-800 dark:text-slate-100">{p.name}</p>
          <p className="text-xs text-slate-500">{[p.person_kind === 'resident' ? null : p.person_kind === 'staff' ? 'Staff' : 'Visitor', p.group_label, p.home_location].filter(Boolean).join(' · ')}</p>
        </div>
        {live ? (
          <select value={p.status} onChange={e => onSave(p, { status: e.target.value })} className={`${field} py-1.5 font-semibold border ${TONE[st?.tone]}`}>
            {statuses.map(s => <option key={s} value={s}>{PERSON_STATUS[s].label}</option>)}
          </select>
        ) : <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${TONE[st?.tone]}`}>{st?.label}</span>}
      </div>
      {(p.status !== 'unaccounted' || p.location || p.notes) && (
        <div className="mt-2 grid sm:grid-cols-3 gap-2">
          <Inline live={live} value={p.location} placeholder={offsite ? 'Where (address / room)' : 'Where now (area, room)'} onSave={v => onSave(p, { location: v })} />
          {p.person_kind === 'resident' && offsite && <Inline live={live} value={p.receiving_facility} placeholder="Receiving facility / hospital" onSave={v => onSave(p, { receiving_facility: v })} />}
          {p.person_kind === 'resident' && offsite && <Inline live={live} value={p.transport} placeholder="Transported by" onSave={v => onSave(p, { transport: v })} />}
          <Inline live={live} value={p.notes} placeholder="Notes (no health details)" onSave={v => onSave(p, { notes: v })} />
        </div>
      )}
      {p.person_kind === 'resident' && p.status !== 'unaccounted' && (
        <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
          {[['meds_sent', 'Medications sent'], ['records_sent', 'Records sent'], ['family_notified', 'Family notified']].map(([k, l]) => (
            <label key={k} className="flex items-center gap-1.5"><input type="checkbox" disabled={!live} checked={p[k]} onChange={e => onSave(p, { [k]: e.target.checked })} />{l}</label>
          ))}
          {p.updated_by_name && <span className="text-slate-400 ml-auto">{p.updated_by_name}, {fmtWhen(p.updated_at)}</span>}
        </div>
      )}
    </li>
  )
}

function Inline({ live, value, placeholder, onSave }) {
  if (!live) return value ? <p className="text-sm text-slate-600 dark:text-slate-300">{value}</p> : null
  return <input defaultValue={value || ''} placeholder={placeholder} onBlur={e => e.target.value !== (value || '') && onSave(e.target.value.trim() || null)} className={`${field} py-1.5 text-sm`} />
}

function AddPersonModal({ event, orgId, onClose, onAdded }) {
  const [f, setF] = useState({ person_kind: 'visitor', name: '', group_label: '', home_location: '' })
  const [msg, setMsg] = useState(null)
  const add = async () => {
    const { error } = await supabase.from('ep_event_people').insert({ organization_id: orgId, event_id: event.id, ...f, name: f.name.trim(), group_label: f.group_label || null, home_location: f.home_location || null })
    if (error) setMsg(error.message); else onAdded()
  }
  return (
    <Modal title="Add a person" onClose={onClose}>
      <div className="space-y-3">
        <div><label className={label}>Who</label><select className={input} value={f.person_kind} onChange={e => setF({ ...f, person_kind: e.target.value })}><option value="visitor">Visitor / contractor</option><option value="staff">Staff member not on the list</option><option value="resident">Resident not on the list</option></select></div>
        <div><label className={label}>Name</label><input className={input} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={label}>Group</label><input className={input} value={f.group_label} onChange={e => setF({ ...f, group_label: e.target.value })} placeholder="Department, family of…" /></div>
          <div><label className={label}>Usual location</label><input className={input} value={f.home_location} onChange={e => setF({ ...f, home_location: e.target.value })} /></div>
        </div>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <div className="flex justify-end gap-2"><button onClick={onClose} className={btnGhost}>Cancel</button><button onClick={add} disabled={!f.name.trim()} className={btnPrimary}>Add</button></div>
      </div>
    </Modal>
  )
}

function summaryText(people) {
  const by = k => people.filter(p => p.person_kind === k)
  const n = (list, s) => list.filter(p => p.status === s).length
  const r = by('resident'), s = by('staff')
  return `Residents: ${r.length} (${RESIDENT_STATUSES.filter(x => n(r, x)).map(x => `${PERSON_STATUS[x].label.toLowerCase()} ${n(r, x)}`).join(', ') || 'none'}). Staff: ${s.length} (${STAFF_STATUSES.filter(x => n(s, x)).map(x => `${PERSON_STATUS[x].label.toLowerCase()} ${n(s, x)}`).join(', ') || 'none'}).`
}

function printRoster(event, people, orgName) {
  const w = window.open('', '_blank')
  if (!w) return
  const groups = [['resident', 'Residents'], ['staff', 'Staff'], ['visitor', 'Visitors']]
  const census = RESIDENT_STATUSES.map(s => [PERSON_STATUS[s].label, people.filter(p => p.person_kind === 'resident' && p.status === s).length]).filter(([, n]) => n)
  const receiving = [...new Set(people.filter(p => p.receiving_facility).map(p => p.receiving_facility))]
    .map(f => [f, people.filter(p => p.receiving_facility === f).length])
  w.document.write(`<!doctype html><html><head><title>${esc(event.title)} roster</title><style>body{font-family:Arial,sans-serif;margin:28px;font-size:12px}h1{font-size:18px;margin:0}h2{font-size:14px;margin:18px 0 6px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eee}.sub{color:#555}.miss{color:#b00;font-weight:bold}</style></head><body>
<h1>${esc(orgName)}: ${esc(event.title)}</h1><p class="sub">${esc(EVENT_KINDS[event.kind])} · started ${esc(fmtWhen(event.started_at))} · printed ${esc(fmtWhen(new Date()))}</p>
<h2>Census</h2><table><tr><th>Residents</th><td>${people.filter(p => p.person_kind === 'resident').length}</td></tr>${census.map(([l, n]) => `<tr><th>${esc(l)}</th><td>${n}</td></tr>`).join('')}
<tr><th>Staff on site / accounted for</th><td>${people.filter(p => p.person_kind === 'staff' && p.status === 'accounted').length} of ${people.filter(p => p.person_kind === 'staff').length}</td></tr></table>
${receiving.length ? `<h2>Receiving locations</h2><table>${receiving.map(([f, n]) => `<tr><th>${esc(f)}</th><td>${n} resident${n > 1 ? 's' : ''}</td></tr>`).join('')}</table>` : ''}
${groups.map(([k, l]) => { const list = people.filter(p => p.person_kind === k); return list.length ? `<h2>${l}</h2><table><tr><th>Name</th><th>Group</th><th>Usual location</th><th>Status</th><th>Where / receiving facility</th><th>Transport</th><th>Meds / records / family</th></tr>
${list.map(p => `<tr><td>${esc(p.name)}</td><td>${esc(p.group_label || '')}</td><td>${esc(p.home_location || '')}</td><td class="${['unaccounted', 'missing'].includes(p.status) ? 'miss' : ''}">${esc(PERSON_STATUS[p.status]?.label)}</td><td>${esc([p.location, p.receiving_facility].filter(Boolean).join(' / '))}</td><td>${esc(p.transport || '')}</td><td>${k === 'resident' ? [p.meds_sent && 'meds', p.records_sent && 'records', p.family_notified && 'family'].filter(Boolean).join(', ') : ''}</td></tr>`).join('')}</table>` : '' }).join('')}
<script>window.onload=()=>window.print()</script></body></html>`)
  w.document.close()
}
