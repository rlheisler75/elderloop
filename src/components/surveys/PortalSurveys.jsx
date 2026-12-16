// Surveys in the resident and family portals (20261216_portal_surveys.sql).
// A published, active survey with show_in_portal shows here for its portal_audience.
// Portal logins never read survey_responses: the list comes from portal_surveys() and
// answers go through portal_survey_submit(). On an anonymous survey (allow_anonymous)
// the response is saved with no name, no login and only the day, so the screen may say
// so; on any other survey it says the person's name is included.
import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { ClipboardList, CheckCircle2, ChevronRight, ChevronLeft, Star, ShieldCheck, User } from 'lucide-react'

// The caller's portal surveys; `open` = not yet answered this round.
export function usePortalSurveys(enabled = true) {
  const [surveys, setSurveys] = useState([])
  const reload = useCallback(async () => {
    if (!enabled) { setSurveys([]); return }
    const { data } = await supabase.rpc('portal_surveys')
    setSurveys(data || [])
  }, [enabled])
  useEffect(() => { reload() }, [reload])
  return { surveys, open: surveys.filter(s => !s.done).length, reload }
}

const btnBase = 'rounded-xl border-2 text-lg font-semibold transition-colors'
const btnOn = 'bg-brand-600 border-brand-600 text-white'
const btnOff = 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-brand-400'

function Question({ q, n, value, onChange }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
      <p className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-1">
        <span className="text-brand-600 mr-1.5">{n}.</span>{q.question}
      </p>
      <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">{q.is_required ? 'Please answer this one' : 'You can skip this one'}</p>

      {q.type === 'radio' && (
        <div className="space-y-2">
          {(q.options || []).map(opt => (
            <button key={opt} type="button" onClick={() => onChange(value === opt ? null : opt)}
              className={`w-full text-left px-4 py-3 ${btnBase} ${value === opt ? btnOn : btnOff}`}>{opt}</button>
          ))}
        </div>
      )}
      {q.type === 'checkbox' && (
        <div className="space-y-2">
          <p className="text-sm text-slate-500 dark:text-slate-400 -mt-2 mb-1">Pick as many as you like.</p>
          {(q.options || []).map(opt => {
            const on = (value || []).includes(opt)
            return (
              <button key={opt} type="button"
                onClick={() => onChange(on ? (value || []).filter(o => o !== opt) : [...(value || []), opt])}
                className={`w-full text-left px-4 py-3 flex items-center gap-3 ${btnBase} ${on ? btnOn : btnOff}`}>
                <span className={`w-6 h-6 rounded-md border-2 flex items-center justify-center flex-shrink-0 ${on ? 'border-white' : 'border-slate-300'}`}>
                  {on && <CheckCircle2 size={18} />}
                </span>
                {opt}
              </button>
            )
          })}
        </div>
      )}
      {q.type === 'opinion_scale' && (
        <div>
          <div className="grid grid-cols-6 sm:grid-cols-11 gap-2">
            {Array.from({ length: 11 }).map((_, i) => (
              <button key={i} type="button" onClick={() => onChange(value === i ? null : i)}
                className={`h-14 ${btnBase} ${value === i ? btnOn : btnOff}`}>{i}</button>
            ))}
          </div>
          <div className="flex justify-between text-sm text-slate-500 dark:text-slate-400 mt-2">
            <span>0 = Not at all likely</span><span>10 = Extremely likely</span>
          </div>
        </div>
      )}
      {q.type === 'rating' && (
        <div className="flex gap-2 flex-wrap">
          {Array.from({ length: q.max_rating || 5 }).map((_, i) => (
            <button key={i} type="button" onClick={() => onChange(i + 1)} aria-label={`${i + 1} stars`} className="p-1">
              <Star size={40} className={(value || 0) > i ? 'text-amber-400 fill-amber-400' : 'text-slate-300'} />
            </button>
          ))}
        </div>
      )}
      {q.type === 'binary' && (
        <div className="grid grid-cols-2 gap-3">
          {[['Yes', true], ['No', false]].map(([label, v]) => (
            <button key={label} type="button" onClick={() => onChange(value === v ? null : v)}
              className={`py-4 ${btnBase} ${value === v ? btnOn : btnOff}`}>{label}</button>
          ))}
        </div>
      )}
      {(q.type === 'text' || q.type === 'textarea') && (
        <textarea value={value || ''} onChange={e => onChange(e.target.value)} rows={q.type === 'text' ? 2 : 4}
          className="w-full px-4 py-3 text-lg border-2 border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand-500"
          placeholder="Type your answer here" />
      )}
    </div>
  )
}

function TakeSurvey({ survey, onBack, onDone }) {
  const [questions, setQuestions] = useState(null)
  const [answers, setAnswers] = useState({})
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    supabase.from('survey_questions').select('id, question, type, options, max_rating, is_required, sort_order')
      .eq('survey_id', survey.id).order('sort_order')
      .then(({ data }) => setQuestions(data || []))
  }, [survey.id])

  const empty = v => v == null || v === '' || (Array.isArray(v) && v.length === 0)

  const submit = async () => {
    const missing = questions.filter(q => q.is_required && empty(answers[q.id]))
    if (missing.length) {
      setError(missing.length === 1 ? 'One question still needs an answer. It is marked "Please answer this one".' : `${missing.length} questions still need an answer. They are marked "Please answer this one".`)
      return
    }
    setSaving(true); setError('')
    const payload = {}
    for (const q of questions) if (!empty(answers[q.id])) payload[q.id] = answers[q.id]
    const { error: e } = await supabase.rpc('portal_survey_submit', { p_survey: survey.id, p_answers: payload })
    setSaving(false)
    if (e) { setError(e.message || 'That did not go through. Please try again.'); return }
    onDone()
  }

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="flex items-center gap-1 text-base font-semibold text-brand-700 dark:text-brand-400">
        <ChevronLeft size={20} /> All surveys
      </button>
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
        <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mb-2" style={{ fontFamily: '"Playfair Display", serif' }}>{survey.title}</h2>
        {survey.description && <p className="text-lg text-slate-600 dark:text-slate-300 whitespace-pre-line">{survey.description}</p>}
        {survey.allow_anonymous ? (
          <div className="mt-4 flex items-start gap-3 p-4 bg-green-50 dark:bg-green-950/30 border-2 border-green-200 dark:border-green-900 rounded-xl">
            <ShieldCheck size={24} className="text-green-700 dark:text-green-400 flex-shrink-0 mt-0.5" />
            <p className="text-base text-green-900 dark:text-green-200">
              <b>Your answers are anonymous.</b> Your name is not saved with them, and staff cannot see who answered.
              Please don't put your name in a comment unless you want us to know it's you.
            </p>
          </div>
        ) : (
          <div className="mt-4 flex items-start gap-3 p-4 bg-amber-50 dark:bg-amber-950/30 border-2 border-amber-200 dark:border-amber-900 rounded-xl">
            <User size={24} className="text-amber-700 dark:text-amber-400 flex-shrink-0 mt-0.5" />
            <p className="text-base text-amber-900 dark:text-amber-200"><b>This survey is not anonymous.</b> Your name will be included with your answers.</p>
          </div>
        )}
        <p className="text-base text-slate-600 dark:text-slate-300 mt-4">
          If you have a concern about safety or care that needs attention now, please tell a staff member or call the front desk. This survey is not watched day to day.
        </p>
      </div>

      {questions === null ? (
        <div className="text-center py-10 text-lg text-slate-500">Loading...</div>
      ) : (
        <>
          {questions.map((q, i) => (
            <Question key={q.id} q={q} n={i + 1} value={answers[q.id]} onChange={v => setAnswers(a => ({ ...a, [q.id]: v }))} />
          ))}
          {error && <div className="p-4 bg-red-50 dark:bg-red-950/40 border-2 border-red-200 dark:border-red-900 rounded-xl text-base font-semibold text-red-800 dark:text-red-300">{error}</div>}
          <button onClick={submit} disabled={saving}
            className="w-full py-4 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-lg font-bold rounded-2xl shadow-sm">
            {saving ? 'Sending...' : 'Send my answers'}
          </button>
        </>
      )}
    </div>
  )
}

export default function PortalSurveys({ surveys, reload }) {
  const [taking, setTaking] = useState(null)
  const [thanks, setThanks] = useState(false)

  if (taking) return (
    <TakeSurvey survey={taking} onBack={() => setTaking(null)}
      onDone={() => { setTaking(null); setThanks(true); reload() }} />
  )

  return (
    <div className="space-y-4">
      {thanks && (
        <div className="flex items-start gap-3 p-5 bg-green-50 dark:bg-green-950/30 border-2 border-green-200 dark:border-green-900 rounded-2xl">
          <CheckCircle2 size={28} className="text-green-700 dark:text-green-400 flex-shrink-0" />
          <div>
            <p className="text-lg font-bold text-green-900 dark:text-green-200">Thank you!</p>
            <p className="text-base text-green-900 dark:text-green-200">Your answers were sent. We appreciate you taking the time.</p>
          </div>
        </div>
      )}
      {surveys.length === 0 ? (
        <div className="text-center py-10 text-base text-slate-500 bg-white dark:bg-slate-900 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 px-4">
          There are no surveys for you right now.
        </div>
      ) : surveys.map(s => (
        <button key={s.id} disabled={s.done} onClick={() => { setThanks(false); setTaking(s) }}
          className="w-full text-left bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex items-center gap-4 disabled:opacity-70">
          <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${s.done ? 'bg-green-100 text-green-700' : 'bg-brand-100 text-brand-700'}`}>
            {s.done ? <CheckCircle2 size={26} /> : <ClipboardList size={26} />}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-lg font-bold text-slate-800 dark:text-slate-100 break-words">{s.title}</div>
            <div className="text-base text-slate-500 dark:text-slate-400">
              {s.done ? 'Answered. Thank you!' : (s.allow_anonymous ? 'Anonymous · tap to start' : 'Tap to start')}
            </div>
          </div>
          {!s.done && <ChevronRight size={26} className="text-slate-400 flex-shrink-0" />}
        </button>
      ))}
    </div>
  )
}
