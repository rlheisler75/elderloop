import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'

const DEMO_PASSWORD = 'Demo2024!'

// Labels are a snapshot of each demo account's real staff_department_roles as of
// 2026-09-30 — not computed live (the login page is unauthenticated). If a demo
// account's department/level assignment changes, update the label here to match.
const DEMO_ROLES = [
  { role: 'Corporate Executive', email: 'demo.corporate@elderloop.xyz',  color: 'bg-slate-800 hover:bg-slate-700' },
  { role: 'Administrator (NHA)', email: 'demo.ceo@elderloop.xyz',         color: 'bg-brand-700 hover:bg-brand-600' },
  { role: 'Org Admin',          email: 'demo.admin@elderloop.xyz',        color: 'bg-brand-600 hover:bg-brand-700' },
  { role: 'Maintenance Manager', email: 'demo.manager@elderloop.xyz',     color: 'bg-orange-700 hover:bg-orange-600' },
  { role: 'Dietary Manager',    email: 'demo.dietarymanager@elderloop.xyz', color: 'bg-green-800 hover:bg-green-700' },
  { role: 'Central Supply Manager', email: 'demo.supplymanager@elderloop.xyz', color: 'bg-cyan-700 hover:bg-cyan-600' },
  { role: 'Nursing Supervisor', email: 'demo.supervisor@elderloop.xyz',   color: 'bg-purple-600 hover:bg-purple-700' },
  { role: 'Nursing Employee',   email: 'demo.nursing@elderloop.xyz',      color: 'bg-rose-600 hover:bg-rose-700' },
  { role: 'Social Worker',      email: 'demo.socialworker@elderloop.xyz', color: 'bg-fuchsia-700 hover:bg-fuchsia-600' },
  { role: 'Maintenance Employee', email: 'demo.maintenance@elderloop.xyz', color: 'bg-amber-600 hover:bg-amber-700' },
  { role: 'Dietary Employee',   email: 'demo.dietary@elderloop.xyz',      color: 'bg-green-700 hover:bg-green-600' },
  { role: 'Housekeeping Employee', email: 'demo.housekeeping@elderloop.xyz', color: 'bg-teal-600 hover:bg-teal-700' },
  { role: 'IT Supervisor +5',   email: 'demo.staff@elderloop.xyz',        color: 'bg-slate-700 hover:bg-slate-600' },
  { role: 'Family',             email: 'demo.family@elderloop.xyz',       color: 'bg-sky-600 hover:bg-sky-700' },
  { role: 'Resident',           email: 'demo.resident@elderloop.xyz',     color: 'bg-indigo-600 hover:bg-indigo-700' },
]

// Audit helpers — non-blocking, never throw
async function logLoginSuccess() {
  try {
    await supabase.rpc('log_audit_event', {
      p_action: 'LOGIN',
      p_notes:  'User authenticated successfully'
    })
  } catch (_) {}
}

async function logLoginFailed(email) {
  try {
    // Failed logins have no session. log_failed_login fills in every field
    // server-side (community, user, IP) and rate-limits, so nobody can forge rows.
    await supabase.rpc('log_failed_login', { p_email: email })
  } catch (_) {}
}

export default function Login() {
  const [searchParams] = useSearchParams()
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState('')
  const [isDemo, setIsDemo]     = useState(false)

  // Show timeout message after an automatic sign-out. The flag (set by endIdleSession)
  // is what counts: the sign-in guard's own redirect to /login can land after the
  // timeout redirect and drop ?reason=timeout.
  const [timeoutFlag] = useState(() => {
    try { return sessionStorage.getItem('elderloop_timed_out') || '' } catch { return '' }
  })
  // The browser's saved sign-in was cleared (history / cookies) while the app was open.
  const [signInCleared] = useState(() => {
    try { return Date.now() - Number(localStorage.getItem('elderloop_signin_cleared') || 0) < 60000 } catch { return false }
  })
  useEffect(() => { try { sessionStorage.removeItem('elderloop_timed_out') } catch { /* blocked */ } }, [])
  const timedOut = timeoutFlag || searchParams.get('reason') === 'timeout'

  useEffect(() => {
    const paramEmail = searchParams.get('email')
    const paramDemo  = searchParams.get('demo')
    if (paramEmail) {
      setEmail(paramEmail)
      setPassword(DEMO_PASSWORD)
      setIsDemo(true)
      if (paramDemo) {
        const timer = setTimeout(() => {
          handleAutoLogin(paramEmail, DEMO_PASSWORD)
        }, 600)
        return () => clearTimeout(timer)
      }
    }
  }, [searchParams])

  const handleAutoLogin = async (e, p) => {
    setLoading(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: e, password: p })
    if (error) {
      setError('Demo login failed — please try again.')
      setLoading(false)
    } else {
      await logLoginSuccess()
      if (!sessionStorage.getItem('push_permission_asked')) {
        sessionStorage.setItem('show_push_modal', '1')
      }
    }
  }

  const handleLogin = async (evt) => {
    evt.preventDefault()
    setLoading(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      await logLoginFailed(email)
      // Inactive and Terminated accounts are blocked at sign-in (20261107_inactive_blocks_sign_in.sql,
      // 20261125_terminated_blocks_sign_in.sql)
      setError(/banned/i.test(error.message)
        ? 'This account is turned off. If you still work here, ask your administrator to turn it back on. If you now work at another community that uses ElderLoop, ask them to add you with this email.'
        : error.message)
      setLoading(false)
    } else {
      await logLoginSuccess()
      // Signal to show push permission modal on first login of session
      if (!sessionStorage.getItem('push_permission_asked')) {
        sessionStorage.setItem('show_push_modal', '1')
      }
    }
  }

  const handleDemoClick = (demoEmail) => {
    setEmail(demoEmail)
    setPassword(DEMO_PASSWORD)
    setIsDemo(true)
    setError('')
    setLoading(true)
    supabase.auth.signInWithPassword({ email: demoEmail, password: DEMO_PASSWORD })
      .then(async ({ error }) => {
        if (error) {
          setError('Demo login failed — please try again.')
          setLoading(false)
        } else {
          await logLoginSuccess()
          if (!sessionStorage.getItem('push_permission_asked')) {
            sessionStorage.setItem('show_push_modal', '1')
          }
        }
      })
  }

  return (
    <div className="min-h-screen bg-brand-950 flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="text-center mb-8">
          <h1 className="font-display text-4xl font-semibold text-white tracking-wide">ElderLoop</h1>
          <p className="text-brand-400 mt-2 text-sm">Senior Living Management Platform</p>
        </div>

        {/* Loading overlay for auto-login */}
        {loading && isDemo && (
          <div className="bg-white rounded-2xl shadow-2xl p-8 text-center mb-4">
            <div className="w-10 h-10 border-4 border-brand-200 border-t-brand-600 rounded-full animate-spin mx-auto mb-4" />
            <p className="text-slate-600 text-sm font-medium">Signing you in to the demo...</p>
            <p className="text-slate-400 text-xs mt-1">{email}</p>
          </div>
        )}

        {/* Main login card */}
        {(!loading || !isDemo) && (
          <div className="bg-white rounded-2xl shadow-2xl p-8">
            <h2 className="font-display text-xl font-semibold text-slate-800 mb-6">Sign in to your account</h2>

            {/* Session timeout notice */}
            {timedOut && !error && (
              <div className="mb-4 px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-700 text-sm">
                Your session expired after {timeoutFlag && timeoutFlag !== '1' ? timeoutFlag : '30 minutes'} of inactivity. Please sign in again.
              </div>
            )}

            {signInCleared && !timedOut && !error && (
              <div className="mb-4 px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-700 text-sm">
                This browser's saved sign-in was cleared, so you were signed out. This happens when browsing history or cookies are deleted. Please sign in again.
              </div>
            )}

            {error && (
              <div className="mb-4 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                {error}
              </div>
            )}

            {isDemo && !error && !timedOut && (
              <div className="mb-4 px-4 py-2.5 bg-brand-50 border border-brand-200 rounded-lg text-brand-700 text-xs flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse flex-shrink-0" />
                Demo account pre-filled — click Sign In to continue
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => { setEmail(e.target.value); setIsDemo(false) }}
                  required
                  autoComplete="email"
                  className="w-full px-3 py-2.5 border border-slate-200 bg-white text-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                  placeholder="you@example.com"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-medium text-slate-700">Password</label>
                <a href="/forgot-password" className="text-xs text-brand-600 hover:text-brand-700 font-medium transition-colors">
                  Forgot password?
                </a>
              </div>
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="w-full px-3 py-2.5 border border-slate-200 bg-white text-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                  placeholder="••••••••"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-semibold rounded-xl text-sm transition-colors"
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>

            <div className="mt-5 pt-5 border-t border-slate-100 text-center space-y-2">
              <p className="text-sm text-slate-500">
                Don't have an account?{' '}
                <a href="/signup" className="text-brand-600 hover:text-brand-700 font-medium transition-colors">
                  Sign up free →
                </a>
              </p>
              <p className="text-xs text-slate-400">
                <a href="/terms" className="hover:text-slate-600 underline transition-colors">Terms of Service</a>
                {' · '}
                <a href="/privacy" className="hover:text-slate-600 underline transition-colors">Privacy Policy</a>
              </p>
            </div>
          </div>
        )}

        {/* Demo role buttons */}
        <div className="mt-6">
          <p className="text-white/40 text-xs text-center mb-3">Demo accounts</p>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ROLES.map(({ role, email: demoEmail, color }) => (
              <button
                key={role}
                onClick={() => handleDemoClick(demoEmail)}
                className={`${color} text-white text-xs font-medium py-2 px-3 rounded-lg transition-colors`}
              >
                {role}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
