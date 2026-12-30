// Resident Charges (20261130_resident_charges.sql): every charge to a resident, from every
// department, in one place. Departments keep recording their work in their own screens
// (IL housekeeping visits and late cancels, Central Supply resident issues); each becomes a row
// here. The business office prices, reviews, exports and marks them billed in batches.
// PointClickCare's API has no way to post charges, so the export is a file their billing imports.
import { useState, useEffect, useMemo, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { Receipt, Download, X, Plus, Search, Upload, AlertTriangle, CheckCircle2, RotateCcw, Hash, Tag, Gauge, Printer } from 'lucide-react'
import { parseDay } from '../../lib/dates'
import MeterMoves from './MeterMoves'
import { openSheet, printCharges } from './chargesPrint'
import ReadingCheck from '../../components/meters/ReadingCheck'
import { useSortable, SortTh } from '../../hooks/useSortable'

export const SOURCES = {
  il_cleaning:    { label: 'IL housekeeping', cls: 'bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300' },
  il_late_cancel: { label: 'Late cancel',     cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300' },
  supply:         { label: 'Central Supply',  cls: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300' },
  transportation: { label: 'Transportation',  cls: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300' },
  meter:          { label: 'Utility meter',   cls: 'bg-orange-50 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300' },
  guest_stay:     { label: 'Guest stay',      cls: 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300' },
  wo_labor:       { label: 'Maintenance labor',    cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300' },
  wo_parts:       { label: 'Maintenance supplies', cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300' },
  manual:         { label: 'Added by hand',   cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
}
const STATUS = {
  pending: { label: 'Not billed', cls: 'bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-950/50 dark:text-yellow-300 dark:border-yellow-900' },
  billed:  { label: 'Billed',     cls: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-950/50 dark:text-green-300 dark:border-green-900' },
  void:    { label: 'Void',       cls: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700' },
}
const money = n => n == null ? '—' : Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const fmtDate = d => d ? parseDay(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''
const usDate = d => { if (!d) return ''; const [y, m, day] = d.slice(0, 10).split('-'); return `${m}/${day}/${y}` }
const pad = n => String(n).padStart(2, '0')
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const input = 'w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100'
const label = 'block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5'

// CSV helpers --------------------------------------------------------------------
const csvCell = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
function download(name, rows) {
  const blob = new Blob([rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n'], { type: 'text/csv' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
// Plain CSV until the business office's PointClickCare import layout is known.
function exportRows(charges, numbers) {
  return [
    ['Resident Number', 'Resident Name', 'Service Date', 'Charge Code', 'Description', 'Quantity', 'Unit Price', 'Amount', 'Source', 'ElderLoop Charge ID'],
    ...charges.map(c => [numbers[c.resident_id] || '', c.resident_name, usDate(c.service_date), c.charge_code || '', c.description,
      Number(c.quantity), Number(c.unit_price ?? 0).toFixed(2), Number(c.amount ?? 0).toFixed(2), SOURCES[c.source]?.label || c.source, c.id]),
  ]
}
// PointClickCare charge import, matching Maranatha's "PCC Import Template.xls" (Settings sheet +
// its CreateFlatFile macro, 2026-11-30): one line per charge, no header, CRLF line ends. For each
// field in order the macro pads the line with spaces up to the field's start column, then appends
// the formatted value; it never pads after a value, so with the two therapy modifiers empty each
// line ends at column 239. Quantity is Format "00000000" (negative "0000000", which VBA writes as
// "-" + 7 digits) and Unit Price "00000.00" (negative "-" + "0000.00"); date MM/dd/yyyy.
// Values are cut to their field width so a long code can't push later fields out of place.
// A quantity that isn't a whole number (e.g. 1.5 hours) goes as quantity 1 at the full amount, so
// the total is exact (the macro would round the quantity instead).
const PCC_FIELDS = [
  { key: 'patient', start: 38,  end: 52 },
  { key: 'code',    start: 86,  end: 100 },
  { key: 'qty',     start: 131, end: 138 },
  { key: 'price',   start: 139, end: 146 },
  { key: 'date',    start: 165, end: 174 },
  { key: 'mod1',    start: 238, end: 239 },   // Therapy Modifier #1 (unused)
  { key: 'mod2',    start: 240, end: 241 },   // Therapy Modifier #2 (unused)
]
const vbNum = (n, digits, decimals) => {
  const body = Math.abs(n).toFixed(decimals).padStart(digits + (decimals ? decimals + 1 : 0), '0')
  return n < 0 ? '-' + body.slice(1) : body   // negative section has one digit fewer + the minus sign
}
export function pccFile(charges, numbers) {
  return charges.map(c => {
    const q = Number(c.quantity)
    const whole = Number.isInteger(q) && q !== 0
    const qty = whole ? q : 1
    const price = whole ? Number(c.unit_price ?? 0) : Number(c.amount ?? 0)
    const vals = {
      patient: numbers[c.resident_id] || '',
      code: c.charge_code || '',
      qty: vbNum(qty, 8, 0),
      price: vbNum(price, 5, 2),
      date: usDate(c.service_date),
      mod1: '', mod2: '',
    }
    let row = ''
    for (const fld of PCC_FIELDS) {
      if (row.length < fld.start - 1) row += ' '.repeat(fld.start - 1 - row.length)
      row += String(vals[fld.key]).slice(0, fld.end - fld.start + 1)
    }
    return row
  }).join('\r\n') + '\r\n'
}
function downloadText(name, text) {
  const blob = new Blob([text], { type: 'text/plain' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
// Saves an export in the chosen format: 'pcc' (PointClickCare import .txt) or 'csv'.
function saveExport(format, base, charges, numbers) {
  if (format === 'csv') download(`${base}.csv`, exportRows(charges, numbers))
  else downloadText(`${base}-pointclickcare.txt`, pccFile(charges, numbers))
}
const FORMATS = [{ key: 'pcc', label: 'PointClickCare import file' }, { key: 'csv', label: 'Spreadsheet (CSV)' }]

function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += ch }
    else if (ch === '"') q = true
    else if (ch === ',') { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += ch
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter(r => r.some(c => c.trim()))
}

// Modals --------------------------------------------------------------------------
function ChargeModal({ charge, residents, items, canEdit, onClose, onSaved }) {
  const { profile } = useAuth()
  const isNew = !charge
  const presets = items.filter(i => i.source === 'manual' && i.is_active)
  const [f, setF] = useState(() => ({
    resident_id: charge?.resident_id || '', description: charge?.description || '', charge_code: charge?.charge_code || '',
    service_date: charge?.service_date || iso(new Date()), quantity: charge?.quantity ?? 1, unit_price: charge?.unit_price ?? '',
    notes: charge?.notes || '', charge_item_id: charge?.charge_item_id || '',
  }))
  const [voidReason, setVoidReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const locked = !isNew && charge.status !== 'pending'
  const amount = f.unit_price === '' ? null : Math.round(Number(f.quantity || 0) * Number(f.unit_price) * 100) / 100

  async function save() {
    if (isNew && !f.resident_id) { setError('Choose the resident.'); return }
    if (!f.description.trim()) { setError('Describe the charge.'); return }
    setSaving(true); setError('')
    const res = residents.find(r => r.id === f.resident_id)
    const payload = {
      description: f.description.trim(), charge_code: f.charge_code.trim() || null, service_date: f.service_date,
      quantity: Number(f.quantity || 0), unit_price: f.unit_price === '' ? null : Number(f.unit_price), notes: f.notes.trim() || null,
    }
    const { error: err } = isNew
      ? await supabase.from('resident_charges').insert({ ...payload, organization_id: profile.organization_id, source: 'manual', status: 'pending',
          resident_id: f.resident_id, resident_name: `${res.last_name}, ${res.first_name}`, charge_item_id: f.charge_item_id || null })
      : await supabase.from('resident_charges').update(payload).eq('id', charge.id)
    setSaving(false)
    if (err) { setError(err.message); return }
    onSaved()
  }
  async function setStatus(status) {
    if (status === 'void' && !voidReason.trim()) { setError('Give a reason for voiding.'); return }
    setSaving(true); setError('')
    const { error: err } = await supabase.from('resident_charges')
      .update({ status, void_reason: status === 'void' ? voidReason.trim() : null }).eq('id', charge.id)
    setSaving(false)
    if (err) { setError(err.message); return }
    onSaved()
  }
  const matches = q ? residents.filter(r => `${r.last_name} ${r.first_name} ${r.resident_number || ''}`.toLowerCase().includes(q.toLowerCase())).slice(0, 30) : []
  const picked = residents.find(r => r.id === f.resident_id)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">{isNew ? 'Add a Charge' : charge.resident_name}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && <div className="px-4 py-2 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>}
          {!isNew && (
            <div className="flex flex-wrap gap-2 items-center text-xs">
              <span className={`px-2 py-0.5 rounded-full font-medium ${SOURCES[charge.source]?.cls}`}>{SOURCES[charge.source]?.label}</span>
              <span className={`px-2 py-0.5 rounded-full border font-medium ${STATUS[charge.status].cls}`}>{STATUS[charge.status].label}</span>
              {charge.manual_override && <span className="text-slate-400">Amount set by hand</span>}
              {charge.status === 'void' && charge.void_reason && <span className="text-slate-500">Voided: {charge.void_reason}</span>}
              {charge.status === 'billed' && <span className="text-slate-400">Billed {fmtDate(charge.billed_at?.slice(0, 10))}. Reopen its export to change it.</span>}
            </div>
          )}
          {isNew && (
            <div>
              <label className={label}>Resident</label>
              {picked
                ? <div className="flex items-center justify-between px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm">
                    <span>{picked.last_name}, {picked.first_name}{picked.resident_number ? ` · #${picked.resident_number}` : ''}</span>
                    <button onClick={() => set('resident_id', '')} className="text-xs text-brand-600">Change</button>
                  </div>
                : <>
                    <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search residents…" className={input} />
                    {matches.length > 0 && (
                      <div className="mt-1 max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg">
                        {matches.map(r => (
                          <button key={r.id} onClick={() => { set('resident_id', r.id); setQ('') }}
                            className="w-full text-left px-3 py-1.5 text-sm hover:bg-brand-50 dark:hover:bg-slate-800">
                            {r.last_name}, {r.first_name} <span className="text-slate-400">{r.resident_number ? `#${r.resident_number}` : ''}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>}
            </div>
          )}
          {isNew && presets.length > 0 && (
            <div>
              <label className={label}>From the price list</label>
              <select value={f.charge_item_id} onChange={e => {
                const it = presets.find(p => p.id === e.target.value)
                setF(x => ({ ...x, charge_item_id: e.target.value, ...(it ? { description: it.label, charge_code: it.charge_code || '', unit_price: it.price ?? '' } : {}) }))
              }} className={input}>
                <option value="">Choose…</option>
                {presets.map(p => <option key={p.id} value={p.id}>{p.label}{p.price != null ? ` (${money(p.price)})` : ''}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className={label}>Description</label>
            <input value={f.description} disabled={locked || !canEdit} onChange={e => set('description', e.target.value)} className={input} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Date</label>
              <input type="date" value={f.service_date} disabled={locked || !canEdit} onChange={e => set('service_date', e.target.value)} className={input} />
            </div>
            <div>
              <label className={label}>Charge code</label>
              <input value={f.charge_code} disabled={locked || !canEdit} onChange={e => set('charge_code', e.target.value)} className={input} placeholder="From PointClickCare" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={label}>Quantity</label>
              <input type="number" step="0.25" min="0" value={f.quantity} disabled={locked || !canEdit} onChange={e => set('quantity', e.target.value)} className={input} />
            </div>
            <div>
              <label className={label}>Price</label>
              <input type="number" step="0.01" min="0" value={f.unit_price} disabled={locked || !canEdit} onChange={e => set('unit_price', e.target.value)} className={input} placeholder="Needs a price" />
            </div>
            <div>
              <label className={label}>Amount</label>
              <div className="px-3 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100">{money(amount)}</div>
            </div>
          </div>
          <div>
            <label className={label}>Notes</label>
            <textarea value={f.notes} disabled={locked || !canEdit} onChange={e => set('notes', e.target.value)} rows={2} className={`${input} resize-none`} />
          </div>
          {!isNew && charge.status === 'pending' && canEdit && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className={label}>Void this charge</label>
              <div className="flex gap-2">
                <input value={voidReason} onChange={e => setVoidReason(e.target.value)} placeholder="Reason, e.g. waived by the office" className={input} />
                <button onClick={() => setStatus('void')} disabled={saving} className="px-3 py-2 text-sm font-medium text-red-600 border border-red-200 rounded-lg hover:bg-red-50 whitespace-nowrap">Void</button>
              </div>
            </div>
          )}
          {!isNew && charge.status === 'void' && canEdit && (
            <button onClick={() => setStatus('pending')} disabled={saving} className="text-sm text-brand-600 hover:underline">Restore this charge</button>
          )}
        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 font-medium">Close</button>
          {!locked && canEdit && (
            <button onClick={save} disabled={saving} className="px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-medium rounded-lg">
              {saving ? 'Saving…' : isNew ? 'Add Charge' : 'Save'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// Tabs ----------------------------------------------------------------------------
function ChargesTab({ charges, residents, items, perms, reload }) {
  const { organization } = useAuth()
  const now = new Date()
  const [status, setStatus] = useState('pending')
  const [source, setSource] = useState('all')
  const [from, setFrom] = useState('')   // blank = every unbilled charge, however old
  const [to, setTo] = useState(iso(new Date(now.getFullYear(), now.getMonth() + 1, 0)))
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(new Set())
  const [open, setOpen] = useState(null) // charge | 'new'
  const [showCheck, setShowCheck] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [format, setFormat] = useState('pcc')
  const numbers = useMemo(() => Object.fromEntries(residents.map(r => [r.id, r.resident_number])), [residents])

  const list = charges.filter(c =>
    (status === 'all' || c.status === status) && (source === 'all' || c.source === source)
    && (!from || c.service_date >= from) && (!to || c.service_date <= to)
    && (!q || `${c.resident_name} ${c.description} ${numbers[c.resident_id] || ''}`.toLowerCase().includes(q.toLowerCase())))
  const selectable = list.filter(c => c.status === 'pending' && c.amount != null)
  const chosen = list.filter(c => sel.has(c.id))
  const total = chosen.reduce((t, c) => t + Number(c.amount || 0), 0)
  const unpriced = list.filter(c => c.status === 'pending' && c.amount == null).length
  const noNumber = chosen.filter(c => !numbers[c.resident_id]).length
  const noCode = chosen.filter(c => !c.charge_code).length
  const chargeSort = useSortable(list, {
    date: c => c.service_date,
    resident: c => c.resident_name,
    charge: c => c.description,
    qty: c => Number(c.quantity),
    price: c => c.unit_price == null ? null : Number(c.unit_price),
    amount: c => c.amount == null ? null : Number(c.amount),
    status: c => c.status,
  })
  const toggle = id => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })

  // Ticked charges if there are any, otherwise everything on screen, in the order shown
  function print() {
    const win = openSheet()
    if (!win) return
    const rows = chosen.length ? chargeSort.rows.filter(c => sel.has(c.id)) : chargeSort.rows
    const dates = from && to ? `${fmtDate(from)} to ${fmtDate(to)}` : to ? `Through ${fmtDate(to)}` : from ? `From ${fmtDate(from)}` : 'All dates'
    printCharges(win, {
      orgName: organization?.name, title: 'Resident Charges', rows, numbers,
      subtitle: [status === 'all' ? 'Every status' : STATUS[status].label, source === 'all' ? 'Every department' : SOURCES[source].label, dates,
        q && `Search: ${q}`, chosen.length > 0 && 'Selected charges only'].filter(Boolean).join(' · '),
      sourceLabel: k => SOURCES[k]?.label || k, statusLabel: k => STATUS[k]?.label || k,
    })
  }

  async function exportSelected() {
    if (!chosen.length) return
    if (format === 'pcc' && (noNumber || noCode)) {
      setMsg({ ok: false, text: `PointClickCare needs a billing ID and a charge code on every line. ${noNumber ? `${noNumber} selected charge${noNumber === 1 ? ' is' : 's are'} for residents with no billing ID (Resident Numbers tab). ` : ''}${noCode ? `${noCode} ${noCode === 1 ? 'has' : 'have'} no charge code (Price List, or open the charge).` : ''}` })
      return
    }
    if (noNumber && !confirm(`${noNumber} of the selected charges are for residents with no resident number. Export anyway?`)) return
    setBusy(true); setMsg(null)
    const { data: batchId, error } = await supabase.rpc('billing_export', { p_ids: chosen.map(c => c.id), p_note: null })
    if (error) { setBusy(false); setMsg({ ok: false, text: error.message }); return }
    const { data: batch } = await supabase.from('charge_batches').select('batch_no').eq('id', batchId).single()
    saveExport(format, `resident-charges-export-${batch?.batch_no ?? ''}-${iso(new Date())}`, chosen, numbers)
    setBusy(false); setSel(new Set())
    setMsg({ ok: true, text: `Export #${batch?.batch_no} downloaded: ${chosen.length} charges, ${money(total)}. They're marked billed.` })
    reload()
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-3">
        <div className="relative flex-1 min-w-48">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search resident, number or description…" className={`${input} pl-9 rounded-xl`} />
        </div>
        <select value={status} onChange={e => { setStatus(e.target.value); setSel(new Set()) }} className={`${input} w-auto rounded-xl`}>
          <option value="pending">Not billed</option><option value="billed">Billed</option><option value="void">Void</option><option value="all">All</option>
        </select>
        <select value={source} onChange={e => setSource(e.target.value)} className={`${input} w-auto rounded-xl`}>
          <option value="all">Every department</option>
          {Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={`${input} w-auto rounded-xl`} />
        <input type="date" value={to} onChange={e => setTo(e.target.value)} className={`${input} w-auto rounded-xl`} />
        {perms.create && (
          <button onClick={() => setOpen('new')} className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium hover:bg-slate-50">
            <Plus size={15} /> Add Charge
          </button>
        )}
        <button onClick={print} disabled={!list.length} title={chosen.length ? 'Print the selected charges' : 'Print the charges shown below'}
          className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium hover:bg-slate-50 disabled:opacity-50">
          <Printer size={15} /> {chosen.length ? `Print selected (${chosen.length})` : 'Print'}
        </button>
      </div>
      {msg && <div className={`mb-3 px-4 py-2 rounded-lg text-sm flex items-center gap-2 ${msg.ok ? 'bg-green-50 text-green-800 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>{msg.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}{msg.text}</div>}
      {status === 'pending' && unpriced > 0 && (
        <div className="mb-3 px-4 py-2 rounded-lg text-sm bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900">
          {unpriced} charge{unpriced === 1 ? ' needs' : 's need'} a price before {unpriced === 1 ? 'it' : 'they'} can be exported. Set prices in the Price List, or open a charge to price it.
        </div>
      )}
      {perms.approve && status === 'pending' && (
        <div className="mb-3 flex flex-wrap items-center gap-3 px-4 py-2.5 bg-brand-50 dark:bg-brand-950/30 rounded-xl text-sm">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={selectable.length > 0 && selectable.every(c => sel.has(c.id))}
              onChange={e => setSel(e.target.checked ? new Set(selectable.map(c => c.id)) : new Set())} />
            Select all ready ({selectable.length})
          </label>
          <span className="text-slate-500">{chosen.length} selected · {money(total)}</span>
          <div className="flex-1" />
          {charges.some(c => c.source === 'meter' && c.status === 'pending') && (
            <button onClick={() => setShowCheck(true)} className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg text-sm hover:border-brand-300" title="Look for meter reading problems before you export">
              Check meter readings
            </button>
          )}
          <select value={format} onChange={e => setFormat(e.target.value)} className="px-2 py-1.5 border border-slate-200 rounded-lg text-sm bg-white dark:bg-slate-800 dark:border-slate-700">
            {FORMATS.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}
          </select>
          <button onClick={exportSelected} disabled={!chosen.length || busy}
            className="flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white rounded-lg font-medium">
            <Download size={15} /> {busy ? 'Exporting…' : 'Export & mark billed'}
          </button>
        </div>
      )}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800 text-xs text-slate-500 uppercase tracking-wide">
            <tr>
              {perms.approve && status === 'pending' && <th className="w-8 px-3 py-2" />}
              <SortTh sort={chargeSort} col="date" className="text-left px-3 py-2">Date</SortTh><SortTh sort={chargeSort} col="resident" className="text-left px-3 py-2">Resident</SortTh>
              <SortTh sort={chargeSort} col="charge" className="text-left px-3 py-2">Charge</SortTh><SortTh sort={chargeSort} col="qty" className="text-right px-3 py-2">Qty</SortTh>
              <SortTh sort={chargeSort} col="price" className="text-right px-3 py-2">Price</SortTh><SortTh sort={chargeSort} col="amount" className="text-right px-3 py-2">Amount</SortTh><SortTh sort={chargeSort} col="status" className="text-left px-3 py-2">Status</SortTh>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={8} className="text-center py-12 text-slate-400">No charges here.</td></tr>}
            {chargeSort.rows.map(c => (
              <tr key={c.id} onClick={() => setOpen(c)} className="border-t border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer">
                {perms.approve && status === 'pending' && (
                  <td className="px-3 py-2" onClick={e => e.stopPropagation()}>
                    <input type="checkbox" disabled={c.amount == null} checked={sel.has(c.id)} onChange={() => toggle(c.id)} />
                  </td>
                )}
                <td className="px-3 py-2 whitespace-nowrap text-slate-600 dark:text-slate-300">{fmtDate(c.service_date)}</td>
                <td className="px-3 py-2">
                  <div className="font-medium text-slate-800 dark:text-slate-100">{c.resident_name}</div>
                  <div className="text-xs">{numbers[c.resident_id] ? <span className="text-slate-400">#{numbers[c.resident_id]}</span> : <span className="text-amber-600">No resident #</span>}</div>
                </td>
                <td className="px-3 py-2">
                  <div className="text-slate-700 dark:text-slate-200">{c.description}</div>
                  <div className="flex gap-1.5 mt-0.5">
                    <span className={`text-[11px] px-1.5 py-0.5 rounded ${SOURCES[c.source]?.cls}`}>{SOURCES[c.source]?.label}</span>
                    {c.charge_code && <span className="text-[11px] text-slate-400">{c.charge_code}</span>}
                  </div>
                </td>
                <td className="px-3 py-2 text-right">{Number(c.quantity)}</td>
                <td className="px-3 py-2 text-right">{c.unit_price == null ? <span className="text-amber-600">Needs price</span> : money(c.unit_price)}</td>
                <td className="px-3 py-2 text-right font-semibold">{money(c.amount)}</td>
                <td className="px-3 py-2"><span className={`text-xs px-2 py-0.5 rounded-full border ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && (
        <ChargeModal charge={open === 'new' ? null : open} residents={residents} items={items} canEdit={open === 'new' ? perms.create : perms.edit}
          onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload() }} />
      )}
      {showCheck && <ReadingCheck onClose={() => setShowCheck(false)} onChanged={reload} />}
    </div>
  )
}

function ExportsTab({ batches, residents, perms, reload }) {
  const { organization } = useAuth()
  const numbers = useMemo(() => Object.fromEntries(residents.map(r => [r.id, r.resident_number])), [residents])
  const batchSort = useSortable(batches, {
    num: b => b.batch_no,
    when: b => b.created_at,
    by: b => b.created_by_name,
    from: b => b.date_from,
    count: b => b.charge_count,
    total: b => Number(b.total),
  })
  const [busy, setBusy] = useState(null)
  async function again(b, format) {
    setBusy(b.id)
    const { data } = await supabase.from('resident_charges').select('*').eq('batch_id', b.id).order('resident_name').order('service_date')
    setBusy(null)
    saveExport(format, `resident-charges-export-${b.batch_no}-${b.created_at.slice(0, 10)}`, data || [], numbers)
  }
  async function print(b) {
    const win = openSheet()
    if (!win) return
    setBusy(b.id)
    const { data, error } = await supabase.from('resident_charges').select('*').eq('batch_id', b.id).order('resident_name').order('service_date')
    setBusy(null)
    if (error) { win.close(); alert(error.message); return }
    printCharges(win, {
      orgName: organization?.name, title: `Resident Charges: Export #${b.batch_no}`, rows: data || [], numbers,
      subtitle: `Exported ${new Date(b.created_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}${b.created_by_name ? ` by ${b.created_by_name}` : ''} · Charges from ${fmtDate(b.date_from)} to ${fmtDate(b.date_to)}`,
      sourceLabel: k => SOURCES[k]?.label || k, statusLabel: k => STATUS[k]?.label || k,
    })
  }
  async function reopen(b) {
    if (!confirm(`Reopen export #${b.batch_no}? Its ${b.charge_count} charges go back to Not billed so they can be fixed and exported again. Only do this if the file was not posted in PointClickCare.`)) return
    setBusy(b.id)
    const { error } = await supabase.rpc('billing_reopen_batch', { p_batch: b.id })
    setBusy(null)
    if (error) alert(error.message); else reload()
  }
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 dark:bg-slate-800 text-xs text-slate-500 uppercase tracking-wide">
          <tr><SortTh sort={batchSort} col="num" className="text-left px-3 py-2">Export</SortTh><SortTh sort={batchSort} col="when" className="text-left px-3 py-2">When</SortTh><SortTh sort={batchSort} col="by" className="text-left px-3 py-2">By</SortTh>
            <SortTh sort={batchSort} col="from" className="text-left px-3 py-2">Charges from</SortTh><SortTh sort={batchSort} col="count" className="text-right px-3 py-2">Charges</SortTh><SortTh sort={batchSort} col="total" className="text-right px-3 py-2">Total</SortTh><th className="px-3 py-2" /></tr>
        </thead>
        <tbody>
          {batches.length === 0 && <tr><td colSpan={7} className="text-center py-12 text-slate-400">No exports yet.</td></tr>}
          {batchSort.rows.map(b => (
            <tr key={b.id} className={`border-t border-slate-100 dark:border-slate-800 ${b.reopened_at ? 'opacity-50' : ''}`}>
              <td className="px-3 py-2 font-semibold">#{b.batch_no}{b.reopened_at && <span className="ml-2 text-xs font-normal text-slate-500">Reopened</span>}</td>
              <td className="px-3 py-2">{new Date(b.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</td>
              <td className="px-3 py-2">{b.created_by_name}</td>
              <td className="px-3 py-2">{fmtDate(b.date_from)} to {fmtDate(b.date_to)}</td>
              <td className="px-3 py-2 text-right">{b.charge_count}</td>
              <td className="px-3 py-2 text-right font-semibold">{money(b.total)}</td>
              <td className="px-3 py-2 text-right whitespace-nowrap">
                {!b.reopened_at && <>
                  <button onClick={() => again(b, 'pcc')} disabled={busy === b.id} className="px-2 py-1 text-xs text-slate-500 hover:text-brand-600" title="Download the PointClickCare import file again">PointClickCare file</button>
                  <button onClick={() => again(b, 'csv')} disabled={busy === b.id} className="px-2 py-1 text-xs text-slate-500 hover:text-brand-600" title="Download as a spreadsheet">CSV</button>
                  <button onClick={() => print(b)} disabled={busy === b.id} className="p-1.5 text-slate-400 hover:text-brand-600 align-middle" title="Print this export"><Printer size={15} /></button>
                  {perms.approve && <button onClick={() => reopen(b)} disabled={busy === b.id} className="p-1.5 text-slate-400 hover:text-red-600" title="Reopen"><RotateCcw size={15} /></button>}
                </>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PriceListTab({ items, canEdit, reload }) {
  const { profile } = useAuth()
  const [rows, setRows] = useState(items)
  const [saving, setSaving] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => setRows(items), [items])
  const set = (id, k, v) => setRows(rs => rs.map(r => r.id === id ? { ...r, [k]: v } : r))
  const HINT = {
    il_cleaning: 'Each completed IL housekeeping visit. Per hour uses the actual hours on the visit.',
    il_late_cancel: 'A resident or family cancelled a booked visit less than 24 hours ahead. Leave blank or turn off if you don\'t charge for it.',
    supply: 'Central Supply items issued to a resident. The price comes from each item\'s sale price; set the charge code here.',
    transportation: 'Rides marked "Bill the resident" on the trip, once Completed. Per mile uses the trip\'s odometer readings.',
    meter: 'Each meter reading, split by move-in and move-out dates (Meter Moves tab). Leave the price blank to use the rate on the reading.',
    guest_stay: 'Short-term rental stays billed to the resident, once checked out. The nightly rate comes from each stay; set the charge code here.',
    wo_labor: 'Work orders marked "Bill the resident", once Completed: the labor hours to bill at this rate, rounded like IL housekeeping.',
    wo_parts: 'Work orders marked "Bill the resident", once Completed: the parts amount maintenance entered on the job. Set the charge code here.',
    manual: 'A preset for charges added by hand.',
  }
  async function save(r) {
    setSaving(r.id); setError('')
    const { error: err } = await supabase.from('charge_items').update({
      label: r.label.trim(), charge_code: r.charge_code?.trim() || null, unit: r.unit, rounding: r.rounding || 'exact', bill_from: r.bill_from || null,
      price: r.price === '' || r.price == null ? null : Number(r.price), is_active: r.is_active, updated_at: new Date().toISOString(),
      ...(r.source === 'meter' ? { minimum_amount: Number(r.minimum_amount) || 0, minimum_code: r.minimum_code?.trim() || null } : {}),
    }).eq('id', r.id)
    setSaving(null)
    if (err) setError(err.message); else reload()
  }
  async function addPreset() {
    const { error: err } = await supabase.from('charge_items').insert({ organization_id: profile.organization_id, source: 'manual', label: 'New charge', unit: 'each', sort_order: 10 })
    if (err) setError(err.message); else reload()
  }
  return (
    <div className="space-y-3">
      {error && <div className="px-4 py-2 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>}
      <p className="text-sm text-slate-500">Charge codes are your community's own codes from PointClickCare. New prices and charge codes fill in every charge that isn't billed yet, unless its price was set by hand.</p>
      {(() => {
        const missing = items.filter(r => r.is_active && !r.charge_code?.trim())
        return missing.length > 0 && (
          <div className="px-4 py-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg text-amber-800 dark:text-amber-300 text-sm">
            {missing.length === 1 ? '1 charge in use has' : `${missing.length} charges in use have`} no charge code: {missing.map(r => r.label).join(', ')}.
            Add a code, or turn off "In use" if you don't bill for it.
          </div>
        )
      })()}
      {rows.map(r => (
        <div key={r.id} className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4 ${r.is_active ? '' : 'opacity-60'}`}>
          <div className="flex items-center gap-2 mb-3">
            <span className={`text-xs px-2 py-0.5 rounded ${SOURCES[r.source]?.cls}`}>{SOURCES[r.source]?.label}</span>
            <span className="text-xs text-slate-400">{HINT[r.source]}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
            <div className="col-span-2"><label className={label}>Name on the charge</label><input value={r.label} disabled={!canEdit} onChange={e => set(r.id, 'label', e.target.value)} className={input} /></div>
            <div><label className={label}>Charge code</label><input value={r.charge_code || ''} disabled={!canEdit} onChange={e => set(r.id, 'charge_code', e.target.value)} className={input} /></div>
            {!['supply', 'guest_stay', 'wo_parts'].includes(r.source) ? <>
              <div><label className={label}>Price</label><input type="number" step="0.01" min="0" value={r.price ?? ''} disabled={!canEdit} onChange={e => set(r.id, 'price', e.target.value)} className={input} placeholder={r.source === 'meter' ? 'Rate on the reading' : 'Not set'} /></div>
              <div><label className={label}>Per</label>
                <select value={r.unit} disabled={!canEdit || ['il_late_cancel', 'wo_labor'].includes(r.source)} onChange={e => set(r.id, 'unit', e.target.value)} className={input}>
                  {r.source === 'il_cleaning' && <><option value="hour">Hour</option><option value="visit">Visit</option></>}
                  {r.source === 'wo_labor' && <option value="hour">Hour</option>}
                  {r.source === 'transportation' && <><option value="trip">Flat rate per trip</option><option value="mile">Per mile</option></>}
                  {r.source === 'meter' && <option value="usage">Per unit used (kWh)</option>}
                  {!['il_cleaning', 'transportation', 'meter', 'wo_labor'].includes(r.source) && <option value="each">Each</option>}
                </select></div>
            </> : <div className="col-span-2 text-xs text-slate-400 pb-2">{r.source === 'guest_stay' ? 'Priced per night on each stay (Property Management → Short-Term Rentals)'
              : r.source === 'wo_parts' ? 'Priced on each work order (the parts amount maintenance enters)' : 'Priced per item in Central Supply'}</div>}
          </div>
          {r.source === 'meter' && (
            <div className="mt-3 max-w-xs">
              <label className={label}>Bill readings taken on or after</label>
              <input type="date" value={r.bill_from || ''} disabled={!canEdit} onChange={e => set(r.id, 'bill_from', e.target.value)} className={input} />
              <p className="text-xs text-slate-400 mt-1">Earlier readings were billed another way and never become charges.</p>
            </div>
          )}
          {r.source === 'meter' && (
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
              <div><label className={label}>Minimum charge ($)</label>
                <input type="number" step="0.01" min="0" value={r.minimum_amount ?? 0} disabled={!canEdit} onChange={e => set(r.id, 'minimum_amount', e.target.value)} className={input} /></div>
              <div><label className={label}>Minimum charge code</label>
                <input value={r.minimum_code || ''} disabled={!canEdit} onChange={e => set(r.id, 'minimum_code', e.target.value)} className={input} placeholder={r.charge_code || 'Same code'} /></div>
              <p className="col-span-2 sm:col-span-3 text-xs text-slate-400 pb-2">
                0 = no minimum. If a resident's usage costs less, they're billed the minimum instead, under this code (blank = the code above).
                Move-in and move-out months get the same share of the minimum as of the usage.
              </p>
            </div>
          )}
          {['il_cleaning', 'wo_labor'].includes(r.source) && r.unit === 'hour' && (
            <div className="mt-3 max-w-xs">
              <label className={label}>Hours billed</label>
              <select value={r.rounding || 'exact'} disabled={!canEdit} onChange={e => set(r.id, 'rounding', e.target.value)} className={input}>
                <option value="exact">Exact hours (1.5 hours = 1.5)</option>
                <option value="up">Round up to the next hour (1.5 = 2)</option>
                <option value="down">Round down (1.5 = 1, never less than 1)</option>
                <option value="nearest">Nearest hour (1.25 = 1, 1.5 = 2)</option>
              </select>
            </div>
          )}
          {canEdit && (
            <div className="flex items-center justify-between mt-3">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={r.is_active} onChange={e => set(r.id, 'is_active', e.target.checked)} /> In use</label>
              <button onClick={() => save(r)} disabled={saving === r.id} className="px-4 py-1.5 bg-brand-600 hover:bg-brand-700 text-white text-sm rounded-lg">{saving === r.id ? 'Saving…' : 'Save'}</button>
            </div>
          )}
        </div>
      ))}
      {canEdit && <button onClick={addPreset} className="flex items-center gap-2 text-sm text-brand-600 hover:underline"><Plus size={14} /> Add a preset for charges added by hand</button>}
    </div>
  )
}

// Resident numbers: PointClickCare's resident number on each resident, typed or loaded from an export.
const NUM_HEADERS = ['resident number', 'resident #', 'resident no', 'resident id', 'res #', 'res no', 'id', 'number', 'account', 'account number', 'acct', 'mrn']
const LAST_HEADERS = ['last name', 'last', 'lastname', 'surname']
const FIRST_HEADERS = ['first name', 'first', 'firstname', 'given name']
const NAME_HEADERS = ['name', 'resident', 'resident name', 'full name']
const norm = s => (s || '').toLowerCase().replace(/[^a-z]/g, '')

function NumbersTab({ residents, canEdit, reload }) {
  const [q, setQ] = useState('')
  const [edits, setEdits] = useState({})
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const active = residents.filter(r => r.is_active)
  const missing = active.filter(r => !r.resident_number).length
  const list = active.filter(r => !q || `${r.last_name} ${r.first_name} ${r.resident_number || ''}`.toLowerCase().includes(q.toLowerCase()))

  async function apply(rows) {
    setBusy(true); setMsg(null)
    const { data, error } = await supabase.rpc('billing_set_resident_numbers', { p_rows: rows })
    setBusy(false)
    if (error) { setMsg({ ok: false, text: error.message.includes('residents_org_resident_number') ? 'Two residents can\'t have the same resident number.' : error.message }); return }
    setMsg({ ok: true, text: `${data} resident number${data === 1 ? '' : 's'} saved.` }); setEdits({}); setPreview(null); reload()
  }

  async function onFile(file) {
    setMsg(null)
    const rows = parseCSV(await file.text())
    if (rows.length < 2) { setMsg({ ok: false, text: 'That file has no rows.' }); return }
    const head = rows[0].map(h => h.trim().toLowerCase())
    const find = list => head.findIndex(h => list.includes(h))
    const iNum = find(NUM_HEADERS), iLast = find(LAST_HEADERS), iFirst = find(FIRST_HEADERS), iName = find(NAME_HEADERS)
    if (iNum < 0 || (iLast < 0 && iName < 0)) { setMsg({ ok: false, text: 'Couldn\'t find a resident number column and a name column. Headers found: ' + rows[0].join(', ') }); return }
    const byKey = new Map()
    for (const r of residents) {
      byKey.set(`${norm(r.last_name)}|${norm(r.first_name)}`, [...(byKey.get(`${norm(r.last_name)}|${norm(r.first_name)}`) || []), r])
    }
    const out = []
    for (const row of rows.slice(1)) {
      const num = (row[iNum] || '').trim()
      let last, first
      if (iLast >= 0) { last = row[iLast]; first = iFirst >= 0 ? row[iFirst] : '' }
      else { const n = row[iName] || ''; [last, first] = n.includes(',') ? n.split(',').map(s => s.trim()) : [n.split(' ').slice(-1)[0], n.split(' ')[0]] }
      if (!num || !last) continue
      let hits = byKey.get(`${norm(last)}|${norm(first)}`) || []
      if (!hits.length) hits = residents.filter(r => norm(r.last_name) === norm(last) && norm(r.first_name).startsWith(norm(first).slice(0, 3)))
      if (hits.length > 1) hits = hits.filter(r => r.is_active)
      out.push({ num, name: `${last}, ${first}`.trim(), match: hits.length === 1 ? hits[0] : null, many: hits.length > 1 })
    }
    setPreview(out)
  }

  const ready = (preview || []).filter(p => p.match && p.match.resident_number !== p.num)
  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          The billing ID from PointClickCare (the ID column on the business office sheets, e.g. 932) goes on every exported charge. <strong>{missing}</strong> of {active.length} active residents don't have one yet.
        </p>
        {canEdit && (
          <label className="mt-3 inline-flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg cursor-pointer">
            <Upload size={15} /> Load from a PointClickCare export (CSV)
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={e => { if (e.target.files[0]) onFile(e.target.files[0]); e.target.value = '' }} />
          </label>
        )}
        <p className="text-xs text-slate-400 mt-2">The file needs a resident number column and the name (Last Name and First Name, or one Name column like "Smith, Mary"). Save a PointClickCare report or Excel sheet as CSV.</p>
      </div>
      {msg && <div className={`px-4 py-2 rounded-lg text-sm ${msg.ok ? 'bg-green-50 text-green-800 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>{msg.text}</div>}
      {preview && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-brand-200 shadow-sm p-4">
          <div className="flex items-center gap-3 mb-3">
            <h3 className="font-semibold text-slate-800 dark:text-slate-100">From the file</h3>
            <span className="text-sm text-slate-500">{preview.filter(p => p.match).length} matched · {ready.length} to save · {preview.filter(p => !p.match).length} not matched</span>
            <div className="flex-1" />
            <button onClick={() => setPreview(null)} className="text-sm text-slate-500">Cancel</button>
            <button onClick={() => apply(ready.map(p => ({ id: p.match.id, number: p.num })))} disabled={!ready.length || busy}
              className="px-4 py-1.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm rounded-lg">Save {ready.length}</button>
          </div>
          <div className="max-h-80 overflow-y-auto text-sm divide-y divide-slate-100 dark:divide-slate-800">
            {preview.map((p, i) => (
              <div key={i} className="flex items-center gap-3 py-1.5">
                <span className="w-20 font-mono text-slate-500">#{p.num}</span>
                <span className="flex-1">{p.name}</span>
                {p.match
                  ? <span className={p.match.resident_number === p.num ? 'text-slate-400' : 'text-green-700'}>
                      {p.match.resident_number === p.num ? 'Already set' : `→ ${p.match.last_name}, ${p.match.first_name}${p.match.resident_number ? ` (was #${p.match.resident_number})` : ''}`}
                    </span>
                  : <span className="text-amber-600">{p.many ? 'More than one resident has this name' : 'No match in ElderLoop'}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search residents…" className={`${input} pl-9 rounded-xl`} />
        </div>
        {canEdit && Object.keys(edits).length > 0 && (
          <button onClick={() => apply(Object.entries(edits).map(([id, number]) => ({ id, number })))} disabled={busy}
            className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm rounded-xl">Save {Object.keys(edits).length} change{Object.keys(edits).length === 1 ? '' : 's'}</button>
        )}
      </div>
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm divide-y divide-slate-100 dark:divide-slate-800">
        {list.map(r => (
          <div key={r.id} className="flex items-center gap-3 px-4 py-2 text-sm">
            <span className="flex-1 text-slate-800 dark:text-slate-100">{r.last_name}, {r.first_name}</span>
            <span className="text-xs text-slate-400 w-32 truncate">{(r.care_level || '').replace('_', ' ')}</span>
            <input value={edits[r.id] ?? r.resident_number ?? ''} disabled={!canEdit}
              onChange={e => setEdits(x => ({ ...x, [r.id]: e.target.value }))} placeholder="Resident #"
              className="w-28 px-2 py-1 border border-slate-200 rounded-lg text-sm dark:bg-slate-800 dark:border-slate-700" />
          </div>
        ))}
      </div>
    </div>
  )
}

export default function ResidentCharges() {
  const { organization, can, profile } = useAuth()
  const [tab, setTab] = useState('charges')
  const [charges, setCharges] = useState([])
  const [batches, setBatches] = useState([])
  const [items, setItems] = useState([])
  const [residents, setResidents] = useState([])
  const [loading, setLoading] = useState(true)
  const isAdmin = ['org_admin', 'super_admin'].includes(profile?.role)
  const perms = {
    create: can('resident_billing', 'create'), edit: can('resident_billing', 'edit'),
    approve: can('resident_billing', 'approve'), settings: can('resident_billing', 'settings'),
  }

  const load = useCallback(async () => {
    if (!organization) return
    const orgId = organization.id
    const fetchAll = async (build) => {
      const out = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await build().range(from, from + 999)
        if (error || !data?.length) break
        out.push(...data)
        if (data.length < 1000) break
      }
      return out
    }
    const [c, b, i, r] = await Promise.all([
      fetchAll(() => supabase.from('resident_charges').select('*').eq('organization_id', orgId).order('service_date', { ascending: false }).order('resident_name')),
      supabase.from('charge_batches').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }),
      supabase.from('charge_items').select('*').eq('organization_id', orgId).order('sort_order').order('created_at'),
      fetchAll(() => supabase.from('residents').select('id, first_name, last_name, care_level, is_active, resident_number').eq('organization_id', orgId).order('last_name').order('first_name')),
    ])
    setCharges(c); setBatches(b.data || []); setItems(i.data || []); setResidents(r); setLoading(false)
  }, [organization])
  useEffect(() => { load() }, [load])

  const pending = charges.filter(c => c.status === 'pending')
  const TABS = [
    { key: 'charges', label: 'Charges', icon: Receipt },
    { key: 'exports', label: 'Exports', icon: Download },
    { key: 'prices',  label: 'Price List', icon: Tag },
    { key: 'numbers', label: 'Resident Numbers', icon: Hash },
    ...(items.some(i => i.source === 'meter') ? [{ key: 'moves', label: 'Meter Moves', icon: Gauge }] : []),
  ]
  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-semibold text-slate-800 dark:text-slate-100">Resident Charges</h1>
        <p className="text-slate-500 text-sm mt-0.5">Charges from every department, priced, exported for PointClickCare and marked billed.</p>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6">
        <div className="bg-yellow-50 dark:bg-yellow-950/30 rounded-2xl p-4"><div className="text-2xl font-display font-bold text-yellow-700">{pending.length}</div><div className="text-xs text-slate-500 mt-1">Not billed</div></div>
        <div className="bg-green-50 dark:bg-green-950/30 rounded-2xl p-4"><div className="text-2xl font-display font-bold text-green-700">{money(pending.reduce((t, c) => t + Number(c.amount || 0), 0))}</div><div className="text-xs text-slate-500 mt-1">Ready to bill</div></div>
        <div className="bg-amber-50 dark:bg-amber-950/30 rounded-2xl p-4"><div className="text-2xl font-display font-bold text-amber-700">{pending.filter(c => c.amount == null).length}</div><div className="text-xs text-slate-500 mt-1">Need a price</div></div>
      </div>
      <div className="flex gap-1 mb-6 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl w-fit flex-wrap">
        {TABS.map(t => {
          const Icon = t.icon
          return (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${tab === t.key ? 'bg-white dark:bg-slate-900 text-brand-700 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700'}`}>
              <Icon size={15} />{t.label}
            </button>
          )
        })}
      </div>
      {loading ? <div className="text-center py-16 text-slate-400">Loading…</div> : <>
        {tab === 'charges' && <ChargesTab charges={charges} residents={residents} items={items} perms={perms} reload={load} />}
        {tab === 'exports' && <ExportsTab batches={batches} residents={residents} perms={perms} reload={load} />}
        {tab === 'prices'  && <PriceListTab items={items} canEdit={perms.settings} reload={load} />}
        {tab === 'numbers' && <NumbersTab residents={residents} canEdit={perms.settings || isAdmin} reload={load} />}
        {tab === 'moves'   && <MeterMoves residents={residents} canEdit={perms.settings || perms.edit || isAdmin} onChanged={load} />}
      </>}
    </div>
  )
}
