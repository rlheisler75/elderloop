import { useState, useEffect } from 'react'
import { residentPlace } from '../../lib/residentPlace'
import useListNav from '../../hooks/useListNav'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { useTierAccess } from '../../hooks/useTierAccess'
import {
  Plus, X, Edit2, Trash2, Search, Printer,
  Car, Calendar, Clock, MapPin, Phone, User,
  ChevronLeft, ChevronRight, CheckCircle2,
  AlertCircle, XCircle, Navigation, FileText, Grid3x3, UserX, Columns3
} from 'lucide-react'
import { TRANSPORTATION_STATE_REFS } from '../../lib/transportationStateRefs'
import RegRefBanner from '../../components/ui/RegRefBanner'
import { TripRequestModal, TripRequestList } from '../../components/transportation/TripRequests'
import { useSortable, SortTh } from '../../hooks/useSortable'

// ── Constants ─────────────────────────────────────────────────
const TRIP_STATUSES = [
  { key: 'scheduled',   label: 'Scheduled',   color: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-400 dark:border-blue-900',    dot: 'bg-blue-500' },
  { key: 'in_progress', label: 'In Progress', color: 'bg-brand-50 text-brand-700 border-brand-200 dark:bg-brand-950/50 dark:text-brand-400 dark:border-brand-900', dot: 'bg-brand-500' },
  { key: 'completed',   label: 'Completed',   color: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-950/50 dark:text-green-400 dark:border-green-900', dot: 'bg-green-500' },
  { key: 'cancelled',   label: 'Cancelled',   color: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',dot: 'bg-slate-400' },
  { key: 'no_show',     label: 'No Show',     color: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-400 dark:border-red-900',       dot: 'bg-red-400' },
]

const APPT_TYPES = [
  { key: 'medical',   label: 'Medical' },
  { key: 'dental',    label: 'Dental' },
  { key: 'therapy',   label: 'Therapy' },
  { key: 'vision',    label: 'Vision' },
  { key: 'lab',       label: 'Lab / Tests' },
  { key: 'other',     label: 'Other' },
]

const getStatus  = (key) => TRIP_STATUSES.find(s => s.key === key) || TRIP_STATUSES[0]
const getApptType = (key) => APPT_TYPES.find(t => t.key === key)?.label || key

const fmt12 = (t) => {
  if (!t) return ''
  const [h, m] = t.split(':')
  const hour = parseInt(h)
  return `${hour > 12 ? hour - 12 : hour || 12}:${m} ${hour >= 12 ? 'PM' : 'AM'}`
}

const toDateStr = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
const today = () => toDateStr(new Date())
const addDays = (dateStr, n) => { const d = new Date(dateStr + 'T12:00:00'); d.setDate(d.getDate() + n); return toDateStr(d) }
const fmtShort = (dateStr) => new Date(dateStr + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

// Driver Out notices (driver_absences): who is out on a given day
const outsOn =(absences, dateStr) => (absences || []).filter(a => a.start_date <= dateStr && a.end_date >= dateStr)
const absenceRange = (a) => a.start_date === a.end_date ? fmtShort(a.start_date) : `${fmtShort(a.start_date)} – ${fmtShort(a.end_date)}`

// Week (Sun–Sat) or Work Week (Mon–Fri) containing dateStr
function weekDays(dateStr, workWeek) {
  const dow = new Date(dateStr + 'T12:00:00').getDay()
  const start = addDays(dateStr, workWeek ? (dow === 0 ? 1 : 1 - dow) : -dow)
  return Array.from({ length: workWeek ? 5 : 7 }, (_, i) => addDays(start, i))
}

// ── Driver Out banner (top of the page, every view) ───────────
function DriverOutBanner({ absences, canManage, onAdd, onDelete }) {
  const upcoming = absences.filter(a => a.end_date >= today()).sort((a, b) => a.start_date.localeCompare(b.start_date))
  if (!upcoming.length && !canManage) return null
  return (
    <div className="mb-5 p-4 rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300">
          <UserX size={16} /> Drivers Out
        </div>
        {canManage && (
          <button onClick={onAdd}
            className="flex items-center gap-1 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg">
            <Plus size={13} /> Driver Out
          </button>
        )}
      </div>
      {upcoming.length === 0 ? (
        <p className="text-xs text-amber-700/80 dark:text-amber-400/80 mt-2">No drivers marked out. Add a day off ahead of time so requests and scheduling plan around it.</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {upcoming.map(a => (
            <li key={a.id} className="flex items-start gap-2 text-sm text-amber-900 dark:text-amber-200">
              <span className="font-semibold">{a.driver_name}</span>
              <span>out {absenceRange(a)}{a.start_date <= today() ? ' (today)' : ''}</span>
              {a.note && <span className="text-amber-700 dark:text-amber-400">· {a.note}</span>}
              {canManage && (
                <button onClick={() => onDelete(a)} title="Remove"
                  className="ml-auto text-amber-500 hover:text-red-600"><X size={14} /></button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ── Driver Out form (Transportation Manager) ──────────────────
function DriverOutModal({ driverNames, defaultDate, onClose, onSaved }) {
  const { profile } = useAuth()
  const [form, setForm] = useState({ driver_name: '', start_date: defaultDate || today(), end_date: defaultDate || today(), note: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const save = async () => {
    if (!form.driver_name.trim()) return setError('Enter the driver.')
    if (form.end_date < form.start_date) return setError('The last day can’t be before the first day.')
    setSaving(true); setError('')
    const { error: err } = await supabase.from('driver_absences').insert({
      organization_id: profile.organization_id,
      driver_name: form.driver_name.trim(),
      start_date: form.start_date,
      end_date: form.end_date,
      note: form.note.trim() || null,
      created_by: profile.id,
      created_by_name: `${profile.first_name} ${profile.last_name}`,
    })
    setSaving(false)
    if (err) return setError(err.message)
    onSaved()
  }

  const inputCls = 'w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500'
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2"><UserX size={18} className="text-amber-600" /><h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">Driver Out</h2></div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
        </div>
        <div className="px-6 py-5 space-y-3">
          {error && <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>}
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Driver *</label>
            <input list="driver-names" value={form.driver_name} onChange={e => set('driver_name', e.target.value)} className={inputCls} placeholder="Driver name" />
            <datalist id="driver-names">{driverNames.map(n => <option key={n} value={n} />)}</datalist>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">First day out *</label>
              <input type="date" value={form.start_date} onChange={e => { set('start_date', e.target.value); if (form.end_date < e.target.value) set('end_date', e.target.value) }} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Last day out *</label>
              <input type="date" value={form.end_date} min={form.start_date} onChange={e => set('end_date', e.target.value)} className={inputCls} />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Note</label>
            <input value={form.note} onChange={e => set('note', e.target.value)} className={inputCls} placeholder="e.g. Van 2 only, back at noon" />
          </div>
          <p className="text-xs text-slate-400">Staff see this at the top of Transportation, on the calendars, and when they request a ride. Don’t include medical or personal reasons.</p>
        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 font-medium">Cancel</button>
          <button onClick={save} disabled={saving}
            className="px-5 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg">
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Week / Work Week View ─────────────────────────────────────
function TripWeekView({ trips, absences, days, onDayClick, onTripClick }) {
  const todayStr = today()
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <div className={`grid ${days.length === 5 ? 'grid-cols-5 min-w-[600px]' : 'grid-cols-7 min-w-[760px]'}`}>
          {days.map(ds => {
            const d = new Date(ds + 'T12:00:00')
            const isToday = ds === todayStr
            const dayTrips = trips.filter(t => t.trip_date === ds).sort((a, b) => (a.pickup_time || '').localeCompare(b.pickup_time || ''))
            const outs = outsOn(absences, ds)
            return (
              <div key={ds} className="border-r border-slate-100 dark:border-slate-800 last:border-r-0 flex flex-col">
                <div className={`px-2 py-2 text-center border-b border-slate-100 dark:border-slate-800 ${isToday ? 'bg-brand-50 dark:bg-brand-950/30' : 'bg-slate-50 dark:bg-slate-800'}`}>
                  <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide">{d.toLocaleDateString('en-US', { weekday: 'short' })}</div>
                  <div className={`text-sm font-semibold ${isToday ? 'text-brand-600' : 'text-slate-700 dark:text-slate-200'}`}>{d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</div>
                </div>
                <div onClick={() => onDayClick(ds)} className="flex-1 min-h-[220px] p-1.5 space-y-1 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
                  {outs.map(a => (
                    <div key={a.id} className="text-xs px-1.5 py-1 rounded bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900 truncate" title={a.note || ''}>
                      <UserX size={11} className="inline -mt-0.5 mr-1" />{a.driver_name} out
                    </div>
                  ))}
                  {dayTrips.map(t => {
                    const s = getStatus(t.status)
                    return (
                      <div key={t.id} onClick={e => { e.stopPropagation(); onTripClick(t) }}
                        className={`text-xs px-1.5 py-1 rounded border cursor-pointer hover:opacity-80 ${s.color}`}>
                        <div className="font-semibold">{fmt12(t.pickup_time)}</div>
                        <div className="truncate">{t.resident_name}</div>
                        {t.driver_name && <div className="truncate opacity-75">{t.driver_name}</div>}
                        {t.notes && <div className="truncate italic opacity-75" title={t.notes}>📝 {t.notes}</div>}
                      </div>
                    )
                  })}
                  {dayTrips.length === 0 && outs.length === 0 && <div className="text-xs text-slate-300 dark:text-slate-600 text-center pt-4">No trips</div>}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// ── Status Badge ───────────────────────────────────────────────
function StatusBadge({ status }) {
  const s = getStatus(status)
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${s.color}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  )
}

// ── Trip Sheet Print (single day or a custom date range) ────────
function fmtStamp(ts) {
  return new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function fmtLongDate(dateStr) {
  return new Date(dateStr + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
}

function TripSheetPrint({ allTrips, defaultDate, orgName, onClose }) {
  const [dateFrom, setDateFrom] = useState(defaultDate)
  const [dateTo, setDateTo]     = useState(defaultDate)

  const rangeTrips = allTrips.filter(t => t.trip_date >= dateFrom && t.trip_date <= dateTo && t.status !== 'cancelled')
  const isSingleDay = dateFrom === dateTo

  // Group by date so a multi-day range prints as one section per day,
  // same structure Activities' PrintSchedule uses for a date range.
  const byDate = new Map()
  rangeTrips.forEach(t => {
    if (!byDate.has(t.trip_date)) byDate.set(t.trip_date, [])
    byDate.get(t.trip_date).push(t)
  })
  const sortedDates = Array.from(byDate.keys()).sort()

  // Nursing uses this sheet to get residents ready, so it shows only who,
  // where, and when (no driver, status, or mileage) and leaves out cancelled trips
  const rowsHtml = (dayTrips) => dayTrips.map((t, i) => `
    <tr>
      <td>${i + 1}</td>
      <td><strong>${t.resident_name}</strong>${t.phone ? `<br><small>${t.phone}</small>` : ''}</td>
      <td>${t.unit || '—'}</td>
      <td>${fmt12(t.pickup_time)}</td>
      <td>${t.provider_name || '—'}${t.provider_address ? `<br><small>${t.provider_address}</small>` : ''}</td>
      <td>${t.appointment_time ? fmt12(t.appointment_time) : '—'}</td>
    </tr>${t.notes ? `
    <tr class="note"><td></td><td colspan="5"><em>Note: ${String(t.notes).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</em></td></tr>` : ''}
  `).join('')

  const tableHtml = (dayTrips) => `
    <table>
      <colgroup>
        <col style="width:5%"><col style="width:24%"><col style="width:9%"><col style="width:11%">
        <col style="width:39%"><col style="width:12%">
      </colgroup>
      <thead>
        <tr>
          <th>#</th><th>Resident</th><th>Unit</th><th>Pickup</th><th>Provider</th><th>Appt Time</th>
        </tr>
      </thead>
      <tbody>${rowsHtml(dayTrips)}</tbody>
    </table>`

  const handlePrint = () => {
    const win = window.open('', '_blank')
    win.document.write(`
      <html><head><title>Trip Sheet - ${dateFrom}${isSingleDay ? '' : ' to ' + dateTo}</title>
      <style>
        @page { size: portrait; margin: 0.5in; }
        body { font-family: Arial, sans-serif; padding: 24px; font-size: 12px; }
        h2 { margin: 0; font-size: 18px; }
        .sub { color: #666; margin-bottom: 16px; }
        .day-header { font-weight: bold; font-size: 14px; color: #0c90e1; border-bottom: 2px solid #0c90e1; padding-bottom: 4px; margin: 20px 0 4px; }
        .day-header:first-of-type { margin-top: 0; }
        table { width: 100%; table-layout: fixed; border-collapse: collapse; margin-top: 4px; }
        th { background: #f1f5f9; padding: 6px 8px; text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 2px solid #e2e8f0; word-wrap: break-word; }
        td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; word-wrap: break-word; overflow-wrap: break-word; }
        td small { color: #888; }
        @media print { button { display: none; } body { padding: 0; } }
      </style></head>
      <body>
        <h2>${orgName}</h2>
        <div class="sub">Transportation Trip Sheet &mdash; ${isSingleDay ? fmtLongDate(dateFrom) : `${fmtLongDate(dateFrom)} to ${fmtLongDate(dateTo)}`}</div>
        ${sortedDates.length === 0 ? '<p style="color:#999">No trips in this date range.</p>' : sortedDates.map(d => `
          ${isSingleDay ? '' : `<div class="day-header">${fmtLongDate(d)}</div>`}
          ${tableHtml(byDate.get(d))}
        `).join('')}
        <div style="margin-top:24px; font-size:11px; color:#999;">Printed ${new Date().toLocaleString()} &middot; ElderLoop Transportation</div>
      </body></html>`)
    win.document.close()
    win.print()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">Trip Sheet</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"><X size={20} /></button>
        </div>
        <div className="px-6 py-5">
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">From</label>
              <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">To</label>
              <input type="date" value={dateTo} min={dateFrom} onChange={e => setDateTo(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
          </div>
          <div className="p-4 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-100 dark:border-slate-700 mb-4">
            <div className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              {isSingleDay ? fmtLongDate(dateFrom) : `${fmtLongDate(dateFrom)} – ${fmtLongDate(dateTo)}`}
            </div>
            <div className="text-xs text-slate-500">{rangeTrips.length} trip{rangeTrips.length !== 1 ? 's' : ''} scheduled{!isSingleDay && sortedDates.length > 0 ? ` across ${sortedDates.length} day${sortedDates.length !== 1 ? 's' : ''}` : ''}</div>
          </div>
          <div className="space-y-3 max-h-64 overflow-y-auto">
            {sortedDates.map(d => (
              <div key={d}>
                {!isSingleDay && <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-1">{new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</div>}
                <div className="space-y-2">
                  {byDate.get(d).map((t, i) => (
                    <div key={t.id} className="flex items-center gap-3 text-sm p-2 rounded-lg border border-slate-100 dark:border-slate-800">
                      <span className="text-xs font-bold text-slate-400 w-5">{i + 1}</span>
                      <div className="flex-1">
                        <span className="font-medium text-slate-800 dark:text-slate-100">{t.resident_name}</span>
                        <span className="text-slate-400 ml-2 text-xs">{fmt12(t.pickup_time)} · {getApptType(t.appointment_type)}</span>
                      </div>
                      <StatusBadge status={t.status} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {rangeTrips.length === 0 && <p className="text-slate-400 text-sm text-center py-4">No trips in this date range.</p>}
          </div>
        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 font-medium">Close</button>
          <button onClick={handlePrint} disabled={rangeTrips.length === 0}
            className="flex items-center gap-2 px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-medium rounded-lg transition-colors">
            <Printer size={15} /> Print Sheet
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Trip Modal ─────────────────────────────────────────────────
// ── Resident Lookup ────────────────────────────────────────────
function ResidentLookup({ residents, value, onChange }) {
  const [search, setSearch] = useState(value || '')
  const [open, setOpen]     = useState(false)

  const filtered = residents.filter(r => {
    if (!search) return true
    const q = search.toLowerCase()
    return `${r.first_name} ${r.last_name}`.toLowerCase().includes(q) ||
           r.room?.toLowerCase().includes(q)
  })

  const handleSelect = (r) => {
    const name = `${r.first_name} ${r.last_name}`
    setSearch(name)
    setOpen(false)
    onChange(name, r.room || '', r.phone || '', r.id)
  }

  const shown = filtered.slice(0, 8)
  const nav = useListNav({ items: shown, onPick: handleSelect, open: open && !!search, onClose: () => setOpen(false), resetKey: search })

  return (
    <div className="relative">
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={search}
          onChange={e => { setSearch(e.target.value); setOpen(true); onChange(e.target.value, '', '', null) }}
          onKeyDown={nav.onKeyDown}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Search resident by name or room *"
          className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
        />
      </div>
      {open && search && (
        <div ref={nav.listRef} className="absolute z-50 mt-1 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg max-h-48 overflow-y-auto">
          {shown.map((r, i) => (
            <button key={r.id} type="button" onMouseDown={() => handleSelect(r)} {...nav.rowProps(i)}
              className={`w-full flex items-center justify-between px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 border-b border-slate-50 dark:border-slate-800 last:border-0 text-left ${nav.isActive(i) ? 'bg-brand-50 dark:bg-slate-800' : ''}`}>
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100">{r.first_name} {r.last_name}</span>
              {r.room && <span className="text-xs text-slate-400">{residentPlace(r)}</span>}
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="px-4 py-3 text-sm text-slate-400">No residents found</div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Month Calendar View ────────────────────────────────────────
const MONTH_DAYS  = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December']

function TripMonthCalendar({ trips, absences, year, month, onDayClick, onTripClick }) {
  const today       = new Date()
  const todayStr    = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`
  const firstDay    = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  const cells = []
  for (let i = 0; i < firstDay; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)

  const dateStr = (d) => `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`
  const tripsForDay = (d) => trips.filter(t => t.trip_date === dateStr(d))
    .sort((a,b) => (a.pickup_time||'').localeCompare(b.pickup_time||''))

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
      {/* Below ~630px this scrolls horizontally instead of squishing 7
          columns down to an unreadable width, matching the Activities
          calendar's mobile treatment. */}
      <div className="overflow-x-auto">
        <div className="min-w-[630px]">
          <div className="grid grid-cols-7 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800">
            {MONTH_DAYS.map(d => (
              <div key={d} className="py-2 text-center text-xs font-semibold text-slate-400 uppercase tracking-wide">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {cells.map((d, i) => {
              if (!d) return <div key={`e-${i}`} className="min-h-[100px] border-b border-r border-slate-50 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-800/30" />
              const ds        = dateStr(d)
              const isToday   = ds === todayStr
              const dayTrips  = tripsForDay(d)
              const isPast    = ds < todayStr
              return (
                <div key={d}
                  onClick={() => onDayClick(ds)}
                  className={`min-h-[100px] border-b border-r border-slate-100 dark:border-slate-800 p-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors ${isToday ? 'bg-brand-50 dark:bg-brand-950/30' : isPast ? 'bg-slate-50/50 dark:bg-slate-800/50' : ''}`}>
                  <div className={`text-xs font-semibold mb-1 w-6 h-6 flex items-center justify-center rounded-full ${isToday ? 'bg-brand-600 text-white' : isPast ? 'text-slate-400' : 'text-slate-700 dark:text-slate-300'}`}>
                    {d}
                  </div>
                  <div className="space-y-0.5">
                    {outsOn(absences, ds).map(a => (
                      <div key={a.id} className="text-xs px-1.5 py-0.5 rounded truncate bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900" title={a.note || ''}>
                        <UserX size={10} className="inline -mt-0.5 mr-0.5" />{a.driver_name} out
                      </div>
                    ))}
                    {dayTrips.slice(0, 3).map((t, idx) => {
                      const s = TRIP_STATUSES.find(s => s.key === t.status) || TRIP_STATUSES[0]
                      return (
                        <div key={idx}
                          onClick={e => { e.stopPropagation(); onTripClick(t) }}
                          className={`text-xs px-1.5 py-0.5 rounded truncate cursor-pointer hover:opacity-80 transition-opacity ${s.color} border`}>
                          {t.pickup_time ? t.pickup_time.slice(0,5) : ''} {t.resident_name.split(' ')[1] || t.resident_name}
                        </div>
                      )
                    })}
                    {dayTrips.length > 3 && (
                      <div className="text-xs text-slate-400 pl-1">+{dayTrips.length - 3} more</div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

// fromRequest: a pending trip_requests row to schedule; the form starts from it and
// the request is marked scheduled once the trip is saved.
function TripModal({ trip, fromRequest, vehicles, residents, absences = [], defaultDate, readOnly = false, onClose, onSave }) {
  const { profile } = useAuth()
  const isNew = !trip
  const src = trip || fromRequest
  const [form, setForm] = useState({
    resident_id:      src?.resident_id      || null,
    resident_name:    src?.resident_name    || '',
    unit:             src?.unit             || '',
    phone:            trip?.phone            || residents.find(r => r.id === fromRequest?.resident_id)?.phone || '',
    trip_date:        trip?.trip_date        || fromRequest?.appointment_date || defaultDate || today(),
    pickup_time:      trip?.pickup_time      || '',
    return_time:      trip?.return_time      || '',
    appointment_type: src?.appointment_type || 'medical',
    provider_name:    src?.provider_name    || '',
    provider_address: src?.provider_address || '',
    provider_phone:   src?.provider_phone   || '',
    appointment_time: src?.appointment_time || '',
    driver_name:      trip?.driver_name      || '',
    vehicle_id:       trip?.vehicle_id       || '',
    status:           trip?.status           || 'scheduled',
    actual_pickup:    trip?.actual_pickup    || '',
    actual_return:    trip?.actual_return    || '',
    mileage_start:    trip?.mileage_start    || '',
    mileage_end:      trip?.mileage_end      || '',
    // Billed to the resident through Resident Charges once Completed (20261201_transportation_billing.sql)
    billable:         trip?.billable         || false,
    notes:            trip?.notes            || [fromRequest?.needs && `Needs: ${fromRequest.needs}`, fromRequest?.notes].filter(Boolean).join('\n'),
    // Who asked for the trip: typed (phone/paper requests) or copied from an in-app request
    requested_by:      trip?.requested_by      || fromRequest?.requested_by      || null,
    requested_by_name: trip?.requested_by_name || fromRequest?.requested_by_name || '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSave = async () => {
    if (!form.resident_name.trim() || !form.trip_date || !form.pickup_time) {
      setError('Resident name, date and pickup time are required'); return
    }
    setSaving(true)
    const payload = {
      ...form,
      organization_id: profile.organization_id,
      // scheduled_by / updated_by and their names are stamped by trg_trip_people_stamp
      vehicle_id: form.vehicle_id || null,
      requested_by_name: form.requested_by_name.trim() || null,
      mileage_start: form.mileage_start ? parseInt(form.mileage_start) : null,
      mileage_end:   form.mileage_end   ? parseInt(form.mileage_end)   : null,
      return_time:      form.return_time      || null,
      actual_pickup:    form.actual_pickup    || null,
      actual_return:    form.actual_return    || null,
      appointment_time: form.appointment_time || null,
      updated_at: new Date().toISOString(),
    }
    let err, created
    if (trip?.id) {
      ({ error: err } = await supabase.from('trips').update(payload).eq('id', trip.id))
    } else {
      ({ data: created, error: err } = await supabase.from('trips').insert(payload).select('id').single())
    }
    if (err) { setError(err.message); setSaving(false); return }
    if (fromRequest && created) {
      const { error: reqErr } = await supabase.from('trip_requests').update({
        status: 'scheduled', trip_id: created.id, scheduled_date: form.trip_date, scheduled_pickup: form.pickup_time,
      }).eq('id', fromRequest.id)
      if (reqErr) { setError(`Trip saved, but the request wasn't updated: ${reqErr.message}`); setSaving(false); return }
    }
    onSave()
  }

  const showActuals = ['in_progress','completed'].includes(form.status)
  const outs = outsOn(absences, form.trip_date)
  const driverIsOut = outs.some(a => form.driver_name.trim() && a.driver_name.trim().toLowerCase() === form.driver_name.trim().toLowerCase())

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <div className="flex items-center gap-3">
            <Car size={18} className="text-brand-600" />
            <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">
              {isNew ? (fromRequest ? 'Schedule Requested Trip' : 'Schedule Trip') : `Edit Trip — ${trip.resident_name}`}
            </h2>
            {!isNew && <StatusBadge status={form.status} />}
          </div>
          <button onClick={onClose} className="text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300"><X size={20} /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {error && <div className="px-4 py-2 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-red-700 dark:text-red-400 text-sm">{error}</div>}
          {outs.length > 0 && (
            <div className={`px-4 py-2 rounded-lg text-sm border flex items-start gap-2 ${driverIsOut ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-700 dark:text-red-400' : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300'}`}>
              <UserX size={15} className="mt-0.5 flex-shrink-0" />
              <span>{driverIsOut ? `${form.driver_name.trim()} is out this day. ` : ''}Out {fmtShort(form.trip_date)}: {outs.map(a => a.driver_name + (a.note ? ` (${a.note})` : '')).join(', ')}</span>
            </div>
          )}

          {/* Resident lookup */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">Resident</label>
            <ResidentLookup
              residents={residents}
              value={form.resident_name}
              onChange={(name, unit, phone, id) => { set('resident_name', name); set('unit', unit || ''); set('phone', phone || ''); set('resident_id', id || null) }}
            />
            <input value={form.phone} onChange={e => set('phone', e.target.value)}
              className="w-full mt-2 px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              placeholder="Phone number" />
          </div>

          {/* Who asked for this trip */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5">Requested by</label>
            <input value={form.requested_by_name} onChange={e => set('requested_by_name', e.target.value)} maxLength={120}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              placeholder="Who asked for the ride, e.g. Susan Burke (daughter), Nurse Patricia, the resident" />
          </div>

          {/* Schedule */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">Schedule</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Date *</label>
                <input type="date" value={form.trip_date} onChange={e => set('trip_date', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Pickup *</label>
                <input type="time" value={form.pickup_time} onChange={e => set('pickup_time', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Est. Return</label>
                <input type="time" value={form.return_time} onChange={e => set('return_time', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
            </div>
          </div>

          {/* Appointment */}
          <div className="p-4 bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900 rounded-xl space-y-3">
            <label className="block text-xs font-semibold text-blue-700 dark:text-blue-400 uppercase tracking-wide flex items-center gap-1.5">
              <MapPin size={13} /> Appointment Details
            </label>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Type</label>
                <select value={form.appointment_type} onChange={e => set('appointment_type', e.target.value)}
                  className="w-full px-3 py-2 border border-blue-200 dark:border-blue-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white dark:bg-slate-800 dark:text-slate-100">
                  {APPT_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Appt Time</label>
                <input type="time" value={form.appointment_time} onChange={e => set('appointment_time', e.target.value)}
                  className="w-full px-3 py-2 border border-blue-200 dark:border-blue-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white dark:bg-slate-800 dark:text-slate-100" />
              </div>
            </div>
            <input value={form.provider_name} onChange={e => set('provider_name', e.target.value)}
              className="w-full px-3 py-2 border border-blue-200 dark:border-blue-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white dark:bg-slate-800 dark:text-slate-100"
              placeholder="Provider / Clinic name" />
            <input value={form.provider_address} onChange={e => set('provider_address', e.target.value)}
              className="w-full px-3 py-2 border border-blue-200 dark:border-blue-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white dark:bg-slate-800 dark:text-slate-100"
              placeholder="Address" />
            <input value={form.provider_phone} onChange={e => set('provider_phone', e.target.value)}
              className="w-full px-3 py-2 border border-blue-200 dark:border-blue-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white dark:bg-slate-800 dark:text-slate-100"
              placeholder="Provider phone" />
          </div>

          {/* Driver & Vehicle */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5">Driver</label>
              <input value={form.driver_name} onChange={e => set('driver_name', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                placeholder="Driver name" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5">Vehicle</label>
              <select value={form.vehicle_id} onChange={e => set('vehicle_id', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500">
                <option value="">Select vehicle</option>
                {vehicles.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
          </div>

          {/* Notes for the driver — shown on the calendar, Today's Trips, and the printed sheet */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5">Notes for the driver</label>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none"
              placeholder="e.g. Sister will meet and stay with resident; needs help to the door" />
          </div>

          {/* Status */}
          {!isNew && (
            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">Status</label>
              <div className="flex flex-wrap gap-2">
                {TRIP_STATUSES.map(s => (
                  <button key={s.key} onClick={() => set('status', s.key)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-all ${form.status === s.key ? s.color + ' ring-2 ring-offset-1 ring-brand-400' : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-300'}`}>
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Billable ride: becomes a Resident Charges row when the trip is Completed */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700">
            <label className={`flex items-start gap-2.5 ${readOnly || trip?.billed_at ? '' : 'cursor-pointer'}`}>
              <input type="checkbox" checked={!!form.billable} disabled={readOnly || !!trip?.billed_at}
                onChange={e => set('billable', e.target.checked)} className="w-4 h-4 mt-0.5 rounded text-brand-600" />
              <span>
                <span className="block text-sm font-medium text-slate-700 dark:text-slate-200">Bill the resident for this ride</span>
                <span className="block text-xs text-slate-400 mt-0.5">
                  {trip?.billed_at
                    ? `Billed ${new Date(trip.billed_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} through Resident Charges.`
                    : !form.resident_id
                      ? 'Choose the resident from the list so the charge goes to their account.'
                      : 'When the trip is marked Completed it goes to Resident Charges, at the flat or per-mile rate set there. Per mile uses the odometer readings below.'}
                </span>
              </span>
            </label>
          </div>

          {/* Actuals / Trip Log */}
          {(showActuals || !isNew) && (
            <div className="p-4 bg-green-50 dark:bg-green-950/30 border border-green-100 dark:border-green-900 rounded-xl space-y-3">
              <label className="block text-xs font-semibold text-green-700 dark:text-green-400 uppercase tracking-wide flex items-center gap-1.5">
                <FileText size={13} /> Trip Log
              </label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Actual Pickup</label>
                  <input type="time" value={form.actual_pickup} onChange={e => set('actual_pickup', e.target.value)}
                    className="w-full px-3 py-2 border border-green-200 dark:border-green-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-400 bg-white dark:bg-slate-800 dark:text-slate-100" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Actual Return</label>
                  <input type="time" value={form.actual_return} onChange={e => set('actual_return', e.target.value)}
                    className="w-full px-3 py-2 border border-green-200 dark:border-green-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-400 bg-white dark:bg-slate-800 dark:text-slate-100" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Mileage Start</label>
                  <input type="number" value={form.mileage_start} onChange={e => set('mileage_start', e.target.value)}
                    className="w-full px-3 py-2 border border-green-200 dark:border-green-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-400 bg-white dark:bg-slate-800 dark:text-slate-100"
                    placeholder="Odometer out" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Mileage End</label>
                  <input type="number" value={form.mileage_end} onChange={e => set('mileage_end', e.target.value)}
                    className="w-full px-3 py-2 border border-green-200 dark:border-green-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-400 bg-white dark:bg-slate-800 dark:text-slate-100"
                    placeholder="Odometer in" />
                </div>
              </div>
            </div>
          )}

          {/* Record of who requested, scheduled and last changed the trip */}
          {!isNew && (
            <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1 border-t border-slate-100 dark:border-slate-800 pt-3">
              <div><span className="font-semibold">Requested by:</span> {trip.requested_by_name || 'not recorded'}</div>
              <div><span className="font-semibold">Scheduled by:</span> {trip.scheduled_by_name || 'not recorded'}{trip.created_at && ` · ${fmtStamp(trip.created_at)}`}</div>
              {trip.updated_by_name && trip.updated_at && (new Date(trip.updated_at) - new Date(trip.created_at) > 60000) && (
                <div><span className="font-semibold">Last edited by:</span> {trip.updated_by_name} · {fmtStamp(trip.updated_at)}</div>
              )}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3 flex-shrink-0">
          {readOnly && <span className="mr-auto self-center text-xs text-slate-400">View only. Transportation staff schedule and change trips.</span>}
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 font-medium">{readOnly ? 'Close' : 'Cancel'}</button>
          {!readOnly && (
            <button onClick={handleSave} disabled={saving}
              className="px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-medium rounded-lg transition-colors">
              {saving ? 'Saving...' : isNew ? 'Schedule Trip' : 'Save Changes'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Main Transportation Page ───────────────────────────────────
export default function Transportation() {
  const { profile, organization, canEdit, isViewOnly, can } = useAuth()
  // Tiered communities: everyone views trips; only people in the Transportation
  // department (any level) schedule and change them; only the Transportation
  // Manager deletes. The NHA writes only under Emergency Edit (nha_write_guard).
  const tierAccess = useTierAccess('transportation')
  const canWrite = tierAccess.member && !isViewOnly('transportation')
    && (profile?.role !== 'ceo' || canEdit('transportation'))
  const canEditTrip = () => canWrite
  const canDeleteTrips = tierAccess.atLeast('manager')
  // Driver Out notices: the Transportation Manager adds them (driver_absences RLS)
  const canManageOuts = canWrite && tierAccess.atLeast('manager')
  const [absences, setAbsences]   = useState([])
  const [showOut, setShowOut]     = useState(false)
  // Trip requests: Nursing staff, and anyone whose job role has Transportation Create
  // ("Request a ride", e.g. Receptionist), ask for a ride; Transportation schedules it
  // (trip_can_request() / trip_can_schedule(), 20261022_trip_requests + 20261125_trip_request_permission)
  const nursingAccess = useTierAccess('nursing')
  const canRequest = !canWrite && (nursingAccess.member || can('transportation', 'create'))
  const [requests, setRequests]   = useState([])
  const [showRequest, setShowRequest] = useState(false)
  const [fromRequest, setFromRequest] = useState(null)
  const [trips, setTrips]         = useState([])
  const [vehicles, setVehicles]   = useState([])
  const [residents, setResidents] = useState([])
  const [loading, setLoading]     = useState(true)
  const [selectedDate, setSelectedDate] = useState(today())
  const [search, setSearch]       = useState('')
  const [filterStatus, setFilterStatus] = useState('all')
  const [view, setView]           = useState('day') // 'day' | 'week' | 'workweek' | 'month' | 'list' | 'requests'
  const [calMonth, setCalMonth]   = useState(new Date().getMonth())
  const [calYear, setCalYear]     = useState(new Date().getFullYear())
  const [showModal, setShowModal] = useState(false)
  const [editTrip, setEditTrip]   = useState(null)
  const [showPrint, setShowPrint] = useState(false)

  useEffect(() => { if (organization) fetchAll() }, [organization])

  async function fetchAll() {
    setLoading(true)
    const [tripsRes, vehiclesRes, resRes, reqRes, outRes] = await Promise.all([
      supabase.from('trips').select('*')
        .eq('organization_id', organization.id)
        .order('trip_date', { ascending: true })
        .order('pickup_time', { ascending: true }),
      supabase.from('vehicles').select('*')
        .eq('organization_id', organization.id)
        .eq('is_active', true),
      supabase.from('residents').select('id,first_name,last_name,room,care_level,unit,phone')
        .eq('organization_id', organization.id)
        .eq('is_active', true).order('last_name'),
      // RLS: Transportation sees every request; Nursing sees staff requests; others their own
      supabase.from('trip_requests').select('*')
        .eq('organization_id', organization.id)
        .order('appointment_date', { ascending: true }).limit(200),
      supabase.from('driver_absences').select('*')
        .eq('organization_id', organization.id)
        .gte('end_date', addDays(today(), -120))
        .order('start_date', { ascending: true }),
    ])
    setRequests(reqRes.data || [])
    setAbsences(outRes.data || [])
    setTrips(tripsRes.data || [])
    setResidents(resRes.data || [])
    setVehicles(vehiclesRes.data || [])
    setLoading(false)
  }

  const handleEdit  = (t) => { setEditTrip(t); setFromRequest(null); setShowModal(true) }
  const handleNew   = () => { setEditTrip(null); setFromRequest(null); setShowModal(true) }
  const handleSave  = () => { setShowModal(false); setFromRequest(null); fetchAll() }
  const handleScheduleRequest = (r) => { setEditTrip(null); setFromRequest(r); setShowModal(true) }
  const pendingRequests = requests.filter(r => r.status === 'pending').length
  const showRequestsTab = canWrite || canRequest || requests.length > 0

  const handleDelete = async (id) => {
    if (!confirm('Delete this trip?')) return
    await supabase.from('trips').delete().eq('id', id)
    fetchAll()
  }

  const handleDeleteOut = async (a) => {
    if (!confirm(`Remove ${a.driver_name} out ${absenceRange(a)}?`)) return
    await supabase.from('driver_absences').delete().eq('id', a.id)
    fetchAll()
  }
  const driverNames = [...new Set([...trips.map(t => t.driver_name), ...absences.map(a => a.driver_name)]
    .filter(Boolean).map(n => n.trim()))].sort()
  const isWeekView = view === 'week' || view === 'workweek'
  const shownWeek = weekDays(selectedDate, view === 'workweek')

  const shiftDate = (days) => {
    const d = new Date(selectedDate + 'T12:00:00')
    d.setDate(d.getDate() + days)
    setSelectedDate(toDateStr(d))
  }

  // Day view trips
  const dayTrips = trips
    .filter(t => t.trip_date === selectedDate)
    .sort((a, b) => a.pickup_time.localeCompare(b.pickup_time))

  // List view trips (all, filtered)
  const listTrips = trips.filter(t => {
    const matchSearch = !search || `${t.resident_name} ${t.unit} ${t.provider_name}`.toLowerCase().includes(search.toLowerCase())
    const matchStatus = filterStatus === 'all' || t.status === filterStatus
    return matchSearch && matchStatus
  })

  const tripSort = useSortable(listTrips, {
    resident: t => t.resident_name,
    date: t => t.trip_date,
    pickup: t => t.pickup_time,
    appt: t => getApptType(t.appointment_type),
    driver: t => t.driver_name,
    status: t => t.status,
  })
  // Stats
  const todayTrips    = trips.filter(t => t.trip_date === today())
  const upcomingCount = trips.filter(t => t.trip_date > today() && t.status === 'scheduled').length
  const thisMonth     = trips.filter(t => {
    const d = new Date(t.trip_date + 'T12:00:00')
    const n = new Date()
    return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear()
  }).length

  const stateRef = TRANSPORTATION_STATE_REFS[organization?.compliance_state] || TRANSPORTATION_STATE_REFS.OTHER

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-800 dark:text-slate-100">Transportation</h1>
          <p className="text-slate-500 text-sm mt-0.5">Medical transport scheduling and trip logs</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => setShowPrint(true)}
            className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300 hover:text-brand-600 rounded-xl text-xs sm:text-sm font-medium transition-colors">
            <Printer size={15} /> Trip Sheet
          </button>
          {canRequest && (
            <button onClick={() => setShowRequest(true)}
              className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs sm:text-sm font-medium transition-colors">
              <Plus size={15} /> Request a Ride
            </button>
          )}
          {canWrite && (
            <button onClick={handleNew}
              className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs sm:text-sm font-medium transition-colors">
              <Plus size={15} /> Schedule Trip
            </button>
          )}
        </div>
      </div>

      <DriverOutBanner absences={absences} canManage={canManageOuts}
        onAdd={() => setShowOut(true)} onDelete={handleDeleteOut} />

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {[
          { label: "Today's Trips",  value: todayTrips.length,  color: 'text-brand-600',  bg: 'bg-brand-50 dark:bg-brand-950/40' },
          { label: 'Upcoming',       value: upcomingCount,      color: 'text-blue-600',   bg: 'bg-blue-50 dark:bg-blue-950/40' },
          { label: 'This Month',     value: thisMonth,          color: 'text-green-600',  bg: 'bg-green-50 dark:bg-green-950/40' },
          { label: 'Vehicles',       value: vehicles.length,    color: 'text-slate-600 dark:text-slate-300',  bg: 'bg-slate-100 dark:bg-slate-800' },
        ].map(s => (
          <div key={s.label} className={`${s.bg} rounded-2xl p-4`}>
            <div className={`text-3xl font-display font-bold ${s.color}`}>{s.value}</div>
            <div className="text-slate-500 text-xs mt-1">{s.label}</div>
          </div>
        ))}
      </div>

      <RegRefBanner
        label={`${stateRef.label} Vehicle Accessibility`}
        statute={stateRef.vehicleAccessibility.statute}
        summary={stateRef.vehicleAccessibility.summary}
        confidence={stateRef.vehicleAccessibility.confidence}
        note={stateRef.vehicleAccessibility.note}
      />
      <RegRefBanner
        label={`${stateRef.label} Driver Requirements`}
        statute={stateRef.driverRequirements.statute}
        summary={stateRef.driverRequirements.summary}
        confidence={stateRef.driverRequirements.confidence}
        note={stateRef.driverRequirements.note}
      />
      <RegRefBanner
        label={`${stateRef.label} NEMT Program Structure`}
        statute={stateRef.nemtProgram.statute}
        summary={stateRef.nemtProgram.summary}
        confidence={stateRef.nemtProgram.confidence}
        note={stateRef.nemtProgram.note}
      />

      {/* View toggle */}
      <div className="flex items-center gap-2 mb-5 overflow-x-auto">
        <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
          <button onClick={() => setView('day')}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${view === 'day' ? 'bg-white dark:bg-slate-900 text-brand-700 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
            Day View
          </button>
          <button onClick={() => setView('workweek')}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${view === 'workweek' ? 'bg-white dark:bg-slate-900 text-brand-700 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
            <Columns3 size={13} /> Work Week
          </button>
          <button onClick={() => setView('week')}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${view === 'week' ? 'bg-white dark:bg-slate-900 text-brand-700 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
            <Calendar size={13} /> Week
          </button>
          <button onClick={() => setView('month')}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-sm font-medium transition-all ${view === 'month' ? 'bg-white dark:bg-slate-900 text-brand-700 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
            <Grid3x3 size={13} /> Month
          </button>
          <button onClick={() => setView('list')}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-all ${view === 'list' ? 'bg-white dark:bg-slate-900 text-brand-700 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
            All Trips
          </button>
          {showRequestsTab && (
            <button onClick={() => setView('requests')}
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-sm font-medium transition-all ${view === 'requests' ? 'bg-white dark:bg-slate-900 text-brand-700 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
              Requests
              {pendingRequests > 0 && <span className="text-[10px] font-bold bg-amber-500 text-white rounded-full px-1.5 py-0.5">{pendingRequests}</span>}
            </button>
          )}
        </div>
      </div>

      {/* REQUESTS */}
      {view === 'requests' && (
        <TripRequestList
          requests={[...requests].sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1))}
          canSchedule={canWrite}
          onSchedule={handleScheduleRequest}
          onChanged={fetchAll}
          emptyText={canWrite ? 'No ride requests yet.' : 'You have no ride requests.'} />
      )}

      {/* MONTH VIEW */}
      {view === 'month' && (
        <>
          <div className="flex items-center gap-3 mb-4">
            <button onClick={() => { if (calMonth === 0) { setCalMonth(11); setCalYear(y => y-1) } else setCalMonth(m => m-1) }}
              className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors">
              <ChevronLeft size={18} />
            </button>
            <div className="flex-1 text-center">
              <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100 text-lg">{MONTH_NAMES[calMonth]} {calYear}</h2>
            </div>
            <button onClick={() => { if (calMonth === 11) { setCalMonth(0); setCalYear(y => y+1) } else setCalMonth(m => m+1) }}
              className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors">
              <ChevronRight size={18} />
            </button>
          </div>
          <TripMonthCalendar
            trips={trips}
            absences={absences}
            year={calYear}
            month={calMonth}
            onDayClick={(date) => { if (!canWrite) return; setSelectedDate(date); setEditTrip(null); setShowModal(true) }}
            onTripClick={(trip) => { setEditTrip(trip); setShowModal(true) }}
          />
        </>
      )}

      {/* WEEK / WORK WEEK VIEW */}
      {isWeekView && (
        <>
          <div className="flex items-center gap-3 mb-4">
            <button onClick={() => shiftDate(-7)}
              className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors">
              <ChevronLeft size={18} />
            </button>
            <div className="flex-1 text-center">
              <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100 text-lg">
                {fmtShort(shownWeek[0])} – {fmtShort(shownWeek[shownWeek.length - 1])}
              </h2>
              {!shownWeek.includes(today()) && (
                <button onClick={() => setSelectedDate(today())} className="text-xs text-brand-500 font-medium mt-0.5 hover:underline">This week</button>
              )}
            </div>
            <button onClick={() => shiftDate(7)}
              className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors">
              <ChevronRight size={18} />
            </button>
          </div>
          <TripWeekView
            trips={trips}
            absences={absences}
            days={shownWeek}
            onDayClick={(date) => { if (!canWrite) return; setSelectedDate(date); setEditTrip(null); setFromRequest(null); setShowModal(true) }}
            onTripClick={(trip) => { setEditTrip(trip); setFromRequest(null); setShowModal(true) }}
          />
        </>
      )}

      {/* DAY VIEW */}
      {view === 'day' && (
        <>
          {/* Date nav */}
          <div className="flex items-center gap-3 mb-4">
            <button onClick={() => shiftDate(-1)}
              className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors">
              <ChevronLeft size={18} />
            </button>
            <div className="flex-1 text-center">
              <div className="font-display font-semibold text-slate-800 dark:text-slate-100">
                {new Date(selectedDate + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
              </div>
              {selectedDate === today() && <div className="text-xs text-brand-500 font-medium mt-0.5">Today</div>}
            </div>
            <button onClick={() => shiftDate(1)}
              className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors">
              <ChevronRight size={18} />
            </button>
          </div>

          {/* Also show date picker */}
          <div className="flex justify-center mb-5">
            <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)}
              className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
          </div>

          {outsOn(absences, selectedDate).length > 0 && (
            <div className="mb-4 px-4 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-sm text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <UserX size={15} /> Drivers out: {outsOn(absences, selectedDate).map(a => a.driver_name + (a.note ? ` (${a.note})` : '')).join(', ')}
            </div>
          )}

          {loading ? (
            <div className="text-center py-16 text-slate-400">Loading...</div>
          ) : dayTrips.length === 0 ? (
            <div className="text-center py-16 text-slate-400">
              <Car size={40} className="mx-auto mb-3 opacity-30" />
              <p className="font-display text-lg">No trips scheduled</p>
              <p className="text-sm mt-1">{canWrite ? 'Click "Schedule Trip" to add one.' : canRequest ? 'Need a ride? Click "Request a Ride".' : null}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {dayTrips.map((t, i) => (
                <div key={t.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-5 hover:shadow-md transition-all">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <div className="text-center flex-shrink-0 w-14">
                        <div className="font-display text-lg font-bold text-brand-600">{fmt12(t.pickup_time).split(' ')[0]}</div>
                        <div className="text-xs text-slate-400">{fmt12(t.pickup_time).split(' ')[1]}</div>
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display font-semibold text-slate-800 dark:text-slate-100">{t.resident_name}</span>
                          {t.unit && <span className="text-xs bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-2 py-0.5 rounded-full">Unit {t.unit}</span>}
                          <StatusBadge status={t.status} />
                        </div>
                        <div className="flex flex-wrap gap-3 mt-2 text-xs text-slate-500">
                          <span className="flex items-center gap-1">
                            <MapPin size={11} className="text-slate-400" />
                            {getApptType(t.appointment_type)}{t.provider_name ? ` — ${t.provider_name}` : ''}
                          </span>
                          {t.appointment_time && (
                            <span className="flex items-center gap-1">
                              <Clock size={11} className="text-slate-400" />
                              Appt {fmt12(t.appointment_time)}
                            </span>
                          )}
                          {t.return_time && (
                            <span className="flex items-center gap-1">
                              <Navigation size={11} className="text-slate-400" />
                              Return {fmt12(t.return_time)}
                            </span>
                          )}
                          {t.driver_name && (
                            <span className="flex items-center gap-1">
                              <User size={11} className="text-slate-400" />
                              {t.driver_name}
                            </span>
                          )}
                          {t.phone && (
                            <span className="flex items-center gap-1">
                              <Phone size={11} className="text-slate-400" />
                              {t.phone}
                            </span>
                          )}
                        </div>
                        {(t.requested_by_name || t.scheduled_by_name) && (
                          <div className="text-xs text-slate-400 mt-1">
                            {t.requested_by_name && <>Requested by {t.requested_by_name}</>}
                            {t.requested_by_name && t.scheduled_by_name && ' · '}
                            {t.scheduled_by_name && <>Scheduled by {t.scheduled_by_name}</>}
                          </div>
                        )}
                        {t.provider_address && (
                          <div className="text-xs text-slate-400 mt-1 flex items-center gap-1">
                            <MapPin size={11} /> {t.provider_address}
                          </div>
                        )}
                        {t.mileage_start && t.mileage_end && (
                          <div className="text-xs text-green-600 mt-1 font-medium">
                            {t.mileage_end - t.mileage_start} miles
                          </div>
                        )}
                        {t.billable && (
                          <div className={`text-xs mt-1 font-medium ${t.billed_at ? 'text-green-600' : 'text-amber-600'}`}>
                            {t.billed_at ? '$ Billed' : '$ Billable ride'}
                          </div>
                        )}
                        {t.notes && <div className="text-xs text-slate-400 italic mt-1">{t.notes}</div>}
                      </div>
                    </div>
                    <div className="flex gap-1 flex-shrink-0">
                      <button onClick={() => handleEdit(t)}
                        className="p-2 text-slate-400 hover:text-brand-600 rounded-lg hover:bg-brand-50 dark:hover:bg-brand-950/50 transition-colors"><Edit2 size={14} /></button>
                      {canDeleteTrips && (
                        <button onClick={() => handleDelete(t.id)}
                          className="p-2 text-slate-400 hover:text-red-500 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"><Trash2 size={14} /></button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* LIST VIEW */}
      {view === 'list' && (
        <>
          <div className="flex flex-wrap gap-2 mb-4">
            <div className="relative flex-1 min-w-48">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by resident, unit, or provider..."
                className="w-full pl-9 pr-4 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
            <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
              className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white dark:bg-slate-800 dark:text-slate-100">
              <option value="all">All Statuses</option>
              {TRIP_STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800">
                  <SortTh sort={tripSort} col="resident" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Resident</SortTh>
                  <SortTh sort={tripSort} col="date" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Date</SortTh>
                  <SortTh sort={tripSort} col="pickup" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Pickup</SortTh>
                  <SortTh sort={tripSort} col="appt" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Appointment</SortTh>
                  <SortTh sort={tripSort} col="driver" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Driver</SortTh>
                  <SortTh sort={tripSort} col="status" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Status</SortTh>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {tripSort.rows.map(t => (
                  <tr key={t.id} className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer" onClick={() => handleEdit(t)}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800 dark:text-slate-100 text-sm">{t.resident_name}</div>
                      {t.unit && <div className="text-xs text-slate-400">Unit {t.unit}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {new Date(t.trip_date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{fmt12(t.pickup_time)}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {getApptType(t.appointment_type)}
                      {t.provider_name && <div className="text-slate-400">{t.provider_name}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">{t.driver_name || '—'}</td>
                    <td className="px-4 py-3"><StatusBadge status={t.status} /></td>
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                      {canDeleteTrips && (
                        <button onClick={() => handleDelete(t.id)}
                          className="p-1.5 text-slate-300 hover:text-red-500 rounded-lg transition-colors"><Trash2 size={13} /></button>
                      )}
                    </td>
                  </tr>
                ))}
                {listTrips.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-400 text-sm">No trips found</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-2 text-xs text-slate-400 text-right">{listTrips.length} trip{listTrips.length !== 1 ? 's' : ''}</div>
        </>
      )}

      {/* Modals */}
      {showModal && (
        <TripModal trip={editTrip} fromRequest={fromRequest} vehicles={vehicles} residents={residents}
          absences={absences}
          defaultDate={!editTrip ? selectedDate : undefined}
          readOnly={!canEditTrip(editTrip)}
          onClose={() => { setShowModal(false); setFromRequest(null) }} onSave={handleSave} />
      )}
      {showRequest && (
        <TripRequestModal residents={residents} driverOuts={absences} onClose={() => setShowRequest(false)}
          onSaved={() => { setShowRequest(false); setView('requests'); fetchAll() }} />
      )}
      {showOut && (
        <DriverOutModal driverNames={driverNames} defaultDate={selectedDate >= today() ? selectedDate : today()}
          onClose={() => setShowOut(false)} onSaved={() => { setShowOut(false); fetchAll() }} />
      )}
      {showPrint && (
        <TripSheetPrint allTrips={trips} defaultDate={selectedDate}
          orgName={organization?.name} onClose={() => setShowPrint(false)} />
      )}
    </div>
  )
}
