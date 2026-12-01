import { useAuth } from '../../context/AuthContext'
import { ShieldCheck, CheckCircle2 } from 'lucide-react'

// The "documented in the EHR" field on Social Services notes (20261201_pcc_already_charted.sql).
//  * Community not connected to PointClickCare: the plain switch, "also charted in our EHR".
//  * Connected, and the note was sent from ElderLoop (pcc_document_id): a locked status line.
//  * Connected, not sent: "I already charted this in PointClickCare". Ticking it keeps ElderLoop
//    from sending the note (it would be charted twice); the database refuses the send too.
// Props: value (form.documented_in_emr), onChange(bool), readOnly, sentId (note.pcc_document_id), what ('contact' | 'discharge summary')
export default function EmrChartedField({ value, onChange, readOnly, sentId, what = 'contact' }) {
  const { organization } = useAuth()
  const connected = !!organization?.pcc_facility_id?.trim?.()

  if (connected && sentId) {
    return (
      <div className="flex items-start gap-2.5 p-3 bg-green-50 dark:bg-green-950/30 rounded-xl">
        <CheckCircle2 size={16} className="mt-0.5 text-green-600 dark:text-green-400 flex-shrink-0" />
        <div>
          <div className="text-sm font-medium text-green-800 dark:text-green-300">In PointClickCare</div>
          <div className="text-xs text-green-700/80 dark:text-green-400/80 mt-0.5">Sent from ElderLoop, so it's on the resident's chart. This can't be switched off.</div>
        </div>
      </div>
    )
  }

  if (connected) {
    return (
      <label className={`flex items-start gap-2.5 p-3 bg-slate-50 dark:bg-slate-800 rounded-xl ${readOnly ? '' : 'cursor-pointer'}`}>
        <input type="checkbox" className="mt-1" checked={!!value} disabled={readOnly} onChange={e => onChange(e.target.checked)} />
        <div>
          <div className="text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <ShieldCheck size={13} className="text-slate-400" /> I already charted this in PointClickCare
          </div>
          <div className="text-xs text-slate-400 mt-0.5">Tick this if you entered it straight in PointClickCare. ElderLoop then won't send it, so it isn't charted twice.</div>
        </div>
      </label>
    )
  }

  return (
    <div className="flex items-start gap-2.5 p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
      <button type="button" onClick={() => !readOnly && onChange(!value)} disabled={readOnly}
        className={`mt-0.5 w-11 h-6 rounded-full transition-colors relative flex-shrink-0 ${value ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-700'}`}>
        <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${value ? 'translate-x-5' : ''}`} />
      </button>
      <div>
        <div className="text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5"><ShieldCheck size={13} className="text-slate-400" /> Also documented in EMR</div>
        <div className="text-xs text-slate-400 mt-0.5">
          {what === 'contact'
            ? 'Flag if this same contact is also charted in your EHR (PointClickCare, MatrixCare), so this stays a quick internal log rather than duplicate charting.'
            : 'Flag if the formal discharge summary is also charted in your EHR (PointClickCare, MatrixCare).'}
        </div>
      </div>
    </div>
  )
}
