import { useEffect, useRef, useCallback, useState } from 'react'
import { supabase } from '../lib/supabase'
import { pccSignOut } from '../components/pcc/pccSignIn'

// HIPAA auto-logoff: sign out after a community-chosen idle time (30 minutes unless set).
//
// The idle clock is a saved "last active" time (localStorage, shared by every tab),
// not a countdown in one tab. A countdown alone never fired when the browser was
// closed and reopened, the computer slept, or the browser unloaded the tab: the saved
// sign-in came back with a fresh 30 minutes (Robert, 2026-11-26: "its not timeing
// out the logins"). Now the app checks the saved time when it opens, every second
// while open, and when the computer wakes or the tab comes back.
export const IDLE_TIMEOUT_MS   = 30 * 60 * 1000  // 30 minutes: the default, and the HIPAA default
const WARNING_BEFORE_MS        =  2 * 60 * 1000  // warn 2 minutes before
const STAMP_KEY                = 'elderloop_last_activity'
const LIMIT_KEY                = 'elderloop_idle_limit'   // { uid, ms }: this person's idle time

// Each community picks its idle times (Robert, 2026-12-03: "HIPAA = 30 min, non-HIPAA
// departments 8 hours"): organizations.session_timeout_phi_min for staff in a department
// that works with resident health information (session_phi_departments), and
// session_timeout_other_min for staff whose departments are all outside that list.
// Org Admins, Administrators, super admins, portal users and staff with no department
// always get the HIPAA time.
export const DEFAULT_PHI_DEPARTMENTS = ['nursing', 'dietary', 'administration', 'activities',
  'social_services', 'hr', 'payroll', 'marketing', 'transportation']
export function idleMinutesFor({ role, org, departments = [] }) {
  const phi = org?.session_timeout_phi_min || 30
  const other = org?.session_timeout_other_min || 30
  if (!org || role !== 'staff' || !departments.length) return phi
  const phiDepts = Array.isArray(org.session_phi_departments) ? org.session_phi_departments : DEFAULT_PHI_DEPARTMENTS
  return departments.some(d => phiDepts.includes(d)) ? phi : other
}

// Saved once the person's profile loads, so the check when the app reopens (before
// anything loads) uses their time too.
let memLimit = null
export function setIdleLimit(uid, minutes) {
  memLimit = { uid, ms: minutes * 60 * 1000 }
  try { localStorage.setItem(LIMIT_KEY, JSON.stringify(memLimit)) } catch { /* blocked */ }
}
function limitMs(user) {
  let saved = memLimit
  try { saved = JSON.parse(localStorage.getItem(LIMIT_KEY) || 'null') || memLimit } catch { /* blocked */ }
  // No one signed in (signage screens, login page) or a limit saved for someone else: the default.
  return user?.id && saved && saved.uid === user.id && saved.ms > 0 ? saved.ms : IDLE_TIMEOUT_MS
}
// "30 minutes", "1 hour", "8 hours"
export function describeLimit(ms) {
  const min = Math.round(ms / 60000)
  if (min % 60) return `${min} minute${min === 1 ? '' : 's'}`
  const h = min / 60
  return `${h} hour${h === 1 ? '' : 's'}`
}

const ACTIVITY_EVENTS = ['mousedown', 'mousemove', 'keydown', 'touchstart', 'wheel', 'click', 'focus']

let lastWrite = 0         // throttles writes
let memStamp  = 0         // used only when localStorage is unavailable
let storageOk = true
// Every sign-in also calls this (AuthContext, SIGNED_IN / PASSWORD_RECOVERY).
export function markActivity(force = false) {
  const now = Date.now()
  if (!force && now - lastWrite < 5000) return   // at most one write every 5 seconds
  lastWrite = now
  memStamp = now
  try { localStorage.setItem(STAMP_KEY, String(now)) } catch { storageOk = false }
}

// Last activity on this browser. Before anything was saved (the first load after
// this was added), the sign-in time stands in.
function lastActivity(user) {
  let saved = memStamp
  if (storageOk) {
    try { saved = Number(localStorage.getItem(STAMP_KEY)) || 0 } catch { storageOk = false }
  }
  return saved || Date.parse(user?.last_sign_in_at || '') || 0
}
const msLeft = user => limitMs(user) - (Date.now() - lastActivity(user))

// Ends only this device's session (the default 'global' also signed the person out on
// their other devices; see signOut() in AuthContext).
export async function endIdleSession(note, label = '30 minutes') {
  try {
    await supabase.rpc('log_audit_event', { p_action: 'AUTO_LOGOFF', p_notes: note })
  } catch (_) { /* non-blocking — don't let audit failure block sign-out */ }
  await pccSignOut()   // revoke a kept PointClickCare sign-in (PointClickCare rule; never throws)
  try {
    localStorage.removeItem('elderloop_super_admin_org')
    sessionStorage.setItem('elderloop_timed_out', label)   // the login page says why (Login.jsx)
  } catch { /* blocked */ }
  await supabase.auth.signOut({ scope: 'local' })
}

// Is this browser's saved sign-in still there? Clearing the browser's history / cookies
// deletes it without telling the app: the screens stayed up looking signed in while the
// database refused every request ("permission denied for table website_settings",
// Maranatha, 2026-12-31). null = can't tell (storage blocked).
function savedSignIn() {
  const key = supabase.auth.storageKey
  if (!key) return null
  try { return localStorage.getItem(key) != null } catch { return null }
}

// When the app opens with a saved sign-in that has been idle 30+ minutes, end it
// before anything loads. Runs once per page load (StrictMode runs effects twice).
let startupCheck = null
export function checkIdleAtStartup() {
  startupCheck ??= (async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user || msLeft(session.user) > 0) return false
    const label = describeLimit(limitMs(session.user))
    await endIdleSession(`Signed out when the app was reopened: no activity for ${label}`, label)
    return true
  })().catch(e => { console.error('Idle check failed:', e); return false })
  return startupCheck
}

export function useSessionTimeout({ user, onTimeout }) {
  const enabled = !!user
  const [timeLeft, setTimeLeft] = useState(null)   // seconds, while the warning shows
  const userRef       = useRef(user)
  const onTimeoutRef  = useRef(onTimeout)
  const warningRef    = useRef(false)
  const loggingOutRef = useRef(false)
  const savedSeenRef  = useRef(false)   // the saved sign-in was there earlier on this page
  const missingRef    = useRef(0)       // checks in a row without it
  userRef.current = user
  onTimeoutRef.current = onTimeout

  const doLogout = useCallback(async (note) => {
    if (loggingOutRef.current) return
    loggingOutRef.current = true
    warningRef.current = false
    setTimeLeft(null)
    const label = describeLimit(limitMs(userRef.current))
    try { await endIdleSession(note || `Session timed out after ${label} of inactivity`, label) }
    finally { loggingOutRef.current = false }
    onTimeoutRef.current?.()
  }, [])

  const check = useCallback(() => {
    if (!userRef.current || loggingOutRef.current) return
    // Saved sign-in cleared: go to the login page. Two checks in a row, so an ordinary
    // sign-out in another tab gets to tell this one first.
    const saved = savedSignIn()
    if (saved) { savedSeenRef.current = true; missingRef.current = 0 }
    else if (saved === false && savedSeenRef.current && ++missingRef.current >= 2) {
      savedSeenRef.current = false; missingRef.current = 0
      // Shared, with a time: signing out below also signs out the other open tabs, and each
      // one's login page should say why (Login.jsx shows it for a minute).
      try { localStorage.setItem('elderloop_signin_cleared', String(Date.now())) } catch { /* blocked */ }
      supabase.auth.signOut({ scope: 'local' })   // nothing left to end: just tells the app (SIGNED_OUT)
      return
    }
    const left = msLeft(userRef.current)
    if (left <= 0) { doLogout(); return }
    if (left <= WARNING_BEFORE_MS) {
      warningRef.current = true
      setTimeLeft(Math.ceil(left / 1000))
    } else if (warningRef.current) {      // activity in another tab, or "Stay Logged In"
      warningRef.current = false
      setTimeLeft(null)
    }
  }, [doLogout])

  // "Stay Logged In"
  const extendSession = useCallback(() => {
    markActivity(true)
    warningRef.current = false
    setTimeLeft(null)
  }, [])

  useEffect(() => {
    if (!enabled) { warningRef.current = false; savedSeenRef.current = false; missingRef.current = 0; setTimeLeft(null); return }

    const onActivity = () => {
      if (warningRef.current || loggingOutRef.current) return   // once warned, only the buttons decide
      // Moving the mouse after the computer wakes must not undo a timeout that already
      // happened: check the clock before counting this as activity.
      if (msLeft(userRef.current) <= WARNING_BEFORE_MS) { check(); return }
      markActivity()
    }
    const onScroll = () => onActivity()
    ACTIVITY_EVENTS.forEach(evt => window.addEventListener(evt, onActivity, { passive: true }))
    window.addEventListener('scroll', onScroll, { passive: true, capture: true })  // scrolling inside panels too
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pageshow', check)
    window.addEventListener('storage', check)   // another tab was active, or signed out

    if (msLeft(userRef.current) > WARNING_BEFORE_MS) markActivity()   // signed in / opened just now
    check()
    const tick = setInterval(check, 1000)

    return () => {
      ACTIVITY_EVENTS.forEach(evt => window.removeEventListener(evt, onActivity))
      window.removeEventListener('scroll', onScroll, { capture: true })
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pageshow', check)
      window.removeEventListener('storage', check)
      clearInterval(tick)
    }
  }, [enabled, check])

  return {
    showWarning: timeLeft != null,
    timeLeft: timeLeft ?? 0,
    limitLabel: describeLimit(limitMs(user)),
    extendSession,
    doLogout: () => doLogout('Signed out from the session-expiring warning'),
  }
}
