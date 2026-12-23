import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { useAiSection } from '../../hooks/useAiSection'
import { X, RefreshCw, Sparkles, AlertTriangle, Eye, Info, CheckCircle2, Edit2, Trash2, ImageOff, ChevronDown, ChevronRight } from 'lucide-react'
import EditReadingModal from './EditReadingModal'

// Check readings before billing: meter_reading_check() lists every problem in the readings
// waiting to be billed (duplicates, not counted, near-identical numbers on two meters, high/low,
// missing, nobody on the meter, unlinked occupant, no billing ID, ...). "Ask AI to review"
// (ai-assist task meter_review) adds plain-English advice per item, e.g. the likely right number.
// Each reading can be fixed or removed right here, next to its photo.
const GROUPS = [
  { key: 'fix',   title: 'Fix before billing', icon: AlertTriangle, tone: 'text-red-600',   ring: 'border-red-200 dark:border-red-900' },
  { key: 'check', title: 'Take a look',        icon: Eye,           tone: 'text-amber-600', ring: 'border-amber-200 dark:border-amber-900' },
  { key: 'info',  title: 'For your information', icon: Info,        tone: 'text-slate-500', ring: 'border-slate-200 dark:border-slate-700', collapsed: true },
]
const KIND_LABEL = {
  duplicate: 'Two readings', not_counted: 'Not counted', same_number: 'Same number as another meter',
  not_linked: 'Not linked to a resident', no_billing_id: 'No billing ID', missing: 'No reading',
  shared_meter_number: 'Shared meter number', zero: 'No use', high: 'High', low: 'Low',
  nobody: 'Nobody on the meter', moved_out: 'Moved out?', rollover: 'Rolled over', no_photo: 'No photo',
}
const PRIORITY = { fix_now: 'bg-red-50 text-red-700 border-red-200', check: 'bg-amber-50 text-amber-800 border-amber-200', fine: 'bg-green-50 text-green-700 border-green-200' }
const keyOf = (i) => `${i.kind}|${i.meter_id}|${i.reading_id || ''}`
const fmt = (n) => n != null ? Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—'

export default function ReadingCheck({ onClose, onChanged }) {
  const { organization } = useAuth()
  const aiOn = useAiSection('maintenance')
  const [items, setItems]   = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError]   = useState('')
  const [open, setOpen]     = useState({})
  const [editing, setEditing] = useState(null)   // { item, mode }
  const [ai, setAi]         = useState(null)     // { summary, advice: { key: {priority, advice} } }
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState('')

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true); setError('')
    const { data, error } = await supabase.rpc('meter_reading_check')
    setLoading(false)
    if (error) { setError(error.message); return }
    setItems(data || [])
  }

  async function askAi() {
    setAiBusy(true); setAiError('')
    const { data, error } = await supabase.functions.invoke('ai-assist', { body: { task: 'meter_review', organization_id: organization?.id } })
    setAiBusy(false)
    if (error || data?.error) {
      let msg = data?.error
      if (!msg && error?.context?.json) { try { msg = (await error.context.json()).error } catch { /* ignore */ } }
      setAiError(msg || 'The AI review didn\'t work. The list below is still complete.'); return
    }
    const advice = {}
    for (const a of data?.items || []) advice[keyOf(a)] = a
    setAi({ summary: data?.summary || '', advice })
  }

  async function saved() {
    setEditing(null)
    await load()
    onChanged?.()
  }

  const counts = Object.fromEntries(GROUPS.map(g => [g.key, items.filter(i => i.severity === g.key).length]))

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">Check readings before billing</h2>
            <p className="text-xs text-slate-400">Readings not billed yet, on meters billed to residents</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={load} disabled={loading} className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 hover:border-brand-300">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Check again
            </button>
            {aiOn && (
              <button onClick={askAi} disabled={aiBusy || loading || !items.length}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white rounded-lg">
                <Sparkles size={14} /> {aiBusy ? 'Reviewing…' : ai ? 'Review again' : 'Ask AI to review'}
              </button>
            )}
            <button onClick={onClose} className="text-slate-400 hover:text-slate-600 ml-1"><X size={20} /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && <div className="px-4 py-2 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>}
          {aiError && <div className="px-4 py-2 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-sm">{aiError}</div>}
          {ai?.summary && (
            <div className="px-4 py-3 bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-900 rounded-xl text-sm text-violet-900 dark:text-violet-200 flex gap-2">
              <Sparkles size={16} className="flex-shrink-0 mt-0.5" />
              <div><span className="font-semibold">AI review: </span>{ai.summary}<div className="text-[11px] text-violet-500 mt-1">Suggestions only. Check the photo before you change a number.</div></div>
            </div>
          )}

          {loading ? (
            <div className="text-center py-10 text-slate-400 text-sm">Checking…</div>
          ) : !error && counts.fix === 0 && counts.check === 0 ? (
            <div className="flex items-center gap-2 px-4 py-3 bg-green-50 border border-green-200 rounded-xl text-green-800 text-sm">
              <CheckCircle2 size={16} /> Nothing to fix. The readings are ready to bill.
            </div>
          ) : null}

          {!loading && GROUPS.map(g => {
            const list = items.filter(i => i.severity === g.key)
            if (!list.length) return null
            const shown = open[g.key] ?? !g.collapsed
            const GIcon = g.icon
            return (
              <div key={g.key} className={`border rounded-xl ${g.ring}`}>
                <button onClick={() => setOpen(o => ({ ...o, [g.key]: !shown }))} className="w-full flex items-center gap-2 px-4 py-2.5 text-left">
                  {shown ? <ChevronDown size={15} className="text-slate-400" /> : <ChevronRight size={15} className="text-slate-400" />}
                  <GIcon size={16} className={g.tone} />
                  <span className={`font-semibold text-sm ${g.tone}`}>{g.title}</span>
                  <span className="text-xs text-slate-400">({list.length})</span>
                </button>
                {shown && (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {list.map(i => {
                      const a = ai?.advice[keyOf(i)]
                      return (
                        <div key={keyOf(i)} className="flex gap-3 px-4 py-3">
                          <div className="w-14 h-14 flex-shrink-0">
                            {i.photo_url
                              ? <button onClick={() => setEditing({ item: i, mode: 'edit' })} title="Open the photo"><img src={i.photo_url} alt="Meter" className="w-14 h-14 object-cover rounded-lg border border-slate-200 dark:border-slate-700" /></button>
                              : <div className="w-14 h-14 rounded-lg bg-slate-50 dark:bg-slate-800 flex items-center justify-center text-slate-300"><ImageOff size={16} /></div>}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-semibold text-sm text-slate-800 dark:text-slate-100">{i.home}</span>
                              {i.who && <span className="text-xs text-slate-500">{i.who}</span>}
                              <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">{KIND_LABEL[i.kind] || i.kind}</span>
                            </div>
                            <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{i.detail}</p>
                            {i.reading_id && (
                              <p className="text-xs text-slate-400 mt-0.5 font-mono">
                                {i.previous_value != null && <>before {fmt(i.previous_value)} → </>}now {fmt(i.reading_value)}
                                {i.usage != null && <> · used {fmt(i.usage)}</>}{i.avg_usage != null && <> · usual {fmt(i.avg_usage)}</>}
                                {i.read_by_name && <span className="font-sans"> · {i.read_by_name}</span>}
                              </p>
                            )}
                            {a?.advice && (
                              <div className={`mt-1.5 inline-flex gap-1.5 items-start text-xs px-2 py-1 rounded-lg border ${PRIORITY[a.priority] || PRIORITY.check}`}>
                                <Sparkles size={12} className="mt-0.5 flex-shrink-0" /> {a.advice}
                              </div>
                            )}
                          </div>
                          {i.reading_id && (
                            <div className="flex flex-col gap-1">
                              <button onClick={() => setEditing({ item: i, mode: 'edit' })} className="flex items-center gap-1 px-2 py-1 text-xs text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-950/30 rounded-lg"><Edit2 size={12} /> Fix</button>
                              <button onClick={() => setEditing({ item: i, mode: 'remove' })} className="flex items-center gap-1 px-2 py-1 text-xs text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg"><Trash2 size={12} /> Remove</button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {editing && (
        <EditReadingModal
          reading={{ id: editing.item.reading_id, reading_value: editing.item.reading_value, previous_value: editing.item.previous_value,
                     reading_date: editing.item.reading_date, usage: editing.item.usage, photo_url: editing.item.photo_url }}
          title={editing.item.home}
          startWith={editing.mode}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
    </div>
  )
}
