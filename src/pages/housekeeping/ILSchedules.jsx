// Recurring IL housekeeping (20261130_il_cleaning_schedules.sql). A schedule belongs to one
// Independent Living resident and, optionally, one housekeeper. The database turns it into
// ordinary booked visits (il_cleaning_requests) about 8 weeks ahead and tops them up nightly,
// so completion, hours, billing and receipts stay on the visit exactly as before.
import { useState, useEffect, useMemo, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { X, Search, ChevronLeft, ChevronRight, Printer, Repeat, Pause, Play, Edit2, Clock, User, Plus, Ban } from 'lucide-react'
import { parseDay } from '../../lib/dates'

const DAYS = [{ v: 1, s: 'Mon', l: 'Monday' }, { v: 2, s: 'Tue', l: 'Tuesday' }, { v: 3, s: 'Wed', l: 'Wednesday' }, { v: 4, s: 'Thu', l: 'Thursday' }, { v: 5, s: 'Fri', l: 'Friday' }]
const WEEKS = [{ v: 1, l: '1st' }, { v: 2, l: '2nd' }, { v: 3, l: '3rd' }, { v: 4, l: '4th' }, { v: 5, l: 'Last' }]
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']

// Keep in step with the frequency check on il_cleaning_schedules.
export const FREQUENCIES = [
  { key: 'daily',         label: 'Daily (Mon to Fri)' },
  { key: 'weekly',        label: 'Weekly' },
  { key: 'twice_weekly',  label: 'Twice a week' },
  { key: 'biweekly',      label: 'Every 2 weeks' },
  { key: 'twice_monthly', label: 'Twice a month' },
  { key: 'monthly',       label: 'Monthly' },
  { key: 'yearly',        label: 'Yearly' },
]
const NEEDS = {
  daily:         { days: 0, weeks: 0 },
  weekly:        { days: 1, weeks: 0 },
  biweekly:      { days: 1, weeks: 0 },
  twice_weekly:  { days: 2, weeks: 0 },
  monthly:       { days: 1, weeks: 1 },
  twice_monthly: { days: 1, weeks: 2 },
  yearly:        { days: 1, weeks: 1, month: true },
}

const pad = n => String(n).padStart(2, '0')
export const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export function fmtTime(t) {
  if (!t) return ''
  const [h, m] = String(t).split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`
}
const dayName = v => DAYS.find(d => d.v === v)?.l ?? ''
const weekName = v => WEEKS.find(w => w.v === v)?.l.toLowerCase() ?? ''
const personName = p => p ? `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() : ''

export function describeSchedule(s) {
  const at = s.visit_time ? ` at ${fmtTime(s.visit_time)}` : ''
  const d1 = dayName(s.weekdays?.[0])
  const nth = (s.month_weeks || []).map(weekName)
  const need = NEEDS[s.frequency]
  if (need && ((s.weekdays || []).length !== need.days || (s.month_weeks || []).length !== need.weeks)) return ''
  switch (s.frequency) {
    case 'daily':         return `Every weekday${at}`
    case 'weekly':        return `Every ${d1}${at}`
    case 'twice_weekly':  return `Every ${(s.weekdays || []).map(dayName).join(' and ')}${at}`
    case 'biweekly':      return `Every other ${d1}${at}`
    case 'twice_monthly': return `The ${nth.join(' and ')} ${d1} of each month${at}`
    case 'monthly':       return `The ${nth[0]} ${d1} of each month${at}`
    case 'yearly':        return `The ${nth[0]} ${d1} of ${MONTHS[(s.year_month || 1) - 1]} each year${at}`
    default:              return ''
  }
}

// Active IL residents (with address) and the housekeepers a visit can be assigned to.
export function useILLookups() {
  const [residents, setResidents] = useState([])
  const [housekeepers, setHousekeepers] = useState([])
  useEffect(() => {
    let live = true
    supabase.rpc('il_cleaning_residents').then(({ data }) => { if (live) setResidents(data || []) })
    supabase.rpc('il_housekeepers').then(({ data }) => { if (live) setHousekeepers(data || []) })
    return () => { live = false }
  }, [])
  return { residents, housekeepers }
}

const inputCls = 'w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100'
const labelCls = 'block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5'

// Search-as-you-type over the community's active Independent Living residents.
export function ResidentPicker({ residents, value, onPick, placeholder = 'Search Independent Living residents…' }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    const close = e => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  const picked = residents.find(r => r.id === value)
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase()
    const list = t ? residents.filter(r => `${r.name} ${r.address || ''}`.toLowerCase().includes(t)) : residents
    return list.slice(0, 40)
  }, [q, residents])

  return (
    <div className="relative" ref={box}>
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input value={open ? q : (picked ? `${picked.name}${picked.address ? ' · ' + picked.address : ''}` : q)}
          onFocus={() => { setOpen(true); setQ('') }} onChange={e => { setQ(e.target.value); setOpen(true) }}
          placeholder={placeholder} className={`${inputCls} pl-9`} />
      </div>
      {open && (
        <div className="absolute z-20 mt-1 w-full max-h-64 overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg">
          {matches.length === 0
            ? <div className="px-3 py-2 text-sm text-slate-400">{residents.length ? 'No match' : 'No active Independent Living residents'}</div>
            : matches.map(r => (
                <button key={r.id} type="button" onMouseDown={e => e.preventDefault()}
                  onClick={() => { onPick(r); setOpen(false); setQ('') }}
                  className={`w-full text-left px-3 py-2 text-sm hover:bg-brand-50 dark:hover:bg-slate-800 ${r.id === value ? 'bg-brand-50 dark:bg-slate-800' : ''}`}>
                  <span className="font-medium text-slate-800 dark:text-slate-100">{r.name}</span>
                  {r.address && <span className="text-slate-400"> · {r.address}</span>}
                </button>
              ))}
        </div>
      )}
    </div>
  )
}

function Chips({ options, value, max, onChange }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(o => {
        const on = value.includes(o.v)
        return (
          <button key={o.v} type="button"
            onClick={() => {
              if (on) onChange(value.filter(x => x !== o.v))
              else onChange(max === 1 ? [o.v] : [...value, o.v].slice(-max).sort((a, b) => a - b))
            }}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-all ${on
              ? 'bg-brand-600 border-brand-600 text-white'
              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300'}`}>
            {o.s || o.l}
          </button>
        )
      })}
    </div>
  )
}

export function ScheduleModal({ schedule, residents, housekeepers, onClose, onSaved }) {
  const { profile } = useAuth()
  const isNew = !schedule
  const [f, setF] = useState(() => ({
    resident_id:    schedule?.resident_id || null,
    resident_name:  schedule?.resident_name || '',
    unit:           schedule?.unit || '',
    phone:          schedule?.phone || '',
    assigned_to:    schedule?.assigned_to || '',
    frequency:      schedule?.frequency || 'weekly',
    weekdays:       schedule?.weekdays || [],
    month_weeks:    schedule?.month_weeks || [],
    year_month:     schedule?.year_month || new Date().getMonth() + 1,
    visit_time:     schedule?.visit_time?.slice(0, 5) || '',
    duration_hours: schedule?.duration_hours ?? '',
    notes:          schedule?.notes || '',
    start_date:     schedule?.start_date || isoDay(new Date()),
    end_date:       schedule?.end_date || '',
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const need = NEEDS[f.frequency]
  // The housekeeper's usual work days (20261207_il_housekeeper_availability.sql), for a warning.
  const [hkDays, setHkDays] = useState(null)
  useEffect(() => {
    if (!f.assigned_to) { setHkDays(null); return }
    supabase.from('il_hk_availability').select('work_days').eq('profile_id', f.assigned_to).maybeSingle()
      .then(({ data }) => setHkDays(data?.work_days || null))
  }, [f.assigned_to])
  const offDays = hkDays ? (f.frequency === 'daily' ? [1, 2, 3, 4, 5] : f.weekdays).filter(d => !hkDays.includes(d)) : []

  function setFrequency(freq) {
    const n = NEEDS[freq]
    setF(x => ({ ...x, frequency: freq,
      weekdays: n.days ? x.weekdays.slice(0, n.days) : [],
      month_weeks: n.weeks ? x.month_weeks.slice(0, n.weeks) : [] }))
  }

  async function save() {
    if (!f.resident_id) { setError('Choose the resident.'); return }
    if (f.weekdays.length !== need.days) { setError(need.days === 2 ? 'Choose two days.' : 'Choose the day.'); return }
    if (f.month_weeks.length !== need.weeks) { setError(need.weeks === 2 ? 'Choose which two weeks of the month.' : 'Choose which week of the month.'); return }
    if (f.end_date && f.end_date < f.start_date) { setError('The end date is before the start date.'); return }
    setSaving(true); setError('')
    const payload = {
      organization_id: profile.organization_id,
      resident_id: f.resident_id, resident_name: f.resident_name, unit: f.unit || null, phone: f.phone || null,
      assigned_to: f.assigned_to || null, frequency: f.frequency,
      weekdays: f.weekdays, month_weeks: f.month_weeks, year_month: need.month ? Number(f.year_month) : null,
      visit_time: f.visit_time || null, duration_hours: f.duration_hours === '' ? null : Number(f.duration_hours),
      notes: f.notes.trim() || null, start_date: f.start_date, end_date: f.end_date || null,
      updated_at: new Date().toISOString(),
    }
    const { error: err } = isNew
      ? await supabase.from('il_cleaning_schedules').insert({ ...payload, created_by: profile.id })
      : await supabase.from('il_cleaning_schedules').update(payload).eq('id', schedule.id)
    setSaving(false)
    if (err) { setError(err.message); return }
    onSaved()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">{isNew ? 'New Recurring Cleaning' : `${schedule.resident_name}: Schedule`}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && <div className="px-4 py-2 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>}
          <div>
            <label className={labelCls}>Resident</label>
            <ResidentPicker residents={residents} value={f.resident_id}
              onPick={r => setF(x => ({ ...x, resident_id: r.id, resident_name: r.name, unit: r.address || '', phone: r.phone || x.phone }))} />
            {!isNew && !residents.some(r => r.id === f.resident_id) && (
              <p className="text-xs text-amber-600 mt-1">{f.resident_name} is no longer an active Independent Living resident.</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Housekeeper</label>
              <select value={f.assigned_to} onChange={e => set('assigned_to', e.target.value)} className={inputCls}>
                <option value="">Unassigned</option>
                {housekeepers.map(h => <option key={h.id} value={h.id}>{personName(h)}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Phone</label>
              <input value={f.phone} onChange={e => set('phone', e.target.value)} className={inputCls} placeholder="Optional" />
            </div>
          </div>
          <div>
            <label className={labelCls}>Repeats</label>
            <select value={f.frequency} onChange={e => setFrequency(e.target.value)} className={inputCls}>
              {FREQUENCIES.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}
            </select>
          </div>
          {need.weeks > 0 && (
            <div>
              <label className={labelCls}>{need.weeks === 2 ? 'Which two weeks' : 'Which week'} of the month</label>
              <Chips options={WEEKS} value={f.month_weeks} max={need.weeks} onChange={v => set('month_weeks', v)} />
            </div>
          )}
          {need.days > 0 && (
            <div>
              <label className={labelCls}>{need.days === 2 ? 'Days' : 'Day'}</label>
              <Chips options={DAYS} value={f.weekdays} max={need.days} onChange={v => set('weekdays', v)} />
            </div>
          )}
          {need.month && (
            <div>
              <label className={labelCls}>Month</label>
              <select value={f.year_month} onChange={e => set('year_month', e.target.value)} className={inputCls}>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Time</label>
              <input type="time" value={f.visit_time} onChange={e => set('visit_time', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Est. hours</label>
              <input type="number" step="0.25" min="0.25" value={f.duration_hours} onChange={e => set('duration_hours', e.target.value)} className={inputCls} placeholder="2" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Starts</label>
              <input type="date" value={f.start_date} onChange={e => set('start_date', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Ends (optional)</label>
              <input type="date" value={f.end_date} min={f.start_date} onChange={e => set('end_date', e.target.value)} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Notes for each visit</label>
            <textarea value={f.notes} onChange={e => set('notes', e.target.value)} rows={2} className={`${inputCls} resize-none`}
              placeholder="e.g. Bathrooms and kitchen, change bed linens" />
          </div>
          {offDays.length > 0 && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900">
              {personName(housekeepers.find(h => h.id === f.assigned_to))} doesn't usually work {offDays.map(dayName).join(' or ')}. Check Availability, or pick another day.
            </p>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 rounded-lg px-3 py-2">
            {describeSchedule(f) ? `${describeSchedule(f)}.` : 'Choose the days above.'} Weekdays only. Visits are booked about 8 weeks ahead and kept topped up.
            {!isNew && ' Saving changes replaces the upcoming visits that are still only booked.'}
          </p>
        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 font-medium">Cancel</button>
          <button onClick={save} disabled={saving}
            className="px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-medium rounded-lg">
            {saving ? 'Saving…' : isNew ? 'Create Schedule' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  )
}

// Every recurring schedule, with pause / resume.
export function ScheduleList({ schedules, housekeepers, canEdit, onNew, onEdit, onChanged }) {
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(null)
  const byId = Object.fromEntries(housekeepers.map(h => [h.id, h]))
  const list = schedules.filter(s => !q || `${s.resident_name} ${s.unit || ''}`.toLowerCase().includes(q.toLowerCase()))

  async function toggle(s) {
    if (s.is_active && !confirm(`Pause ${s.resident_name}'s cleanings? Upcoming visits that are only booked will be removed.`)) return
    setBusy(s.id)
    const { error } = await supabase.from('il_cleaning_schedules').update({ is_active: !s.is_active, updated_at: new Date().toISOString() }).eq('id', s.id)
    setBusy(null)
    if (error) alert(error.message); else onChanged()
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-4">
        <div className="relative flex-1 min-w-48">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by resident or address..."
            className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100" />
        </div>
        {canEdit && (
          <button onClick={onNew} className="flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-sm font-medium">
            <Plus size={15} /> New Schedule
          </button>
        )}
      </div>
      {list.length === 0 ? (
        <div className="text-center py-16 text-slate-400">
          <Repeat size={40} className="mx-auto mb-3 opacity-30" />
          <p className="font-display text-lg">No recurring cleanings yet</p>
          {canEdit && <p className="text-sm mt-1">Click "New Schedule" to set one up.</p>}
        </div>
      ) : (
        <div className="space-y-2">
          {list.map(s => (
            <div key={s.id} className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4 flex items-start gap-4 ${s.is_active ? '' : 'opacity-60'}`}>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-display font-semibold text-slate-800 dark:text-slate-100">{s.resident_name}</h3>
                  {s.unit && <span className="text-xs text-slate-500 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">{s.unit}</span>}
                  {!s.is_active && <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200">Paused</span>}
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 flex items-center gap-1.5"><Repeat size={13} className="text-brand-500" />{describeSchedule(s)}{s.duration_hours ? ` · ${Number(s.duration_hours)}h` : ''}</p>
                <p className="text-xs text-slate-400 mt-1">
                  {s.assigned_to ? personName(byId[s.assigned_to]) || 'Assigned' : 'Unassigned'}
                  {' · from '}{parseDay(s.start_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  {s.end_date && ` to ${parseDay(s.end_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`}
                </p>
                {s.notes && <p className="text-xs text-slate-500 italic mt-1">{s.notes}</p>}
              </div>
              {canEdit && (
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button onClick={() => toggle(s)} disabled={busy === s.id} title={s.is_active ? 'Pause' : 'Resume'}
                    className="p-2 text-slate-400 hover:text-brand-600 rounded-lg hover:bg-brand-50">
                    {s.is_active ? <Pause size={15} /> : <Play size={15} />}
                  </button>
                  <button onClick={() => onEdit(s)} title="Edit" className="p-2 text-slate-400 hover:text-brand-600 rounded-lg hover:bg-brand-50">
                    <Edit2 size={15} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const mondayOf = d => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x }

// The week's visits, Monday to Friday, for one housekeeper or everyone.
export function WeekView({ visits, housekeepers, canEdit, onOpen, onChanged, StatusBadge, startDate }) {
  const { profile } = useAuth()
  const [monday, setMonday] = useState(() => mondayOf(startDate ? parseDay(startDate) : new Date()))
  useEffect(() => { if (startDate) setMonday(mondayOf(parseDay(startDate))) }, [startDate])
  const isHousekeeper = housekeepers.some(h => h.id === profile?.id)
  const [who, setWho] = useState(isHousekeeper ? profile.id : 'all')
  useEffect(() => { if (isHousekeeper) setWho(w => w === 'all' ? profile.id : w) }, [isHousekeeper])
  const byId = Object.fromEntries(housekeepers.map(h => [h.id, h]))

  const days = [0, 1, 2, 3, 4].map(i => { const d = new Date(monday); d.setDate(d.getDate() + i); return d })
  const from = isoDay(days[0]), to = isoDay(days[4])
  const week = visits
    .filter(v => v.booked_date && v.booked_date >= from && v.booked_date <= to)
    .filter(v => who === 'all' || (who === 'none' ? !v.assigned_to : v.assigned_to === who))
    .sort((a, b) => (a.booked_time || '99').localeCompare(b.booked_time || '99') || a.resident_name.localeCompare(b.resident_name))
  const label = `${days[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} to ${days[4].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
  const shift = n => setMonday(m => { const x = new Date(m); x.setDate(x.getDate() + 7 * n); return x })
  const todayIso = isoDay(new Date())

  async function skip(v) {
    if (!confirm(`Skip ${v.resident_name}'s cleaning on ${parseDay(v.booked_date).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}? It will show as Cancelled. The rest of the schedule stays the same.`)) return
    const { error } = await supabase.from('il_cleaning_requests').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', v.id)
    if (error) alert(error.message); else onChanged()
  }

  function print() {
    const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
    const whoLabel = who === 'all' ? 'Everyone' : who === 'none' ? 'Unassigned' : personName(byId[who])
    const body = days.map(d => {
      const rows = week.filter(v => v.booked_date === isoDay(d) && v.status !== 'cancelled')
      return `<h2>${d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</h2>` + (rows.length
        ? `<table><tr><th>Time</th><th>Resident</th><th>Address</th><th>Phone</th><th>Hours</th><th>Housekeeper</th><th>Notes</th><th>Done</th></tr>${rows.map(v =>
            `<tr><td>${esc(fmtTime(v.booked_time))}</td><td>${esc(v.resident_name)}</td><td>${esc(v.unit)}</td><td>${esc(v.phone)}</td><td>${esc(v.duration_hours ?? '')}</td><td>${esc(personName(byId[v.assigned_to]))}</td><td>${esc(v.request_notes)}</td><td class="box"></td></tr>`).join('')}</table>`
        : '<p class="none">No visits</p>')
    }).join('')
    const w = window.open('', '_blank')
    if (!w) return
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>IL cleaning ${esc(label)}</title><style>
      body{font-family:system-ui,sans-serif;margin:24px;color:#1e293b} h1{font-size:20px;margin:0} .sub{color:#64748b;margin:4px 0 16px}
      h2{font-size:14px;margin:18px 0 6px;border-bottom:1px solid #cbd5e1;padding-bottom:3px} table{width:100%;border-collapse:collapse;font-size:12px}
      th,td{text-align:left;padding:5px 6px;border-bottom:1px solid #e2e8f0;vertical-align:top} th{color:#475569;font-weight:600} .box{width:40px}
      .none{color:#94a3b8;font-size:12px;margin:0}</style></head><body>
      <h1>Independent Living cleaning</h1><div class="sub">${esc(label)} · ${esc(whoLabel)}</div>${body}
      <script>window.onload=()=>window.print()</script></body></html>`)
    w.document.close()
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="flex items-center gap-1">
          <button onClick={() => shift(-1)} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"><ChevronLeft size={16} /></button>
          <button onClick={() => setMonday(mondayOf(new Date()))} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm hover:bg-slate-50 dark:hover:bg-slate-800">This week</button>
          <button onClick={() => shift(1)} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"><ChevronRight size={16} /></button>
        </div>
        <span className="font-display font-semibold text-slate-800 dark:text-slate-100">{label}</span>
        <div className="flex-1" />
        <select value={who} onChange={e => setWho(e.target.value)}
          className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100">
          {isHousekeeper && <option value={profile.id}>My visits</option>}
          <option value="all">Everyone</option>
          <option value="none">Unassigned</option>
          {housekeepers.filter(h => h.id !== profile?.id).map(h => <option key={h.id} value={h.id}>{personName(h)}</option>)}
        </select>
        <button onClick={print} className="flex items-center gap-2 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-sm hover:bg-slate-50 dark:hover:bg-slate-800">
          <Printer size={15} /> Print
        </button>
      </div>
      <div className="space-y-4">
        {days.map(d => {
          const iso = isoDay(d)
          const rows = week.filter(v => v.booked_date === iso)
          return (
            <div key={iso}>
              <h3 className={`text-sm font-semibold mb-2 ${iso === todayIso ? 'text-brand-600' : 'text-slate-600 dark:text-slate-300'}`}>
                {d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}{iso === todayIso && ' · Today'}
                <span className="font-normal text-slate-400"> · {rows.filter(v => v.status !== 'cancelled').length} visit{rows.filter(v => v.status !== 'cancelled').length === 1 ? '' : 's'}</span>
              </h3>
              {rows.length === 0 ? <p className="text-xs text-slate-400 pl-1">No visits</p> : (
                <div className="space-y-2">
                  {rows.map(v => (
                    <div key={v.id} className={`bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm px-4 py-3 flex items-center gap-3 ${v.status === 'cancelled' ? 'opacity-50' : ''}`}>
                      <div className="w-16 text-sm font-semibold text-slate-700 dark:text-slate-200 flex-shrink-0">{fmtTime(v.booked_time) || '—'}</div>
                      <button onClick={() => onOpen(v)} className="flex-1 min-w-0 text-left">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-slate-800 dark:text-slate-100">{v.resident_name}</span>
                          {v.unit && <span className="text-xs text-slate-400">{v.unit}</span>}
                          {v.schedule_id && <Repeat size={12} className="text-brand-400" title="Recurring" />}
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-3 mt-0.5 flex-wrap">
                          <span className="flex items-center gap-1"><User size={11} />{v.assigned_to ? personName(byId[v.assigned_to]) || 'Assigned' : 'Unassigned'}</span>
                          {v.duration_hours && <span className="flex items-center gap-1"><Clock size={11} />{Number(v.duration_hours)}h est.</span>}
                          {v.request_notes && <span className="italic truncate max-w-xs">{v.request_notes}</span>}
                          {v.status === 'cancelled' && v.cancelled_by_name && (
                            <span className={v.late_cancel ? 'text-amber-600 font-semibold' : ''}>
                              Cancelled by {v.cancelled_by_name}{v.late_cancel ? ' · less than 24 hours ahead' : ''}
                            </span>
                          )}
                        </div>
                      </button>
                      <StatusBadge status={v.status} />
                      {canEdit && ['booked', 'pending'].includes(v.status) && (
                        <button onClick={() => skip(v)} title="Skip this visit" className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50">
                          <Ban size={15} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

const MONTH_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const VISIT_CHIP = {
  pending:     'bg-yellow-50 text-yellow-800 border-yellow-200 dark:bg-yellow-950/50 dark:text-yellow-300 dark:border-yellow-900',
  booked:      'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-900',
  in_progress: 'bg-brand-50 text-brand-800 border-brand-200',
  completed:   'bg-green-50 text-green-800 border-green-200 dark:bg-green-950/50 dark:text-green-300 dark:border-green-900',
  cancelled:   'bg-slate-50 text-slate-400 border-slate-200 line-through dark:bg-slate-800 dark:border-slate-700',
}

// Whole month of visits, like the Transportation calendar. Clicking a day opens that week.
export function MonthView({ visits, housekeepers, onOpen, onDayClick }) {
  const { profile } = useAuth()
  const now = new Date()
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() })
  const isHousekeeper = housekeepers.some(h => h.id === profile?.id)
  const [who, setWho] = useState('all')
  const byId = Object.fromEntries(housekeepers.map(h => [h.id, h]))
  const first = new Date(ym.y, ym.m, 1)
  const daysIn = new Date(ym.y, ym.m + 1, 0).getDate()
  const cells = [...Array(first.getDay()).fill(null), ...Array.from({ length: daysIn }, (_, i) => i + 1)]
  const ds = d => `${ym.y}-${pad(ym.m + 1)}-${pad(d)}`
  const todayIso = isoDay(now)
  const shown = visits.filter(v => v.booked_date && v.booked_date.startsWith(`${ym.y}-${pad(ym.m + 1)}`))
    .filter(v => who === 'all' || (who === 'none' ? !v.assigned_to : v.assigned_to === who))
  const onDay = d => shown.filter(v => v.booked_date === ds(d))
    .sort((a, b) => (a.booked_time || '99').localeCompare(b.booked_time || '99'))
  const move = n => setYm(({ y, m }) => { const x = new Date(y, m + n, 1); return { y: x.getFullYear(), m: x.getMonth() } })
  const active = shown.filter(v => v.status !== 'cancelled')
  const hours = active.reduce((t, v) => t + Number(v.actual_hours || v.duration_hours || 0), 0)

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="flex items-center gap-1">
          <button onClick={() => move(-1)} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"><ChevronLeft size={16} /></button>
          <button onClick={() => setYm({ y: now.getFullYear(), m: now.getMonth() })} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm hover:bg-slate-50 dark:hover:bg-slate-800">This month</button>
          <button onClick={() => move(1)} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"><ChevronRight size={16} /></button>
        </div>
        <span className="font-display font-semibold text-slate-800 dark:text-slate-100">{MONTHS[ym.m]} {ym.y}</span>
        <span className="text-xs text-slate-400">{active.length} visit{active.length === 1 ? '' : 's'} · {Math.round(hours * 10) / 10}h</span>
        <div className="flex-1" />
        <select value={who} onChange={e => setWho(e.target.value)}
          className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100">
          <option value="all">Everyone</option>
          {isHousekeeper && <option value={profile.id}>My visits</option>}
          <option value="none">Unassigned</option>
          {housekeepers.filter(h => h.id !== profile?.id).map(h => <option key={h.id} value={h.id}>{personName(h)}</option>)}
        </select>
      </div>
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[700px]">
            <div className="grid grid-cols-7 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800">
              {MONTH_DAYS.map(d => <div key={d} className="py-2 text-center text-xs font-semibold text-slate-400 uppercase tracking-wide">{d}</div>)}
            </div>
            <div className="grid grid-cols-7">
              {cells.map((d, i) => {
                if (!d) return <div key={`e${i}`} className="min-h-[110px] border-b border-r border-slate-50 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-800/30" />
                const iso = ds(d), list = onDay(d), isToday = iso === todayIso, isPast = iso < todayIso
                return (
                  <div key={d} onClick={() => onDayClick?.(iso)}
                    className={`min-h-[110px] border-b border-r border-slate-100 dark:border-slate-800 p-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 ${isToday ? 'bg-brand-50 dark:bg-brand-950/30' : isPast ? 'bg-slate-50/50 dark:bg-slate-800/50' : ''}`}>
                    <div className={`text-xs font-semibold mb-1 w-6 h-6 flex items-center justify-center rounded-full ${isToday ? 'bg-brand-600 text-white' : isPast ? 'text-slate-400' : 'text-slate-700 dark:text-slate-300'}`}>{d}</div>
                    <div className="space-y-0.5">
                      {list.slice(0, 4).map(v => (
                        <div key={v.id} onClick={e => { e.stopPropagation(); onOpen(v) }}
                          title={`${v.resident_name}${v.unit ? ' · ' + v.unit : ''}${v.assigned_to ? ' · ' + personName(byId[v.assigned_to]) : ''}${v.late_cancel ? ' · late cancel' : ''}`}
                          className={`text-xs px-1.5 py-0.5 rounded border truncate hover:opacity-80 ${VISIT_CHIP[v.status] || VISIT_CHIP.booked}`}>
                          {v.booked_time ? fmtTime(v.booked_time).replace(':00', '').replace(' ', '').toLowerCase() + ' ' : ''}{v.resident_name.split(',')[0]}
                          {v.late_cancel && ' ⚠'}
                        </div>
                      ))}
                      {list.length > 4 && <div className="text-xs text-slate-400 pl-1">+{list.length - 4} more</div>}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
      <p className="text-xs text-slate-400 mt-2">⚠ = cancelled by the resident or family less than 24 hours ahead.</p>
    </div>
  )
}
