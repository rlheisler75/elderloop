// IL housekeeping in the resident and family portals (20261130_il_cleaning_portal.sql):
// request a cleaning, see the regular schedule and the visits Housekeeping has booked, and
// cancel one. Portal users read visits through il_portal_visits() / il_portal_schedules(),
// which leave out staff-only fields, and cancel through il_portal_cancel_visit().
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { Plus, X, Repeat, Calendar, Clock, AlertTriangle, CheckCircle2, SprayCan } from 'lucide-react'
import { describeSchedule, fmtTime } from '../../pages/housekeeping/ILSchedules'
import { parseDay } from '../../lib/dates'
import { useDayAvailability, DayPicker, isoDay, addDays } from './ILAvailability'

const STATUS = {
  pending:     { label: 'Requested',   cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400' },
  booked:      { label: 'Scheduled',   cls: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-400' },
  in_progress: { label: 'In progress', cls: 'bg-brand-50 text-brand-700' },
  completed:   { label: 'Done',        cls: 'bg-green-50 text-green-700 dark:bg-green-950/50 dark:text-green-400' },
  cancelled:   { label: 'Cancelled',   cls: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400' },
}

const fmtDay = d => parseDay(d).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
const startsAt = v => new Date(`${v.booked_date}T${(v.booked_time || '08:00').slice(0, 5)}:00`)
const isLate = v => v.status === 'booked' && v.booked_date && (startsAt(v) - Date.now()) < 24 * 3600 * 1000

function RequestModal({ resident, source, profile, orgId, onClose, onSaved }) {
  const [notes, setNotes] = useState('')
  const [day, setDay] = useState(null)
  const [anyDay, setAnyDay] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const tomorrow = addDays(isoDay(new Date()), 1)
  const { days, loading, reload } = useDayAvailability({ from: tomorrow, to: addDays(tomorrow, 27), resident: resident.id })
  const anyOpen = Object.values(days).some(d => d.status === 'open')
  async function submit() {
    if (!day && !anyDay) { setError('Please pick a day, or choose "Any day is fine".'); return }
    setSaving(true); setError('')
    const { error: err } = await supabase.from('il_cleaning_requests').insert({
      organization_id: orgId,
      resident_id: resident.id,
      resident_name: `${resident.last_name}, ${resident.first_name}`,
      unit: resident.unit || resident.room || null,
      request_notes: notes.trim() || 'Cleaning request',
      requested_date: anyDay ? null : day,
      preferred_dates: anyDay ? 'Any day' : null,
      status: 'pending',
      source,
      requested_by: profile.id,
      requested_by_name: `${profile.first_name} ${profile.last_name} (${source === 'family' ? 'Family' : 'Resident'})`,
    })
    setSaving(false)
    if (err) { setError(err.message); setDay(null); reload(); return }
    onSaved()
  }
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-lg max-h-[95vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-semibold text-slate-800 dark:text-slate-100">Request a Cleaning</h2>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"><X size={18} /></button>
        </div>
        <div className="px-5 py-4 space-y-4">
          {error && <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">{error}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Which day?</label>
            {loading ? <div className="py-8 text-center text-slate-400 text-sm">Loading open days…</div> : (
              <div className={anyDay ? 'opacity-40 pointer-events-none' : ''}>
                <DayPicker days={days} from={tomorrow} weeks={4} value={day} onPick={d => { setDay(d); setAnyDay(false) }} strict large />
              </div>
            )}
            {!loading && !anyOpen && <p className="text-sm text-amber-700 mt-2">No open days in the next 4 weeks. Choose "Any day is fine" and Housekeeping will find a time.</p>}
            <label className="flex items-center gap-2 mt-3 text-sm text-slate-700 dark:text-slate-200">
              <input type="checkbox" checked={anyDay} onChange={e => { setAnyDay(e.target.checked); if (e.target.checked) setDay(null) }} />
              Any day is fine
            </label>
            {day && <p className="text-sm font-semibold text-brand-700 dark:text-brand-300 mt-2">You chose {fmtDay(day)}.</p>}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">What would you like done?</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3}
              placeholder="e.g. Kitchen and bathrooms, change the bed linens. Or ask for a regular weekly cleaning."
              className="w-full px-3 py-2.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none" />
          </div>
          <p className="text-xs text-slate-400">Housekeeping will confirm the day. It shows under Upcoming cleanings once it's booked.</p>
        </div>
        <div className="px-5 pb-5 flex gap-2">
          <button onClick={onClose} className="flex-1 py-3 text-sm font-medium text-slate-600 dark:text-slate-300 rounded-xl border border-slate-200 dark:border-slate-700">Cancel</button>
          <button onClick={submit} disabled={saving} className="flex-1 py-3 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-xl">
            {saving ? 'Sending…' : 'Send Request'}
          </button>
        </div>
      </div>
    </div>
  )
}

function CancelModal({ visit, onClose, onDone }) {
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const late = isLate(visit)
  async function go() {
    setSaving(true); setError('')
    const { error: err } = await supabase.rpc('il_portal_cancel_visit', { p_id: visit.id, p_reason: reason })
    setSaving(false)
    if (err) { setError(err.message); return }
    onDone()
  }
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-md">
        <div className="px-5 pt-5 pb-3">
          <h2 className="font-semibold text-slate-800 dark:text-slate-100">Cancel this cleaning?</h2>
          <p className="text-sm text-slate-500 mt-1">
            {visit.booked_date ? `${fmtDay(visit.booked_date)}${visit.booked_time ? ' at ' + fmtTime(visit.booked_time) : ''}` : 'Your cleaning request'}
          </p>
        </div>
        <div className="px-5 space-y-3">
          {error && <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">{error}</div>}
          {late && (
            <div className="flex gap-2 px-3 py-2.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl text-sm text-amber-800 dark:text-amber-300">
              <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" />
              <span>This cleaning is less than 24 hours away. Cancelling now may result in a charge.</span>
            </div>
          )}
          {visit.recurring && <p className="text-xs text-slate-400">Only this visit is cancelled. Your regular schedule stays the same.</p>}
          <textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} maxLength={300}
            placeholder="Reason (optional)"
            className="w-full px-3 py-2.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none" />
        </div>
        <div className="px-5 py-5 flex gap-2">
          <button onClick={onClose} className="flex-1 py-3 text-sm font-medium text-slate-600 dark:text-slate-300 rounded-xl border border-slate-200 dark:border-slate-700">Keep it</button>
          <button onClick={go} disabled={saving} className="flex-1 py-3 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-xl">
            {saving ? 'Cancelling…' : 'Cancel Cleaning'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function PortalHousekeeping({ resident, source, profile, orgId }) {
  const [visits, setVisits] = useState([])
  const [schedules, setSchedules] = useState([])
  const [loading, setLoading] = useState(true)
  const [showRequest, setShowRequest] = useState(false)
  const [cancelling, setCancelling] = useState(null)
  const [notice, setNotice] = useState('')

  async function load() {
    if (!resident?.id) return
    setLoading(true)
    const [v, s] = await Promise.all([
      supabase.rpc('il_portal_visits', { p_resident: resident.id }),
      supabase.rpc('il_portal_schedules', { p_resident: resident.id }),
    ])
    setVisits(v.data || []); setSchedules(s.data || []); setLoading(false)
  }
  useEffect(() => { load() }, [resident?.id])

  const today = new Date(); today.setHours(0, 0, 0, 0)
  const isUpcoming = v => v.booked_date && parseDay(v.booked_date) >= today && ['booked', 'in_progress'].includes(v.status)
  const requested = visits.filter(v => v.status === 'pending')
  const upcoming = visits.filter(isUpcoming)
  const past = visits.filter(v => !isUpcoming(v) && v.status !== 'pending').reverse().slice(0, 10)

  const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm'
  const Badge = ({ s }) => <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS[s]?.cls || ''}`}>{STATUS[s]?.label || s}</span>

  return (
    <div className="space-y-4">
      <button onClick={() => setShowRequest(true)}
        className="w-full flex items-center justify-center gap-2 py-3.5 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-2xl transition-colors">
        <Plus size={18} /> Request a Cleaning
      </button>
      {notice && (
        <div className="flex items-center gap-2 px-3 py-2.5 bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-900 rounded-xl text-sm text-green-800 dark:text-green-300">
          <CheckCircle2 size={16} /> {notice}
        </div>
      )}

      {schedules.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-2">Regular cleaning</h3>
          <div className="space-y-2">
            {schedules.map(s => (
              <div key={s.id} className={`${card} px-4 py-3 flex items-center gap-3`}>
                <Repeat size={18} className="text-brand-500 flex-shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{describeSchedule(s)}</p>
                  {s.duration_hours && <p className="text-xs text-slate-400">About {Number(s.duration_hours)} hour{Number(s.duration_hours) === 1 ? '' : 's'}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {requested.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-2">Waiting to be scheduled</h3>
          <div className="space-y-2">
            {requested.map(v => (
              <div key={v.id} className={`${card} px-4 py-3 flex items-center gap-3`}>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-slate-700 dark:text-slate-200 truncate">{v.request_notes || 'Cleaning request'}</p>
                  <p className="text-xs text-slate-400">{v.requested_date ? `For ${fmtDay(v.requested_date)} · ` : ''}Sent {new Date(v.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</p>
                </div>
                <Badge s="pending" />
                <button onClick={() => setCancelling(v)} className="text-xs font-semibold text-red-600 hover:underline">Cancel</button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-2">Upcoming cleanings</h3>
        {loading ? <div className="text-center py-8 text-slate-400 text-sm">Loading…</div>
          : upcoming.length === 0 ? (
            <div className="text-center py-8 text-slate-400 text-sm bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
              <SprayCan size={28} className="mx-auto mb-2 opacity-30" />No cleanings scheduled.
            </div>
          ) : (
            <div className="space-y-2">
              {upcoming.map(v => (
                <div key={v.id} className={`${card} px-4 py-3 flex items-center gap-3`}>
                  <Calendar size={18} className="text-slate-400 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{fmtDay(v.booked_date)}</p>
                    <p className="text-xs text-slate-400 flex items-center gap-2">
                      {v.booked_time && <span className="flex items-center gap-1"><Clock size={11} />{fmtTime(v.booked_time)}</span>}
                      {v.duration_hours && <span>{Number(v.duration_hours)}h</span>}
                      {v.recurring && <span className="flex items-center gap-1"><Repeat size={11} />Regular</span>}
                    </p>
                  </div>
                  <Badge s={v.status} />
                  {v.status === 'booked' && (
                    <button onClick={() => setCancelling(v)} className="text-xs font-semibold text-red-600 hover:underline">Cancel</button>
                  )}
                </div>
              ))}
            </div>
          )}
        <p className="text-xs text-slate-400 mt-2">Please cancel at least 24 hours ahead. A later cancellation may be charged.</p>
      </div>

      {past.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-2">Recent</h3>
          <div className="space-y-1.5">
            {past.map(v => (
              <div key={v.id} className="flex items-center gap-3 px-4 py-2 text-sm text-slate-500">
                <span className="flex-1">{v.booked_date ? fmtDay(v.booked_date) : 'Request'}</span>
                {v.late_cancel && <span className="text-xs text-amber-600">Late cancel</span>}
                <Badge s={v.status} />
              </div>
            ))}
          </div>
        </div>
      )}

      {showRequest && (
        <RequestModal resident={resident} source={source} profile={profile} orgId={orgId}
          onClose={() => setShowRequest(false)}
          onSaved={() => { setShowRequest(false); setNotice('Request sent. Housekeeping will schedule it.'); load() }} />
      )}
      {cancelling && (
        <CancelModal visit={cancelling} onClose={() => setCancelling(null)}
          onDone={() => { setCancelling(null); setNotice('Cleaning cancelled.'); load() }} />
      )}
    </div>
  )
}
