import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { Loader2, Send } from 'lucide-react'
import { PCC_STATUS, pccError, fmtStamp, signInMessage } from './pccOutbound'
import { sendWithPointClickCare } from './pccSignIn'
import PccSignInButton from './PccSignInButton'

// "Send to PointClickCare" for one Social Services note (20261201_pcc_author_send.sql).
// Only the note's author sends it: pressing Send prepares it (pcc_queue_note) and opens
// Sign in with PointClickCare; the note is posted straight away under their own
// PointClickCare account. Once a sent case note is marked entered in error, the person who
// sent it can strike it out the same way (PointClickCare only lets a note's creator strike
// it out: 20261223_pcc_strikeout_author_only.sql; the SS Director can't any more).
// Hidden until the community has a PointClickCare Facility ID.
// Props: sourceTable="ss_case_notes|ss_discharge_plans" sourceId authorId enteredInError
// alreadyCharted (the author ticked "I already charted this in PointClickCare": no Send)
export default function PccSendButton({ sourceTable, sourceId, authorId, enteredInError = false, alreadyCharted = false }) {
  const { organization, profile } = useAuth()
  const connected = !!organization?.pcc_facility_id?.trim?.()
  const [item, setItem]     = useState(undefined) // the progress_note row; undefined = loading, null = none
  const [strike, setStrike] = useState(null)      // its strikeout row, if any
  const [busy, setBusy]     = useState(false)
  const [error, setError]   = useState('')

  const load = useCallback(async () => {
    const { data } = await supabase.from('pcc_outbound')
      .select('id,kind,status,created_at,created_by_name,sent_at,sent_by,sent_by_name,pcc_user,pcc_ref,error,struck_out_at,struck_out_by_name,original_id')
      .eq('source_table', sourceTable).eq('source_id', sourceId)
      .in('status', ['ready', 'sending', 'sent', 'failed'])
      .order('created_at', { ascending: false })
    setItem((data || []).find(r => r.kind === 'progress_note') || null)
    setStrike((data || []).find(r => r.kind === 'progress_note_strikeout') || null)
  }, [sourceTable, sourceId])

  useEffect(() => { if (connected && sourceId) load() }, [connected, sourceId, load])

  // Not connected yet: communities with pcc_preview see a greyed-out "coming soon" line instead
  // (20261201_pcc_preview.sql). Plain text on purpose: PointClickCare's sign-in button is only for
  // the working sign-in.
  if (!connected) {
    if (!organization?.pcc_preview || !sourceId) return null
    return (
      <div aria-disabled="true" title="Once your PointClickCare connection is approved, you'll send notes straight to the resident's chart with your own PointClickCare login."
        className="self-center inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap select-none cursor-default">
        <Send size={12} /> PointClickCare: coming soon
      </div>
    )
  }
  if (!sourceId) return null

  const isAuthor = authorId && authorId === profile?.id
  const sent = item?.status === 'sent'
  const struck = !!item?.struck_out_at

  const run = async (prepare) => {
    setBusy(true); setError('')
    // The sign-in window opens first, then the note is prepared (keeps pop-up blockers happy).
    const r = await sendWithPointClickCare(async () => {
      const { data: id, error: err } = await prepare()
      if (err) throw new Error(pccError(err))
      return id
    })
    setBusy(false)
    const msg = signInMessage(r)
    if (msg) setError(msg)
    load()
  }
  const send = () => run(() => supabase.rpc('pcc_queue_note', { p_table: sourceTable, p_id: sourceId }))
  const strikeOut = () => run(() => supabase.rpc('pcc_queue_strikeout', { p_outbound: item.id }))

  const canSend = isAuthor && !enteredInError && !alreadyCharted && !sent && item?.status !== 'sending'
  const strikeable = sent && !struck && enteredInError && sourceTable === 'ss_case_notes' && strike?.status !== 'sending'
  const isSender = !!item?.sent_by && item.sent_by === profile?.id
  const canStrike = strikeable && isSender
  // Someone else sent it: PointClickCare only lets the note's creator strike it out.
  const strikeNote = strikeable && !isSender
    ? `PointClickCare only lets the person who sent a note strike it out. Ask ${item.sent_by_name || 'them'} to strike it out with their PointClickCare login.`
    : ''

  const badge = struck
    ? { label: 'Struck out in PointClickCare', cls: PCC_STATUS.cancelled.cls,
        title: `Struck out${item.struck_out_by_name ? ` by ${item.struck_out_by_name}` : ''} · ${fmtStamp(item.struck_out_at)}` }
    : item && item.status !== 'ready'
      ? { ...PCC_STATUS[item.status],
          title: [
            item.sent_at && `Sent by ${item.sent_by_name || 'the author'}${item.pcc_user ? ` (PointClickCare: ${item.pcc_user})` : ''} · ${fmtStamp(item.sent_at)}`,
            item.error,
          ].filter(Boolean).join('\n') }
      : null

  if (item === undefined) return null
  if (!badge && !canSend) {
    return authorId && !isAuthor && !sent && !alreadyCharted
      ? <span className="text-xs text-slate-400">Only the author can send this to PointClickCare.</span>
      : null
  }

  return (
    <div className="flex flex-col items-start gap-1">
      {badge && (
        <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-medium ${badge.cls}`} title={badge.title}>
          PointClickCare: {badge.label}
        </span>
      )}
      {(canSend || canStrike) && (
        <div className="flex flex-col items-start gap-1">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
            {busy && <Loader2 size={12} className="animate-spin" />}
            {canStrike ? 'Strike this note out in PointClickCare'
              : item?.status === 'failed' ? 'Send to PointClickCare again' : 'Send to PointClickCare'}
          </span>
          <PccSignInButton onClick={canStrike ? strikeOut : send} busy={busy} />
        </div>
      )}
      {strikeNote && <span className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">{strikeNote}</span>}
      {strike?.status === 'failed' && !struck && <span className="text-xs text-red-600 dark:text-red-400 max-w-xs">Strikeout not sent: {strike.error}</span>}
      {(canSend || canStrike) && !busy && !error && (
        <span className="text-[11px] text-slate-400 max-w-xs">You'll sign in with your own PointClickCare login; it posts under your name.</span>
      )}
      {error && <span className="text-xs text-red-600 dark:text-red-400 max-w-xs">{error}</span>}
    </div>
  )
}
