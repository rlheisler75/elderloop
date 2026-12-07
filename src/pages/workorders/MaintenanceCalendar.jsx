// Maintenance → Calendar (20261207_maintenance_calendar.sql), modeled on WorxHub's calendar.
// Month / Week / Worker views of work orders (on their due date, at work_orders.scheduled_time
// when set, else in the day's Anytime row), upcoming preventive maintenance projected from
// pm_schedules (lighter, dashed, not yet work orders), closed jobs faded, and team events
// (maint_events). Supervisor+ drags a job to another day, time or worker; everyone clicks a
// job to open the normal work order.
import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { parseDay } from '../../lib/dates'
import { topLevelCategories } from '../../lib/workOrderCategories'
import { ChevronLeft, ChevronRight, Printer, Plus, X, Trash2, Users, CalendarDays, Repeat, Clock } from 'lucide-react'

const pad = n => String(n).padStart(2, '0')
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return iso(d) }
const addMonths = (s, n) => { const d = parseDay(s); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return iso(d) }
const mondayOf = s => { const d = parseDay(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d) }
const toMin = t => t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null
const toTime = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}:00`
const fmtTime = t => { if (!t) return ''; const m = toMin(t); const h = Math.floor(m / 60); return `${h % 12 || 12}${m % 60 ? ':' + pad(m % 60) : ''}${h < 12 ? 'a' : 'p'}` }
const name = p => p ? `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() : ''
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

const COLORS = ['#2563eb', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#db2777', '#65a30d', '#4f46e5', '#b45309', '#0d9488', '#7c3aed', '#be123c']
const UNASSIGNED = '#dc2626'
const HOUR_PX = 48
const DONE = ['closed', 'cancelled']
const PM_STEP = { weekly: s => addDays(s, 7), monthly: s => addMonths(s, 1), quarterly: s => addMonths(s, 3), annual: s => addMonths(s, 12) }
const REPEATS = [
  { key: 'none', label: 'Does not repeat' }, { key: 'weekly', label: 'Every week' },
  { key: 'biweekly', label: 'Every 2 weeks' }, { key: 'monthly', label: 'Every month (same date)' },
]
const isPlannedWO = w => w.work_type === 'planned' || /^\s*\[PM\]/i.test(w.title || '')
const building = w => (w.location_path || '').split(' > ')[0] || ''

// Expand repeating events into the dates between from and to.
function eventDates(ev, from, to) {
  const out = []
  const until = ev.repeat_until && ev.repeat_until < to ? ev.repeat_until : to
  let d = ev.event_date, i = 0
  while (d <= until && i < 400) {
    if (d >= from && !(ev.skip_dates || []).includes(d)) out.push(d)
    if (ev.repeat === 'none') break
    i++
    d = ev.repeat === 'weekly' ? addDays(ev.event_date, 7 * i) : ev.repeat === 'biweekly' ? addDays(ev.event_date, 14 * i) : addMonths(ev.event_date, i)
  }
  return out
}

// Side-by-side lanes for overlapping timed items in one column.
function lanes(items) {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end)
  const out = []; let group = [], groupEnd = -1
  const flush = () => { const cols = []; group.forEach(it => { let c = cols.findIndex(end => end <= it.start); if (c < 0) { c = cols.length; cols.push(0) } cols[c] = it.end; it.lane = c }); group.forEach(it => { it.lanes = cols.length; out.push(it) }); group = [] }
  sorted.forEach(it => { if (it.start >= groupEnd && group.length) flush(); group.push(it); groupEnd = Math.max(groupEnd, it.end) })
  if (group.length) flush()
  return out
}

function EventModal({ ev, date, staff, orgId, profile, canEdit, onClose, onSaved, occurrence }) {
  const [f, setF] = useState(() => ({
    title: ev?.title || '', notes: ev?.notes || '', location_text: ev?.location_text || '',
    event_date: ev?.event_date || date, start_time: ev?.start_time?.slice(0, 5) || '', end_time: ev?.end_time?.slice(0, 5) || '',
    attendees: ev?.attendees || [], repeat: ev?.repeat || 'none', repeat_until: ev?.repeat_until || '',
  }))
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const ro = !canEdit
  const inp = 'w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100'
  const lbl = 'block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5'

  async function save() {
    if (!f.title.trim()) { setErr('Give the event a title.'); return }
    if (f.start_time && f.end_time && f.end_time <= f.start_time) { setErr('The end time is before the start time.'); return }
    setBusy(true); setErr('')
    const row = {
      title: f.title.trim(), notes: f.notes.trim() || null, location_text: f.location_text.trim() || null,
      event_date: f.event_date, start_time: f.start_time || null, end_time: f.start_time && f.end_time ? f.end_time : null,
      attendees: f.attendees, repeat: f.repeat, repeat_until: f.repeat !== 'none' && f.repeat_until ? f.repeat_until : null,
    }
    const q = ev ? supabase.from('maint_events').update(row).eq('id', ev.id)
      : supabase.from('maint_events').insert({ ...row, organization_id: orgId, created_by: profile.id })
    const { error } = await q
    setBusy(false)
    if (error) { setErr(error.message); return }
    onSaved()
  }
  async function remove(onlyThis) {
    if (!confirm(onlyThis ? `Skip this event on ${parseDay(occurrence).toLocaleDateString()}?` : 'Delete this event (every date)?')) return
    setBusy(true)
    const { error } = onlyThis
      ? await supabase.from('maint_events').update({ skip_dates: [...(ev.skip_dates || []), occurrence] }).eq('id', ev.id)
      : await supabase.from('maint_events').delete().eq('id', ev.id)
    setBusy(false)
    if (error) { setErr(error.message); return }
    onSaved()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">{ev ? (ro ? 'Team event' : 'Edit team event') : 'New team event'}</h2>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"><X size={18} /></button>
        </div>
        <div className="p-6 space-y-4">
          <div><label className={lbl}>Title</label><input disabled={ro} value={f.title} onChange={e => set('title', e.target.value)} placeholder="e.g. Maintenance Staff Meeting" className={inp} /></div>
          <div className="grid grid-cols-3 gap-3">
            <div><label className={lbl}>Date</label><input disabled={ro} type="date" value={f.event_date} onChange={e => set('event_date', e.target.value)} className={inp} /></div>
            <div><label className={lbl}>Starts</label><input disabled={ro} type="time" value={f.start_time} onChange={e => set('start_time', e.target.value)} className={inp} /></div>
            <div><label className={lbl}>Ends</label><input disabled={ro} type="time" value={f.end_time} onChange={e => set('end_time', e.target.value)} className={inp} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={lbl}>Repeat</label>
              <select disabled={ro} value={f.repeat} onChange={e => set('repeat', e.target.value)} className={inp}>{REPEATS.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}</select></div>
            {f.repeat !== 'none' && <div><label className={lbl}>Until (optional)</label><input disabled={ro} type="date" value={f.repeat_until} min={f.event_date} onChange={e => set('repeat_until', e.target.value)} className={inp} /></div>}
          </div>
          <div>
            <label className={lbl}>Who</label>
            <div className="flex flex-wrap gap-1.5">
              {staff.map(s => {
                const on = f.attendees.includes(s.id)
                return <button key={s.id} type="button" disabled={ro} onClick={() => setF(x => ({ ...x, attendees: x.attendees.includes(s.id) ? x.attendees.filter(y => y !== s.id) : [...x.attendees, s.id] }))}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-medium ${on ? 'text-white border-transparent' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}
                  style={on ? { background: s.color } : {}}>{name(s)}</button>
              })}
            </div>
            {!ro && <p className="text-xs text-slate-400 mt-1">Nobody chosen = the whole team.</p>}
          </div>
          <div><label className={lbl}>Where (optional)</label><input disabled={ro} value={f.location_text} onChange={e => set('location_text', e.target.value)} className={inp} /></div>
          <div><label className={lbl}>Notes (optional)</label><textarea disabled={ro} rows={2} value={f.notes} onChange={e => set('notes', e.target.value)} className={inp} /></div>
          {err && <p className="text-sm text-red-600">{err}</p>}
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2 px-6 pb-6">
            {ev && <button onClick={() => remove(false)} disabled={busy} className="flex items-center gap-1 px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg"><Trash2 size={14} /> Delete</button>}
            {ev && ev.repeat !== 'none' && occurrence && <button onClick={() => remove(true)} disabled={busy} className="px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Skip this date</button>}
            <div className="flex-1" />
            <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 rounded-lg border border-slate-200 dark:border-slate-700">Cancel</button>
            <button onClick={save} disabled={busy} className="px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg">{busy ? 'Saving…' : 'Save'}</button>
          </div>
        )}
      </div>
    </div>
  )
}

export default function MaintenanceCalendar({ orgId, orgName, profile, staffList, categories, canDrag, onOpenWO, refreshKey }) {
  const today = iso(new Date())
  const [view, setView] = useState('week')               // month | week | worker
  const [anchor, setAnchor] = useState(today)
  const [wos, setWos] = useState([])
  const [pms, setPms] = useState([])
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [picked, setPicked] = useState(null)              // Set of profile ids + 'unassigned'; null = all
  const [fLoc, setFLoc] = useState(''); const [fCat, setFCat] = useState(''); const [fPri, setFPri] = useState(''); const [fKind, setFKind] = useState('all')
  const [showClosed, setShowClosed] = useState(true)
  const [eventModal, setEventModal] = useState(null)      // { ev, date, occurrence }
  const dragRef = useRef(null)   // a ref, not state: re-rendering mid-drag would cancel the drag

  const staff = useMemo(() => (staffList || []).map((s, i) => ({ ...s, color: COLORS[i % COLORS.length] })), [staffList])
  const byId = useMemo(() => Object.fromEntries(staff.map(s => [s.id, s])), [staff])
  const colorOf = id => (id ? byId[id]?.color || '#64748b' : UNASSIGNED)

  // Visible range
  const range = useMemo(() => {
    if (view === 'month') {
      const first = anchor.slice(0, 8) + '01'
      const last = iso(new Date(parseDay(first).getFullYear(), parseDay(first).getMonth() + 1, 0))
      return { from: mondayOf(first), to: addDays(mondayOf(last), 6), first, last }
    }
    if (view === 'week') { const m = mondayOf(anchor); return { from: m, to: addDays(m, 6) } }
    return { from: anchor, to: anchor }
  }, [view, anchor])

  const loadSeq = useRef(0)   // only the latest load may set state (quick clicks start several)
  const load = useCallback(async () => {
    const seq = ++loadSeq.current
    setLoading(true); setErr('')
    const sel = '*, residents(first_name,last_name,unit), assigned_profiles:profiles!work_orders_assigned_to_fkey(first_name,last_name)'
    const [a, b, p, e] = await Promise.all([
      supabase.from('work_orders').select(sel).eq('organization_id', orgId).gte('due_date', range.from).lte('due_date', range.to).limit(3000),
      // Closed jobs with no due date sit on the day they were completed
      supabase.from('work_orders').select(sel).eq('organization_id', orgId).is('due_date', null).eq('status', 'closed')
        .gte('completed_at', range.from).lte('completed_at', addDays(range.to, 1)).limit(2000),
      supabase.from('pm_schedules').select('id,title,category,frequency_type,frequency_days,estimated_hours,assign_to,next_due,asset_id')
        .eq('organization_id', orgId).eq('is_active', true).lte('next_due', range.to),
      supabase.from('maint_events').select('*').eq('organization_id', orgId).lte('event_date', range.to),
    ])
    if (seq !== loadSeq.current) return
    if (a.error || b.error) setErr((a.error || b.error).message)
    setWos([...(a.data || []), ...(b.data || []).map(w => ({ ...w, _onDay: w.completed_at?.slice(0, 10) }))])
    setPms(p.data || []); setEvents(e.data || [])
    setLoading(false)
  }, [orgId, range.from, range.to])
  useEffect(() => { load() }, [load, refreshKey])

  // Worker filter
  const showWorker = id => !picked || picked.has(id || 'unassigned')
  const onWO = w => [w.assigned_to, ...(w.additional_assignees || [])].filter(Boolean)
  const locations = useMemo(() => [...new Set(wos.map(building).filter(Boolean))].sort(), [wos])

  // Everything on the calendar as { key, kind, date, time, mins, title, color, who[], wo?, pm?, ev? }
  const items = useMemo(() => {
    const out = []
    wos.forEach(w => {
      if (DONE.includes(w.status) && !showClosed) return
      if (fLoc && building(w) !== fLoc) return
      if (fCat && w.category !== fCat) return
      if (fPri && w.priority !== fPri) return
      const planned = isPlannedWO(w)
      if (fKind === 'planned' && !planned) return
      if (fKind === 'reported' && planned) return
      const who = onWO(w)
      if (picked && !(who.length ? who.some(showWorker) : showWorker(null))) return
      out.push({ key: 'w' + w.id, kind: 'wo', date: w.due_date || w._onDay, time: w.scheduled_time, mins: Math.round(60 * Number(w.estimated_hours || 1)),
        title: `#${w.wo_number ?? ''} ${w.title}`, color: colorOf(w.assigned_to), who, done: DONE.includes(w.status), cancelled: w.status === 'cancelled', wo: w, planned })
    })
    if (fKind !== 'reported' && !fLoc && !fPri) {
      // A PM date whose work order already exists (same day, title contains the PM's title) shows only as the work order
      const made = new Set(wos.filter(w => w.due_date).map(w => w.due_date + '|' + (w.title || '').toLowerCase()))
      const isMade = (d, t) => [...made].some(k => k.startsWith(d + '|') && k.includes(t.toLowerCase()))
      pms.forEach(p => {
        if (fCat && p.category !== fCat) return
        if (picked && !showWorker(p.assign_to)) return
        const step = PM_STEP[p.frequency_type] || (s => addDays(s, Math.max(1, p.frequency_days || 30)))
        let d = p.next_due, i = 0
        while (d <= range.to && i < 400) {
          if (d >= range.from && d >= today && !isMade(d, p.title)) out.push({ key: `p${p.id}${d}`, kind: 'pm', date: d, time: null, mins: 60, title: p.title, color: colorOf(p.assign_to), who: p.assign_to ? [p.assign_to] : [], pm: p })
          d = step(d); i++
        }
      })
    }
    if (fKind === 'all' && !fLoc && !fCat && !fPri) {
      events.forEach(ev => {
        if (picked && ev.attendees.length && !ev.attendees.some(showWorker)) return
        eventDates(ev, range.from, range.to).forEach(d => {
          const s = toMin(ev.start_time), e = toMin(ev.end_time)
          out.push({ key: `e${ev.id}${d}`, kind: 'event', date: d, time: ev.start_time, mins: s != null && e != null ? e - s : 60, title: ev.title, color: '#475569', who: ev.attendees, ev })
        })
      })
    }
    return out
  }, [wos, pms, events, picked, fLoc, fCat, fPri, fKind, showClosed, range.from, range.to, byId])

  const byDay = useMemo(() => {
    const m = {}
    items.forEach(it => { (m[it.date] ||= []).push(it) })
    Object.values(m).forEach(list => list.sort((a, b) => (a.time || '').localeCompare(b.time || '') || a.done - b.done || a.title.localeCompare(b.title)))
    return m
  }, [items])

  function open(it) {
    if (it.kind === 'wo') onOpenWO(it.wo)
    else if (it.kind === 'event') setEventModal({ ev: it.ev, date: it.date, occurrence: it.date })
  }

  // Drag a work order: to a day (keeps time), a time slot, the Anytime row (no time), or a worker.
  async function drop(e, patch) {
    e.preventDefault()
    const id = e.dataTransfer.getData('text/wo') || dragRef.current
    dragRef.current = null
    const w = wos.find(x => x.id === id)
    if (!w || !canDrag) return
    const change = {}
    if (patch.date && patch.date !== w.due_date) change.due_date = patch.date
    if ('time' in patch && patch.time !== w.scheduled_time) change.scheduled_time = patch.time
    if ('worker' in patch && patch.worker !== (w.assigned_to || null)) {
      change.assigned_to = patch.worker
      change.additional_assignees = (w.additional_assignees || []).filter(x => x !== patch.worker)
      if (patch.worker && w.status === 'open') change.status = 'assigned'
    }
    if (!Object.keys(change).length) return
    setWos(list => list.map(x => x.id === id ? { ...x, ...change } : x))
    const { error } = await supabase.from('work_orders').update({ ...change, updated_at: new Date().toISOString() }).eq('id', id)
    if (error) { setErr(error.message); load(); return }
    const bits = []
    if (change.due_date || 'scheduled_time' in change) bits.push(`Rescheduled to ${parseDay(change.due_date || w.due_date).toLocaleDateString()}${(change.scheduled_time ?? w.scheduled_time) ? ' ' + fmtTime(change.scheduled_time ?? w.scheduled_time) : ''}`)
    if ('assigned_to' in change) bits.push(change.assigned_to ? `Assigned to ${byId[change.assigned_to]?.first_name || 'staff'}` : 'Unassigned')
    await supabase.from('wo_activity').insert({ work_order_id: id, user_id: profile.id, action: bits.join(' · ') + ' (calendar)', action_type: 'updated' })
  }
  const dragProps = it => (canDrag && it.kind === 'wo' && !it.done) ? {
    draggable: true,
    onDragStart: e => { e.dataTransfer.setData('text/wo', it.wo.id); e.dataTransfer.effectAllowed = 'move'; dragRef.current = it.wo.id },
    onDragEnd: () => { dragRef.current = null },
  } : {}
  const dropProps = patch => canDrag ? { onDragOver: e => { if (dragRef.current) e.preventDefault() }, onDrop: e => drop(e, patch) } : {}

  function Chip({ it, compact }) {
    const style = it.kind === 'pm' ? { borderColor: it.color, color: it.color, background: 'transparent' }
      : it.kind === 'event' ? { background: '#e2e8f0', color: '#334155', borderColor: '#94a3b8' }
      : { background: it.color, borderColor: it.color, color: '#fff' }
    return (
      <div {...dragProps(it)} onClick={() => open(it)} title={`${it.title}${it.kind === 'pm' ? ' (planned PM, not created yet)' : ''}`}
        className={`truncate rounded-md border px-1.5 ${compact ? 'py-0 text-[11px]' : 'py-0.5 text-xs'} leading-snug ${it.kind === 'pm' ? 'border-dashed' : ''} ${it.done ? 'opacity-45' : ''} ${it.cancelled ? 'line-through' : ''} ${it.kind === 'pm' ? 'cursor-default' : 'cursor-pointer hover:brightness-110'}`}
        style={style}>
        {it.kind === 'event' && <Users size={10} className="inline mr-1 -mt-0.5" />}
        {it.time && <span className="font-semibold mr-1">{fmtTime(it.time)}</span>}{it.title}
      </div>
    )
  }

  // Time grid for Week (columns = days) and Worker (columns = people) views
  function TimeGrid({ cols }) {
    const timed = cols.map(c => c.items.filter(i => i.time))
    const all = timed.flat()
    let startH = 7, endH = 17
    all.forEach(i => { const s = toMin(i.time); startH = Math.min(startH, Math.floor(s / 60)); endH = Math.max(endH, Math.ceil((s + i.mins) / 60)) })
    endH = Math.min(24, Math.max(endH, startH + 1))
    const hours = Array.from({ length: endH - startH }, (_, i) => startH + i)
    const slot = (e, col) => {
      const r = e.currentTarget.getBoundingClientRect()
      const m = startH * 60 + Math.max(0, Math.round(((e.clientY - r.top) / HOUR_PX) * 2) / 2 * 60)
      drop(e, { ...col.patch, time: toTime(Math.min(m, 23 * 60 + 30)) })
    }
    return (
      <div className="overflow-x-auto">
        <div style={{ minWidth: cols.length * 120 + 56 }}>
          <div className="grid" style={{ gridTemplateColumns: `56px repeat(${cols.length}, minmax(0,1fr))` }}>
            <div />
            {cols.map(c => (
              <div key={c.key} className={`px-2 py-2 text-center text-xs font-semibold border-b border-slate-200 dark:border-slate-700 ${c.today ? 'text-brand-700 dark:text-brand-300' : 'text-slate-600 dark:text-slate-300'}`}>
                {c.color && <span className="inline-block w-2.5 h-2.5 rounded-full mr-1 align-middle" style={{ background: c.color }} />}{c.label}
              </div>
            ))}
            <div className="text-[10px] text-slate-400 text-right pr-2 py-1.5 border-b border-slate-200 dark:border-slate-700">Anytime</div>
            {cols.map(c => (
              <div key={c.key} {...dropProps({ ...c.patch, time: null })} onDoubleClick={() => canDrag && c.date && setEventModal({ date: c.date })}
                className="border-l border-b border-slate-200 dark:border-slate-700 p-1 space-y-0.5 min-h-[34px] bg-slate-50/60 dark:bg-slate-800/40">
                {c.items.filter(i => !i.time).map(i => <Chip key={i.key} it={i} compact />)}
              </div>
            ))}
            <div className="relative" style={{ height: hours.length * HOUR_PX }}>
              {hours.map((h, i) => <div key={h} className="absolute right-2 text-[10px] text-slate-400" style={{ top: i * HOUR_PX - 6 }}>{h % 12 || 12}{h < 12 ? 'a' : 'p'}</div>)}
            </div>
            {cols.map((c, ci) => (
              <div key={c.key} className="relative border-l border-slate-200 dark:border-slate-700" style={{ height: hours.length * HOUR_PX }}
                {...(canDrag ? { onDragOver: e => { if (dragRef.current) e.preventDefault() }, onDrop: e => slot(e, c) } : {})}>
                {hours.map((h, i) => <div key={h} className="absolute inset-x-0 border-t border-slate-100 dark:border-slate-800" style={{ top: i * HOUR_PX }} />)}
                {lanes(timed[ci].map(i => ({ ...i, start: toMin(i.time), end: toMin(i.time) + Math.max(30, i.mins) }))).map(i => (
                  <div key={i.key} className="absolute px-0.5" style={{ top: (i.start - startH * 60) / 60 * HOUR_PX, height: Math.max(22, (i.end - i.start) / 60 * HOUR_PX - 2), left: `${i.lane / i.lanes * 100}%`, width: `${100 / i.lanes}%` }}>
                    <div className="h-full overflow-hidden"><Chip it={i} /></div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  const weekDays = useMemo(() => {
    const m = mondayOf(anchor)
    const days = Array.from({ length: 7 }, (_, i) => addDays(m, i))
    const weekend = days.slice(5).some(d => (byDay[d] || []).length)
    return weekend ? days : days.slice(0, 5)
  }, [anchor, byDay])

  const workerCols = useMemo(() => {
    const dayItems = byDay[anchor] || []
    const people = staff.filter(s => showWorker(s.id))
    const cols = people.map(s => ({ key: s.id, label: name(s), color: s.color, date: anchor, patch: { date: anchor, worker: s.id },
      items: dayItems.filter(i => i.kind === 'wo' ? i.wo.assigned_to === s.id || (i.wo.additional_assignees || []).includes(s.id) : i.kind === 'pm' ? i.pm.assign_to === s.id : (!i.who.length || i.who.includes(s.id))) }))
    if (showWorker(null)) cols.unshift({ key: 'un', label: 'Unassigned', color: UNASSIGNED, date: anchor, patch: { date: anchor, worker: null },
      items: dayItems.filter(i => (i.kind === 'wo' && !i.wo.assigned_to) || (i.kind === 'pm' && !i.pm.assign_to)) })
    return cols
  }, [anchor, byDay, staff, picked])

  function move(n) {
    if (view === 'month') setAnchor(a => addMonths(a.slice(0, 8) + '01', n))
    else if (view === 'week') setAnchor(a => addDays(a, 7 * n))
    else setAnchor(a => addDays(a, n))
  }
  const title = view === 'month' ? parseDay(anchor).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : view === 'week' ? `${parseDay(range.from).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${parseDay(range.to).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
    : parseDay(anchor).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })

  function print() {
    const days = view === 'month' ? Object.keys(byDay).filter(d => d >= range.first && d <= range.last).sort()
      : view === 'week' ? weekDays : [anchor]
    const who = i => i.kind === 'event' ? (i.who.length ? i.who.map(id => name(byId[id])).join(', ') : 'Whole team')
      : i.who.length ? i.who.map(id => name(byId[id]) || 'Staff').join(', ') : 'Unassigned'
    const rows = days.map(d => {
      const list = (byDay[d] || [])
      return `<h2>${esc(parseDay(d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }))}</h2>` + (list.length
        ? `<table><tr><th>Time</th><th>Job</th><th>Where</th><th>Who</th><th>Done</th></tr>${list.map(i => `<tr class="${i.done ? 'done' : ''}"><td>${esc(i.time ? fmtTime(i.time) : 'Anytime')}</td><td>${esc(i.title)}${i.kind === 'pm' ? ' <i>(planned)</i>' : i.kind === 'event' ? ' <i>(team event)</i>' : ''}${i.done ? ` <i>(${i.cancelled ? 'cancelled' : 'closed'})</i>` : ''}</td><td>${esc(i.wo?.location_path || i.ev?.location_text || '')}</td><td>${esc(who(i))}</td><td class="box">${i.done ? '✓' : ''}</td></tr>`).join('')}</table>`
        : '<p class="none">Nothing scheduled.</p>')
    }).join('')
    const filt = picked ? ` · ${[...picked].map(id => id === 'unassigned' ? 'Unassigned' : name(byId[id])).join(', ')}` : ''
    const w = window.open('', '_blank')
    if (!w) return
    w.document.write(`<!DOCTYPE html><html><head><title>Maintenance calendar</title><style>
      body{font-family:Arial,sans-serif;margin:24px;color:#111}h1{font-size:20px;margin:0}p.sub{color:#555;margin:4px 0 16px}
      h2{font-size:14px;margin:18px 0 6px;border-bottom:2px solid #333;padding-bottom:3px}table{width:100%;border-collapse:collapse;font-size:12px}
      th,td{border:1px solid #bbb;padding:5px 6px;text-align:left;vertical-align:top}th{background:#f1f5f9}td.box{width:40px;text-align:center}
      tr.done td{color:#888}p.none{color:#888;font-size:12px;margin:4px 0}@media print{h2{break-after:avoid}tr{break-inside:avoid}}
    </style></head><body><h1>${esc(orgName || '')} Maintenance</h1><p class="sub">${esc(title)}${esc(filt)}</p>${rows}
    <script>window.onload=()=>window.print()<\/script></body></html>`)
    w.document.close()
  }

  const sel = 'px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-800 dark:text-slate-100'
  const toggle = id => setPicked(p => { const s = new Set(p || [...staff.map(x => x.id), 'unassigned']); s.has(id) ? s.delete(id) : s.add(id); return s })

  return (
    <div className="flex flex-col lg:flex-row gap-4">
      {/* Workers + filters */}
      <aside className="lg:w-56 flex-shrink-0 space-y-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-3">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400">Workers</h3>
            <div className="flex gap-1">
              <button onClick={() => setPicked(null)} className={`px-2 py-0.5 rounded text-xs ${!picked ? 'bg-brand-600 text-white' : 'text-brand-700 hover:bg-brand-50'}`}>All</button>
              <button onClick={() => setPicked(new Set([profile.id]))} className={`px-2 py-0.5 rounded text-xs ${picked?.size === 1 && picked.has(profile.id) ? 'bg-brand-600 text-white' : 'text-brand-700 hover:bg-brand-50'}`}>Just me</button>
            </div>
          </div>
          <div className="space-y-1 max-h-72 overflow-y-auto">
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
              <input type="checkbox" checked={showWorker(null)} onChange={() => toggle('unassigned')} />
              <span className="w-3 h-3 rounded-sm flex-shrink-0" style={{ background: UNASSIGNED }} /> Unassigned
            </label>
            {staff.map(s => (
              <label key={s.id} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                <input type="checkbox" checked={showWorker(s.id)} onChange={() => toggle(s.id)} />
                <span className="w-3 h-3 rounded-sm flex-shrink-0" style={{ background: s.color }} /><span className="truncate">{name(s)}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-3 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400">Filters</h3>
          <select value={fKind} onChange={e => setFKind(e.target.value)} className={`${sel} w-full`}>
            <option value="all">Everything</option><option value="planned">Planned (PM) only</option><option value="reported">Reported jobs only</option>
          </select>
          <select value={fLoc} onChange={e => setFLoc(e.target.value)} className={`${sel} w-full`}>
            <option value="">All locations</option>{locations.map(l => <option key={l} value={l}>{l}</option>)}
          </select>
          <select value={fCat} onChange={e => setFCat(e.target.value)} className={`${sel} w-full`}>
            <option value="">All categories</option>{topLevelCategories(categories || []).map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
          <select value={fPri} onChange={e => setFPri(e.target.value)} className={`${sel} w-full`}>
            <option value="">All priorities</option>{['urgent', 'high', 'normal', 'low'].map(p => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><input type="checkbox" checked={showClosed} onChange={e => setShowClosed(e.target.checked)} /> Show closed jobs</label>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1 px-1">
          <p><span className="inline-block w-6 h-3 rounded-sm align-middle mr-1.5 bg-brand-600" />Work order</p>
          <p><span className="inline-block w-6 h-3 rounded-sm align-middle mr-1.5 border border-dashed border-brand-600" />Planned PM (not created yet)</p>
          <p><span className="inline-block w-6 h-3 rounded-sm align-middle mr-1.5 bg-slate-200 border border-slate-400" />Team event</p>
          <p><span className="inline-block w-6 h-3 rounded-sm align-middle mr-1.5 bg-brand-600 opacity-45" />Closed</p>
          {canDrag && <p className="pt-1">Drag a job to change its day, time or worker. Drop it in Anytime to clear the time.</p>}
        </div>
      </aside>

      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <button onClick={() => move(-1)} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700"><ChevronLeft size={16} /></button>
          <button onClick={() => setAnchor(today)} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm">Today</button>
          <button onClick={() => move(1)} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700"><ChevronRight size={16} /></button>
          <h2 className="font-display text-lg font-semibold text-slate-800 dark:text-slate-100 ml-1">{title}</h2>
          <div className="flex-1" />
          <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
            {[['month', 'Month'], ['week', 'Week'], ['worker', 'Worker']].map(([k, l]) => (
              <button key={k} onClick={() => setView(k)} className={`px-3 py-1.5 rounded-md text-sm font-medium ${view === k ? 'bg-white dark:bg-slate-900 text-brand-700 shadow-sm' : 'text-slate-500'}`}>{l}</button>
            ))}
          </div>
          {canDrag && <button onClick={() => setEventModal({ date: view === 'month' ? today : anchor })} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium"><Plus size={14} /> Team event</button>}
          <button onClick={print} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm"><Printer size={14} /> Print</button>
        </div>
        {err && <div className="mb-3 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{err}</div>}

        <div className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden ${loading ? 'opacity-60' : ''}`}>
          {view === 'month' && (
            <div>
              <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-700">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div key={d} className="py-2 text-center text-xs font-semibold text-slate-500">{d}</div>)}
              </div>
              <div className="grid grid-cols-7">
                {Array.from({ length: Math.round((parseDay(range.to) - parseDay(range.from)) / 864e5) + 1 }, (_, i) => addDays(range.from, i)).map(d => {
                  const list = byDay[d] || []
                  const inMonth = d >= range.first && d <= range.last
                  return (
                    <div key={d} {...dropProps({ date: d })} className={`min-h-[104px] border-b border-r border-slate-100 dark:border-slate-800 p-1 ${inMonth ? '' : 'bg-slate-50/70 dark:bg-slate-800/40'}`}>
                      <button onClick={() => { setAnchor(d); setView('week') }} className={`text-xs font-semibold mb-0.5 px-1 rounded ${d === today ? 'bg-brand-600 text-white' : inMonth ? 'text-slate-600 dark:text-slate-300' : 'text-slate-300'}`}>{parseDay(d).getDate()}</button>
                      <div className="space-y-0.5">
                        {list.slice(0, 4).map(i => <Chip key={i.key} it={i} compact />)}
                        {list.length > 4 && <button onClick={() => { setAnchor(d); setView('worker') }} className="text-[11px] text-brand-700 hover:underline px-1">+{list.length - 4} more</button>}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          {view === 'week' && (
            <TimeGrid cols={weekDays.map(d => ({ key: d, date: d, today: d === today, patch: { date: d },
              label: parseDay(d).toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' }), items: byDay[d] || [] }))} />
          )}
          {view === 'worker' && (workerCols.length ? <TimeGrid cols={workerCols} />
            : <div className="py-16 text-center text-slate-400 text-sm">Choose at least one worker on the left.</div>)}
        </div>
        <p className="text-xs text-slate-400 mt-2 flex items-center gap-3 flex-wrap">
          <span className="flex items-center gap-1"><CalendarDays size={12} /> Jobs show on their due date.</span>
          <span className="flex items-center gap-1"><Clock size={12} /> Set a time on the work order (or drag it) to place it on the hour grid.</span>
          <span className="flex items-center gap-1"><Repeat size={12} /> Planned PM is projected from Preventive Maintenance schedules.</span>
        </p>
      </div>

      {eventModal && (
        <EventModal ev={eventModal.ev} date={eventModal.date} occurrence={eventModal.occurrence} staff={staff} orgId={orgId} profile={profile}
          canEdit={canDrag} onClose={() => setEventModal(null)} onSaved={() => { setEventModal(null); load() }} />
      )}
    </div>
  )
}
