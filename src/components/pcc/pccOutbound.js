// Shared labels for the PointClickCare send log (pcc_outbound; 20261116_pcc_outbound_queue.sql,
// reworked by 20261201_pcc_author_send.sql: authors send their own notes with Sign in with
// PointClickCare, no approval step).
export const PCC_KIND_LABELS = {
  progress_note:           'Progress note',
  progress_note_strikeout: 'Strikeout',
}

export const PCC_STATUS = {
  ready:     { label: 'Not sent yet',                  cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900' },
  pending:   { label: 'Waiting (old approval step)',   cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900' },
  approved:  { label: 'Approved (old approval step)',  cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900' },
  sending:   { label: 'Sending',                       cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900' },
  sent:      { label: 'In PointClickCare',             cls: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-950/40 dark:text-green-300 dark:border-green-900' },
  failed:    { label: 'Not sent',                      cls: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900' },
  cancelled: { label: 'Cancelled',                     cls: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700' },
}

// Supabase RPC errors come back as { message }; show the database's own wording.
export const pccError = (e) => e?.message?.replace(/^.*?ERROR:\s*/, '') || 'Something went wrong'

export const fmtStamp = (ts) => ts
  ? new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  : ''

// What the sign-in window reported, in plain words.
export const signInMessage = (r) => ({
  sent: null,
  cancelled: 'PointClickCare sign-in was cancelled. Nothing was sent.',
  expired: r.message || 'The sign-in expired. Press the button again.',
  closed: 'The PointClickCare window was closed before it finished.',
  redirected: null,
  partial: r.message || 'Some notes could not be sent.',
}[r.result] ?? (r.message || 'It could not be sent to PointClickCare.'))
