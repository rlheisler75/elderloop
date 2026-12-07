// Housekeeping → Independent Living → My Day: a housekeeper's cleanings for one day, built for
// a phone. Done marks the visit completed with its hours (which sends it to Resident Charges),
// Move picks another day (with availability), requests waiting can be booked in one tap, and
// "Log a cleaning I just did" records a walk-in visit. Replaces logging visits as WorxHub work orders.
import { useState, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { parseDay } from '../../lib/dates'
import { ChevronLeft, ChevronRight, Check, CalendarClock, Phone, Repeat, Plus, Minus, X, Undo2, Inbox, SprayCan } from 'lucide-react'
import { ResidentPicker, fmtTime } from '../../pages/housekeeping/ILSchedules'
import { useDayAvailability, DayPicker, isoDay, addDays, STATUS_TEXT } from './ILAvailability'

const personName = p => p ? `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() : ''
const longDay = iso => parseDay(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
const shortDay = iso => parseDay(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const fmtH = h => `${Number(h)}h`

function Hours({ value, onChange }) {
  return (
    <div className="flex items-center gap-1">
      <button type="button" onClick={() => onChange(Math.max(0.5, value - 0.5))}
        className="w-9 h-9 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"><Minus size={16} /></button>
      <span className="w-12 text-center font-semibold text-slate-800 dark:text-slate-100">{fmtH(value)}</span>
      <button type="button" onClick={() => onChange(Math.min(12, value + 0.5))}
        className="w-9 h-9 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"><Plus size={16} /></button>
    </div>
  )
}

// Choose a day for a visit, showing that housekeeper's open / full / off days.
function MoveModal({ visit, housekeeper, title, onClose, onPicked }) {
  const today = isoDay(new Date())
  const { days, loading } = useDayAvailability({ from: today, to: addDays(today, 41), housekeeper })
  const [pick, setPick] = useState(visit.booked_date && visit.booked_date >= today ? visit.booked_date : null)
  const st = pick && days[pick]
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-lg">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <div>
            <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">{title}</h2>
            <p className="text-sm text-slate-500">{visit.resident_name}</p>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"><X size={18} /></button>
        </div>
        <div className="px-5">
          {loading ? <div className="py-10 text-center text-slate-400 text-sm">Loading…</div>
            : <DayPicker days={days} from={today} weeks={6} value={pick} onPick={setPick} />}
          {st && st.status !== 'open' && (
            <p className="mt-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              {STATUS_TEXT[st.status]}{st.detail ? `: ${st.detail}` : ''}. You can still book it.
            </p>
          )}
        </div>
        <div className="px-5 py-5 flex gap-2">
          <button onClick={onClose} className="flex-1 py-3 text-sm font-medium text-slate-600 dark:text-slate-300 rounded-xl border border-slate-200 dark:border-slate-700">Cancel</button>
          <button onClick={() => onPicked(pick)} disabled={!pick}
            className="flex-1 py-3 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-xl">
            {pick ? `Book ${shortDay(pick)}` : 'Pick a day'}
          </button>
        </div>
      </div>
    </div>
  )
}

function VisitCard({ v, onDone, onUndo, onMove, onOpen, busy }) {
  const [hrs, setHrs] = useState(Number(v.actual_hours || v.duration_hours || 1))
  const done = v.status === 'completed'
  return (
    <div className={`rounded-2xl border shadow-sm p-4 ${done ? 'bg-green-50 border-green-200 dark:bg-green-950/30 dark:border-green-900' : 'bg-white border-slate-100 dark:bg-slate-900 dark:border-slate-800'}`}>
      <button onClick={() => onOpen(v)} className="w-full text-left">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-lg font-semibold text-slate-800 dark:text-slate-100">{v.resident_name}</span>
          {v.schedule_id && <Repeat size={14} className="text-brand-400" title="Regular cleaning" />}
          {v.booked_time && <span className="text-sm text-slate-500">{fmtTime(v.booked_time)}</span>}
        </div>
        {v.unit && <div className="text-sm text-slate-600 dark:text-slate-300">{v.unit}</div>}
        {v.request_notes && v.request_notes !== 'Cleaning' && <div className="text-sm text-slate-500 italic mt-1">{v.request_notes}</div>}
      </button>
      {v.phone && <a href={`tel:${v.phone}`} className="inline-flex items-center gap-1.5 text-sm text-brand-600 mt-1"><Phone size={13} />{v.phone}</a>}
      {done ? (
        <div className="flex items-center gap-3 mt-3">
          <span className="flex items-center gap-1.5 text-green-700 dark:text-green-400 font-semibold"><Check size={18} /> Done · {fmtH(v.actual_hours || v.duration_hours || 1)}</span>
          <div className="flex-1" />
          {!v.billed && (
            <button onClick={() => onUndo(v)} disabled={busy} className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700 px-2 py-1.5">
              <Undo2 size={14} /> Undo
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2 mt-3 flex-wrap">
          <Hours value={hrs} onChange={setHrs} />
          <div className="flex-1" />
          <button onClick={() => onMove(v)} disabled={busy}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300">
            <CalendarClock size={16} /> Move
          </button>
          <button onClick={() => onDone(v, hrs)} disabled={busy}
            className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white font-semibold">
            <Check size={18} /> Done
          </button>
        </div>
      )}
    </div>
  )
}

export default function MyDay({ visits, housekeepers, residents, canEdit, onChanged, onOpen }) {
  const { profile } = useAuth()
  const isHk = housekeepers.some(h => h.id === profile?.id)
  const [who, setWho] = useState(isHk ? profile.id : '')
  const me = who || (isHk ? profile.id : '')
  const [date, setDate] = useState(isoDay(new Date()))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [moving, setMoving] = useState(null)       // { visit, title }
  const [logging, setLogging] = useState(false)
  const [log, setLog] = useState({ resident: null, hours: 1 })
  const today = isoDay(new Date())
  const { days } = useDayAvailability({ from: date, to: date, housekeeper: me || null })
  const dayInfo = days[date]

  const list = useMemo(() => visits
    .filter(v => v.booked_date === date && v.status !== 'cancelled' && v.status !== 'pending')
    .filter(v => !me || v.assigned_to === me || !v.assigned_to)
    .sort((a, b) => (a.status === 'completed') - (b.status === 'completed')
      || (a.booked_time || '99').localeCompare(b.booked_time || '99') || a.resident_name.localeCompare(b.resident_name)),
  [visits, date, me])
  const mine = list.filter(v => !me || v.assigned_to === me)
  const loose = me ? list.filter(v => !v.assigned_to) : []
  const waiting = visits.filter(v => v.status === 'pending')
    .sort((a, b) => (a.requested_date || '9999').localeCompare(b.requested_date || '9999') || a.created_at.localeCompare(b.created_at))
  const hours = mine.reduce((t, v) => t + Number(v.actual_hours || v.duration_hours || 1), 0)
  const doneCount = mine.filter(v => v.status === 'completed').length

  async function update(id, patch) {
    setBusy(true); setErr('')
    const { error } = await supabase.from('il_cleaning_requests').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
    setBusy(false)
    if (error) { setErr(error.message); return false }
    onChanged(); return true
  }
  const done = (v, hrs) => update(v.id, {
    status: 'completed', actual_hours: hrs, completed_at: new Date().toISOString(),
    assigned_to: v.assigned_to || me || profile.id,
  })
  const undo = v => update(v.id, { status: 'booked', actual_hours: null, completed_at: null })
  async function picked(day) {
    const v = moving.visit
    const ok = await update(v.id, {
      booked_date: day, status: v.status === 'pending' ? 'booked' : v.status,
      duration_hours: v.duration_hours || 1, assigned_to: v.assigned_to || me || null,
    })
    if (ok) setMoving(null)
  }
  const bookRequested = v => update(v.id, {
    status: 'booked', booked_date: v.requested_date, duration_hours: v.duration_hours || 1, assigned_to: v.assigned_to || me || null,
  })

  async function saveLog() {
    const r = log.resident
    if (!r) { setErr('Choose the resident.'); return }
    setBusy(true); setErr('')
    const { error } = await supabase.from('il_cleaning_requests').insert({
      organization_id: profile.organization_id, resident_id: r.id, resident_name: r.name,
      unit: r.address || null, phone: r.phone || null, request_notes: 'Cleaning',
      status: 'completed', booked_date: date, duration_hours: log.hours, actual_hours: log.hours,
      completed_at: new Date().toISOString(), assigned_to: me || profile.id,
      source: 'staff', requested_by: profile.id, requested_by_name: `${profile.first_name} ${profile.last_name}`,
    })
    setBusy(false)
    if (error) { setErr(error.message); return }
    setLogging(false); setLog({ resident: null, hours: 1 }); onChanged()
  }

  return (
    <div className="max-w-2xl">
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <button onClick={() => setDate(d => addDays(d, -1))} className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700"><ChevronLeft size={18} /></button>
        <button onClick={() => setDate(today)} className={`px-3 py-2.5 rounded-xl border text-sm font-medium ${date === today ? 'border-brand-600 text-brand-700 dark:text-brand-300' : 'border-slate-200 dark:border-slate-700'}`}>Today</button>
        <button onClick={() => setDate(d => addDays(d, 1))} className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700"><ChevronRight size={18} /></button>
        {!isHk && (
          <select value={who} onChange={e => setWho(e.target.value)}
            className="ml-auto px-3 py-2.5 border border-slate-200 rounded-xl text-sm bg-white dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100">
            <option value="">Everyone</option>
            {housekeepers.map(h => <option key={h.id} value={h.id}>{personName(h)}</option>)}
          </select>
        )}
      </div>
      <h2 className="font-display text-xl font-semibold text-slate-800 dark:text-slate-100">{date === today ? 'Today, ' : ''}{longDay(date)}</h2>
      <p className="text-sm text-slate-500 mb-3">
        {mine.length} cleaning{mine.length === 1 ? '' : 's'} · {fmtH(hours)}{mine.length > 0 && ` · ${doneCount} done`}
      </p>
      {dayInfo && dayInfo.status === 'off' && dayInfo.detail !== 'No housekeeper availability set' && (
        <p className="mb-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900">
          Day off{dayInfo.detail ? `: ${dayInfo.detail}` : ''}.
        </p>
      )}
      {err && <div className="mb-3 px-3 py-2 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">{err}</div>}

      {canEdit && (
        logging ? (
          <div className="mb-4 bg-white dark:bg-slate-900 rounded-2xl border-2 border-brand-200 dark:border-brand-900 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-slate-800 dark:text-slate-100">Log a cleaning I just did</h3>
              <button onClick={() => setLogging(false)} className="text-slate-400"><X size={18} /></button>
            </div>
            <ResidentPicker residents={residents} value={log.resident?.id} onPick={r => setLog(x => ({ ...x, resident: r }))} placeholder="Search by name or address…" />
            <div className="flex items-center gap-3">
              <span className="text-sm text-slate-500">Hours</span>
              <Hours value={log.hours} onChange={h => setLog(x => ({ ...x, hours: h }))} />
              <div className="flex-1" />
              <button onClick={saveLog} disabled={busy || !log.resident}
                className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white font-semibold">
                <Check size={18} /> Save as done
              </button>
            </div>
            <p className="text-xs text-slate-400">Recorded for {shortDay(date)} and sent to Resident Charges for billing.</p>
          </div>
        ) : (
          <button onClick={() => setLogging(true)}
            className="w-full mb-4 flex items-center justify-center gap-2 py-3 rounded-2xl border-2 border-dashed border-brand-200 dark:border-brand-900 text-brand-700 dark:text-brand-300 font-medium hover:bg-brand-50 dark:hover:bg-brand-950/30">
            <Plus size={18} /> Log a cleaning I just did
          </button>
        )
      )}

      {mine.length === 0 ? (
        <div className="text-center py-10 text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
          <SprayCan size={30} className="mx-auto mb-2 opacity-30" />No cleanings booked for this day.
        </div>
      ) : (
        <div className="space-y-3">
          {mine.map(v => (
            <VisitCard key={v.id + v.status} v={v} busy={busy || !canEdit} onOpen={onOpen}
              onDone={done} onUndo={undo} onMove={x => setMoving({ visit: x, title: 'Move to another day' })} />
          ))}
        </div>
      )}

      {loose.length > 0 && (
        <div className="mt-6">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-2">Not assigned to anyone</h3>
          <div className="space-y-2">
            {loose.map(v => (
              <div key={v.id} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 px-4 py-3 flex items-center gap-3">
                <button onClick={() => onOpen(v)} className="flex-1 min-w-0 text-left">
                  <div className="font-medium text-slate-800 dark:text-slate-100">{v.resident_name}</div>
                  {v.unit && <div className="text-xs text-slate-500">{v.unit}</div>}
                </button>
                {canEdit && <button onClick={() => update(v.id, { assigned_to: me })} disabled={busy}
                  className="px-3 py-2 rounded-lg bg-brand-50 text-brand-700 text-sm font-medium dark:bg-brand-950/40 dark:text-brand-300">Take it</button>}
              </div>
            ))}
          </div>
        </div>
      )}

      {waiting.length > 0 && (
        <div className="mt-6">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-2 flex items-center gap-1.5"><Inbox size={13} /> Requests waiting ({waiting.length})</h3>
          <div className="space-y-2">
            {waiting.map(v => (
              <div key={v.id} className="bg-white dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-amber-900 px-4 py-3">
                <button onClick={() => onOpen(v)} className="w-full text-left">
                  <div className="font-medium text-slate-800 dark:text-slate-100">{v.resident_name}</div>
                  <div className="text-xs text-slate-500">
                    {v.requested_date ? `Asked for ${shortDay(v.requested_date)}` : v.preferred_dates ? `Prefers: ${v.preferred_dates}` : 'Any day'}
                    {v.requested_by_name ? ` · from ${v.requested_by_name}` : ''}
                  </div>
                  {v.request_notes && <div className="text-xs text-slate-500 italic mt-0.5">{v.request_notes}</div>}
                </button>
                {canEdit && (
                  <div className="flex gap-2 mt-2">
                    {v.requested_date && v.requested_date >= today && (
                      <button onClick={() => bookRequested(v)} disabled={busy}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium">
                        <Check size={15} /> Book {shortDay(v.requested_date)}
                      </button>
                    )}
                    <button onClick={() => setMoving({ visit: v, title: 'Book a day' })} disabled={busy}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300">
                      <CalendarClock size={15} /> {v.requested_date ? 'Other day' : 'Pick a day'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {moving && (
        <MoveModal visit={moving.visit} title={moving.title} housekeeper={moving.visit.assigned_to || me || null}
          onClose={() => setMoving(null)} onPicked={picked} />
      )}
    </div>
  )
}
