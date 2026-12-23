import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { X, ImageOff, Trash2, Save } from 'lucide-react'

// Fix a meter reading in place, next to its photo (meter_reading_edit), or remove it
// (meter_reading_remove). Both refuse billed readings and need a reason; the database
// recounts usage and re-prorates the charges. Used by the meter history and Check readings.
const fmt = (n) => n != null ? Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—'
const fmtDate = (d) => d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''
const input = 'w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100'
const label = 'block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5'

export default function EditReadingModal({ reading, title, unit, startWith = 'edit', onClose, onSaved }) {
  const [mode, setMode]     = useState(startWith)
  const [value, setValue]   = useState(reading.reading_value != null ? String(Number(reading.reading_value)) : '')
  const [date, setDate]     = useState(reading.reading_date || '')
  const [reason, setReason] = useState('')
  const [busy, setBusy]     = useState(false)
  const [error, setError]   = useState('')

  const prev = reading.previous_value != null ? Number(reading.previous_value) : null
  const n = value === '' ? null : Number(value)
  const preview = prev != null && n != null && !Number.isNaN(n) ? n - prev : null

  async function save() {
    setBusy(true); setError('')
    const { error } = mode === 'edit'
      ? await supabase.rpc('meter_reading_edit', { p_reading: reading.id, p_value: n, p_date: date || null, p_reason: reason })
      : await supabase.rpc('meter_reading_remove', { p_reading: reading.id, p_reason: reason })
    setBusy(false)
    if (error) { setError(error.message); return }
    onSaved?.()
  }

  const ok = reason.trim().length >= 3 && (mode === 'remove' || (n != null && !Number.isNaN(n) && n >= 0))

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="font-display font-semibold text-slate-800 dark:text-slate-100">{mode === 'edit' ? 'Fix this reading' : 'Remove this reading'}</h3>
            <p className="text-xs text-slate-400">{title} · {fmtDate(reading.reading_date)}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
        </div>

        <div className="grid md:grid-cols-[1fr_300px] gap-5 p-5">
          <div className="bg-black rounded-xl flex items-center justify-center min-h-[240px]">
            {reading.photo_url
              ? <img src={reading.photo_url} alt="Meter dial" className="w-full max-h-[65vh] object-contain rounded-xl" />
              : <div className="text-slate-400 text-sm flex flex-col items-center gap-2 py-16"><ImageOff size={28} /> No photo of the dial</div>}
          </div>

          <div className="space-y-4">
            <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-sm">
              <button onClick={() => setMode('edit')} className={`flex-1 py-1.5 ${mode === 'edit' ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>Fix number</button>
              <button onClick={() => setMode('remove')} className={`flex-1 py-1.5 ${mode === 'remove' ? 'bg-red-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>Remove</button>
            </div>

            <div className="text-sm text-slate-600 dark:text-slate-300 space-y-0.5">
              <div>Entered: <span className="font-mono font-semibold">{fmt(reading.reading_value)}</span> {unit}</div>
              {prev != null && <div>Reading before: <span className="font-mono">{fmt(prev)}</span></div>}
              {reading.usage != null && <div>Counted: <span className="font-mono">{fmt(reading.usage)}</span> {unit}</div>}
            </div>

            {mode === 'edit' ? (
              <>
                <div>
                  <label className={label}>Number on the dial *</label>
                  <input type="number" inputMode="decimal" min="0" step="any" value={value} onChange={e => setValue(e.target.value)} autoFocus className={`${input} font-mono text-lg`} />
                  {preview != null && (
                    <p className={`text-xs mt-1 ${preview < 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                      {preview >= 0 ? `Usage will be ${fmt(preview)} ${unit || ''}.` : 'Lower than the reading before: it counts only if it looks like the meter rolled over.'}
                    </p>
                  )}
                </div>
                <div>
                  <label className={label}>Reading date</label>
                  <input type="date" value={date} onChange={e => setDate(e.target.value)} className={input} />
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-500">The next reading is then counted from the one before it. Use this for a reading entered twice or on the wrong meter.</p>
            )}

            <div>
              <label className={label}>Why? *</label>
              <input value={reason} onChange={e => setReason(e.target.value)}
                placeholder={mode === 'edit' ? 'e.g. Typo, missed a digit' : 'e.g. Entered twice, wrong meter'} className={input} />
            </div>

            {error && <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>}

            <div className="flex justify-end gap-2">
              <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg">Cancel</button>
              <button onClick={save} disabled={busy || !ok}
                className={`flex items-center gap-1.5 px-4 py-2 disabled:opacity-50 text-white text-sm font-medium rounded-lg ${mode === 'edit' ? 'bg-brand-600 hover:bg-brand-700' : 'bg-red-600 hover:bg-red-700'}`}>
                {mode === 'edit' ? <Save size={14} /> : <Trash2 size={14} />}
                {busy ? 'Saving…' : mode === 'edit' ? 'Save reading' : 'Remove reading'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
