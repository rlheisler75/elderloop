// IL housekeeper availability, by the day (20261207_il_housekeeper_availability.sql).
// Housekeepers set their usual work days, how many hours of cleaning fit in a day, and days
// off; il_day_availability() turns that into open / full / off per day. Used by the portal
// request form (only open days can be picked), My Day, moving a visit, and staff warnings.
import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { parseDay } from '../../lib/dates'
import { Plus, Trash2, Save, CalendarOff, AlertTriangle, CheckCircle2, UserMinus, UserPlus } from 'lucide-react'

const pad = n => String(n).padStart(2, '0')
export const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const addDays = (iso, n) => { const d = parseDay(iso); d.setDate(d.getDate() + n); return isoDay(d) }
const WEEK = [{ v: 0, s: 'Sun' }, { v: 1, s: 'Mon' }, { v: 2, s: 'Tue' }, { v: 3, s: 'Wed' }, { v: 4, s: 'Thu' }, { v: 5, s: 'Fri' }, { v: 6, s: 'Sat' }]
export const REASONS = [
  { key: 'vacation', label: 'Vacation' }, { key: 'sick', label: 'Sick' }, { key: 'holiday', label: 'Holiday' },
  { key: 'training', label: 'Training' }, { key: 'other', label: 'Other' },
]
const personName = p => p ? `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() : ''
export const STATUS_TEXT = { open: 'Open', full: 'Fully booked', off: 'Not available' }

// Day statuses for a range: { 'YYYY-MM-DD': { status, open_hours, detail } }.
// resident (portal) or housekeeper (staff, one person) narrow it; neither = everyone.
export function useDayAvailability({ from, to, resident = null, housekeeper = null, enabled = true }) {
  const [days, setDays] = useState({})
  const [loading, setLoading] = useState(true)
  const load = useCallback(async () => {
    if (!enabled || !from || !to) { setDays({}); setLoading(false); return }
    setLoading(true)
    const { data } = await supabase.rpc('il_day_availability', {
      p_from: from, p_to: to, p_resident: resident || null, p_housekeeper: housekeeper || null,
    })
    setDays(Object.fromEntries((data || []).map(r => [r.day, r])))
    setLoading(false)
  }, [from, to, resident, housekeeper, enabled])
  useEffect(() => { load() }, [load])
  return { days, loading, reload: load }
}

// Weeks of days to choose from. Weekends show only when someone works them.
// strict: only open days can be picked (portal). Otherwise any day can be picked and the
// status is shown as a warning (staff).
export function DayPicker({ days, from, weeks = 4, value, onPick, strict = false, large = false }) {
  const start = parseDay(from)
  const monday = new Date(start); monday.setDate(start.getDate() - ((start.getDay() + 6) % 7))
  const all = Array.from({ length: weeks * 7 }, (_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); return isoDay(d) })
  const weekendWorked = all.some(iso => [0, 6].includes(parseDay(iso).getDay()) && days[iso]?.status === 'open')
  const cols = weekendWorked ? [1, 2, 3, 4, 5, 6, 0] : [1, 2, 3, 4, 5]
  const rows = Array.from({ length: weeks }, (_, w) => all.slice(w * 7, w * 7 + 7))
  const colOf = iso => parseDay(iso).getDay()

  return (
    <div>
      <div className={`grid gap-1.5 ${weekendWorked ? 'grid-cols-7' : 'grid-cols-5'}`}>
        {cols.map(c => <div key={c} className={`text-center font-semibold text-slate-500 dark:text-slate-400 ${large ? 'text-sm' : 'text-xs'}`}>{WEEK[c].s}</div>)}
        {rows.flatMap(r => cols.map(c => {
          const iso = r.find(x => colOf(x) === c)
          const before = iso < from
          const st = days[iso]?.status || (before ? null : 'off')
          const can = !before && (!strict || st === 'open')
          const on = value === iso
          const d = parseDay(iso)
          const tone = before ? 'border-transparent text-slate-300 dark:text-slate-600'
            : on ? 'border-brand-600 bg-brand-600 text-white'
            : st === 'open' ? 'border-green-300 bg-green-50 text-green-900 hover:border-green-500 dark:bg-green-950/40 dark:border-green-800 dark:text-green-200'
            : st === 'full' ? 'border-amber-200 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:border-amber-900 dark:text-amber-300'
            : 'border-slate-200 bg-slate-100 text-slate-400 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-500'
          return (
            <button key={iso} type="button" disabled={!can} onClick={() => onPick(iso)}
              title={days[iso]?.detail || STATUS_TEXT[st] || ''}
              className={`rounded-xl border-2 text-center transition-colors ${large ? 'py-2.5 px-1' : 'py-1.5 px-1'} ${tone} ${can ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
              <div className={`font-bold leading-none ${large ? 'text-lg' : 'text-sm'}`}>{d.getDate()}</div>
              <div className={`${large ? 'text-xs' : 'text-[10px]'} mt-1 leading-tight ${on ? 'text-white' : ''}`}>
                {before ? d.toLocaleDateString('en-US', { month: 'short' }) : on ? 'Chosen' : st === 'open' ? 'Open' : st === 'full' ? 'Full' : 'Not available'}
              </div>
            </button>
          )
        }))}
      </div>
      <p className={`mt-2 text-slate-500 dark:text-slate-400 ${large ? 'text-sm' : 'text-xs'}`}>
        {parseDay(all[0]).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })} to {parseDay(all[all.length - 1]).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}.
        {' '}Green days are open.{strict ? ' Grey and full days can\'t be chosen.' : ''}
      </p>
    </div>
  )
}

// A one-line warning when a day isn't open for this housekeeper (or anyone).
export function DayWarning({ date, housekeeper = null }) {
  const { days } = useDayAvailability({ from: date, to: date, housekeeper, enabled: !!date })
  const d = date && days[date]
  if (!d || d.status === 'open' || d.detail === 'No housekeeper availability set') return null
  return (
    <p className="flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2 mt-2">
      <AlertTriangle size={13} className="flex-shrink-0 mt-0.5" />
      <span>{d.status === 'full' ? 'This day is already fully booked.' : 'Nobody is working this day.'}{d.detail ? ` ${d.detail}.` : ''}</span>
    </p>
  )
}

const inputCls = 'w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100'
const labelCls = 'block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5'

function HousekeeperCard({ hk, row, canEdit, onSaved, onCancel }) {
  const { profile } = useAuth()
  const [f, setF] = useState(() => ({
    work_days: row?.work_days || [1, 2, 3, 4, 5],
    hours_per_day: row?.hours_per_day ?? 8,
    start_time: row?.start_time?.slice(0, 5) || '',
    end_time: row?.end_time?.slice(0, 5) || '',
  }))
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)
  const dirty = !row || JSON.stringify(f) !== JSON.stringify({
    work_days: row.work_days, hours_per_day: row.hours_per_day,
    start_time: row.start_time?.slice(0, 5) || '', end_time: row.end_time?.slice(0, 5) || '' })

  async function save() {
    if (!f.work_days.length) { setMsg('Choose at least one work day.'); return }
    setSaving(true); setMsg('')
    const { error } = await supabase.from('il_hk_availability').upsert({
      profile_id: hk.id, organization_id: profile.organization_id,
      work_days: [...f.work_days].sort((a, b) => a - b), hours_per_day: Number(f.hours_per_day),
      start_time: f.start_time || null, end_time: f.end_time || null,
      updated_by: profile.id, updated_at: new Date().toISOString(),
    })
    setSaving(false)
    if (error) { setMsg(error.message); return }
    setMsg('Saved'); onSaved()
  }

  // Not an Independent Living housekeeper: drop their hours so no IL days are counted for them
  async function remove() {
    setSaving(true); setMsg('')
    const { error } = await supabase.from('il_hk_availability').delete().eq('profile_id', hk.id)
    setSaving(false)
    if (error) { setMsg(error.message); return }
    onSaved()
  }

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="font-display font-semibold text-slate-800 dark:text-slate-100">{personName(hk)}{hk.id === profile?.id && <span className="text-xs font-normal text-slate-400"> (you)</span>}</h3>
        {!row && <span className="text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900">New: not saved yet</span>}
      </div>
      <label className={labelCls}>Work days</label>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {WEEK.map(d => {
          const on = f.work_days.includes(d.v)
          return (
            <button key={d.v} type="button" disabled={!canEdit}
              onClick={() => setF(x => ({ ...x, work_days: on ? x.work_days.filter(v => v !== d.v) : [...x.work_days, d.v] }))}
              className={`px-3 py-2 rounded-lg border text-sm font-medium ${on ? 'bg-brand-600 border-brand-600 text-white' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}>
              {d.s}
            </button>
          )
        })}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className={labelCls}>Cleaning hours a day</label>
          <input type="number" min="1" max="16" step="0.5" disabled={!canEdit} value={f.hours_per_day}
            onChange={e => setF(x => ({ ...x, hours_per_day: e.target.value }))} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Starts (optional)</label>
          <input type="time" disabled={!canEdit} value={f.start_time} onChange={e => setF(x => ({ ...x, start_time: e.target.value }))} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Ends (optional)</label>
          <input type="time" disabled={!canEdit} value={f.end_time} onChange={e => setF(x => ({ ...x, end_time: e.target.value }))} className={inputCls} />
        </div>
      </div>
      <p className="text-xs text-slate-400 mt-2">A day shows as Fully booked once its visits add up to these hours (a visit with no estimate counts as 1 hour).</p>
      {canEdit && (
        <div className="flex items-center gap-3 mt-3">
          <button onClick={save} disabled={saving || !dirty}
            className="flex items-center gap-1.5 px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg">
            <Save size={14} /> {saving ? 'Saving…' : row ? 'Save' : 'Set availability'}
          </button>
          {!row && onCancel && <button onClick={onCancel} className="px-3 py-2 text-sm text-slate-500 hover:text-slate-700 dark:hover:text-slate-200">Cancel</button>}
          {msg && <span className={`text-sm ${msg === 'Saved' ? 'text-green-600' : 'text-red-600'}`}>{msg}</span>}
          {row && (confirmRemove
            ? <span className="ml-auto flex items-center gap-2 text-sm">
                <span className="text-slate-500 dark:text-slate-400">Remove from IL?</span>
                <button onClick={remove} disabled={saving} className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium">Remove</button>
                <button onClick={() => setConfirmRemove(false)} className="px-2 py-1.5 text-slate-500">Keep</button>
              </span>
            : <button onClick={() => setConfirmRemove(true)} title="This housekeeper does not clean Independent Living homes"
                className="ml-auto flex items-center gap-1.5 px-3 py-2 text-sm text-slate-500 hover:text-red-600 rounded-lg">
                <UserMinus size={14} /> Doesn't work IL
              </button>)}
        </div>
      )}
    </div>
  )
}

function TimeOff({ housekeepers, canEdit, onChanged }) {
  const { profile } = useAuth()
  const isHk = housekeepers.some(h => h.id === profile?.id)
  const today = isoDay(new Date())
  const [rows, setRows] = useState([])
  const [f, setF] = useState({ who: isHk ? profile.id : (housekeepers[0]?.id || 'all'), start_date: today, end_date: today, reason: 'vacation', note: '' })
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)
  const byId = Object.fromEntries(housekeepers.map(h => [h.id, h]))

  async function load() {
    const { data } = await supabase.from('il_hk_time_off').select('*')
      .eq('organization_id', profile.organization_id).gte('end_date', today).order('start_date')
    setRows(data || [])
  }
  useEffect(() => { load() }, [])
  const changed = () => { load(); onChanged?.() }

  async function add() {
    if (f.end_date < f.start_date) { setErr('The last day is before the first day.'); return }
    setSaving(true); setErr('')
    const { error } = await supabase.from('il_hk_time_off').insert({
      organization_id: profile.organization_id, profile_id: f.who === 'all' ? null : f.who,
      start_date: f.start_date, end_date: f.end_date, reason: f.reason, note: f.note.trim() || null, created_by: profile.id,
    })
    setSaving(false)
    if (error) { setErr(error.message); return }
    setF(x => ({ ...x, note: '' })); changed()
  }
  async function remove(r) {
    if (!confirm('Remove this time off?')) return
    const { error } = await supabase.from('il_hk_time_off').delete().eq('id', r.id)
    if (error) alert(error.message); else changed()
  }
  const fmt = iso => parseDay(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4">
      <h3 className="font-display font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2 mb-3"><CalendarOff size={16} className="text-slate-400" /> Days off</h3>
      {canEdit && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end mb-4">
          <div className="col-span-2 sm:col-span-1">
            <label className={labelCls}>Who</label>
            <select value={f.who} onChange={e => setF(x => ({ ...x, who: e.target.value }))} className={inputCls}>
              {housekeepers.map(h => <option key={h.id} value={h.id}>{personName(h)}</option>)}
              <option value="all">Everyone (e.g. holiday)</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>First day</label>
            <input type="date" value={f.start_date} onChange={e => setF(x => ({ ...x, start_date: e.target.value, end_date: x.end_date < e.target.value ? e.target.value : x.end_date }))} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Last day</label>
            <input type="date" value={f.end_date} min={f.start_date} onChange={e => setF(x => ({ ...x, end_date: e.target.value }))} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Reason</label>
            <select value={f.reason} onChange={e => setF(x => ({ ...x, reason: e.target.value }))} className={inputCls}>
              {REASONS.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}
            </select>
          </div>
          <button onClick={add} disabled={saving}
            className="flex items-center justify-center gap-1.5 px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg">
            <Plus size={14} /> Add
          </button>
          <input value={f.note} onChange={e => setF(x => ({ ...x, note: e.target.value }))} placeholder="Note (optional)" className={`${inputCls} col-span-2 sm:col-span-5`} />
        </div>
      )}
      {err && <p className="text-sm text-red-600 mb-2">{err}</p>}
      {rows.length === 0 ? <p className="text-sm text-slate-400">No days off coming up.</p> : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map(r => (
            <div key={r.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-200 w-40 truncate">{r.profile_id ? personName(byId[r.profile_id]) || 'Former housekeeper' : 'Everyone'}</span>
              <span className="text-slate-600 dark:text-slate-300 flex-1">
                {fmt(r.start_date)}{r.end_date !== r.start_date && ` to ${fmt(r.end_date)}`}
                <span className="text-slate-400"> · {REASONS.find(x => x.key === r.reason)?.label}{r.note ? ` · ${r.note}` : ''}</span>
              </span>
              {canEdit && <button onClick={() => remove(r)} title="Remove" className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50"><Trash2 size={14} /></button>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// Housekeeping → Independent Living → Availability
export function AvailabilityPanel({ housekeepers, canEdit }) {
  const { profile } = useAuth()
  const [rows, setRows] = useState(null)
  const today = isoDay(new Date())
  const [who, setWho] = useState('')
  const [adding, setAdding] = useState(() => new Set())
  const preview = useDayAvailability({ from: today, to: addDays(today, 34), housekeeper: who || null })

  async function load() {
    const { data } = await supabase.from('il_hk_availability').select('*').eq('organization_id', profile.organization_id)
    setRows(Object.fromEntries((data || []).map(r => [r.profile_id, r])))
    preview.reload()
  }
  useEffect(() => { load() }, [])

  if (!rows) return <div className="text-center py-16 text-slate-400">Loading…</div>
  // Only housekeepers with saved hours work Independent Living; the rest are listed below the cards
  const ordered = [...housekeepers.filter(h => h.id === profile?.id), ...housekeepers.filter(h => h.id !== profile?.id)]
  const ilStaff = ordered.filter(h => rows[h.id] || adding.has(h.id))
  const notIl = ordered.filter(h => !rows[h.id] && !adding.has(h.id))
  const stopAdding = id => setAdding(a => { const n = new Set(a); n.delete(id); return n })

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Set each housekeeper's work days, how many hours of cleaning fit in a day, and days off. Residents and families can only
        request days that are open, and booking warns you when a day is off or full.
      </p>
      {housekeepers.length === 0 && <p className="text-sm text-slate-400">No housekeepers found. Housekeepers are staff in the Housekeeping department.</p>}
      <div className="grid md:grid-cols-2 gap-4">
        {ilStaff.map(h => <HousekeeperCard key={h.id + (rows[h.id] ? '-saved' : '-new')} hk={h} row={rows[h.id]} canEdit={canEdit}
          onSaved={() => { stopAdding(h.id); load() }} onCancel={() => stopAdding(h.id)} />)}
      </div>
      {housekeepers.length > 0 && ilStaff.length === 0 && (
        <p className="text-sm text-amber-700 dark:text-amber-400">Nobody has Independent Living hours yet, so every weekday shows as open. Add IL hours for the housekeepers who clean IL homes.</p>
      )}
      {notIl.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4">
          <h3 className="font-display font-semibold text-slate-800 dark:text-slate-100">Not working Independent Living</h3>
          <p className="text-xs text-slate-400 mt-0.5 mb-3">Housekeeping staff with no IL hours. They are never counted when deciding which days residents can request.</p>
          <div className="flex flex-wrap gap-2">
            {notIl.map(h => (
              <span key={h.id} className="inline-flex items-center gap-2 pl-3 pr-1 py-1 rounded-full border border-slate-200 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-200">
                {personName(h)}
                {canEdit && (
                  <button onClick={() => setAdding(a => new Set(a).add(h.id))} title="Give this housekeeper Independent Living hours"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/40 dark:text-brand-300">
                    <UserPlus size={12} /> Add IL hours
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>
      )}
      <TimeOff housekeepers={ilStaff.length ? ilStaff : housekeepers} canEdit={canEdit} onChanged={preview.reload} />
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <h3 className="font-display font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2"><CheckCircle2 size={16} className="text-green-500" /> What residents will see</h3>
          <div className="flex-1" />
          <select value={who} onChange={e => setWho(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm bg-white dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100">
            <option value="">Everyone</option>
            {(ilStaff.length ? ilStaff : housekeepers).map(h => <option key={h.id} value={h.id}>{personName(h)}</option>)}
          </select>
        </div>
        <DayPicker days={preview.days} from={today} weeks={5} onPick={() => {}} />
        <p className="text-xs text-slate-400 mt-1">Point at a day to see why it's full or not available.</p>
      </div>
    </div>
  )
}
