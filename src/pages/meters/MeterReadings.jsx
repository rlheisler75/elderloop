import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { useTierAccess } from '../../hooks/useTierAccess'
import {
  Plus, X, Edit2, Trash2, Search, Zap, Droplets,
  Flame, Thermometer, Gauge, ChevronRight, Settings,
  TrendingUp, TrendingDown, Minus, Calendar, Building2,
  Check, AlertCircle, Download, ScanLine, Printer, Camera, ImageOff
} from 'lucide-react'
import BarcodeScanner from '../supply/BarcodeScanner'
import MeterBarcodeLabels from './MeterBarcodeLabels'
import MeterBilling from './MeterBilling'
import EditReadingModal from '../../components/meters/EditReadingModal'
import ReadingCheck from '../../components/meters/ReadingCheck'

// ── Helpers ───────────────────────────────────────────────────
const ICON_MAP = {
  zap:         Zap,
  droplets:    Droplets,
  flame:       Flame,
  thermometer: Thermometer,
  gauge:       Gauge,
}

const getIcon = (icon) => ICON_MAP[icon] || Gauge

// meters.billing_type: revenue = billed to the resident (Billing Export), expense = paid by the community
const BILLING_TYPES = [
  { id: 'revenue', label: 'Billed to resident', short: 'Revenue', hint: 'Usage is re-billed to the resident (Billing Export)', badge: 'bg-green-50 text-green-700 dark:bg-green-950/50 dark:text-green-400' },
  { id: 'expense', label: 'Community expense',  short: 'Expense', hint: 'Common areas and buildings the community pays for', badge: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400' },
]
const billingOf = (m) => BILLING_TYPES.find(b => b.id === m?.billing_type) || BILLING_TYPES[1]
const isRevenue = (m) => m?.billing_type === 'revenue'

// Rollover: the dial shows meters.dial_digits digits (default 5) and starts again at 0.
// The database (meter_reading_usage trigger, 20261221_meter_rollover.sql) decides the saved usage:
// a lower reading counts as a rollover only when that usage is believable for the meter, else 0.
const dialWrap = (m) => Math.pow(10, Number(m?.dial_digits) || 5)
const rolloverUsage = (prev, reading, wrap) => (((reading - prev) % wrap) + wrap) % wrap
// 'rollover' = lower than the reading before but counted; 'check' = lower and nothing counted
// (same rule in MeterBilling.jsx)
const readingCheck = (r) => {
  if (r?.previous_value == null || r?.reading_value == null) return null
  if (Number(r.reading_value) >= Number(r.previous_value)) return null
  return Number(r.usage) > 0 ? 'rollover' : 'check'
}

const fmtNum = (n, decimals = 2) => n != null ? Number(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : '—'
const fmtCost = (n) => n != null ? `$${fmtNum(n)}` : '—'
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` }
const monthName = (d) => new Date(d + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

// Phone photos are several MB; a 1600px JPEG still shows the dial digits clearly
const shrinkPhoto = (file, maxSide = 1600) => new Promise((resolve) => {
  const img = new Image()
  const url = URL.createObjectURL(file)
  img.onload = () => {
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
    URL.revokeObjectURL(url)
    canvas.toBlob(b => resolve(b || file), 'image/jpeg', 0.85)
  }
  img.onerror = () => { URL.revokeObjectURL(url); resolve(file) }
  img.src = url
})

// ── Utility Type Manager ───────────────────────────────────────
function UtilityTypeManager({ orgId, types, onRefresh, onClose }) {
  const [form, setForm]   = useState({ name: '', unit: '', rate_per_unit: '', icon: 'zap', color: '#0c90e1' })
  const [adding, setAdding] = useState(false)
  const [saving, setSaving] = useState(false)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleAdd = async () => {
    if (!form.name.trim() || !form.unit.trim()) return
    setSaving(true)
    await supabase.from('utility_types').insert({
      organization_id: orgId,
      name: form.name.trim(), unit: form.unit.trim(),
      rate_per_unit: form.rate_per_unit || null,
      icon: form.icon, color: form.color,
      sort_order: types.length, is_active: true
    })
    setForm({ name: '', unit: '', rate_per_unit: '', icon: 'zap', color: '#0c90e1' })
    setAdding(false)
    setSaving(false)
    onRefresh()
  }

  const handleDelete = async (id) => {
    if (!confirm('Remove this utility type? All meters and readings for it will be affected.')) return
    await supabase.from('utility_types').update({ is_active: false }).eq('id', id)
    onRefresh()
  }

  const updateRate = async (id, rate) => {
    await supabase.from('utility_types').update({ rate_per_unit: parseFloat(rate) || null }).eq('id', id)
    onRefresh()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">Utility Types</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          {types.map(t => {
            const Icon = getIcon(t.icon)
            return (
              <div key={t.id} className="flex items-center gap-3 p-3 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{ background: t.color + '22' }}>
                  <Icon size={18} style={{ color: t.color }} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-slate-800 dark:text-slate-100 text-sm">{t.name}</div>
                  <div className="text-xs text-slate-400">per {t.unit}</div>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-slate-400">$</span>
                  <input
                    type="number" step="0.0001" defaultValue={t.rate_per_unit || ''}
                    onBlur={e => updateRate(t.id, e.target.value)}
                    className="w-20 px-2 py-1 border border-slate-200 rounded-lg text-xs text-right focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
                    placeholder="0.0000" />
                  <span className="text-xs text-slate-400">/{t.unit}</span>
                </div>
                <button onClick={() => handleDelete(t.id)}
                  className="p-1.5 text-slate-300 hover:text-red-500 rounded-lg transition-colors flex-shrink-0">
                  <Trash2 size={13} />
                </button>
              </div>
            )
          })}

          {adding ? (
            <div className="p-4 bg-brand-50 border-2 border-brand-200 rounded-xl space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <input value={form.name} onChange={e => set('name', e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
                  placeholder="Utility name *" />
                <input value={form.unit} onChange={e => set('unit', e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
                  placeholder="Unit (kWh, Gal...) *" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" step="0.0001" value={form.rate_per_unit} onChange={e => set('rate_per_unit', e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
                  placeholder="Rate per unit ($)" />
                <div className="flex gap-2">
                  <select value={form.icon} onChange={e => set('icon', e.target.value)}
                    className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100">
                    <option value="zap">⚡ Electric</option>
                    <option value="droplets">💧 Water</option>
                    <option value="flame">🔥 Gas</option>
                    <option value="thermometer">🌡 Heat</option>
                    <option value="gauge">📊 Other</option>
                  </select>
                  <input type="color" value={form.color} onChange={e => set('color', e.target.value)}
                    className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer p-0.5" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={() => setAdding(false)} className="px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 font-medium">Cancel</button>
                <button onClick={handleAdd} disabled={saving}
                  className="px-4 py-1.5 bg-brand-600 text-white text-sm font-medium rounded-lg hover:bg-brand-700 disabled:bg-brand-300 transition-colors">
                  {saving ? 'Adding...' : 'Add'}
                </button>
              </div>
            </div>
          ) : (
            <button onClick={() => setAdding(true)}
              className="w-full py-3 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-400 hover:border-brand-400 hover:text-brand-500 transition-colors flex items-center justify-center gap-2">
              <Plus size={14} /> Add Utility Type
            </button>
          )}
        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end flex-shrink-0">
          <button onClick={onClose} className="px-5 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg transition-colors">Done</button>
        </div>
      </div>
    </div>
  )
}

// ── Add Reading Modal ──────────────────────────────────────────
function AddReadingModal({ meter, lastReading, utilityType, onClose, onSave }) {
  const { profile } = useAuth()
  const [form, setForm] = useState({
    reading_date:  today(),
    reading_value: '',
    notes: '',
  })
  const [saving, setSaving]   = useState(false)
  const [error, setError]     = useState('')
  const [photo, setPhoto]     = useState(null)   // File from the camera
  const [preview, setPreview] = useState(null)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const pickPhoto = (file) => {
    if (!file) return
    if (preview) URL.revokeObjectURL(preview)
    setPhoto(file)
    setPreview(URL.createObjectURL(file))
  }
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const prevValue = lastReading?.reading_value
  const wrap      = dialWrap(meter)
  const isLower   = form.reading_value !== '' && prevValue != null && parseFloat(form.reading_value) < parseFloat(prevValue)
  const usage     = form.reading_value && prevValue != null
    ? (isLower ? rolloverUsage(parseFloat(prevValue), parseFloat(form.reading_value), wrap)
               : parseFloat(form.reading_value) - parseFloat(prevValue))
    : null
  const cost      = usage != null && utilityType?.rate_per_unit
    ? usage * parseFloat(utilityType.rate_per_unit)
    : null

  const handleSave = async () => {
    if (!form.reading_value || isNaN(parseFloat(form.reading_value))) {
      setError('Reading value is required'); return
    }
    if (isLower) {
      if (!confirm(`This reading (${form.reading_value}) is lower than the last one (${prevValue}).\n\n`
        + `If the meter rolled over past ${(wrap - 1).toLocaleString()}, that's ${fmtNum(usage, 0)} used. `
        + `ElderLoop counts it only if that's normal for this meter; otherwise it's saved as 0 and marked "Check reading".\n\n`
        + `Double-check the number and that this is the right meter. Save it?`)) return
    }
    setSaving(true)
    let photoUrl = null
    if (photo) {
      const blob = await shrinkPhoto(photo)
      const path = `meter-photos/${meter.organization_id}/${meter.id}/${Date.now()}.jpg`
      const { error: upErr } = await supabase.storage.from('announcement-images')
        .upload(path, blob, { contentType: 'image/jpeg' })
      if (upErr) { setError(`Photo didn't upload: ${upErr.message}`); setSaving(false); return }
      photoUrl = supabase.storage.from('announcement-images').getPublicUrl(path).data.publicUrl
    }
    const { error: err } = await supabase.from('meter_readings').insert({
      meter_id:        meter.id,
      organization_id: meter.organization_id,
      reading_date:    form.reading_date,
      reading_value:   parseFloat(form.reading_value),
      previous_value:  prevValue ?? null,
      usage:           usage,
      rate_per_unit:   utilityType?.rate_per_unit || null,
      estimated_cost:  cost,
      notes:           form.notes || null,
      photo_url:       photoUrl,
      read_by:         profile.id,
    })
    if (err) { setError(err.message); setSaving(false); return }
    onSave()
  }

  const Icon = getIcon(utilityType?.icon)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: (utilityType?.color || '#0c90e1') + '22' }}>
              <Icon size={18} style={{ color: utilityType?.color || '#0c90e1' }} />
            </div>
            <div>
              <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">Enter Reading</h2>
              <p className="text-xs text-slate-400">{meter.resident_name || 'Unknown'} · Unit {meter.unit || '—'}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"><X size={20} /></button>
        </div>
        <div className="px-6 py-5 space-y-4">
          {error && <div className="px-4 py-2 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>}

          {prevValue != null && (
            <div className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800 rounded-xl text-sm">
              <span className="text-slate-500">Previous reading</span>
              <span className="font-semibold text-slate-800 dark:text-slate-100">{fmtNum(prevValue, 0)} {utilityType?.unit}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Current Reading *</label>
            <div className="flex items-center gap-2">
              <input type="number" step="0.01" value={form.reading_value} onChange={e => set('reading_value', e.target.value)}
                className="flex-1 px-4 py-3 border border-slate-200 rounded-xl text-xl font-mono text-center focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
                placeholder="0.00" autoFocus />
              <span className="text-slate-400 text-sm font-medium">{utilityType?.unit}</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Photo of the Meter</label>
            {preview ? (
              <div className="relative">
                <img src={preview} alt="Meter reading" className="w-full max-h-56 object-contain rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
                <label className="absolute bottom-2 right-2 flex items-center gap-1.5 px-3 py-1.5 bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                  <Camera size={13} /> Retake
                  <input type="file" accept="image/*" capture="environment" className="hidden" onChange={e => pickPhoto(e.target.files?.[0])} />
                </label>
              </div>
            ) : (
              <label className="flex items-center justify-center gap-2 w-full px-4 py-4 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-500 dark:text-slate-400 hover:border-brand-300 hover:text-brand-600 cursor-pointer transition-colors">
                <Camera size={18} /> Take a photo of the dial
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={e => pickPhoto(e.target.files?.[0])} />
              </label>
            )}
            <p className="text-xs text-slate-400 mt-1">So the number can be checked if it looks wrong later.</p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Reading Date</label>
            <input type="date" value={form.reading_date} onChange={e => set('reading_date', e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100" />
          </div>

          {/* Live usage preview */}
          {usage != null && (
            <div className="p-4 rounded-xl border-2 space-y-2"
              style={{ borderColor: (utilityType?.color || '#0c90e1') + '44', background: (utilityType?.color || '#0c90e1') + '08' }}>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-600 dark:text-slate-300 font-medium">Usage this period</span>
                <span className="font-bold text-slate-800 dark:text-slate-100">{fmtNum(usage, 2)} {utilityType?.unit}</span>
              </div>
              {cost != null && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">{isRevenue(meter) ? 'Charge to resident' : 'Estimated cost'}</span>
                  <span className="font-semibold" style={{ color: utilityType?.color }}>{fmtCost(cost)}</span>
                </div>
              )}
              {utilityType?.rate_per_unit && (
                <div className="text-xs text-slate-400">Rate: ${fmtNum(utilityType.rate_per_unit, 4)} per {utilityType?.unit}</div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Notes</label>
            <input value={form.notes} onChange={e => set('notes', e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
              placeholder="Optional notes about this reading" />
          </div>
        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 font-medium">Cancel</button>
          <button onClick={handleSave} disabled={saving}
            className="px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-medium rounded-lg transition-colors">
            {saving ? 'Saving...' : 'Save Reading'}
          </button>
        </div>
      </div>
    </div>
  )
}

// Who is on the meter. Picking from the list links the meter to that resident (needed for billing);
// typing a name that isn't picked keeps it as plain text ("Vacant", "Short Term Rental").
function MeterResidentField({ residents, id, name, onChange }) {
  const [open, setOpen] = useState(false)
  const words = name.toLowerCase().split(/[\s,]+/).filter(Boolean)
  const list = residents
    .filter(r => id || words.every(w => `${r.first_name} ${r.last_name} ${r.unit || ''} ${r.room || ''} ${r.resident_number || ''}`.toLowerCase().includes(w)))
    .sort((a, b) => `${a.last_name}, ${a.first_name}`.localeCompare(`${b.last_name}, ${b.first_name}`))
  const plain = /^\s*(vacant|torn down|short term rental)/i.test(name)
  return (
    <div className="relative">
      <label htmlFor="meter-resident" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Resident</label>
      <div className="relative">
        <input id="meter-resident" value={name} autoComplete="off" onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
          onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}
          onChange={e => { onChange({ resident_id: null, resident_name: e.target.value }); setOpen(true) }}
          className="w-full pl-3 pr-8 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
          placeholder="Search by name or address" />
        {name && (
          <button type="button" aria-label="Clear resident" onMouseDown={e => e.preventDefault()}
            onClick={() => { onChange({ resident_id: null, resident_name: '' }); setOpen(true) }}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"><X size={14} /></button>
        )}
      </div>
      {open && !id && (
        <div className="absolute z-10 left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg">
          {list.slice(0, 60).map(r => (
            <button key={r.id} type="button" onMouseDown={e => e.preventDefault()}
              onClick={() => { onChange({ resident_id: r.id, resident_name: `${r.last_name}, ${r.first_name}` }); setOpen(false) }}
              className="block w-full text-left px-3 py-2 hover:bg-brand-50 dark:hover:bg-slate-700">
              <span className="block text-sm text-slate-800 dark:text-slate-100">{r.last_name}, {r.first_name}</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">{[r.unit, r.room].filter(Boolean).join(' ') || 'No address'}{r.resident_number ? ` · #${r.resident_number}` : ''}</span>
            </button>
          ))}
          {!list.length && <p className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">No resident found</p>}
        </div>
      )}
      {!id && name.trim() && !plain && (
        <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">Not linked to a resident. Pick a name from the list so this meter can be billed.</p>
      )}
    </div>
  )
}

// ── Add / Edit Meter Modal ──────────────────────────────────────
function AddMeterModal({ orgId, utilityTypes, residents, meter, defaultBilling = 'expense', onClose, onSave }) {
  const isEditing = !!meter
  const [form, setForm] = useState({
    utility_type_id: meter?.utility_type_id || utilityTypes[0]?.id || '',
    resident_id:     meter?.resident_id || null,
    resident_name:   meter?.resident_name || '',
    unit:             meter?.unit || '',
    building:         meter?.building || '',
    meter_number:     meter?.meter_number || '',
    billing_type:     meter?.billing_type || defaultBilling,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSave = async () => {
    if (!form.utility_type_id || !form.unit.trim()) { return }
    setSaving(true); setError('')
    // Only send the resident when it changed, so editing a meter number never unlinks anyone
    const residentChanged = !isEditing || form.resident_id !== (meter.resident_id || null) || form.resident_name !== (meter.resident_name || '')
    const payload = {
      utility_type_id: form.utility_type_id,
      ...(residentChanged && { resident_id: form.resident_id, resident_name: form.resident_name.trim() || null }),
      unit:          form.unit.trim(),
      building:      form.building || null,
      meter_number:  form.meter_number || null,
      billing_type:  form.billing_type,
    }
    const { error: err } = isEditing
      ? await supabase.from('meters').update(payload).eq('id', meter.id)
      : await supabase.from('meters').insert({ organization_id: orgId, is_active: true, ...payload })
    setSaving(false)
    if (err) { setError(err.message); return }
    onSave()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">{isEditing ? 'Edit Meter' : 'Add Meter'}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"><X size={20} /></button>
        </div>
        <div className="px-6 py-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Utility Type *</label>
            <div className="grid grid-cols-2 gap-2">
              {utilityTypes.map(t => {
                const Icon = getIcon(t.icon)
                return (
                  <button key={t.id} onClick={() => set('utility_type_id', t.id)}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-medium transition-all ${form.utility_type_id === t.id ? 'ring-2 ring-offset-1 ring-brand-400 border-transparent' : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'}`}
                    style={form.utility_type_id === t.id ? { background: t.color + '22', color: t.color } : {}}>
                    <Icon size={16} style={{ color: t.color }} />
                    {t.name}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Unit *</label>
              <input value={form.unit} onChange={e => set('unit', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
                placeholder="e.g. 101, 204A" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Building</label>
              <input value={form.building} onChange={e => set('building', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
                placeholder="Building name" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <MeterResidentField residents={residents} id={form.resident_id} name={form.resident_name}
              onChange={v => setForm(f => ({ ...f, ...v }))} />
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Meter Number</label>
              <input value={form.meter_number} onChange={e => set('meter_number', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
                placeholder="Physical meter ID" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Billing</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {BILLING_TYPES.map(b => (
                <button key={b.id} type="button" onClick={() => set('billing_type', b.id)} aria-pressed={form.billing_type === b.id}
                  className={`text-left px-3 py-2.5 rounded-xl border transition-all ${form.billing_type === b.id ? 'ring-2 ring-offset-1 ring-brand-400 border-transparent bg-brand-50 dark:bg-brand-950/30 dark:ring-offset-slate-900' : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'}`}>
                  <div className="text-sm font-medium text-slate-800 dark:text-slate-100">{b.label}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{b.hint}</div>
                </button>
              ))}
            </div>
          </div>
          {error && (
            <div className="flex items-center gap-2 px-3 py-2 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-red-700 dark:text-red-400 text-sm">
              <AlertCircle size={14} /> {error}
            </div>
          )}
        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 font-medium">Cancel</button>
          <button onClick={handleSave} disabled={saving || !form.utility_type_id || !form.unit}
            className="px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-medium rounded-lg transition-colors">
            {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Add Meter'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Meter History Modal ────────────────────────────────────────
function MeterHistoryModal({ meter, utilityType, onClose, onChanged }) {
  const { profile, can } = useAuth()
  const tierAccess = useTierAccess('meters')
  const [readings, setReadings] = useState([])
  const [loading, setLoading]   = useState(true)
  const [viewPhoto, setViewPhoto] = useState(null)   // reading whose photo is open
  const [changing, setChanging] = useState(null)     // { reading, mode: 'edit' | 'remove' }

  // Same rule as meter_reading_edit() / meter_reading_remove(): the person who took it, Meters
  // supervisor+, or the business office (resident_billing edit), and only while it isn't billed.
  const canRemove = (r) => !r.billed_at && (r.read_by === profile?.id || tierAccess.atLeast('supervisor') || can?.('resident_billing', 'edit'))

  async function changed() {
    setChanging(null); setViewPhoto(null)
    await fetchReadings()
    onChanged?.()
  }

  useEffect(() => { fetchReadings() }, [])

  async function fetchReadings() {
    // Name the reader link: billed_by also points at profiles, so a bare profiles() embed is
    // ambiguous and the whole request fails (the history showed "no readings").
    const { data, error } = await supabase.from('meter_readings')
      .select('*, profiles:profiles!meter_readings_read_by_fkey(first_name, last_name)')
      .eq('meter_id', meter.id)
      .order('reading_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(24)
    if (error) console.error('Meter history:', error.message)
    setReadings(data || [])
    setLoading(false)
  }

  const Icon = getIcon(utilityType?.icon)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: (utilityType?.color || '#0c90e1') + '22' }}>
              <Icon size={18} style={{ color: utilityType?.color || '#0c90e1' }} />
            </div>
            <div>
              <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">{meter.resident_name || 'Unit ' + meter.unit}</h2>
              <p className="text-xs text-slate-400">{utilityType?.name} · Unit {meter.unit}{meter.meter_number ? ` · #${meter.meter_number}` : ''}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="text-center py-10 text-slate-400 text-sm">Loading...</div>
          ) : readings.length === 0 ? (
            <div className="text-center py-10 text-slate-400 text-sm">No readings yet.</div>
          ) : (
            <div className="overflow-x-auto">
            <table className="w-full min-w-[600px]">
              <thead className="sticky top-0 bg-white dark:bg-slate-900">
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800">
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Date</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wide">Reading</th>
                  <th className="px-2 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wide">Photo</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wide">Usage</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wide">{isRevenue(meter) ? 'Charge' : 'Est. Cost'}</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Read By</th>
                  <th className="pr-3 py-3"><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody>
                {readings.map((r, i) => {
                  const isHighest = i === 0
                  return (
                    <tr key={r.id} className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                      <td className="px-4 py-3 text-sm text-slate-700 dark:text-slate-300">
                        {new Date(r.reading_date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        {r.notes && <div className="text-xs text-slate-400 italic">{r.notes}</div>}
                      </td>
                      <td className="px-4 py-3 text-sm text-right font-mono text-slate-800 dark:text-slate-100">{fmtNum(r.reading_value, 2)}</td>
                      <td className="px-2 py-2 text-center">
                        {r.photo_url ? (
                          <button onClick={() => setViewPhoto(r)} title="View photo">
                            <img src={r.photo_url} alt="Meter" className="w-10 h-10 object-cover rounded-lg border border-slate-200 dark:border-slate-700 inline-block" />
                          </button>
                        ) : (
                          <span title="No photo" className="inline-flex text-slate-300 dark:text-slate-600"><ImageOff size={16} /></span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-right">
                        {r.usage != null ? (
                          <span className="font-mono text-slate-700 dark:text-slate-300">{fmtNum(r.usage, 2)} <span className="text-slate-400 text-xs">{utilityType?.unit}</span></span>
                        ) : <span className="text-slate-300">—</span>}
                        {readingCheck(r) === 'rollover' && <div className="text-[11px] text-slate-400">Meter rolled over</div>}
                        {readingCheck(r) === 'check' && <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400" title="Lower than the reading before and not a believable rollover, so nothing was counted. Check the photo.">Check reading</div>}
                      </td>
                      <td className="px-4 py-3 text-sm text-right font-medium" style={{ color: utilityType?.color }}>
                        {fmtCost(r.estimated_cost)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-400">
                        {r.profiles ? `${r.profiles.first_name} ${r.profiles.last_name}` : '—'}
                        {r.billed_at && <div className="text-[11px] text-slate-400">Billed</div>}
                      </td>
                      <td className="pr-3 py-3 text-right">
                        {canRemove(r) && (
                          <div className="inline-flex">
                            <button onClick={() => setChanging({ reading: r, mode: 'edit' })}
                              className="p-1.5 text-slate-400 hover:text-brand-600 rounded-lg hover:bg-brand-50 dark:hover:bg-brand-950/30 transition-colors"
                              title="Fix this reading's number">
                              <Edit2 size={14} />
                            </button>
                            <button onClick={() => setChanging({ reading: r, mode: 'remove' })}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                              title="Remove this reading (saved by mistake)">
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            </div>
          )}
        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end flex-shrink-0">
          <button onClick={onClose} className="px-5 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg transition-colors">Close</button>
        </div>
      </div>

      {viewPhoto && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4" onClick={() => setViewPhoto(null)}>
          <div className="max-w-3xl w-full" onClick={e => e.stopPropagation()}>
            <img src={viewPhoto.photo_url} alt="Meter reading" className="w-full max-h-[75vh] object-contain rounded-xl bg-black" />
            <div className="flex items-center justify-between mt-3 text-white text-sm">
              <span>
                Entered <span className="font-mono font-semibold">{fmtNum(viewPhoto.reading_value, 2)}</span> {utilityType?.unit}
                {' · '}{new Date(viewPhoto.reading_date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                {viewPhoto.profiles && ` · ${viewPhoto.profiles.first_name} ${viewPhoto.profiles.last_name}`}
              </span>
              <div className="flex gap-2">
                {canRemove(viewPhoto) && (
                  <button onClick={() => setChanging({ reading: viewPhoto, mode: 'edit' })} className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-600 hover:bg-brand-700 rounded-lg">
                    <Edit2 size={14} /> Fix this reading
                  </button>
                )}
                <button onClick={() => setViewPhoto(null)} className="px-3 py-1.5 bg-white/15 hover:bg-white/25 rounded-lg">Close</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {changing && (
        <EditReadingModal
          reading={changing.reading}
          title={meter.resident_name || 'Unit ' + meter.unit}
          unit={utilityType?.unit}
          startWith={changing.mode}
          onClose={() => setChanging(null)}
          onSaved={changed}
        />
      )}
    </div>
  )
}

// ── Main Meter Readings Page ───────────────────────────────────
export default function MeterReadings() {
  const { profile, organization, can } = useAuth()
  // Tiered communities: Maintenance staff record readings; meters and utility
  // rates are the Maintenance Manager's
  const tierAccess = useTierAccess('meters')
  const canSetUp = tierAccess.atLeast('manager')
  // Billing Export: mirrors meter_can_bill() (Org Admins + Meters "costs")
  const canBill = ['org_admin', 'super_admin'].includes(profile?.role) || can('meters', 'costs')
  const [showBilling, setShowBilling] = useState(false)
  const [showCheck, setShowCheck]     = useState(false)
  const [utilityTypes, setUtilityTypes] = useState([])
  const [meters, setMeters]             = useState([])
  const [residents, setResidents]       = useState([])
  const [lastReadings, setLastReadings] = useState({})
  const [loading, setLoading]           = useState(true)
  const [search, setSearch]             = useState('')
  const [filterType, setFilterType]     = useState('all')
  const [activeTab, setActiveTab]       = useState(null)

  // Modals
  const [showUtilityManager, setShowUtilityManager] = useState(false)
  const [showAddMeter, setShowAddMeter]             = useState(false)
  const [readingMeter, setReadingMeter]             = useState(null)
  const [historyMeter, setHistoryMeter]             = useState(null)
  const [editingMeter, setEditingMeter]             = useState(null)
  const [showScanner, setShowScanner]               = useState(false)
  const [showBarcodeLabels, setShowBarcodeLabels]   = useState(false)
  const [scanError, setScanError]                   = useState('')

  useEffect(() => { if (organization) fetchAll() }, [organization])

  async function fetchAll() {
    setLoading(true)
    const [utRes, mRes, rRes] = await Promise.all([
      supabase.from('utility_types').select('*').eq('organization_id', organization.id).eq('is_active', true).order('sort_order'),
      supabase.from('meters').select('*').eq('organization_id', organization.id).eq('is_active', true).order('unit'),
      supabase.from('residents').select('id,first_name,last_name,unit,room,resident_number').eq('organization_id', organization.id).eq('is_active', true),
    ])
    const types = utRes.data || []
    const meterList = mRes.data || []
    setUtilityTypes(types)
    setMeters(meterList)
    setResidents(rRes.data || [])
    if (types.length && !activeTab) setActiveTab(types[0]?.id)

    // Fetch last reading per meter
    if (meterList.length) {
      const { data: readings } = await supabase.from('meter_readings')
        .select('*')
        .in('meter_id', meterList.map(m => m.id))
        .order('reading_date', { ascending: false })
      if (readings) {
        const latest = {}
        readings.forEach(r => {
          if (!latest[r.meter_id]) latest[r.meter_id] = r
        })
        setLastReadings(latest)
      }
    }
    setLoading(false)
  }

  const handleDeleteMeter = async (id) => {
    if (!confirm('Remove this meter?')) return
    await supabase.from('meters').update({ is_active: false }).eq('id', id)
    fetchAll()
  }

  const handleScan = (code) => {
    setShowScanner(false)
    const meter = meters.find(m => m.meter_number === code)
    if (!meter) {
      setScanError(`No meter found with number "${code}"`)
      return
    }
    setScanError('')
    setActiveTab(meter.utility_type_id)
    setReadingMeter(meter)
  }

  const activeType  = utilityTypes.find(t => t.id === activeTab)
  const typeMeters  = meters.filter(m => {
    const matchType   = m.utility_type_id === activeTab
    const matchSearch = !search || `${m.resident_name} ${m.unit} ${m.building} ${m.meter_number}`.toLowerCase().includes(search.toLowerCase())
    return matchType && matchSearch
  })

  // Stats for active type
  const typeReadings = Object.values(lastReadings).filter(r =>
    typeMeters.some(m => m.id === r.meter_id)
  )
  const totalUsage = typeReadings.reduce((a, r) => a + (parseFloat(r.usage) || 0), 0)
  const meterById  = Object.fromEntries(typeMeters.map(m => [m.id, m]))
  const sumWhere   = (rev) => typeReadings.filter(r => isRevenue(meterById[r.meter_id]) === rev).reduce((a, r) => a + (parseFloat(r.estimated_cost) || 0), 0)
  const revenueTotal = sumWhere(true)
  const expenseTotal = sumWhere(false)
  const hasRevenue = typeMeters.some(isRevenue)
  const hasExpense = typeMeters.some(m => !isRevenue(m))
  const unread     = typeMeters.filter(m => !lastReadings[m.id]).length
  const Icon       = activeType ? getIcon(activeType.icon) : Gauge
  // New meters default to whatever most of this community's meters are.
  const defaultBilling = meters.filter(isRevenue).length > meters.length / 2 ? 'revenue' : 'expense'

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 mb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-800 dark:text-slate-100">Meter Readings</h1>
          <p className="text-slate-500 text-sm mt-0.5">Utility tracking and usage calculation</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {meters.some(isRevenue) && (
            <button onClick={() => setShowCheck(true)}
              className="flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300 hover:text-brand-600 rounded-xl text-sm font-medium transition-colors">
              <Check size={15} /> Check Readings
            </button>
          )}
          {canBill && (
            <button onClick={() => setShowBilling(true)}
              className="flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300 hover:text-brand-600 rounded-xl text-sm font-medium transition-colors">
              <Download size={15} /> Billing Export
            </button>
          )}
          {canSetUp && (
            <button onClick={() => setShowUtilityManager(true)}
              className="flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300 hover:text-brand-600 rounded-xl text-sm font-medium transition-colors">
              <Settings size={15} /> Utility Types
            </button>
          )}
          <button onClick={() => setShowBarcodeLabels(true)}
            className="flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300 hover:text-brand-600 rounded-xl text-sm font-medium transition-colors">
            <Printer size={15} /> Print Barcodes
          </button>
          <button onClick={() => { setScanError(''); setShowScanner(true) }}
            className="flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300 hover:text-brand-600 rounded-xl text-sm font-medium transition-colors">
            <ScanLine size={15} /> Scan Meter
          </button>
          {canSetUp && (
            <button onClick={() => setShowAddMeter(true)}
              className="flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-sm font-medium transition-colors">
              <Plus size={15} /> Add Meter
            </button>
          )}
        </div>
      </div>

      {scanError && (
        <div className="mb-4 flex items-center gap-2 px-4 py-2.5 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
          <AlertCircle size={15} /> {scanError}
          <button onClick={() => setScanError('')} className="ml-auto text-red-400 hover:text-red-600"><X size={14} /></button>
        </div>
      )}

      {/* Utility type tabs */}
      {utilityTypes.length > 0 ? (
        <>
          <div className="flex gap-2 mb-6 overflow-x-auto pb-1">
            {utilityTypes.map(t => {
              const TIcon = getIcon(t.icon)
              const count = meters.filter(m => m.utility_type_id === t.id).length
              return (
                <button key={t.id} onClick={() => setActiveTab(t.id)}
                  className={`flex items-center gap-2 px-5 py-3 rounded-2xl border text-sm font-medium flex-shrink-0 transition-all ${activeTab === t.id ? 'ring-2 ring-offset-1 ring-brand-400 border-transparent' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'}`}
                  style={activeTab === t.id ? { background: t.color + '18', color: t.color, borderColor: t.color + '44' } : {}}>
                  <TIcon size={16} style={{ color: t.color }} />
                  {t.name}
                  <span className="text-xs px-1.5 py-0.5 rounded-full font-bold"
                    style={activeTab === t.id ? { background: t.color + '33', color: t.color } : { background: '#f1f5f9', color: '#64748b' }}>
                    {count}
                  </span>
                </button>
              )
            })}
          </div>

          {activeType && (
            <>
              {/* Stats */}
              <div className={`grid grid-cols-2 gap-3 mb-5 ${hasRevenue && hasExpense ? 'sm:grid-cols-5' : 'sm:grid-cols-4'}`}>
                {[
                  { label: 'Meters',      value: typeMeters.length,           unit: '' },
                  { label: 'Unread',      value: unread,                      unit: '', alert: unread > 0 },
                  { label: 'Total Usage', value: fmtNum(totalUsage, 1),       unit: activeType.unit },
                  hasRevenue && { label: 'Billed to Residents', value: fmtCost(revenueTotal || null), unit: '', tone: 'text-green-700 dark:text-green-400' },
                  (hasExpense || !hasRevenue) && { label: 'Community Cost', value: fmtCost(expenseTotal || null), unit: '' },
                ].filter(Boolean).map(s => (
                  <div key={s.label} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4">
                    <div className="flex items-end gap-1">
                      <span className={`text-2xl font-display font-bold ${s.alert ? 'text-amber-600' : s.tone || 'text-slate-800 dark:text-slate-100'}`}>{s.value}</span>
                      {s.unit && <span className="text-xs text-slate-400 mb-1">{s.unit}</span>}
                    </div>
                    <div className="text-slate-400 text-xs mt-0.5">{s.label}</div>
                  </div>
                ))}
              </div>

              {/* Search */}
              <div className="relative mb-4">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={search} onChange={e => setSearch(e.target.value)}
                  placeholder="Search by resident, unit, or meter number..."
                  className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100" />
              </div>

              {/* Meter cards */}
              {loading ? (
                <div className="text-center py-16 text-slate-400">Loading...</div>
              ) : typeMeters.length === 0 ? (
                <div className="text-center py-16 text-slate-400">
                  <Gauge size={40} className="mx-auto mb-3 opacity-30" />
                  <p className="font-display text-lg">No {activeType.name} meters</p>
                  <p className="text-sm mt-1">Click "Add Meter" to set one up.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {typeMeters.map(meter => {
                    const last = lastReadings[meter.id]
                    const hasReading = !!last
                    return (
                      <div key={meter.id}
                        className={`bg-white dark:bg-slate-900 rounded-2xl border shadow-sm p-4 hover:shadow-md transition-all ${!hasReading ? 'border-amber-200 dark:border-amber-900 bg-amber-50/30 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'}`}>
                        <div className="flex items-start justify-between mb-3">
                          <div>
                            <div className="font-semibold text-slate-800 dark:text-slate-100 text-sm">{meter.resident_name || '—'}</div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              {[meter.building, `Unit ${meter.unit}`].filter(Boolean).join(' · ')}
                              {meter.meter_number && <span className="ml-1 text-slate-300">#{meter.meter_number}</span>}
                            </div>
                            <span className={`inline-block mt-1.5 text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded ${billingOf(meter).badge}`} title={billingOf(meter).hint}>
                              {billingOf(meter).short}
                            </span>
                          </div>
                          <div className="flex gap-1">
                            <button onClick={() => setHistoryMeter(meter)}
                              className="p-1.5 text-slate-400 hover:text-brand-600 rounded-lg hover:bg-brand-50 dark:hover:bg-brand-950/30 transition-colors" title="View history">
                              <TrendingUp size={13} />
                            </button>
                            {canSetUp && (
                              <>
                                <button onClick={() => setEditingMeter(meter)}
                                  className="p-1.5 text-slate-400 hover:text-brand-600 rounded-lg hover:bg-brand-50 dark:hover:bg-brand-950/30 transition-colors" title="Edit meter">
                                  <Edit2 size={13} />
                                </button>
                                <button onClick={() => handleDeleteMeter(meter.id)}
                                  className="p-1.5 text-slate-300 hover:text-red-500 rounded-lg transition-colors">
                                  <Trash2 size={13} />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {hasReading ? (
                          <div className="space-y-1.5 mb-3">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-slate-500">Last reading</span>
                              <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">{fmtNum(last.reading_value, 2)} {activeType.unit}</span>
                            </div>
                            {last.usage != null && (
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-slate-500">Usage</span>
                                <span className="font-mono text-slate-600 dark:text-slate-300">{fmtNum(last.usage, 2)} {activeType.unit}</span>
                              </div>
                            )}
                            {last.estimated_cost != null && (
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-slate-500">{isRevenue(meter) ? 'Charge' : 'Est. cost'}</span>
                                <span className="font-medium" style={{ color: activeType.color }}>{fmtCost(last.estimated_cost)}</span>
                              </div>
                            )}
                            <div className="text-xs text-slate-300">
                              {new Date(last.reading_date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 mb-3 text-xs text-amber-600">
                            <AlertCircle size={12} /> No readings yet
                          </div>
                        )}

                        <button onClick={() => setReadingMeter(meter)}
                          className="w-full py-2 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 border-2"
                          style={{
                            borderColor: activeType.color + '66',
                            color: activeType.color,
                            background: activeType.color + '0a'
                          }}>
                          <Gauge size={13} /> Enter Reading
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <div className="text-center py-20 text-slate-400">
          <Gauge size={48} className="mx-auto mb-4 opacity-30" />
          <p className="font-display text-xl text-slate-600 dark:text-slate-300">No utility types set up yet</p>
          <p className="text-sm mt-1 mb-6">Add the utilities you resell — electric, water, gas, or custom.</p>
          {canSetUp ? (
            <button onClick={() => setShowUtilityManager(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-xl transition-colors">
              <Settings size={15} /> Set Up Utility Types
            </button>
          ) : <p className="text-xs text-slate-400">Ask your Maintenance Manager to set them up.</p>}
        </div>
      )}

      {/* Modals */}
      {showUtilityManager && (
        <UtilityTypeManager
          orgId={organization.id} types={utilityTypes}
          onRefresh={fetchAll} onClose={() => setShowUtilityManager(false)} />
      )}
      {showAddMeter && (
        <AddMeterModal
          orgId={organization.id} utilityTypes={utilityTypes} residents={residents} defaultBilling={defaultBilling}
          onClose={() => setShowAddMeter(false)} onSave={() => { setShowAddMeter(false); fetchAll() }} />
      )}
      {readingMeter && (
        <AddReadingModal
          meter={readingMeter}
          lastReading={lastReadings[readingMeter.id]}
          utilityType={utilityTypes.find(t => t.id === readingMeter.utility_type_id)}
          onClose={() => setReadingMeter(null)}
          onSave={() => { setReadingMeter(null); fetchAll() }} />
      )}
      {historyMeter && (
        <MeterHistoryModal
          meter={historyMeter}
          utilityType={utilityTypes.find(t => t.id === historyMeter.utility_type_id)}
          onClose={() => setHistoryMeter(null)}
          onChanged={fetchAll} />
      )}
      {editingMeter && (
        <AddMeterModal
          orgId={organization.id} utilityTypes={utilityTypes} residents={residents} meter={editingMeter}
          onClose={() => setEditingMeter(null)} onSave={() => { setEditingMeter(null); fetchAll() }} />
      )}
      {showScanner && (
        <BarcodeScanner title="Scan Meter Barcode" onScan={handleScan} onClose={() => setShowScanner(false)} />
      )}
      {showBarcodeLabels && (
        <MeterBarcodeLabels onClose={() => setShowBarcodeLabels(false)} />
      )}
      {showBilling && (
        <MeterBilling meters={meters.filter(isRevenue)} expenseCount={meters.filter(m => !isRevenue(m)).length}
          utilityTypes={utilityTypes} onClose={() => setShowBilling(false)} />
      )}
      {showCheck && <ReadingCheck onClose={() => setShowCheck(false)} onChanged={fetchAll} />}
    </div>
  )
}
