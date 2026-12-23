import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { Plug, X, Loader2, ChevronDown, ChevronRight } from 'lucide-react'
import { PCC_KIND_LABELS, PCC_STATUS, pccError, fmtStamp } from './pccOutbound'

// The PointClickCare send log (20261201_pcc_author_send.sql). Each Social Services note is
// sent by its author from the note itself, signing in with their own PointClickCare login,
// so there is no approval step here. People see their own items; the Social Services
// Director (and Org Admins) see the whole community's.
// Used in Admin Panel → PointClickCare and Social Services → PointClickCare.

const FILTERS = [
  { key: 'open',   label: 'Not sent',  statuses: ['ready', 'sending', 'failed', 'pending', 'approved'] },
  { key: 'sent',   label: 'Sent',      statuses: ['sent'] },
  { key: 'closed', label: 'Cancelled', statuses: ['cancelled'] },
  { key: 'all',    label: 'All',       statuses: null },
]
function Preview({ item }) {
  const p = item.payload || {}
  if (item.kind === 'progress_note_strikeout') {
    return <div className="text-xs text-slate-600 dark:text-slate-300">Strikes out PointClickCare note {p.progress_note_id}. Reason: {p.reason}</div>
  }
  return (
    <div className="text-xs text-slate-600 dark:text-slate-300">
      <div className="text-slate-400 mb-1">{p.note_type} progress note · effective {p.effective_date}{p.author_name ? ` · written by ${p.author_name}` : ''}</div>
      <div className="whitespace-pre-wrap bg-slate-50 dark:bg-slate-800/60 rounded-lg p-3">{p.text}</div>
    </div>
  )
}

export default function PccOutboundQueue({ kinds = ['progress_note', 'progress_note_strikeout'], title = 'Sent to PointClickCare' }) {
  const { organization, profile } = useAuth()
  const connected = !!organization?.pcc_facility_id?.trim?.()
  const [cancelling, setCancelling]     = useState(null)
  const [cancelReason, setCancelReason] = useState('')
  const [filter, setFilter]     = useState('open')
  const [items, setItems]       = useState(null)
  const [names, setNames]       = useState({})
  const [director, setDirector] = useState(false)
  const [expanded, setExpanded] = useState(null)
  const [busyId, setBusyId]     = useState(null)
  const [message, setMessage]   = useState(null)
  const kindsKey = kinds.join(',')

  const load = useCallback(async () => {
    const statuses = FILTERS.find(f => f.key === filter)?.statuses
    let q = supabase.from('pcc_outbound').select('*').in('kind', kindsKey.split(','))
      .order('created_at', { ascending: false }).limit(200)
    if (statuses) q = q.in('status', statuses)
    const [{ data, error }, { data: p }] = await Promise.all([q, supabase.rpc('pcc_my_permissions')])
    if (error) { setMessage({ type: 'error', text: error.message }); setItems([]); return }
    setItems(data || [])
    setDirector(!!p?.strikeout_any)
    const ids = [...new Set((data || []).map(i => i.resident_id).filter(Boolean))]
    if (ids.length) {
      const { data: rs } = await supabase.from('residents').select('id,first_name,last_name').in('id', ids)
      setNames(Object.fromEntries((rs || []).map(r => [r.id, `${r.first_name} ${r.last_name}`])))
    }
  }, [filter, kindsKey])

  useEffect(() => { load() }, [load])

  const cancel = async (item, reason) => {
    setBusyId(item.id); setMessage(null)
    const { error } = await supabase.rpc('pcc_outbound_decide', { p_id: item.id, p_decision: 'cancel', p_reason: reason })
    setBusyId(null); setCancelling(null); setCancelReason('')
    if (error) setMessage({ type: 'error', text: pccError(error) })
    load()
  }

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-6">
      <div className="mb-4">
        <h3 className="font-display text-lg font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <Plug size={17} className="text-brand-600" /> {title}
        </h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
          Each note is sent by the person who wrote it, from the note itself: they press Send to PointClickCare and sign in with
          their own PointClickCare login, so it posts under their name. ElderLoop doesn't keep their PointClickCare sign-in.
          A sent note marked entered in error is struck out the same way, by the person who sent it (PointClickCare's rule). {director ? 'You see everyone\'s notes here.' : 'You see your own notes here.'}
        </p>
        {!connected && (
          <p className="text-xs text-amber-700 dark:text-amber-400 mt-2">
            PointClickCare isn't connected for this community yet. Add the PointClickCare Facility ID in Org Settings once the partnership is set up.
          </p>
        )}
      </div>

      <div className="flex gap-1 mb-4 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl w-fit">
        {FILTERS.map(f => (
          <button key={f.key} onClick={() => setFilter(f.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${filter === f.key ? 'bg-white dark:bg-slate-900 text-brand-700 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
            {f.label}
          </button>
        ))}
      </div>

      {message && (
        <div className="mb-4 px-4 py-2 rounded-lg text-sm border bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-400">{message.text}</div>
      )}

      {items === null ? (
        <div className="py-8 flex justify-center"><Loader2 className="animate-spin text-slate-400" /></div>
      ) : items.length === 0 ? (
        <div className="py-8 text-center text-sm text-slate-400">Nothing here.</div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {items.map(item => {
            const s = item.struck_out_at
              ? { label: 'Struck out in PointClickCare', cls: PCC_STATUS.cancelled.cls }
              : (PCC_STATUS[item.status] || {})
            const open = expanded === item.id
            const mayCancel = ['ready', 'failed'].includes(item.status) && (item.created_by === profile?.id || director)
            return (
              <div key={item.id} className="py-3">
                <div className="flex items-start gap-3">
                  <button onClick={() => setExpanded(open ? null : item.id)} className="mt-0.5 text-slate-400 hover:text-slate-600" title="Show what is sent">
                    {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{names[item.resident_id] || 'Resident'}</span>
                      <span className="text-xs text-slate-500">{PCC_KIND_LABELS[item.kind]} · {item.summary}</span>
                      <span className={`inline-flex px-2 py-0.5 rounded-full border text-xs font-medium ${s.cls}`}>{s.label}</span>
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      {item.created_by_name || 'Someone'} · {fmtStamp(item.created_at)}
                      {item.sent_at && ` · Sent ${fmtStamp(item.sent_at)}${item.pcc_user ? ` as ${item.pcc_user} in PointClickCare` : ''}`}
                      {item.struck_out_at && ` · Struck out${item.struck_out_by_name ? ` by ${item.struck_out_by_name}` : ''} ${fmtStamp(item.struck_out_at)}`}
                      {item.decided_by_name && item.status === 'cancelled' && ` · Cancelled by ${item.decided_by_name}`}
                    </div>
                    {item.cancel_reason && <div className="text-xs text-slate-500 mt-1">Reason: {item.cancel_reason}</div>}
                    {item.error && <div className="text-xs text-red-600 dark:text-red-400 mt-1">{item.error}</div>}
                    {['ready', 'failed'].includes(item.status) && item.created_by === profile?.id && (
                      <div className="text-xs text-slate-500 mt-1">To send it, open the note in Social Services and press Send to PointClickCare.</div>
                    )}
                    {open && <div className="mt-3"><Preview item={item} /></div>}
                  </div>
                  {mayCancel && cancelling !== item.id && (
                    <button onClick={() => { setCancelling(item.id); setCancelReason('') }} disabled={busyId === item.id}
                      className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg text-slate-500 hover:text-red-600 flex-shrink-0">
                      <X size={12} /> Cancel
                    </button>
                  )}
                </div>
                {cancelling === item.id && (
                  <div className="mt-2 ml-7 flex flex-wrap items-center gap-2">
                    <input autoFocus value={cancelReason} onChange={e => setCancelReason(e.target.value)} maxLength={300}
                      placeholder="Reason (optional)"
                      className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 dark:text-slate-100" />
                    <button onClick={() => cancel(item, cancelReason)} disabled={busyId === item.id}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-50">Cancel this item</button>
                    <button onClick={() => setCancelling(null)} className="px-2 py-1.5 text-xs text-slate-500">Keep it</button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
