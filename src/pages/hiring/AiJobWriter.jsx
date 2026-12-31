import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAiSection } from '../../hooks/useAiSection'
import { useAuth } from '../../context/AuthContext'
import { Sparkles, Check } from 'lucide-react'

const btn = 'flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
const heading = 'text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mt-2'
const PLACEHOLDER = /\[[A-Z][A-Z ]*(:[^\]]*)?\]/

// AI Add-on (Hiring section): write or improve a job posting's "What the job is" and
// "What you need". Only the posting's own fields and the typed notes are sent, never
// anything about applicants. Nothing changes until "Use this" (with Undo).
//   job:     the posting form's current values
//   onApply({ description, requirements })
export default function AiJobWriter({ job, onApply }) {
  const enabled = useAiSection('hiring')
  const { organization } = useAuth()
  const [brief, setBrief]     = useState('')
  const [loading, setLoading] = useState(null) // 'write' | 'improve'
  const [draft, setDraft]     = useState(null) // { description, requirements } or { error }
  const [before, setBefore]   = useState(null) // the text before "Use this", for Undo

  if (!enabled) return null

  const hasText = !!(job.description?.trim() || job.requirements?.trim())

  async function run(mode) {
    setLoading(mode); setDraft(null); setBefore(null)
    const { title, department, employment_type, shift, pay, description, requirements } = job
    const { data, error } = await supabase.functions.invoke('ai-assist', {
      body: {
        task: 'job_draft', mode, brief, title, department, employment_type, shift, pay,
        organization_id: organization?.id, // used only for ElderLoop support logins
        ...(mode === 'improve' ? { description, requirements } : {}),
      },
    })
    let message = 'Couldn’t write a draft right now. Your job posting is unchanged.'
    // Limits (429) come back with their own explanation
    if (error?.context?.status === 429) message = (await error.context.json().catch(() => null))?.error || message
    setDraft(error || !data?.suggestion ? { error: message } : data.suggestion)
    setLoading(null)
  }

  return (
    <div className="border border-brand-200 dark:border-brand-900 bg-brand-50/50 dark:bg-brand-950/20 rounded-xl p-3 space-y-3">
      <div className="flex items-center gap-2 text-sm font-medium text-brand-700 dark:text-brand-400"><Sparkles size={14} />Write with AI</div>
      <textarea rows={2} value={brief} onChange={e => setBrief(e.target.value)} aria-label="Notes for the AI"
        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm resize-none focus:outline-none focus:ring-2 focus:ring-brand-500"
        placeholder="Anything to include? (optional) e.g. serves meals and washes dishes, will train, every other weekend" />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => run('write')} disabled={!!loading || !job.title?.trim()}
          className={`${btn} text-white bg-brand-600 hover:bg-brand-700`}>
          <Sparkles size={13} className={loading === 'write' ? 'animate-pulse' : ''} />{loading === 'write' ? 'Writing...' : 'Write it'}
        </button>
        {hasText && (
          <button type="button" onClick={() => run('improve')} disabled={!!loading || !job.title?.trim()}
            className={`${btn} text-brand-700 dark:text-brand-400 bg-white dark:bg-slate-900 border border-brand-200 dark:border-brand-900 hover:bg-brand-50`}>
            <Sparkles size={13} className={loading === 'improve' ? 'animate-pulse' : ''} />{loading === 'improve' ? 'Improving...' : 'Improve what I wrote'}
          </button>
        )}
        {!job.title?.trim() && <span className="text-xs text-slate-500 dark:text-slate-400">Enter the job title first.</span>}
      </div>

      {draft?.error && <p className="text-xs text-red-600">{draft.error}</p>}

      {draft && !draft.error && before === null && (
        <div className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl">
          <div className="text-xs font-semibold text-brand-700 dark:text-brand-400">Suggested wording: read it before you post</div>
          <div className={heading}>What the job is</div>
          <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{draft.description}</p>
          <div className={heading}>What you need</div>
          <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{draft.requirements}</p>
          <button type="button" className={`${btn} mt-3 text-white bg-brand-600 hover:bg-brand-700`}
            onClick={() => {
              setBefore({ description: job.description, requirements: job.requirements })
              onApply({ description: draft.description, requirements: draft.requirements })
            }}>
            <Check size={13} /> Use this
          </button>
        </div>
      )}

      {before !== null && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          The AI wording is in the boxes below. Change anything you like.{' '}
          <button type="button" onClick={() => { onApply(before); setBefore(null); setDraft(null) }} className="font-semibold text-brand-600 hover:underline">Undo</button>
        </p>
      )}
      {PLACEHOLDER.test(`${job.description || ''} ${job.requirements || ''}`) && (
        <p className="text-xs text-amber-700 dark:text-amber-400">Answer or remove the [BRACKETED] parts below before you post. Applicants would see them.</p>
      )}
    </div>
  )
}
