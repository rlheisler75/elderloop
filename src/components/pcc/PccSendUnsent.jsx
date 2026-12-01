import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { Send, X, Loader2, CheckCircle2 } from 'lucide-react'
import { pccError, signInMessage } from './pccOutbound'
import { sendWithPointClickCare } from './pccSignIn'
import PccSignInButton from './PccSignInButton'

// "Send my unsent notes to PointClickCare": the author ticks their notes that aren't in
// PointClickCare yet and signs in ONCE; pcc-note-signin posts them one after another
// (20261201_pcc_send_batch.sql, pcc_my_unsent_notes). Staff asked for this so they don't sign in
// for every note. Shown only when the community is connected and the person has unsent notes.
const MAX = 25
const fmt = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''

export default function PccSendUnsent({ onSent }) {
  const { organization } = useAuth()
  const connected = !!organization?.pcc_facility_id?.trim?.()
  const [notes, setNotes]   = useState([])
  const [open, setOpen]     = useState(false)
  const [picked, setPicked] = useState(new Set())
  const [busy, setBusy]     = useState(false)
  const [result, setResult] = useState(null)

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('pcc_my_unsent_notes')
    setNotes(data || [])
  }, [])
  useEffect(() => { if (connected) load() }, [connected, load])

  if (!connected || (!notes.length && !open)) return null

  const key = n => `${n.source_table}:${n.source_id}`
  const openModal = () => {
    setPicked(new Set(notes.slice(0, MAX).map(key))); setResult(null); setOpen(true)
  }
  const toggle = k => setPicked(p => {
    const s = new Set(p)
    if (s.has(k)) s.delete(k); else if (s.size < MAX) s.add(k)
    return s
  })

  const send = async () => {
    setBusy(true); setResult(null)
    const chosen = notes.filter(n => picked.has(key(n)))
    const r = await sendWithPointClickCare(async () => {
      const ids = []
      for (const n of chosen) {
        const { data: id, error } = await supabase.rpc('pcc_queue_note', { p_table: n.source_table, p_id: n.source_id })
        if (error) throw new Error(`${n.resident_name}: ${pccError(error)}`)
        ids.push(id)
      }
      return ids
    })
    setBusy(false)
    setResult(r.result === 'sent'
      ? { ok: true, text: r.message || 'Sent to PointClickCare.' }
      : { ok: false, text: signInMessage(r) })
    await load()
    onSent?.()
  }

  return (
    <>
      <button onClick={openModal}
        className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-brand-200 dark:border-brand-900 text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-brand-950/40">
        <Send size={15} /> Send {notes.length} unsent to PointClickCare
      </button>
      {open && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => !busy && setOpen(false)}>
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-lg max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="font-semibold text-slate-800 dark:text-slate-100">Send your notes to PointClickCare</h2>
                <p className="text-xs text-slate-500 mt-0.5">Sign in once and the notes you tick are all posted under your PointClickCare login.</p>
              </div>
              <button onClick={() => setOpen(false)} disabled={busy} className="p-1 text-slate-400 hover:text-slate-600"><X size={18} /></button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-3 divide-y divide-slate-100 dark:divide-slate-800">
              {notes.length === 0 && <div className="py-6 text-center text-sm text-slate-400">All your notes are in PointClickCare.</div>}
              {notes.map(n => (
                <label key={key(n)} className="flex items-start gap-3 py-2.5 cursor-pointer">
                  <input type="checkbox" className="mt-1" checked={picked.has(key(n))} disabled={busy} onChange={() => toggle(key(n))} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{n.resident_name}</span>
                    <span className="block text-xs text-slate-500">{n.label} · {fmt(n.note_date)}{n.failed ? ' · last try failed' : ''}</span>
                  </span>
                </label>
              ))}
            </div>
            <div className="px-5 py-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
              {result && (
                <div className={`flex items-start gap-2 px-3 py-2 rounded-lg text-sm ${result.ok ? 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-300' : 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'}`}>
                  {result.ok && <CheckCircle2 size={15} className="mt-0.5 flex-shrink-0" />} {result.text}
                </div>
              )}
              {notes.length > 0 && (
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <span className="text-xs text-slate-500 flex items-center gap-1.5">
                    {busy && <Loader2 size={12} className="animate-spin" />}
                    {picked.size} selected{notes.length > MAX ? ` (up to ${MAX} at a time)` : ''}
                  </span>
                  <PccSignInButton onClick={send} busy={busy} disabled={!picked.size} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
