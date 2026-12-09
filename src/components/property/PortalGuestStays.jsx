// Guest Stays in the resident and family portals (20261207_short_term_rentals.sql).
// Pick a guest apartment, tap the arrival and departure days on a big calendar, enter the
// guests, and send the request; staff approve or decline it in Property Management →
// Short-Term Rentals. Portal logins never read str_stays: open nights come from
// str_portal_busy() (dates only, no names), their own requests from str_portal_my_stays(),
// and requests and cancels go through str_portal_request() / str_portal_cancel().
// 20261210_str_guest_stay_feedback.sql: a stay billed to the resident that someone else asked for
// waits for the resident's OK (str_portal_resident_ok, resident login only); requests ask the
// reason for the visit, how they heard, a tour, and agreement to the rules (str_portal_info);
// approved stays show entry instructions from the day before arrival and a Pay online link.
import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { parseDay } from '../../lib/dates'
import { useAuth } from '../../context/AuthContext'
import { BedDouble, ChevronLeft, ChevronRight, X, CheckCircle2, Users, Clock, AlertTriangle, Plus, KeyRound, CreditCard, HelpCircle } from 'lucide-react'

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return iso(d) }
const nightsBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 86400000)
const fmtLong = s => parseDay(s).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
const fmtShort = s => parseDay(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const fmtTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }
const money = n => `$${Number(n).toFixed(2)}`

const STATUS = {
  requested:   { label: 'Waiting for approval', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  confirmed:   { label: 'Approved',   cls: 'bg-green-100 text-green-800 dark:bg-green-950/60 dark:text-green-300' },
  checked_in:  { label: 'Staying now', cls: 'bg-green-100 text-green-800 dark:bg-green-950/60 dark:text-green-300' },
  checked_out: { label: 'Finished',   cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
  declined:    { label: 'Declined',   cls: 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300' },
  cancelled:   { label: 'Cancelled',  cls: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400' },
}
export const HEARD_ABOUT = ['A resident or family member', 'Our staff', 'Our website', 'Facebook or social media', 'A newsletter or flyer', 'A friend', 'Other']
const inputCls = 'w-full px-4 py-3 text-lg border-2 border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand-500'

// A night is taken when a booking covers it: [check_in, check_out)
const takenSet = busy => {
  const s = new Set()
  for (const b of busy) for (let d = b.check_in; d < b.check_out; d = addDays(d, 1)) s.add(d)
  return s
}

function Calendar({ month, setMonth, taken, start, end, onPick, minDay, maxDay }) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const lead = first.getDay()
  const daysIn = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const cells = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => iso(new Date(month.getFullYear(), month.getMonth(), i + 1)))]
  const canPrev = iso(new Date(month.getFullYear(), month.getMonth(), 0)) >= minDay
  const canNext = iso(new Date(month.getFullYear(), month.getMonth() + 1, 1)) <= maxDay
  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <button disabled={!canPrev} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          className="p-3 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 text-slate-600 dark:text-slate-300" aria-label="Previous month"><ChevronLeft size={24} /></button>
        <h3 className="text-xl font-semibold text-slate-800 dark:text-slate-100">{month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h3>
        <button disabled={!canNext} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          className="p-3 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 text-slate-600 dark:text-slate-300" aria-label="Next month"><ChevronRight size={24} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-sm font-semibold text-slate-500 dark:text-slate-400 mb-1">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d}>{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((d, i) => {
          if (!d) return <div key={`b${i}`} />
          const out = d < minDay || d > maxDay
          const isTaken = taken.has(d)
          // the departure day may be a booked night (they leave that morning)
          const pickable = !out && (!isTaken || (start && !end && d > start))
          const inRange = start && end && d >= start && d <= end
          const edge = d === start || d === end
          return (
            <button key={d} disabled={!pickable} onClick={() => onPick(d)}
              className={`h-12 sm:h-14 rounded-xl text-lg font-semibold transition-colors
                ${edge ? 'bg-brand-600 text-white' : inRange ? 'bg-brand-100 text-brand-800 dark:bg-brand-950/60 dark:text-brand-200'
                  : isTaken && !out ? 'bg-slate-100 text-slate-300 line-through dark:bg-slate-800 dark:text-slate-600'
                  : out ? 'text-slate-300 dark:text-slate-700'
                  : 'bg-green-50 text-slate-800 hover:bg-green-100 dark:bg-green-950/30 dark:text-slate-100 dark:hover:bg-green-950/60'}`}>
              {parseDay(d).getDate()}
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap gap-4 mt-3 text-sm text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-green-50 border border-green-200 dark:bg-green-950/30 dark:border-green-900" />Open</span>
        <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-slate-100 dark:bg-slate-800" />Booked</span>
        <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-brand-600" />Your days</span>
      </div>
    </div>
  )
}

function RequestFlow({ rental, resident, info, isFamily, onClose, onSent }) {
  const tomorrow = addDays(iso(new Date()), 1)
  const maxDay = addDays(iso(new Date()), 365)
  const [month, setMonth] = useState(() => { const d = parseDay(tomorrow); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [busy, setBusy] = useState([])
  const [start, setStart] = useState(null)
  const [end, setEnd] = useState(null)
  const [names, setNames] = useState('')
  const [count, setCount] = useState(1)
  const [phone, setPhone] = useState('')
  const [notes, setNotes] = useState('')
  const [email, setEmail] = useState('')
  const [reason, setReason] = useState('')
  const [heard, setHeard] = useState('')
  const [tour, setTour] = useState(false)
  const [tourName, setTourName] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  const loadBusy = useCallback(async () => {
    const from = iso(new Date(month.getFullYear(), month.getMonth() - 1, 1))
    const to = iso(new Date(month.getFullYear(), month.getMonth() + 3, 1))
    const { data } = await supabase.rpc('str_portal_busy', { p_from: from, p_to: to })
    setBusy((data || []).filter(b => b.rental_id === rental.id))
  }, [month, rental.id])
  useEffect(() => { loadBusy() }, [loadBusy])
  const taken = takenSet(busy)

  function pick(d) {
    setError('')
    if (!start || end || d <= start) { setStart(d); setEnd(null); return }
    // no booked night may sit inside the stay
    for (let x = start; x < d; x = addDays(x, 1)) if (taken.has(x)) { setError('Some nights in between are already booked. Please pick other days.'); return }
    setEnd(d)
  }
  const nights = start && end ? nightsBetween(start, end) : 0
  const tooShort = nights > 0 && nights < rental.min_nights
  const tooLong = nights > 0 && rental.max_nights && nights > rental.max_nights

  async function send() {
    setError('')
    if (!start || !end) return setError('Please tap the day your guests arrive, then the day they leave.')
    if (tooShort) return setError(`This apartment needs at least ${rental.min_nights} nights.`)
    if (tooLong) return setError(`This apartment can be booked for up to ${rental.max_nights} nights.`)
    if (!names.trim()) return setError('Please enter your guests\' names.')
    if (!reason.trim()) return setError('Please tell us the reason for the visit.')
    if (tour && !phone.trim() && !email.trim()) return setError('For a tour, please give the guest\'s phone or email so we can set it up.')
    if (info.rules_text && !agreed) return setError('Please read and agree to the rules and conduct policy.')
    setSending(true)
    const { error: err } = await supabase.rpc('str_portal_request', {
      p_rental: rental.id, p_resident: resident.id, p_check_in: start, p_check_out: end,
      p_guest_names: names.trim(), p_guest_count: Number(count) || 1, p_guest_phone: phone.trim() || null, p_notes: notes.trim() || null,
      p_guest_email: email.trim() || null, p_visit_reason: reason.trim(), p_heard_about: heard || null,
      p_wants_tour: tour, p_tour_contact: tour ? (tourName.trim() || null) : null, p_rules_agreed: agreed,
    })
    setSending(false)
    if (err) { setError(err.message); loadBusy(); return }
    onSent()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-xl max-h-[95vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-xl font-semibold text-slate-800 dark:text-slate-100">Request {rental.name}</h2>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg" aria-label="Close"><X size={22} /></button>
        </div>
        <div className="px-5 py-4 space-y-5">
          <div>
            <p className="text-lg text-slate-700 dark:text-slate-200 mb-3">
              {!start ? <><b>Step 1:</b> tap the day your guests <b>arrive</b>.</> : !end ? <><b>Step 2:</b> tap the day they <b>leave</b>.</> : <>Arrive <b>{fmtLong(start)}</b>, leave <b>{fmtLong(end)}</b> ({nights} night{nights === 1 ? '' : 's'}).</>}
            </p>
            <Calendar month={month} setMonth={setMonth} taken={taken} start={start} end={end} onPick={pick} minDay={tomorrow} maxDay={maxDay} />
            {start && <button onClick={() => { setStart(null); setEnd(null) }} className="mt-2 text-base text-brand-600 dark:text-brand-400 font-medium hover:underline">Start over</button>}
            {(tooShort || tooLong) && <p className="mt-2 text-base text-amber-700 dark:text-amber-400">{tooShort ? `At least ${rental.min_nights} nights, please.` : `Up to ${rental.max_nights} nights, please.`}</p>}
          </div>
          {nights > 0 && rental.nightly_rate != null && !tooShort && !tooLong && (
            <div className="px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 text-lg text-slate-700 dark:text-slate-200">
              {nights} night{nights === 1 ? '' : 's'} × {money(rental.nightly_rate)} = <b>{money(nights * rental.nightly_rate)}</b>
            </div>
          )}
          <div>
            <label className="block text-lg font-medium text-slate-700 dark:text-slate-200 mb-1.5">Guests' names</label>
            <input value={names} onChange={e => setNames(e.target.value)} placeholder="Tom and Ann Smith" className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-lg font-medium text-slate-700 dark:text-slate-200 mb-1.5">How many</label>
              <select value={count} onChange={e => setCount(e.target.value)} className={inputCls}>
                {Array.from({ length: rental.sleeps }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-lg font-medium text-slate-700 dark:text-slate-200 mb-1.5">Their phone</label>
              <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="Optional" className={inputCls} />
            </div>
          </div>
          <div>
            <label className="block text-lg font-medium text-slate-700 dark:text-slate-200 mb-1.5">Their email</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Optional: we'll send them the entry instructions" className={inputCls} />
          </div>
          <div>
            <label className="block text-lg font-medium text-slate-700 dark:text-slate-200 mb-1.5">Reason for the visit</label>
            <input value={reason} onChange={e => setReason(e.target.value)} placeholder="Visiting Mom for her birthday" className={inputCls} />
          </div>
          <div>
            <label className="block text-lg font-medium text-slate-700 dark:text-slate-200 mb-1.5">How did you hear about the guest apartment?</label>
            <select value={heard} onChange={e => setHeard(e.target.value)} className={inputCls}>
              <option value="">Choose one (optional)</option>
              {HEARD_ABOUT.map(x => <option key={x} value={x}>{x}</option>)}
            </select>
          </div>
          <label className="flex items-start gap-3 px-4 py-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 cursor-pointer">
            <input type="checkbox" checked={tour} onChange={e => setTour(e.target.checked)} className="mt-1 w-6 h-6" />
            <span className="text-lg text-slate-700 dark:text-slate-200">Would your guests like a tour of our apartments while they're here?</span>
          </label>
          {tour && (
            <div>
              <label className="block text-lg font-medium text-slate-700 dark:text-slate-200 mb-1.5">Who should we contact about the tour?</label>
              <input value={tourName} onChange={e => setTourName(e.target.value)} placeholder="Name (we'll use the phone or email above)" className={inputCls} />
            </div>
          )}
          <div>
            <label className="block text-lg font-medium text-slate-700 dark:text-slate-200 mb-1.5">Anything we should know?</label>
            <textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional" className={`${inputCls} resize-none`} />
          </div>
          {info.rules_text && (
            <div>
              <p className="text-lg font-medium text-slate-700 dark:text-slate-200 mb-1.5">Rules and conduct</p>
              <div className="max-h-48 overflow-y-auto px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800 text-base text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{info.rules_text}</div>
              <label className="flex items-start gap-3 mt-2 cursor-pointer">
                <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} className="mt-1 w-6 h-6" />
                <span className="text-lg text-slate-700 dark:text-slate-200">My guests and I agree to these rules.</span>
              </label>
            </div>
          )}
          {isFamily && rental.nightly_rate != null && (
            <p className="flex gap-2 px-4 py-3 rounded-xl text-base bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200"><HelpCircle size={18} className="mt-0.5 flex-shrink-0" />If this goes on {resident.first_name || 'the resident'}'s bill, we'll ask {resident.first_name || 'them'} to OK it first.</p>
          )}
          {error && <div className="flex gap-2 px-4 py-3 rounded-xl text-base bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300"><AlertTriangle size={18} className="mt-0.5 flex-shrink-0" />{error}</div>}
          <p className="text-base text-slate-500 dark:text-slate-400">The office will look at your request and let you know. Nothing is booked until it's approved.</p>
          <button onClick={send} disabled={sending} className="w-full py-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xl font-semibold disabled:opacity-50">
            {sending ? 'Sending…' : 'Send Request'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function PortalGuestStays({ resident }) {
  const { profile } = useAuth()
  const [rentals, setRentals] = useState(null)
  const [info, setInfo] = useState({ rules_text: null, payment_url: null })
  const [answering, setAnswering] = useState(null)
  const [stays, setStays] = useState([])
  const [requesting, setRequesting] = useState(null)
  const [cancelling, setCancelling] = useState(null)
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    if (!resident?.id) return
    const [r, s, i] = await Promise.all([
      supabase.rpc('str_portal_rentals'),
      supabase.rpc('str_portal_my_stays', { p_resident: resident.id }),
      supabase.rpc('str_portal_info'),
    ])
    setRentals(r.data || []); setStays(s.data || []); setInfo(i.data?.[0] || { rules_text: null, payment_url: null })
  }, [resident?.id])
  useEffect(() => { load() }, [load])

  async function cancel(stay) {
    const { error } = await supabase.rpc('str_portal_cancel', { p_id: stay.id, p_reason: null })
    setCancelling(null)
    setMsg(error ? error.message : 'Your request was cancelled.')
    load()
  }

  async function answer(stay, ok) {
    setAnswering(stay.id)
    const { error } = await supabase.rpc('str_portal_resident_ok', { p_id: stay.id, p_ok: ok, p_note: null })
    setAnswering(null)
    setMsg(error ? error.message : ok ? 'Thank you. The office will look at the request now.' : 'Thank you. The office will be in touch about paying another way.')
    load()
  }

  if (rentals === null) return <div className="flex justify-center py-16"><div className="w-8 h-8 border-4 border-brand-200 border-t-brand-600 rounded-full animate-spin" /></div>

  const today = iso(new Date())
  const upcoming = stays.filter(s => ['requested', 'confirmed', 'checked_in'].includes(s.status) && s.check_out >= today)
  const past = stays.filter(s => !upcoming.includes(s)).slice(0, 10)

  return (
    <div className="space-y-6">
      {msg && <div className="flex items-center gap-2 px-4 py-3 rounded-xl text-lg bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-300"><CheckCircle2 size={20} />{msg}</div>}

      {upcoming.length > 0 && (
        <section>
          <h2 className="text-xl font-semibold text-slate-800 dark:text-slate-100 mb-3">Your guest stays</h2>
          <div className="space-y-3">
            {upcoming.map(s => (
              <div key={s.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="text-lg font-semibold text-slate-800 dark:text-slate-100">{s.rental_name}</span>
                  <span className={`px-3 py-1 rounded-full text-sm font-semibold ${STATUS[s.status].cls}`}>{STATUS[s.status].label}</span>
                </div>
                <p className="text-lg text-slate-700 dark:text-slate-200">Arrive {fmtLong(s.check_in)}{s.check_in_time ? ` after ${fmtTime(s.check_in_time)}` : ''}</p>
                <p className="text-lg text-slate-700 dark:text-slate-200">Leave {fmtLong(s.check_out)}{s.check_out_time ? ` by ${fmtTime(s.check_out_time)}` : ''}</p>
                <p className="text-base text-slate-500 dark:text-slate-400 mt-1">{s.guest_names}{s.guest_count ? ` (${s.guest_count})` : ''}{s.total != null ? ` · ${s.nights} night${s.nights === 1 ? '' : 's'}, ${money(s.total)}` : ''}</p>
                {s.resident_ok === 'pending' && s.status === 'requested' && (s.can_answer ? (
                  <div className="mt-3 px-4 py-4 rounded-xl border-2 border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800">
                    <p className="text-lg font-semibold text-amber-900 dark:text-amber-200">{s.requested_by_name ? `${s.requested_by_name.replace(/ \((Family|Resident)\)$/, '')} asked for this stay.` : 'Someone asked for this stay.'} May we put it on your bill{s.total != null ? ` (${money(s.total)})` : ''}?</p>
                    <div className="flex flex-wrap gap-3 mt-3">
                      <button disabled={answering === s.id} onClick={() => answer(s, true)} className="px-6 py-3 rounded-xl bg-green-600 hover:bg-green-700 text-white text-lg font-semibold">Yes, that's fine</button>
                      <button disabled={answering === s.id} onClick={() => answer(s, false)} className="px-6 py-3 rounded-xl border-2 border-slate-300 dark:border-slate-600 text-lg font-semibold text-slate-700 dark:text-slate-200">No</button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-base text-amber-700 dark:text-amber-400">Waiting for {resident.first_name || 'the resident'} to OK putting it on their bill.</p>
                ))}
                {s.resident_ok === 'declined' && ['requested'].includes(s.status) && <p className="mt-2 text-base text-slate-600 dark:text-slate-300">{s.can_answer ? 'You said no to the charge.' : `${resident.first_name || 'The resident'} said no to putting it on their bill.`} The office will be in touch about paying another way.</p>}
                {s.arrival && (
                  <div className="mt-3 px-4 py-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200">
                    <p className="flex items-center gap-2 text-lg font-semibold mb-1"><KeyRound size={18} />Entry instructions</p>
                    <p className="text-base whitespace-pre-wrap">{s.arrival}</p>
                  </div>
                )}
                {s.billing === 'outside' && !s.paid && info.payment_url && ['confirmed', 'checked_in'].includes(s.status) && (
                  <a href={info.payment_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-green-600 hover:bg-green-700 text-white text-lg font-semibold"><CreditCard size={20} />Pay online</a>
                )}
                {s.status === 'confirmed' && !s.arrival && <p className="text-base text-slate-500 dark:text-slate-400 mt-2">Entry instructions will show here and be emailed the day before arrival.</p>}
                {s.status === 'requested' && (cancelling === s.id ? (
                  <div className="flex flex-wrap items-center gap-3 mt-3">
                    <span className="text-base text-slate-700 dark:text-slate-200">Cancel this request?</span>
                    <button onClick={() => cancel(s)} className="px-4 py-2 rounded-xl bg-red-600 text-white text-base font-semibold">Yes, cancel</button>
                    <button onClick={() => setCancelling(null)} className="px-4 py-2 rounded-xl border-2 border-slate-200 dark:border-slate-700 text-base text-slate-600 dark:text-slate-300">Keep it</button>
                  </div>
                ) : (
                  <button onClick={() => { setCancelling(s.id); setMsg('') }} className="mt-3 text-base text-red-600 dark:text-red-400 font-medium hover:underline">Cancel request</button>
                ))}
                {s.status === 'confirmed' && <p className="text-base text-slate-500 dark:text-slate-400 mt-2">To change or cancel, please call the front desk.</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="text-xl font-semibold text-slate-800 dark:text-slate-100 mb-3">Guest apartments</h2>
        {rentals.length === 0 ? (
          <p className="text-lg text-slate-500 dark:text-slate-400">No guest apartments can be requested right now. Please call the front desk.</p>
        ) : (
          <div className="space-y-3">
            {rentals.map(r => (
              <div key={r.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 flex items-center justify-center flex-shrink-0"><BedDouble size={24} /></div>
                  <div className="flex-1 min-w-0">
                    <p className="text-lg font-semibold text-slate-800 dark:text-slate-100">{r.name}</p>
                    <p className="text-base text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-4">
                      <span className="inline-flex items-center gap-1"><Users size={16} />Sleeps {r.sleeps}</span>
                      {r.nightly_rate != null && <span>{money(r.nightly_rate)} a night</span>}
                      <span className="inline-flex items-center gap-1"><Clock size={16} />In {fmtTime(r.check_in_time)}, out {fmtTime(r.check_out_time)}</span>
                    </p>
                    {(r.min_nights > 1 || r.max_nights) && <p className="text-base text-slate-500 dark:text-slate-400">{r.min_nights > 1 ? `At least ${r.min_nights} nights` : ''}{r.min_nights > 1 && r.max_nights ? ', ' : ''}{r.max_nights ? `up to ${r.max_nights} nights` : ''}</p>}
                    {r.description && <p className="text-base text-slate-700 dark:text-slate-200 mt-2">{r.description}</p>}
                    {r.house_rules && <p className="text-base text-slate-500 dark:text-slate-400 mt-1"><b>House rules:</b> {r.house_rules}</p>}
                  </div>
                </div>
                <button onClick={() => { setRequesting(r); setMsg('') }} className="mt-4 w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-lg font-semibold">
                  <Plus size={20} />Request a Stay
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {past.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold text-slate-600 dark:text-slate-300 mb-2">Earlier requests</h2>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {past.map(s => (
              <div key={s.id} className="px-5 py-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-base">
                <span className="text-slate-800 dark:text-slate-100 font-medium">{fmtShort(s.check_in)} – {fmtShort(s.check_out)}</span>
                <span className="text-slate-500 dark:text-slate-400">{s.rental_name} · {s.guest_names}</span>
                <span className={`ml-auto px-3 py-0.5 rounded-full text-sm font-semibold ${STATUS[s.status].cls}`}>{STATUS[s.status].label}</span>
                {s.status === 'declined' && s.decline_reason && <p className="w-full text-slate-500 dark:text-slate-400">Reason: {s.decline_reason}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      {requesting && <RequestFlow rental={requesting} resident={resident} info={info} isFamily={profile?.role === 'family'} onClose={() => setRequesting(null)}
        onSent={() => { setRequesting(null); setMsg('Your request was sent. The office will let you know.'); load() }} />}
    </div>
  )
}

// Show the Guest Stays tile only when the community has Property Management and at least one
// rental residents and family may request.
export function useGuestStaysAvailable(enabled) {
  const [ok, setOk] = useState(false)
  useEffect(() => {
    if (!enabled) { setOk(false); return }
    let live = true
    supabase.rpc('str_portal_rentals').then(({ data }) => { if (live) setOk((data || []).length > 0) })
    return () => { live = false }
  }, [enabled])
  return ok
}
