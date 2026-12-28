// Property Management → Short-Term Rentals (20261207_short_term_rentals.sql).
// Guest apartments residents' families can stay in. Staff see a month calendar (one row per
// rental), approve or decline requests from the resident and family portals, enter stays taken
// by phone, block dates, check guests in and out, and (Property managers) set up the rentals and
// who hears about new requests.
//
// The database does the bookkeeping: confirmed stays can't overlap (str_stays_no_overlap), a
// confirmed stay books a turnover clean in Housekeeping for its check-out day and moves or
// cancels it with the stay, a stay billed to the resident becomes a Resident Charges row once
// it's checked out, and decisions bell + email whoever asked.
// 20261210_str_guest_stay_feedback.sql (Brian's answers): a stay billed to a resident who didn't
// ask for it themselves waits for the resident's OK (portal, or staff record it after asking);
// requests carry reason for visit / how they heard / tour (a Marketing lead) / rules agreed;
// rentals hold entry instructions (door codes) emailed the day before arrival; the community's
// rules and conduct text lives in str_settings.rules_text.
import { useState, useEffect, useCallback, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { parseDay } from '../../lib/dates'
import {
  Plus, X, ChevronLeft, ChevronRight, CalendarDays, Inbox, List, Settings, BedDouble, Check, Ban,
  LogIn, LogOut, Undo2, Edit2, SprayCan, Receipt, Users, Phone, AlertTriangle, CheckCircle2, Search, Lock,
  KeyRound, Mail, ScrollText, UserCheck,
} from 'lucide-react'
import { HEARD_ABOUT } from '../../components/property/PortalGuestStays'
import { vehicleText, plateText, PLATE_STATES } from '../../lib/guestVehicle'
import { useSortable, SortTh } from '../../hooks/useSortable'

// ── Dates (calendar days as 'YYYY-MM-DD', never through toISOString) ───────────────────
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const todayIso = () => iso(new Date())
const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return iso(d) }
const diffDays = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 86400000)
const fmtDay = (s, opts = {}) => parseDay(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...opts })
const fmtLong = s => parseDay(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
const fmtRange = (a, b) => `${fmtDay(a)} – ${fmtDay(b)}`
const fmtTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }
const money = n => n == null || n === '' ? '—' : `$${Number(n).toFixed(2)}`
const overlaps = (a1, a2, b1, b2) => a1 < b2 && b1 < a2   // [a1, a2) and [b1, b2)

const LIVE = ['confirmed', 'checked_in', 'checked_out']
const STATUS = {
  requested:   { label: 'Requested',   cls: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900', bar: 'bg-amber-100 border-amber-400 text-amber-900 border-dashed dark:bg-amber-950/60 dark:text-amber-200' },
  confirmed:   { label: 'Confirmed',   cls: 'bg-brand-100 text-brand-700 border-brand-200 dark:bg-brand-950/60 dark:text-brand-300 dark:border-brand-900', bar: 'bg-brand-500 border-brand-600 text-white' },
  checked_in:  { label: 'Checked in',  cls: 'bg-green-100 text-green-700 border-green-200 dark:bg-green-950/50 dark:text-green-400 dark:border-green-900', bar: 'bg-green-600 border-green-700 text-white' },
  checked_out: { label: 'Checked out', cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700', bar: 'bg-slate-400 border-slate-500 text-white dark:bg-slate-600' },
  declined:    { label: 'Declined',    cls: 'bg-red-100 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-400 dark:border-red-900' },
  cancelled:   { label: 'Cancelled',   cls: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700' },
}
const BLOCK_BAR = 'bg-[repeating-linear-gradient(45deg,#cbd5e1_0,#cbd5e1_6px,#e2e8f0_6px,#e2e8f0_12px)] dark:bg-[repeating-linear-gradient(45deg,#334155_0,#334155_6px,#1e293b_6px,#1e293b_12px)] border-slate-400 text-slate-700 dark:text-slate-200'
const BILLING = {
  resident: 'Bill the resident (Resident Charges)',
  outside:  'Paid outside ElderLoop',
  none:     'No charge',
}
const SOURCE = { staff: 'Staff', resident: 'Resident portal', family: 'Family portal' }
const needsOk = s => s.kind === 'stay' && s.billing === 'resident' && s.resident_id && s.resident_ok !== 'approved'
const OK_LABEL = { pending: 'Waiting for the resident\'s OK', approved: 'Resident OK\'d the charge', declined: 'Resident said no to the charge' }

const inputCls = 'w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent bg-white dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100'
const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm'
const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium transition-colors disabled:opacity-50'
const btnPrimary = `${btn} bg-brand-600 hover:bg-brand-700 text-white`
const btnGhost = `${btn} border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800`

const friendly = e => {
  if (!e) return ''
  if (e.code === '23P01') return 'Those nights overlap another booking or blocked dates on this rental. Pick other dates or move the other stay first.'
  if (e.code === '23514' && /dates/.test(e.message)) return 'The departure day has to be after the arrival day.'
  return e.message
}

function Badge({ status }) {
  const s = STATUS[status]
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${s?.cls || ''}`}>{s?.label || status}</span>
}

function Modal({ title, onClose, children, wide }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className={`bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} max-h-[92vh] flex flex-col`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <h2 className="font-semibold text-slate-800 dark:text-slate-100" style={{ fontFamily: '"Playfair Display", serif' }}>{title}</h2>
          <button onClick={onClose} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"><X size={18} className="text-slate-400" /></button>
        </div>
        <div className="overflow-y-auto flex-1 px-6 py-5">{children}</div>
      </div>
    </div>
  )
}

function Field({ label, children, span, hint }) {
  return (
    <div className={span ? 'sm:col-span-2' : ''}>
      <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">{label}</label>
      {children}
      {hint && <p className="text-xs text-slate-400 mt-1">{hint}</p>}
    </div>
  )
}

function ErrorBox({ children }) {
  if (!children) return null
  return <div className="mb-4 px-3 py-2 rounded-xl text-sm bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300">{children}</div>
}

// ── Stay / block form ──────────────────────────────────────────────────────────────
function StayForm({ stay, start, rentals, stays, residents, orgId, onClose, onSaved }) {
  const editing = !!stay?.id
  const first = rentals.find(r => r.id === (stay?.rental_id || start?.rental_id)) || rentals[0]
  const [kind, setKind] = useState(stay?.kind || start?.kind || 'stay')
  const [f, setF] = useState(() => {
    const ci = stay?.check_in || start?.check_in || addDays(todayIso(), 1)
    return {
      rental_id: first?.id || '',
      check_in: ci,
      // a block is edited as first and last blocked day
      check_out: stay?.check_out
        ? (stay.kind === 'block' ? addDays(stay.check_out, -1) : stay.check_out)
        : (start?.kind === 'block' ? ci : addDays(ci, Math.max(first?.min_nights || 1, 1))),
      guest_names: stay?.guest_names || '',
      guest_count: stay?.guest_count || 1,
      guest_phone: stay?.guest_phone || '',
      resident_id: stay?.resident_id || '',
      billing: stay?.billing || first?.default_billing || 'resident',
      nightly_rate: stay?.nightly_rate ?? first?.nightly_rate ?? '',
      staff_notes: stay?.staff_notes || '',
      block_reason: stay?.block_reason || '',
      guest_email: stay?.guest_email || '',
      visit_reason: stay?.visit_reason || '',
      heard_about: stay?.heard_about || '',
      wants_tour: !!stay?.wants_tour,
      tour_contact_name: stay?.tour_contact_name || '',
      arrival_note: stay?.arrival_note || '',
      vehicle_year: stay?.vehicle_year || '',
      vehicle_make: stay?.vehicle_make || '',
      vehicle_model: stay?.vehicle_model || '',
      vehicle_plate_state: stay?.vehicle_plate_state || '',
      vehicle_plate: stay?.vehicle_plate || '',
      resident_agreed: stay?.resident_ok === 'approved',
    }
  })
  const [resSearch, setResSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [billingPicked, setBillingPicked] = useState(editing)   // a payment chosen by hand survives changing the rental
  const set = (k, v) => { setError(''); setF(p => ({ ...p, [k]: v })) }
  const rental = rentals.find(r => r.id === f.rental_id)
  const locked = !!stay?.billed_at
  const isBlock = kind === 'block'
  const checkOut = isBlock ? addDays(f.check_out, 1) : f.check_out
  const nights = f.check_in && checkOut ? diffDays(f.check_in, checkOut) : 0
  const clash = stays.find(s => s.id !== stay?.id && s.rental_id === f.rental_id && LIVE.includes(s.status)
    && overlaps(s.check_in, s.check_out, f.check_in, checkOut))

  const pickRental = id => {
    const r = rentals.find(x => x.id === id)
    setF(p => ({ ...p, rental_id: id, nightly_rate: editing ? p.nightly_rate : (r?.nightly_rate ?? ''), billing: billingPicked ? p.billing : (r?.default_billing || p.billing) }))
  }
  const resList = residents.filter(r => !resSearch || `${r.first_name} ${r.last_name} ${r.unit || ''}`.toLowerCase().includes(resSearch.toLowerCase())).slice(0, 50)
  const chosenRes = residents.find(r => r.id === f.resident_id)

  async function save() {
    setError('')
    if (!f.rental_id) return setError('Pick a rental.')
    if (nights < 1) return setError(isBlock ? 'The last blocked day can\'t be before the first.' : 'The departure day has to be after the arrival day.')
    if (!isBlock) {
      if (!f.guest_names.trim()) return setError('Enter the guests\' names.')
      if (f.billing === 'resident' && !f.resident_id) return setError('Pick the resident to bill, or choose another way to pay.')
      if (rental && Number(f.guest_count) > rental.sleeps) return setError(`${rental.name} sleeps up to ${rental.sleeps}.`)
      if (f.guest_email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.guest_email.trim())) return setError('Check the guest\'s email address.')
      if (f.wants_tour && !f.guest_phone.trim() && !f.guest_email.trim()) return setError('For a tour, add the guest\'s phone or email.')
      if (String(f.vehicle_year).trim() && !/^(19|20)\d\d$/.test(String(f.vehicle_year).trim())) return setError('Enter the vehicle year as 4 digits, or leave it blank.')
    } else if (!f.block_reason.trim()) return setError('Say why these days are blocked (for example "Painting").')
    setSaving(true)
    const row = isBlock
      ? { rental_id: f.rental_id, check_in: f.check_in, check_out: checkOut, block_reason: f.block_reason.trim(), staff_notes: f.staff_notes.trim() || null }
      : {
          rental_id: f.rental_id, check_in: f.check_in, check_out: checkOut,
          guest_names: f.guest_names.trim(), guest_count: Number(f.guest_count) || 1, guest_phone: f.guest_phone.trim() || null,
          resident_id: f.resident_id || null, billing: f.billing,
          nightly_rate: f.billing === 'none' || f.nightly_rate === '' ? null : Number(f.nightly_rate),
          staff_notes: f.staff_notes.trim() || null,
          guest_email: f.guest_email.trim().toLowerCase() || null, visit_reason: f.visit_reason.trim() || null,
          heard_about: f.heard_about || null, wants_tour: f.wants_tour, tour_contact_name: f.wants_tour ? (f.tour_contact_name.trim() || null) : null,
          arrival_note: f.arrival_note.trim() || null,
          vehicle_year: Number(f.vehicle_year) || null, vehicle_make: f.vehicle_make.trim() || null, vehicle_model: f.vehicle_model.trim() || null,
          vehicle_plate_state: f.vehicle_plate_state || null, vehicle_plate: f.vehicle_plate.trim().toUpperCase() || null,
        }
    const askOk = !isBlock && f.billing === 'resident' && f.resident_id
    if (askOk && (f.resident_agreed || !editing)) row.resident_ok = f.resident_agreed ? 'approved' : 'pending'
    const { error: err } = editing
      ? await supabase.from('str_stays').update(row).eq('id', stay.id)
      // without the resident's OK, a stay on their bill waits as a request
      : await supabase.from('str_stays').insert({ ...row, organization_id: orgId, kind, status: askOk && !f.resident_agreed ? 'requested' : 'confirmed', source: 'staff' })
    setSaving(false)
    if (err) return setError(friendly(err))
    onSaved()
  }

  return (
    <Modal title={editing ? (isBlock ? 'Edit Blocked Dates' : 'Edit Stay') : 'New Stay'} onClose={onClose} wide>
      <ErrorBox>{error}</ErrorBox>
      {locked && <div className="mb-4 flex gap-2 px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300"><Lock size={15} className="mt-0.5" />Billed in Resident Charges, so the dates, rate and billing can't change.</div>}
      {!editing && (
        <div className="flex gap-1 mb-5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl w-fit">
          {[['stay', 'Guest stay'], ['block', 'Block dates']].map(([k, l]) => (
            <button key={k} onClick={() => { setKind(k); if (k === 'block') set('check_out', f.check_in) }}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium ${kind === k ? 'bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-300 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>{l}</button>
          ))}
        </div>
      )}
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Rental" span>
          <select value={f.rental_id} onChange={e => pickRental(e.target.value)} disabled={locked} className={inputCls}>
            {rentals.map(r => <option key={r.id} value={r.id}>{r.name}{r.is_active ? '' : ' (not in use)'}</option>)}
          </select>
        </Field>
        <Field label={isBlock ? 'First day blocked' : 'Arrive'}>
          <input type="date" value={f.check_in} disabled={locked} onChange={e => {
            const v = e.target.value
            setF(p => ({ ...p, check_in: v, check_out: p.check_out && p.check_out > v ? p.check_out : (isBlock ? v : addDays(v, Math.max(rental?.min_nights || 1, 1))) }))
          }} className={inputCls} />
        </Field>
        <Field label={isBlock ? 'Last day blocked' : 'Leave'} hint={!isBlock && rental ? `Check-in ${fmtTime(rental.check_in_time)}, check-out ${fmtTime(rental.check_out_time)}` : null}>
          <input type="date" value={f.check_out} min={isBlock ? f.check_in : addDays(f.check_in, 1)} disabled={locked} onChange={e => set('check_out', e.target.value)} className={inputCls} />
        </Field>
        {clash && (
          <div className="sm:col-span-2 flex gap-2 px-3 py-2 rounded-xl text-sm bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300">
            <AlertTriangle size={15} className="mt-0.5 flex-shrink-0" />
            Overlaps {clash.kind === 'block' ? `blocked dates (${clash.block_reason || 'blocked'})` : `${clash.guest_names || 'another stay'}`}, {fmtRange(clash.check_in, clash.check_out)}.
          </div>
        )}
        {isBlock ? (
          <Field label="Reason" span>
            <input value={f.block_reason} onChange={e => set('block_reason', e.target.value)} placeholder="Painting, owner use, repairs…" className={inputCls} />
          </Field>
        ) : <>
          <Field label="Guests' names" span>
            <input value={f.guest_names} onChange={e => set('guest_names', e.target.value)} placeholder="Tom and Ann Simmons" className={inputCls} />
          </Field>
          <Field label="How many guests">
            <input type="number" min="1" max={rental?.sleeps || 20} value={f.guest_count} onChange={e => set('guest_count', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Guest phone">
            <input value={f.guest_phone} onChange={e => set('guest_phone', e.target.value)} placeholder="Optional" className={inputCls} />
          </Field>
          <Field label="Payment">
            <select value={f.billing} disabled={locked} onChange={e => { setBillingPicked(true); set('billing', e.target.value) }} className={inputCls}>
              {Object.entries(BILLING).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Rate per night" hint={f.billing !== 'none' && nights > 0 && f.nightly_rate !== '' ? `${nights} night${nights === 1 ? '' : 's'} × ${money(f.nightly_rate)} = ${money(nights * Number(f.nightly_rate))}` : `${nights} night${nights === 1 ? '' : 's'}`}>
            <input type="number" min="0" step="0.01" value={f.billing === 'none' ? '' : f.nightly_rate} disabled={locked || f.billing === 'none'} onChange={e => set('nightly_rate', e.target.value)} placeholder={f.billing === 'none' ? 'No charge' : 'Not set'} className={inputCls} />
          </Field>
          <Field label={f.billing === 'resident' ? 'Resident to bill' : 'Visiting resident (optional)'} span
            hint={f.billing === 'resident' ? 'Whose guests these are. The stay goes on their bill.' : 'Whose guests these are, if they are visiting someone. Leave blank if not.'}>
            {chosenRes ? (
              <div className="flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm">
                <span className="text-slate-800 dark:text-slate-100">{chosenRes.last_name}, {chosenRes.first_name}{chosenRes.unit ? <span className="text-slate-400"> · {chosenRes.unit}</span> : null}</span>
                {!locked && <button onClick={() => set('resident_id', '')} className="text-xs text-red-600 hover:underline">Change</button>}
              </div>
            ) : (
              <div>
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input value={resSearch} onChange={e => setResSearch(e.target.value)} placeholder="Search residents…" className={`${inputCls} pl-8`} />
                </div>
                {resSearch && (
                  <div className="mt-1 max-h-44 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                    {resList.length === 0 ? <p className="px-3 py-2 text-sm text-slate-400">No match</p> : resList.map(r => (
                      <button key={r.id} onClick={() => { set('resident_id', r.id); setResSearch('') }}
                        className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200">
                        {r.last_name}, {r.first_name}{r.unit ? <span className="text-slate-400"> · {r.unit}</span> : null}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Field>
          {f.billing === 'resident' && f.resident_id && (!editing || stay?.resident_ok !== 'approved' || stay?.resident_id !== f.resident_id) && (
            <label className="sm:col-span-2 flex items-start gap-2 px-3 py-2 rounded-xl text-sm bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200">
              <input type="checkbox" className="mt-0.5" checked={f.resident_agreed} onChange={e => set('resident_agreed', e.target.checked)} />
              <span><b>{chosenRes ? `${chosenRes.first_name} ${chosenRes.last_name}` : 'The resident'} agreed</b> to put this stay on their bill (I asked them in person or by phone).
                {!f.resident_agreed && <span className="block text-xs mt-0.5">Without it, the stay is saved as a request and {chosenRes?.first_name || 'they'} {chosenRes ? 'is' : 'are'} asked in their portal (if they have a login).</span>}</span>
            </label>
          )}
          <Field label="Guest email" hint="Gets the entry instructions the day before arrival.">
            <input type="email" value={f.guest_email} onChange={e => set('guest_email', e.target.value)} placeholder="Optional" className={inputCls} />
          </Field>
          <Field label="Reason for the visit">
            <input value={f.visit_reason} onChange={e => set('visit_reason', e.target.value)} placeholder="Birthday visit" className={inputCls} />
          </Field>
          <Field label="How they heard about it">
            <select value={f.heard_about} onChange={e => set('heard_about', e.target.value)} className={inputCls}>
              <option value="">-</option>
              {[...HEARD_ABOUT, ...(f.heard_about && !HEARD_ABOUT.includes(f.heard_about) ? [f.heard_about] : [])].map(x => <option key={x} value={x}>{x}</option>)}
            </select>
          </Field>
          <Field label="Tour">
            <label className="flex items-center gap-2 py-2 text-sm text-slate-700 dark:text-slate-200">
              <input type="checkbox" checked={f.wants_tour} disabled={!!stay?.tour_lead_id} onChange={e => set('wants_tour', e.target.checked)} />Wants a tour of our apartments{stay?.tour_lead_id ? ' (lead made)' : ''}
            </label>
          </Field>
          {f.wants_tour && !stay?.tour_lead_id && (
            <Field label="Tour contact" span hint="Creates a Marketing lead with the guest phone or email.">
              <input value={f.tour_contact_name} onChange={e => set('tour_contact_name', e.target.value)} placeholder="Name (blank = the first guest)" className={inputCls} />
            </Field>
          )}
          <Field label="Vehicle (optional)" span hint="Security sees this at the top of their page until the stay is checked out.">
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
              <input aria-label="Vehicle year" inputMode="numeric" maxLength={4} value={f.vehicle_year} onChange={e => set('vehicle_year', e.target.value)} placeholder="Year" className={inputCls} />
              <input aria-label="Vehicle make" maxLength={40} value={f.vehicle_make} onChange={e => set('vehicle_make', e.target.value)} placeholder="Make" className={`${inputCls} sm:col-span-2`} />
              <input aria-label="Vehicle model" maxLength={40} value={f.vehicle_model} onChange={e => set('vehicle_model', e.target.value)} placeholder="Model" className={`${inputCls} col-span-2 sm:col-span-3`} />
              <select aria-label="License plate state" value={f.vehicle_plate_state} onChange={e => set('vehicle_plate_state', e.target.value)} className={`${inputCls} sm:col-span-2`}>
                <option value="">Plate state</option>
                {PLATE_STATES.map(x => <option key={x} value={x}>{x}</option>)}
              </select>
              <input aria-label="License plate number" maxLength={15} value={f.vehicle_plate} onChange={e => set('vehicle_plate', e.target.value)} placeholder="Plate number" className={`${inputCls} sm:col-span-4 uppercase placeholder:normal-case`} />
            </div>
          </Field>
          <Field label="Entry note for this stay" span hint="Added to the rental's entry instructions for this stay only (for example a one-time code).">
            <textarea rows={2} value={f.arrival_note} onChange={e => set('arrival_note', e.target.value)} className={`${inputCls} resize-none`} />
          </Field>
        </>}
        <Field label="Office notes" span hint="Staff only. Never shown to residents or family.">
          <textarea rows={2} value={f.staff_notes} onChange={e => set('staff_notes', e.target.value)} className={`${inputCls} resize-none`} />
        </Field>
      </div>
      {!editing && !isBlock && <p className="text-xs text-slate-400 mt-4">A stay entered here is confirmed right away (unless it waits for the resident's OK), and Housekeeping gets a turnover clean for the check-out day.</p>}
      <div className="flex justify-end gap-3 mt-6">
        <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl">Cancel</button>
        <button onClick={save} disabled={saving} className={btnPrimary}>{saving ? 'Saving…' : editing ? 'Save' : isBlock ? 'Block Dates' : 'Book Stay'}</button>
      </div>
    </Modal>
  )
}

// ── Stay detail + actions ──────────────────────────────────────────────────────────
function StayDetail({ stay, rental, canDelete, onClose, onEdit, onChanged }) {
  const [mode, setMode] = useState(null)           // 'decline' | 'cancel' | 'paid' | 'res_no'
  const [sent, setSent] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const isBlock = stay.kind === 'block'
  const today = todayIso()

  async function update(patch) {
    setBusy(true); setError('')
    const { error: err } = await supabase.from('str_stays').update(patch).eq('id', stay.id)
    setBusy(false)
    if (err) return setError(friendly(err))
    onChanged()
  }
  async function sendArrival() {
    setBusy(true); setError(''); setSent('')
    const { data, error: err } = await supabase.rpc('str_send_arrival_now', { p_stay: stay.id })
    setBusy(false)
    if (err) return setError(friendly(err))
    setSent(`Entry instructions emailed (${data} ${data === 1 ? 'person' : 'people'}).`)
  }
  async function remove() {
    if (!confirm('Delete this entry for good? Cancelling keeps a record instead.')) return
    setBusy(true)
    const { error: err } = await supabase.from('str_stays').delete().eq('id', stay.id)
    setBusy(false)
    if (err) return setError(friendly(err))
    onChanged()
  }

  const Row = ({ k, children }) => children ? (
    <div className="flex gap-3 py-1.5 text-sm"><span className="w-32 flex-shrink-0 text-slate-400">{k}</span><span className="text-slate-800 dark:text-slate-100 min-w-0">{children}</span></div>
  ) : null

  return (
    <Modal title={isBlock ? 'Blocked Dates' : 'Guest Stay'} onClose={onClose}>
      <ErrorBox>{error}</ErrorBox>
      <div className="flex items-center gap-2 mb-3">
        <span className="font-semibold text-slate-800 dark:text-slate-100">{rental?.name}</span>
        {isBlock ? <span className="text-xs px-2 py-0.5 rounded-full border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300">Blocked</span> : <Badge status={stay.status} />}
      </div>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {isBlock ? <>
          <Row k="Days">{fmtLong(stay.check_in)} – {fmtLong(addDays(stay.check_out, -1))}</Row>
          <Row k="Reason">{stay.block_reason}</Row>
        </> : <>
          <Row k="Arrive">{fmtLong(stay.check_in)}{rental?.check_in_time ? ` after ${fmtTime(rental.check_in_time)}` : ''}</Row>
          <Row k="Leave">{fmtLong(stay.check_out)}{rental?.check_out_time ? ` by ${fmtTime(rental.check_out_time)}` : ''}</Row>
          <Row k="Nights">{stay.nights}</Row>
          <Row k="Guests">{stay.guest_names}{stay.guest_count ? ` (${stay.guest_count})` : ''}</Row>
          <Row k="Guest phone">{stay.guest_phone}</Row>
          <Row k="Vehicle">{[vehicleText(stay), plateText(stay)].filter(Boolean).join(' · ')}</Row>
          <Row k="Resident">{stay.resident_name}</Row>
          <Row k="Asked by">{stay.requested_by_name ? `${stay.requested_by_name} · ${SOURCE[stay.source]}` : SOURCE[stay.source]}</Row>
          <Row k="Their note">{stay.request_notes}</Row>
          <Row k="Guest email">{stay.guest_email}</Row>
          <Row k="Reason for visit">{stay.visit_reason}</Row>
          <Row k="Heard about it">{stay.heard_about}</Row>
          <Row k="Tour">{stay.wants_tour ? <span className="inline-flex items-center gap-1">Wants a tour{stay.tour_contact_name ? ` (${stay.tour_contact_name})` : ''}{stay.tour_lead_id ? <> · <a href="/app/marketing" className="text-brand-600 hover:underline">lead in Marketing</a></> : ''}</span> : null}</Row>
          <Row k="Rules">{stay.rules_agreed_at ? `Agreed ${fmtDay(stay.rules_agreed_at.slice(0, 10))}` : null}</Row>
          {stay.billing === 'resident' && stay.resident_id && <Row k="Resident's OK">
            <span className={stay.resident_ok === 'approved' ? 'text-green-700 dark:text-green-400' : stay.resident_ok === 'declined' ? 'text-red-600' : 'text-amber-600'}>
              {OK_LABEL[stay.resident_ok] || ''}{stay.resident_ok_by_name && stay.resident_ok_at ? ` · ${stay.resident_ok_method === 'staff' ? `recorded by ${stay.resident_ok_by_name}` : stay.resident_ok_method === 'before' ? 'before this was asked' : 'in their portal'}, ${fmtDay(stay.resident_ok_at.slice(0, 10))}` : ''}{stay.resident_ok_note ? ` · ${stay.resident_ok_note}` : ''}
            </span>
          </Row>}
          <Row k="Entry note">{stay.arrival_note}</Row>
          <Row k="Payment">{BILLING[stay.billing]}</Row>
          {stay.billing !== 'none' && <Row k="Cost">{stay.nightly_rate != null ? `${stay.nights} × ${money(stay.nightly_rate)} = ${money(stay.total)}` : <span className="text-amber-600">No rate set</span>}</Row>}
          {stay.billing === 'resident' && stay.status === 'checked_out' && (
            <Row k="Billing"><span className="inline-flex items-center gap-1"><Receipt size={13} />{stay.billed_at ? `Billed ${fmtDay(stay.billed_at.slice(0, 10))}` : 'On Resident Charges, not billed yet'}</span></Row>
          )}
          {stay.billing === 'resident' && stay.status !== 'checked_out' && LIVE.includes(stay.status) && <Row k="Billing">Goes to Resident Charges at check-out</Row>}
          {stay.billing === 'outside' && <Row k="Paid">{stay.paid_at ? `${fmtDay(stay.paid_at.slice(0, 10))}${stay.paid_note ? ` · ${stay.paid_note}` : ''}` : <span className="text-amber-600">Not yet</span>}</Row>}
          {stay.cleaning_request_id && LIVE.includes(stay.status) && <Row k="Housekeeping"><span className="inline-flex items-center gap-1"><SprayCan size={13} />Turnover clean booked {fmtDay(stay.check_out)}</span></Row>}
          <Row k="Decision">{stay.decided_by_name && stay.decided_at ? `${STATUS[stay.status]?.label === 'Declined' ? 'Declined' : 'Approved'} by ${stay.decided_by_name}, ${fmtDay(stay.decided_at.slice(0, 10))}` : null}</Row>
          <Row k="Decline reason">{stay.decline_reason}</Row>
          <Row k="Cancelled">{stay.cancelled_at ? `${fmtDay(stay.cancelled_at.slice(0, 10))}${stay.cancelled_by_name ? ` by ${stay.cancelled_by_name}` : ''}${stay.cancel_reason ? ` · ${stay.cancel_reason}` : ''}` : null}</Row>
        </>}
        <Row k="Office notes">{stay.staff_notes}</Row>
      </div>

      {mode && (
        <div className="mt-4">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            {mode === 'decline' ? 'Reason (they will see this)' : mode === 'cancel' ? 'Reason' : mode === 'res_no' ? 'Note (what the resident said)' : 'Note (check number, how paid)'}
          </label>
          <textarea rows={2} autoFocus value={text} onChange={e => setText(e.target.value)} className={`${inputCls} resize-none`} />
          <div className="flex justify-end gap-2 mt-2">
            <button onClick={() => { setMode(null); setText('') }} className={btnGhost}>Back</button>
            {mode === 'decline' && <button disabled={busy} onClick={() => update({ status: 'declined', decline_reason: text.trim() || null })} className={`${btn} bg-red-600 hover:bg-red-700 text-white`}>Decline Request</button>}
            {mode === 'cancel' && <button disabled={busy} onClick={() => update({ status: 'cancelled', cancel_reason: text.trim() || null })} className={`${btn} bg-red-600 hover:bg-red-700 text-white`}>{isBlock ? 'Remove Block' : 'Cancel Stay'}</button>}
            {mode === 'paid' && <button disabled={busy} onClick={() => update({ paid_at: new Date().toISOString(), paid_note: text.trim() || null })} className={btnPrimary}>Mark Paid</button>}
            {mode === 'res_no' && <button disabled={busy} onClick={() => update({ resident_ok: 'declined', resident_ok_note: text.trim() || null })} className={`${btn} bg-red-600 hover:bg-red-700 text-white`}>Record No</button>}
          </div>
        </div>
      )}

      {!mode && (
        <div className="flex flex-wrap gap-2 mt-5">
          {stay.status === 'requested' && needsOk(stay) && <>
            <button disabled={busy} onClick={() => update({ resident_ok: 'approved' })} className={`${btn} bg-amber-500 hover:bg-amber-600 text-white`} title="After asking the resident in person or by phone"><UserCheck size={15} />Resident said OK</button>
            {stay.resident_ok !== 'declined' && <button disabled={busy} onClick={() => setMode('res_no')} className={btnGhost}>Resident said no</button>}
          </>}
          {stay.status === 'requested' && <>
            <button disabled={busy || needsOk(stay)} title={needsOk(stay) ? 'Needs the resident\'s OK first, or change Payment' : undefined} onClick={() => update({ status: 'confirmed' })} className={`${btn} bg-green-600 hover:bg-green-700 text-white`}><Check size={15} />Approve</button>
            <button disabled={busy} onClick={() => setMode('decline')} className={`${btn} border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40`}><Ban size={15} />Decline</button>
          </>}
          {stay.status === 'confirmed' && !isBlock && <button disabled={busy} onClick={() => update({ status: 'checked_in' })} className={btnPrimary}><LogIn size={15} />Check In</button>}
          {stay.status === 'checked_in' && <>
            <button disabled={busy} onClick={() => update({ status: 'checked_out' })} className={btnPrimary}><LogOut size={15} />Check Out</button>
            <button disabled={busy} onClick={() => update({ status: 'confirmed' })} className={btnGhost}><Undo2 size={15} />Undo Check-in</button>
          </>}
          {stay.status === 'checked_out' && !stay.billed_at && <button disabled={busy} onClick={() => update({ status: 'checked_in' })} className={btnGhost}><Undo2 size={15} />Undo Check-out</button>}
          {stay.billing === 'outside' && !isBlock && LIVE.includes(stay.status) && (stay.paid_at
            ? <button disabled={busy} onClick={() => update({ paid_at: null, paid_note: null })} className={btnGhost}><Undo2 size={15} />Not Paid</button>
            : <button disabled={busy} onClick={() => setMode('paid')} className={btnGhost}><CheckCircle2 size={15} />Mark Paid</button>)}
          {['confirmed', 'checked_in'].includes(stay.status) && !isBlock && (rental?.arrival_instructions || stay.arrival_note) && (stay.requested_by || stay.guest_email) &&
            <button disabled={busy} onClick={sendArrival} className={btnGhost} title="Otherwise they go out automatically the day before arrival"><Mail size={15} />Email entry instructions now</button>}
          {['requested', 'confirmed', 'checked_in'].includes(stay.status) && !stay.billed_at && <button onClick={onEdit} className={btnGhost}><Edit2 size={15} />Edit</button>}
          {['requested', 'confirmed'].includes(stay.status) && <button onClick={() => setMode('cancel')} className={`${btnGhost} sm:ml-auto`}>{isBlock ? 'Remove Block' : 'Cancel Stay'}</button>}
          {canDelete && ['declined', 'cancelled'].includes(stay.status) && <button disabled={busy} onClick={remove} className={`${btnGhost} sm:ml-auto text-red-600`}>Delete</button>}
        </div>
      )}
      {sent && <p className="text-sm text-green-600 mt-3">{sent}</p>}
      {stay.status === 'requested' && needsOk(stay) && <p className="text-xs text-amber-600 mt-3">{stay.resident_ok === 'declined' ? 'The resident said no to putting this on their bill. Change Payment (Edit) to paid to the office or no charge, or decline.' : 'This goes on the resident\'s bill, so they OK it first: in their portal, or ask them and press Resident said OK. Or change Payment (Edit).'}</p>}
      {stay.status === 'confirmed' && !isBlock && stay.check_out <= today && (
        <p className="text-xs text-amber-600 mt-3">The check-out day has come. Check the guests in and out so the stay is finished{stay.billing === 'resident' ? ' and billed' : ''}.</p>
      )}
    </Modal>
  )
}

// ── Month calendar: one row per rental ─────────────────────────────────────────────
const CELL = 38
function MonthCalendar({ rentals, stays, month, setMonth, onPickDay, onPickStay }) {
  const first = iso(new Date(month.getFullYear(), month.getMonth(), 1))
  const daysIn = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const end = addDays(first, daysIn)
  const days = Array.from({ length: daysIn }, (_, i) => addDays(first, i))
  const today = todayIso()
  const shown = rentals.filter(r => r.is_active || stays.some(s => s.rental_id === r.id && overlaps(s.check_in, s.check_out, first, end)))

  return (
    <div className={card}>
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-1">
          <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"><ChevronLeft size={18} /></button>
          <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"><ChevronRight size={18} /></button>
          <h3 className="ml-2 font-semibold text-slate-800 dark:text-slate-100">{month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h3>
        </div>
        <button onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)) }} className="text-sm text-brand-600 dark:text-brand-400 font-medium hover:underline">Today</button>
      </div>
      <div className="overflow-x-auto">
        <div style={{ minWidth: 180 + CELL * daysIn }}>
          <div className="flex border-b border-slate-100 dark:border-slate-800">
            <div className="w-[180px] flex-shrink-0 px-3 py-2 text-xs font-semibold text-slate-400 uppercase tracking-wide">Rental</div>
            {days.map(d => {
              const dt = parseDay(d); const wk = dt.getDay() === 0 || dt.getDay() === 6
              return (
                <div key={d} style={{ width: CELL }} className={`flex-shrink-0 text-center py-1.5 text-[11px] leading-tight ${d === today ? 'text-brand-600 dark:text-brand-400 font-bold' : wk ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'}`}>
                  <div>{dt.toLocaleDateString('en-US', { weekday: 'narrow' })}</div><div className="text-xs">{dt.getDate()}</div>
                </div>
              )
            })}
          </div>
          {shown.length === 0 && <p className="px-4 py-10 text-center text-sm text-slate-400">No rentals yet. Add one on the Rentals tab.</p>}
          {shown.map(r => {
            const rowStays = stays.filter(s => s.rental_id === r.id && ['requested', ...LIVE].includes(s.status) && overlaps(s.check_in, s.check_out, first, end))
            // pending requests sit in a lower lane so they never hide a confirmed stay
            const lane = s => s.status === 'requested' ? 1 : 0
            return (
              <div key={r.id} className="flex border-b border-slate-100 dark:border-slate-800 last:border-0">
                <div className="w-[180px] flex-shrink-0 px-3 py-2">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">{r.name}</p>
                  <p className="text-xs text-slate-400 truncate">Sleeps {r.sleeps}{r.nightly_rate != null ? ` · ${money(r.nightly_rate)}/night` : ''}{r.is_active ? '' : ' · not in use'}</p>
                </div>
                <div className="relative flex-shrink-0" style={{ width: CELL * daysIn, height: 64 }}>
                  <div className="absolute inset-0 flex">
                    {days.map(d => (
                      <button key={d} title={`New stay, ${fmtDay(d)}`} onClick={() => onPickDay(r, d)}
                        style={{ width: CELL }}
                        className={`flex-shrink-0 h-full border-l border-slate-50 dark:border-slate-800/60 hover:bg-brand-50 dark:hover:bg-brand-950/30 ${d === today ? 'bg-brand-50/60 dark:bg-brand-950/20' : ''}`} />
                    ))}
                  </div>
                  {rowStays.map(s => {
                    // bars run from the middle of the arrival day to the middle of the departure day
                    const from = Math.max(diffDays(first, s.check_in) + 0.5, 0)
                    const to = Math.min(diffDays(first, s.check_out) + 0.5, daysIn)
                    const cls = s.kind === 'block' ? BLOCK_BAR : STATUS[s.status].bar
                    const label = s.kind === 'block' ? (s.block_reason || 'Blocked') : (s.guest_names || 'Guest')
                    return (
                      <button key={s.id} onClick={() => onPickStay(s)}
                        title={`${label} · ${fmtRange(s.check_in, s.check_out)} · ${s.kind === 'block' ? 'Blocked' : STATUS[s.status].label}`}
                        style={{ left: from * CELL + 1, width: Math.max((to - from) * CELL - 2, 12), top: lane(s) ? 34 : 6 }}
                        className={`absolute h-6 px-2 rounded-md border text-xs font-medium truncate text-left shadow-sm hover:brightness-95 ${cls}`}>
                        {label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <div className="flex flex-wrap gap-4 px-4 py-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
        {['requested', 'confirmed', 'checked_in', 'checked_out'].map(k => (
          <span key={k} className="flex items-center gap-1.5"><span className={`w-4 h-3 rounded border ${STATUS[k].bar}`} />{STATUS[k].label}</span>
        ))}
        <span className="flex items-center gap-1.5"><span className={`w-4 h-3 rounded border ${BLOCK_BAR}`} />Blocked</span>
        <span className="ml-auto">Click an empty day to book or block it.</span>
      </div>
    </div>
  )
}

// ── Rental setup ───────────────────────────────────────────────────────────────────
function RentalForm({ rental, units, orgId, onClose, onSaved }) {
  const [f, setF] = useState({
    name: rental?.name || '', unit_id: rental?.unit_id || '', sleeps: rental?.sleeps || 2,
    nightly_rate: rental?.nightly_rate ?? '', min_nights: rental?.min_nights || 1, max_nights: rental?.max_nights ?? '',
    check_in_time: (rental?.check_in_time || '15:00').slice(0, 5), check_out_time: (rental?.check_out_time || '11:00').slice(0, 5),
    description: rental?.description || '', house_rules: rental?.house_rules || '', arrival_instructions: rental?.arrival_instructions || '',
    default_billing: rental?.default_billing || 'resident', portal_requests: rental?.portal_requests ?? true, is_active: rental?.is_active ?? true,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const unitLabel = u => `${u.building ? `${u.building} ` : ''}${u.unit_number}`

  async function save() {
    if (!f.name.trim()) return setError('Give the rental a name.')
    if (f.max_nights !== '' && Number(f.max_nights) < Number(f.min_nights)) return setError('The most nights can\'t be less than the fewest.')
    setSaving(true); setError('')
    const row = {
      name: f.name.trim(), unit_id: f.unit_id || null, sleeps: Number(f.sleeps) || 1,
      nightly_rate: f.nightly_rate === '' ? null : Number(f.nightly_rate),
      min_nights: Number(f.min_nights) || 1, max_nights: f.max_nights === '' ? null : Number(f.max_nights),
      check_in_time: f.check_in_time, check_out_time: f.check_out_time,
      description: f.description.trim() || null, house_rules: f.house_rules.trim() || null, arrival_instructions: f.arrival_instructions.trim() || null,
      default_billing: f.default_billing, portal_requests: f.portal_requests, is_active: f.is_active, updated_at: new Date().toISOString(),
    }
    const { error: err } = rental?.id
      ? await supabase.from('str_rentals').update(row).eq('id', rental.id)
      : await supabase.from('str_rentals').insert({ ...row, organization_id: orgId })
    setSaving(false)
    if (err) return setError(err.message)
    onSaved()
  }

  return (
    <Modal title={rental?.id ? 'Edit Rental' : 'New Rental'} onClose={onClose} wide>
      <ErrorBox>{error}</ErrorBox>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Name"><input value={f.name} onChange={e => set('name', e.target.value)} placeholder="Northwoods 202-B" className={inputCls} /></Field>
        <Field label="Apartment" hint="The Property Management unit it is.">
          <select value={f.unit_id} onChange={e => { set('unit_id', e.target.value); const u = units.find(x => x.id === e.target.value); if (u && !f.name) set('name', unitLabel(u)) }} className={inputCls}>
            <option value="">None</option>
            {units.map(u => <option key={u.id} value={u.id}>{unitLabel(u)}</option>)}
          </select>
        </Field>
        <Field label="Sleeps"><input type="number" min="1" max="20" value={f.sleeps} onChange={e => set('sleeps', e.target.value)} className={inputCls} /></Field>
        <Field label="Rate per night" hint="Blank until it's decided."><input type="number" min="0" step="0.01" value={f.nightly_rate} onChange={e => set('nightly_rate', e.target.value)} className={inputCls} /></Field>
        <Field label="Fewest nights"><input type="number" min="1" value={f.min_nights} onChange={e => set('min_nights', e.target.value)} className={inputCls} /></Field>
        <Field label="Most nights" hint="Blank = no limit."><input type="number" min="1" value={f.max_nights} onChange={e => set('max_nights', e.target.value)} className={inputCls} /></Field>
        <Field label="Check-in from"><input type="time" value={f.check_in_time} onChange={e => set('check_in_time', e.target.value)} className={inputCls} /></Field>
        <Field label="Check-out by" hint="Housekeeping's turnover clean is booked for this time."><input type="time" value={f.check_out_time} onChange={e => set('check_out_time', e.target.value)} className={inputCls} /></Field>
        <Field label="Usual payment" span>
          <select value={f.default_billing} onChange={e => set('default_billing', e.target.value)} className={inputCls}>
            {Object.entries(BILLING).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Description" span hint="Shown to residents and family.">
          <textarea rows={2} value={f.description} onChange={e => set('description', e.target.value)} className={`${inputCls} resize-none`} />
        </Field>
        <Field label="House rules" span hint="Shown to residents and family.">
          <textarea rows={2} value={f.house_rules} onChange={e => set('house_rules', e.target.value)} className={`${inputCls} resize-none`} />
        </Field>
        <Field label="Entry instructions (private)" span hint="Building and apartment door codes, parking, where the key is. Emailed the day before arrival and shown in the portal from then until check-out. Never shown before a stay is approved.">
          <textarea rows={3} value={f.arrival_instructions} onChange={e => set('arrival_instructions', e.target.value)} placeholder={'Front door code: ____\nApartment door code: ____'} className={`${inputCls} resize-none`} />
        </Field>
        <label className="sm:col-span-2 flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
          <input type="checkbox" className="mt-0.5" checked={f.portal_requests} onChange={e => set('portal_requests', e.target.checked)} />
          <span>Residents and family can request it in their portal{f.nightly_rate === '' && f.portal_requests && f.default_billing !== 'none' ? <span className="block text-xs text-amber-600">No rate is set, so the portal will show no price.</span> : null}</span>
        </label>
        <label className="sm:col-span-2 flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
          <input type="checkbox" checked={f.is_active} onChange={e => set('is_active', e.target.checked)} />In use (unticked hides it from the calendar and portals, and keeps its history)
        </label>
      </div>
      <div className="flex justify-end gap-3 mt-6">
        <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl">Cancel</button>
        <button onClick={save} disabled={saving} className={btnPrimary}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  )
}

function NoticeSettings({ orgId, staff }) {
  const { profile } = useAuth()
  const [ids, setIds] = useState(null)
  const [search, setSearch] = useState('')
  const [msg, setMsg] = useState('')
  useEffect(() => {
    supabase.from('str_settings').select('notify_ids').eq('organization_id', orgId).maybeSingle()
      .then(({ data }) => setIds(data?.notify_ids || []))
  }, [orgId])
  async function toggle(id) {
    const next = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]
    setIds(next); setMsg('')
    const { error } = await supabase.from('str_settings').upsert({ organization_id: orgId, notify_ids: next, updated_by: profile.id, updated_at: new Date().toISOString() })
    setMsg(error ? `Couldn't save: ${error.message}` : 'Saved.')
  }
  if (ids === null) return null
  const people = staff.filter(s => !search || `${s.first_name} ${s.last_name}`.toLowerCase().includes(search.toLowerCase()))
  const chosen = staff.filter(s => ids.includes(s.id))
  return (
    <div className={`${card} p-5`}>
      <h3 className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2"><Users size={16} />Who approves requests</h3>
      <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-3">These people get a notice when a resident or family member asks for a stay. With nobody picked, Property managers get it (or the Org Admins if Property has no manager).</p>
      {chosen.length > 0 && <div className="flex flex-wrap gap-2 mb-3">{chosen.map(s => (
        <span key={s.id} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-brand-100 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
          {s.first_name} {s.last_name}<button onClick={() => toggle(s.id)}><X size={12} /></button>
        </span>
      ))}</div>}
      <div className="relative max-w-sm">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Add someone…" className={`${inputCls} pl-8`} />
      </div>
      {search && (
        <div className="mt-1 max-w-sm max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
          {people.slice(0, 30).map(s => (
            <button key={s.id} onClick={() => { toggle(s.id); setSearch('') }} className="w-full flex items-center justify-between text-left px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200">
              {s.first_name} {s.last_name}{ids.includes(s.id) && <Check size={14} className="text-brand-600" />}
            </button>
          ))}
        </div>
      )}
      {msg && <p className={`text-xs mt-2 ${msg.startsWith('Couldn') ? 'text-red-600' : 'text-green-600'}`}>{msg}</p>}
    </div>
  )
}

function RulesSettings({ orgId }) {
  const { profile } = useAuth()
  const [text, setText] = useState(null)
  const [saved, setSaved] = useState('')
  const [msg, setMsg] = useState('')
  useEffect(() => {
    supabase.from('str_settings').select('rules_text').eq('organization_id', orgId).maybeSingle()
      .then(({ data }) => { setText(data?.rules_text || ''); setSaved(data?.rules_text || '') })
  }, [orgId])
  async function save() {
    setMsg('')
    const { error } = await supabase.from('str_settings').upsert({ organization_id: orgId, rules_text: text.trim() || null, updated_by: profile.id, updated_at: new Date().toISOString() })
    if (error) return setMsg(`Couldn't save: ${error.message}`)
    setSaved(text); setMsg('Saved.')
  }
  if (text === null) return null
  return (
    <div className={`${card} p-5`}>
      <h3 className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2"><ScrollText size={16} />Rules and conduct</h3>
      <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-3">Shown on every guest stay request; the person asking must agree before sending. Leave blank to skip. Each rental's own house rules are on the rental.</p>
      <textarea rows={8} value={text} onChange={e => setText(e.target.value)} placeholder="Quiet hours 10 PM to 7 AM. No smoking anywhere on campus. No pets…" className={`${inputCls} resize-y`} />
      <div className="flex items-center gap-3 mt-2">
        <button onClick={save} disabled={text === saved} className={btnPrimary}>Save Rules</button>
        {msg && <span className={`text-xs ${msg.startsWith('Couldn') ? 'text-red-600' : 'text-green-600'}`}>{msg}</span>}
      </div>
    </div>
  )
}

// ── Main ───────────────────────────────────────────────────────────────────────────
export default function ShortTermRentals({ orgId, units, staff, isManager }) {
  const [view, setView] = useState('calendar')
  const [rentals, setRentals] = useState([])
  const [stays, setStays] = useState([])
  const [residents, setResidents] = useState([])
  const [loading, setLoading] = useState(true)
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [form, setForm] = useState(null)        // { stay } | { start }
  const [detail, setDetail] = useState(null)
  const [rentalForm, setRentalForm] = useState(null)
  const [listFilter, setListFilter] = useState('upcoming')
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    if (!orgId) return
    const [r, s, res] = await Promise.all([
      supabase.from('str_rentals').select('*').eq('organization_id', orgId).order('sort_order').order('name'),
      supabase.from('str_stays').select('*').eq('organization_id', orgId).order('check_in'),
      supabase.from('residents').select('id,first_name,last_name,unit,room,care_level').eq('organization_id', orgId).eq('is_active', true).order('last_name'),
    ])
    setRentals(r.data || []); setStays(s.data || []); setResidents(res.data || [])
    setLoading(false)
  }, [orgId])
  useEffect(() => { load() }, [load])

  const rentalById = useMemo(() => Object.fromEntries(rentals.map(r => [r.id, r])), [rentals])
  const requests = stays.filter(s => s.status === 'requested').sort((a, b) => a.requested_at.localeCompare(b.requested_at))
  const today = todayIso()
  const guestStays = stays.filter(s => s.kind === 'stay')
  const listed = guestStays.filter(s => {
    if (listFilter === 'upcoming' && !(s.check_out >= today && ['requested', 'confirmed', 'checked_in'].includes(s.status))) return false
    if (listFilter === 'past' && !(s.check_out < today || ['checked_out', 'declined', 'cancelled'].includes(s.status))) return false
    if (listFilter === 'unpaid' && !(s.billing === 'outside' && !s.paid_at && LIVE.includes(s.status))) return false
    const q = search.toLowerCase()
    return !q || `${s.guest_names || ''} ${s.resident_name || ''} ${rentalById[s.rental_id]?.name || ''}`.toLowerCase().includes(q)
  }).sort((a, b) => listFilter === 'past' ? b.check_in.localeCompare(a.check_in) : a.check_in.localeCompare(b.check_in))

  const staySort = useSortable(listed, {
    Dates: s => s.check_in,
    Rental: s => rentalById[s.rental_id]?.name,
    Guests: s => s.guest_names,
    Resident: s => s.resident_name,
    Payment: s => s.billing === 'none' ? null : Number(s.total),
    Status: s => s.status,
  })
  // Stats
  const inHouse = guestStays.filter(s => s.status === 'checked_in' || (s.status === 'confirmed' && s.check_in <= today && s.check_out > today)).length
  const arriving = guestStays.filter(s => s.status === 'confirmed' && s.check_in >= today && s.check_in <= addDays(today, 7)).length
  const due = guestStays.filter(s => ['confirmed', 'checked_in'].includes(s.status) && s.check_out <= today).length

  const done = msg => { setForm(null); setDetail(null); setRentalForm(null); setNotice(msg || ''); load() }
  const activeRentals = rentals.filter(r => r.is_active)

  if (loading) return <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-brand-200 border-t-brand-600 rounded-full animate-spin" /></div>

  const views = [
    { key: 'calendar', label: 'Calendar', icon: CalendarDays },
    { key: 'requests', label: 'Requests', icon: Inbox, count: requests.length },
    { key: 'stays', label: 'Stays', icon: List },
    { key: 'setup', label: 'Rentals', icon: Settings },
  ]

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
          {views.map(v => (
            <button key={v.key} onClick={() => setView(v.key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium ${view === v.key ? 'bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-300 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}>
              <v.icon size={14} />{v.label}
              {v.count > 0 && <span className="ml-0.5 px-1.5 rounded-full text-[11px] font-bold bg-amber-500 text-white">{v.count}</span>}
            </button>
          ))}
        </div>
        <div className="flex gap-4 text-sm text-slate-500 dark:text-slate-400">
          <span><b className="text-slate-800 dark:text-slate-100">{inHouse}</b> staying now</span>
          <span><b className="text-slate-800 dark:text-slate-100">{arriving}</b> arriving this week</span>
          {due > 0 && <span className="text-amber-600"><b>{due}</b> past check-out, not checked out</span>}
        </div>
        {activeRentals.length > 0 && (
          <div className="ml-auto flex gap-2">
            <button onClick={() => setForm({ start: { rental_id: activeRentals[0].id, kind: 'block' } })} className={btnGhost}><Ban size={15} />Block Dates</button>
            <button onClick={() => setForm({ start: { rental_id: activeRentals[0].id } })} className={btnPrimary}><Plus size={15} />New Stay</button>
          </div>
        )}
      </div>

      {notice && <div className="mb-4 flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-400"><CheckCircle2 size={15} />{notice}</div>}

      {view === 'calendar' && (
        <MonthCalendar rentals={rentals} stays={stays} month={month} setMonth={setMonth}
          onPickDay={(r, d) => setForm({ start: { rental_id: r.id, check_in: d } })}
          onPickStay={s => setDetail(s)} />
      )}

      {view === 'requests' && (
        requests.length === 0 ? (
          <div className={`${card} py-14 text-center text-slate-400`}><Inbox size={30} className="mx-auto mb-2 opacity-40" /><p className="text-sm">No requests waiting.</p></div>
        ) : (
          <div className="space-y-3">
            {requests.map(s => {
              const r = rentalById[s.rental_id]
              const clash = stays.find(o => o.id !== s.id && o.rental_id === s.rental_id && LIVE.includes(o.status) && overlaps(o.check_in, o.check_out, s.check_in, s.check_out))
              return (
                <div key={s.id} className={`${card} p-4 flex flex-wrap items-start gap-4`}>
                  <div className="flex-1 min-w-[220px]">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">{r?.name} · {fmtRange(s.check_in, s.check_out)} <span className="font-normal text-slate-400">({s.nights} night{s.nights === 1 ? '' : 's'})</span></p>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{s.guest_names}{s.guest_count ? ` (${s.guest_count})` : ''}{s.resident_name ? ` · visiting ${s.resident_name}` : ''}</p>
                    <p className="text-xs text-slate-400 mt-0.5">From {s.requested_by_name || SOURCE[s.source]} · {fmtDay(s.requested_at.slice(0, 10))}{s.guest_phone ? <> · <Phone size={10} className="inline" /> {s.guest_phone}</> : ''}</p>
                    {s.visit_reason && <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">Reason: {s.visit_reason}{s.wants_tour ? ' · wants a tour' : ''}</p>}
                    {s.request_notes && <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5 italic">"{s.request_notes}"</p>}
                    {needsOk(s) && <p className={`text-xs mt-1.5 flex items-center gap-1 ${s.resident_ok === 'declined' ? 'text-red-600' : 'text-amber-600'}`}><UserCheck size={12} />{OK_LABEL[s.resident_ok]}</p>}
                    {clash && <p className="text-xs text-red-600 dark:text-red-400 mt-1.5 flex items-center gap-1"><AlertTriangle size={12} />Overlaps {clash.kind === 'block' ? 'blocked dates' : clash.guest_names}, {fmtRange(clash.check_in, clash.check_out)}</p>}
                  </div>
                  <button onClick={() => setDetail(s)} className={btnPrimary}>Review</button>
                </div>
              )
            })}
          </div>
        )
      )}

      {view === 'stays' && (
        <div>
          <div className="flex flex-wrap gap-2 mb-3">
            {[['upcoming', 'Upcoming'], ['past', 'Past'], ['unpaid', 'Paid outside, not paid'], ['all', 'All']].map(([k, l]) => (
              <button key={k} onClick={() => setListFilter(k)} className={`px-3 py-1.5 rounded-xl text-xs font-medium border ${listFilter === k ? 'bg-brand-600 text-white border-brand-600' : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>{l}</button>
            ))}
            <div className="relative ml-auto">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Guest, resident, rental" className={`${inputCls} pl-8 w-56`} />
            </div>
          </div>
          <div className={`${card} overflow-x-auto`}>
            <table className="w-full min-w-[720px] text-sm">
              <thead><tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60">
                {['Dates', 'Rental', 'Guests', 'Resident', 'Payment', 'Status'].map(h => h ? <SortTh key={h} sort={staySort} col={h} className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">{h}</SortTh> : <th key="_blank" className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide" />)}
              </tr></thead>
              <tbody>
                {listed.length === 0 ? <tr><td colSpan={6} className="py-10 text-center text-slate-400">No stays here.</td></tr> : staySort.rows.map(s => (
                  <tr key={s.id} onClick={() => setDetail(s)} className="border-b border-slate-100 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer">
                    <td className="px-4 py-3 text-slate-800 dark:text-slate-100 whitespace-nowrap">{fmtRange(s.check_in, s.check_out)}<span className="text-slate-400"> · {s.nights}n</span></td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{rentalById[s.rental_id]?.name}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{s.guest_names}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{s.resident_name || '—'}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {s.billing === 'none' ? 'No charge' : `${money(s.total)} · ${s.billing === 'resident' ? (s.billed_at ? 'Billed' : 'Resident') : (s.paid_at ? 'Paid' : 'Unpaid')}`}
                    </td>
                    <td className="px-4 py-3"><Badge status={s.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {view === 'setup' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500 dark:text-slate-400">{isManager ? 'The guest apartments. Rates, stay lengths and times here are what residents and family see.' : 'Only a Property manager can change the rentals.'}</p>
            {isManager && <button onClick={() => setRentalForm({})} className={btnPrimary}><Plus size={15} />New Rental</button>}
          </div>
          {rentals.length === 0 && <div className={`${card} py-12 text-center text-slate-400`}><BedDouble size={30} className="mx-auto mb-2 opacity-40" /><p className="text-sm">No rentals yet.</p></div>}
          <div className="grid md:grid-cols-2 gap-3">
            {rentals.map(r => (
              <div key={r.id} className={`${card} p-4 ${r.is_active ? '' : 'opacity-60'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-100">{r.name}</p>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Sleeps {r.sleeps} · {r.nightly_rate != null ? `${money(r.nightly_rate)} a night` : <span className="text-amber-600">no rate set</span>} · {r.min_nights}{r.max_nights ? `–${r.max_nights}` : '+'} nights
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">In {fmtTime(r.check_in_time)} · out {fmtTime(r.check_out_time)} · {BILLING[r.default_billing]}</p>
                  </div>
                  {isManager && <button onClick={() => setRentalForm(r)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"><Edit2 size={15} /></button>}
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  <span className={`text-xs px-2 py-0.5 rounded-full ${r.portal_requests && r.is_active ? 'bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-400' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}`}>
                    {r.portal_requests && r.is_active ? 'Portal requests on' : 'Portal requests off'}
                  </span>
                  {!r.is_active && <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">Not in use</span>}
                </div>
                {r.description && <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">{r.description}</p>}
              </div>
            ))}
          </div>
          {isManager && <NoticeSettings orgId={orgId} staff={staff} />}
          {isManager && <RulesSettings orgId={orgId} />}
        </div>
      )}

      {form && <StayForm stay={form.stay} start={form.start} rentals={form.stay ? rentals : activeRentals} stays={stays} residents={residents} orgId={orgId}
        onClose={() => setForm(null)} onSaved={() => done(form.stay ? 'Saved.' : 'Booked.')} />}
      {detail && <StayDetail stay={detail} rental={rentalById[detail.rental_id]} canDelete={isManager}
        onClose={() => setDetail(null)} onEdit={() => { setForm({ stay: detail }); setDetail(null) }}
        onChanged={() => done('Updated.')} />}
      {rentalForm && <RentalForm rental={rentalForm.id ? rentalForm : null} units={units} orgId={orgId}
        onClose={() => setRentalForm(null)} onSaved={() => done('Rental saved.')} />}
    </div>
  )
}
