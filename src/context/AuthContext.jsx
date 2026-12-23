import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { PROFILE_COLS, withPrivateField } from '../lib/profilePrivate'
import { useSessionTimeout, checkIdleAtStartup, markActivity, idleMinutesFor, setIdleLimit } from '../hooks/useSessionTimeout'
import SessionTimeoutModal from '../components/SessionTimeoutModal'
import { tierFor as tierForProfile, NHA_WRITABLE_MODULES, MODULE_DEPARTMENTS } from '../lib/accessTiers'
import { BUDGET_DEPARTMENT_KEYS } from '../lib/budgets'
import { resolveAccent, DEFAULT_CELEBRATIONS } from '../lib/appreciationWeeks'
import { isPublicScreenPath } from '../lib/publicScreens'
import { pccSignOut } from '../components/pcc/pccSignIn'

const AuthContext = createContext({})

export function AuthProvider({ children }) {
  const [user, setUser]               = useState(null)
  const [profile, setProfile]         = useState(null)
  const [organization, setOrg]        = useState(null)
  const [orgModules, setOrgModules]   = useState([])
  const [departmentRoles, setDepartmentRoles] = useState([]) // [{ department, level }] for the current user
  const [permissions, setPermissions] = useState(new Set())  // Job Roles: 'module|action' (my_permissions())
  const [thresholds, setThresholds]   = useState({})         // module_access_thresholds by module
  const [superAdmin, setSuperAdmin]   = useState(false)
   const [loading, setLoading]         = useState(true)
  const loadedUserRef = useRef(null) // whose profile is loaded; token refreshes for them skip the reload
  // Who is on the two-factor screen (MfaGate). Their token refreshes skip the reload too:
  // reloading unmounted TotpEnroll, which threw away the QR code just scanned and made a
  // new one, so every code was "invalid" (Linda, Maranatha, 2026-12-03: 9 QR codes in
  // 8 minutes, each replaced when she switched to her authenticator app and back).
  const mfaUserRef = useRef(null)
  const [suspended, setSuspended]     = useState(false)
  const [impersonating, setImpersonating] = useState(false)
  const [emergencyUntil, setEmergencyUntil] = useState(null) // NHA Emergency Edit expiry (ISO)
  // Two-factor step before anything loads: null | 'challenge' (enter code) | 'enroll' (required, not set up)
  const [mfaStep, setMfaStep]         = useState(null)
  const [mfaStatus, setMfaStatus]     = useState(null) // { required, enrolled, demo } from my_mfa_status()
  const [celebrations, setCelebrations] = useState(DEFAULT_CELEBRATIONS) // "Celebrate" accent calendar: org_celebrations, or the defaults
  const navigate                      = useNavigate()

  // Load an Administrator's active Emergency Edit, and clear it the moment it expires
  useEffect(() => {
    if (profile?.role !== 'ceo') { setEmergencyUntil(null); return }
    supabase.from('access_overrides').select('expires_at')
      .eq('profile_id', profile.id).is('ended_at', null).gt('expires_at', new Date().toISOString())
      .order('expires_at', { ascending: false }).limit(1)
      .then(({ data }) => setEmergencyUntil(data?.[0]?.expires_at ?? null))
  }, [profile?.id, profile?.role])
  useEffect(() => {
    if (!emergencyUntil) return
    const ms = new Date(emergencyUntil) - Date.now()
    if (ms <= 0) { setEmergencyUntil(null); return }
    const t = setTimeout(() => setEmergencyUntil(null), Math.min(ms, 2 ** 31 - 1))
    return () => clearTimeout(t)
  }, [emergencyUntil])

  useEffect(() => {
    let subscription = null, cancelled = false
    // A saved sign-in idle for 30+ minutes (browser closed, computer asleep) ends here,
    // before anything loads (HIPAA auto-logoff; see useSessionTimeout).
    checkIdleAtStartup().then(timedOut => {
      if (cancelled) return
      // A signage / TV screen stays put: the leftover sign-in is gone, the screen never needed it.
      if (timedOut && !isPublicScreenPath(window.location.pathname)) navigate('/login?reason=timeout', { replace: true })
      supabase.auth.getSession().then(({ data: { session } }) => {
        setUser(session?.user ?? null)
        if (session?.user) checkMfaThenLoad(session.user.id)
        else setLoading(false)
      })
      subscription = supabase.auth.onAuthStateChange((event, session) => {
        setUser(session?.user ?? null)
        // Coming back to the tab refreshes the token (TOKEN_REFRESHED, and supabase-js also
        // re-emits SIGNED_IN on focus). For the person already loaded, don't reload: the
        // loading screen unmounts the page and wipes any form in progress.
        if (session?.user && (session.user.id === loadedUserRef.current || session.user.id === mfaUserRef.current)
            && ['TOKEN_REFRESHED', 'SIGNED_IN', 'USER_UPDATED', 'INITIAL_SESSION'].includes(event)) {
          return
        }
        // A new sign-in (password, setup / reset link) starts the 30-minute idle clock.
        if (session?.user && ['SIGNED_IN', 'PASSWORD_RECOVERY'].includes(event)) markActivity(true)
        // Deferred: calling other auth methods inside this callback can deadlock supabase-js.
        // Mark loading now, not inside the deferred call: otherwise /login sees a user with
        // no profile yet and redirects a super admin to /app/dashboard instead of /superadmin.
        if (session?.user) {
          setLoading(true)
          setTimeout(() => checkMfaThenLoad(session.user.id), 0)
        }
        else {
          loadedUserRef.current = null
          mfaUserRef.current = null
          setProfile(null); setOrg(null); setOrgModules([]); setMfaStep(null); setMfaStatus(null)
          setSuperAdmin(false); setLoading(false)
        }
      }).data.subscription
    })
    return () => { cancelled = true; subscription?.unsubscribe() }
  }, [])

  // Two-factor first: until the session has passed the code step (or the person has no
  // authenticator and isn't required to have one) the database returns nothing
  // (mfa_ok()), so show MfaGate instead of loading the profile.
  async function checkMfaThenLoad(userId) {
    setLoading(true)
    try {
      const [{ data: aal }, { data: status }] = await Promise.all([
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        supabase.rpc('my_mfa_status'),
      ])
      setMfaStatus(status || null)
      // aal.nextLevel comes from the account copy saved in this browser, which still shows
      // no authenticator when one was added on another device after this sign-in (Linda,
      // Maranatha, 2026-12-03: set up on a PC, her iPhone then skipped the code screen and
      // the database hid her profile, so the dashboard loaded forever). The database's
      // own answer (my_mfa_status.enrolled) counts too.
      if (aal?.currentLevel !== 'aal2' && (aal?.nextLevel === 'aal2' || status?.enrolled)) {
        mfaUserRef.current = userId
        setMfaStep('challenge'); setLoading(false); return
      }
      if (status?.required && !status?.enrolled) {
        mfaUserRef.current = userId
        setMfaStep('enroll'); setLoading(false); return
      }
      mfaUserRef.current = null
      setMfaStep(null)
    } catch (e) {
      console.error('Two-factor check failed:', e)   // the database still enforces it
    }
    fetchProfile(userId)
  }

  const recheckMfa = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (session?.user) await checkMfaThenLoad(session.user.id)
  }

  // Apply the user's chosen accent color app-wide (see src/index.css —
  // Tailwind's brand.* palette reads from these CSS vars). Defaults to the
  // original blue via :root when no profile/preference is set yet.
  // 'celebrate' follows the appreciation-week calendar, rechecked hourly so
  // an open tab changes over at midnight.
  useEffect(() => {
    const apply = () => { document.documentElement.dataset.accent = resolveAccent(profile?.accent_color, celebrations) }
    apply()
    if (profile?.accent_color !== 'celebrate') return
    const t = setInterval(apply, 60 * 60 * 1000)
    return () => clearInterval(t)
  }, [profile?.accent_color, celebrations])

  // The community's own celebration calendar (Admin Panel → Celebrations);
  // none saved means ElderLoop's defaults. Drives the 'celebrate' accent and
  // the Dashboard's celebration banner, so it loads for everyone.
  const refreshCelebrations = async () => {
    const orgId = organization?.id
    if (!orgId) { setCelebrations(DEFAULT_CELEBRATIONS); return }
    const { data } = await supabase.from('org_celebrations').select('*')
      .eq('organization_id', orgId).order('sort').order('created_at')
    setCelebrations(data?.length ? data.filter(c => c.enabled) : DEFAULT_CELEBRATIONS)
  }
  useEffect(() => { refreshCelebrations() }, [organization?.id])

  // Light/dark mode — a per-user Settings preference (not OS-level), so it's
  // driven by profile.theme_mode via Tailwind's `darkMode: 'class'`.
  useEffect(() => {
    document.documentElement.classList.toggle('dark', profile?.theme_mode === 'dark')
  }, [profile?.theme_mode])

  async function fetchProfile(userId) {
    setLoading(true)
    try {
      const { data: own } = await supabase
        .from('profiles').select(PROFILE_COLS).eq('id', userId).single()
      const prof = await withPrivateField(own)
      setProfile(prof)
      if (prof) loadedUserRef.current = userId

      // Source of truth is profiles.role — the legacy super_admins table is unused/empty
      const isSA = prof?.role === 'super_admin'
      setSuperAdmin(isSA)

      // Super admin org impersonation: if a target org was stashed via impersonateOrg(),
      // load that org instead of the super admin's own (usually org-less) profile.
      const storedOrgId = isSA ? localStorage.getItem('elderloop_super_admin_org') : null
      const orgIdToLoad = storedOrgId || prof?.organization_id

      // No community (ElderLoop support): the HIPAA idle time.
      if (prof && !orgIdToLoad) setIdleLimit(userId, idleMinutesFor({ role: prof.role, org: null }))
      if (orgIdToLoad) {
        const [orgRes, modsRes, deptRolesRes, jobPermsRes, thresholdsRes] = await Promise.all([
          supabase.from('organizations').select('*').eq('id', orgIdToLoad).single(),
          supabase.from('organization_modules').select('module_key, is_enabled')
            .eq('organization_id', orgIdToLoad),
          supabase.from('staff_department_roles').select('department, level')
            .eq('profile_id', userId),
          // Job Roles: the caller's effective permissions, and which action makes
          // someone a member / Supervisor / Manager of a department module
          supabase.rpc('my_permissions'),
          supabase.from('module_access_thresholds').select('*'),
        ])
        const org = orgRes.data

        // Check if org is suspended — cancelled billing or deactivated org
        // Super admins bypass this so you can always get in to fix things
        const orgSuspended = !isSA && (
          org?.is_active === false ||
          ['cancelled'].includes(org?.billing_status)
        )
        setSuspended(orgSuspended)

        setOrg(org)
        setOrgModules(modsRes.data?.filter(m => m.is_enabled !== false).map(m => m.module_key) || [])
        setDepartmentRoles(deptRolesRes.data || [])
        // This person's idle sign-out time from the community setting (Admin Panel → Settings).
        if (prof) {
          const depts = [...new Set([...(deptRolesRes.data || []).map(d => d.department), prof.department].filter(Boolean))]
          setIdleLimit(userId, idleMinutesFor({ role: isSA ? 'super_admin' : prof.role, org, departments: depts }))
        }
        setPermissions(new Set((jobPermsRes.data || []).map(p => `${p.module_key}|${p.action}`)))
        setThresholds(Object.fromEntries((thresholdsRes.data || []).map(t => [t.module_key, t])))
        if (storedOrgId) setImpersonating(true)
      }
    } catch (e) {
      console.error('Profile fetch error:', e)
    } finally {
      setLoading(false)
    }
  }

  // ── Session timeout (HIPAA auto-logoff) ───────────────────────
  const { showWarning, timeLeft, limitLabel, extendSession, doLogout } = useSessionTimeout({
    user,
    onTimeout: () => { if (!isPublicScreenPath(window.location.pathname)) navigate('/login?reason=timeout') },
  })

  // ── Access tiers (see src/lib/accessTiers.js) ─────────────────────────────
  // The Administrator (NHA, role ceo) is view + approve outside their own modules,
  // unless Emergency Edit (24h, reason required) is on.
  const emergencyEditOn   = !!emergencyUntil && new Date(emergencyUntil) > new Date()
  const nhaViewOnly       = profile?.role === 'ceo' && !emergencyEditOn
  // Settings / users / modules: Org Admin always; the NHA only with the Platform Admin switch.
  const canManagePlatform = ['org_admin', 'super_admin'].includes(profile?.role) || superAdmin
    || (profile?.role === 'ceo' && !!profile?.is_platform_admin)

  // ── Job Roles (20261023_job_roles_*.sql) ──────────────────────────────────
  // can(module, action) mirrors can() in the database: Org Admins and super admins
  // can do everything; the NHA also creates / edits / deletes during Emergency
  // Edit; everyone else has exactly the permissions their Job Roles (plus per-person
  // overrides) give, loaded from my_permissions().
  const isFullAdmin = ['org_admin', 'super_admin'].includes(profile?.role) || superAdmin
  const WRITE_ACTIONS = ['create', 'edit', 'approve', 'delete', 'settings', 'costs']
  const can = (module, action) => {
    if (isFullAdmin) return true
    if (profile?.role === 'ceo' && emergencyEditOn && ['create', 'edit', 'delete'].includes(action)) return true
    return permissions.has(`${module}|${action}`)
  }
  const hasAnyPermission = (module) => isFullAdmin || ['view', ...WRITE_ACTIONS].some(a => permissions.has(`${module}|${a}`))
  const hasWritePermission = (module) => WRITE_ACTIONS.some(a => can(module, a))

  // Is this module enabled for the org AND does the user have any permission in it?
  const hasModule = (key) => {
    if (!orgModules.includes(key)) return false
    // org_admin, ceo, super_admin always see every module
    if (['org_admin','ceo','super_admin'].includes(profile?.role) || superAdmin) return true
    // Budgets: anyone who sees a budget department's costs (mirrors can_see_budget())
    if (key === 'budgets' && BUDGET_DEPARTMENT_KEYS.some(d => can(d === 'maintenance' ? 'work_orders' : d, 'costs'))) return true
    // Education: every staff member sees their own in-services and checks in by QR
    if (key === 'education') return true
    // Property: Maintenance (Work Orders edit) sees units and does walkthroughs (il_maintenance_access())
    if (key === 'property_management' && can('work_orders', 'edit')) return true
    return hasAnyPermission(key)
  }

  // canEdit(key) — can make changes in this module (any write permission). The
  // second argument is ignored now that Job Roles decide; it's kept so old callers
  // don't break.
  const canEdit = (key) => {
    // Tiered communities: the Administrator (NHA) edits only the modules they own
    // per the access matrix — elsewhere it's view + approve unless Emergency Edit
    // is on. The database (nha_write_guard) enforces the same rule.
    if (nhaViewOnly && !NHA_WRITABLE_MODULES.includes(key)) return false
    if (['org_admin','ceo','super_admin'].includes(profile?.role) || superAdmin) return true
    return hasWritePermission(key)
  }

  // isViewOnly(key) — sees the module but has no write permission in it; the
  // database's role_view_only_guard refuses their changes the same way.
  function isViewOnly(key) {
    if (['org_admin','ceo','super_admin'].includes(profile?.role) || superAdmin) return false
    return hasAnyPermission(key) && !hasWritePermission(key)
  }

  // hasDepartmentAccess(dept, minLevel) — mirrors has_department_access() in the
  // database: for a department that owns modules, membership and level come from
  // Job Roles (module_access_thresholds); HR, Payroll, and other departments with
  // no module of their own use department & level. org_admin/ceo/super_admin pass.
  const LEVEL_RANK = { employee: 0, supervisor: 1, manager: 2 }
  const hasDepartmentAccess = (dept, minLevel = 'employee') => {
    if (['org_admin','ceo','super_admin'].includes(profile?.role) || superAdmin) return true
    const owned = Object.values(thresholds).filter(t => MODULE_DEPARTMENTS[t.module_key] === dept)
    if (owned.length) {
      return owned.some(t => minLevel === 'manager' ? can(t.module_key, t.manager_action)
        : minLevel === 'supervisor' ? can(t.module_key, t.supervisor_action) || can(t.module_key, t.manager_action)
        : can(t.module_key, t.member_action) || can(t.module_key, t.supervisor_action) || can(t.module_key, t.manager_action))
    }
    const assignment = departmentRoles.find(d => d.department === dept)
    if (!assignment) return false
    return (LEVEL_RANK[assignment.level] ?? -1) >= (LEVEL_RANK[minLevel] ?? 0)
  }

  // hasAnyDepartmentLevel(minLevel) — for org-wide "supervisor perks" that aren't
  // tied to one specific department (Broadcast tab, deleting others' messages,
  // managing the schedule, etc.). There's no free-floating Supervisor/Manager
  // account anymore — every one is attached to a department — so this is true
  // when the person supervises/manages AT LEAST ONE department. org_admin/ceo/
  // super_admin always pass.
  const hasAnyDepartmentLevel = (minLevel = 'supervisor') => {
    if (['org_admin','ceo','super_admin'].includes(profile?.role) || superAdmin) return true
    return departmentRoles.some(d => (LEVEL_RANK[d.level] ?? -1) >= (LEVEL_RANK[minLevel] ?? 0))
  }

  const accessibleModules = orgModules.filter(key => hasModule(key))

  // Pre-computed booleans — NOT functions — so JSX conditions like {isOrgAdmin && ...} work correctly
  const isOrgAdmin   = ['org_admin','ceo','super_admin'].includes(profile?.role) || superAdmin
  const isSuperAdmin = superAdmin
  const isCEO        = profile?.role === 'ceo'

  const isPlatformAdmin = ['org_admin', 'super_admin'].includes(profile?.role) || superAdmin
    || (profile?.role === 'ceo' && !!profile?.is_platform_admin)
  // Tier in a module — mirrors my_access_tier(): department modules from Job Roles,
  // the rest (and special account types) from department & level as before
  const tierFor = (moduleKey) => {
    const base = tierForProfile({ role: profile?.role, isSuperAdmin: superAdmin, departmentRoles }, moduleKey)
    const t = thresholds[moduleKey]
    if (!t || !['employee', 'supervisor', 'manager'].includes(base)) return base
    if (can(moduleKey, t.manager_action)) return 'manager'
    if (can(moduleKey, t.supervisor_action)) return 'supervisor'
    return 'employee'
  }

  // Emergency Edit — start_emergency_edit() logs it and alerts the Org Admins
  const startEmergencyEdit = async (reason) => {
    const { data, error } = await supabase.rpc('start_emergency_edit', { p_reason: reason })
    if (error) throw error
    setEmergencyUntil(data)
    return data
  }
  const endEmergencyEdit = async () => {
    await supabase.rpc('end_emergency_edit')
    setEmergencyUntil(null)
  }

  const signOut = async () => {
    try {
      await supabase.rpc('log_audit_event', {
        p_action: 'LOGOUT',
        p_notes:  'User initiated sign-out'
      })
    } catch (_) { /* non-blocking */ }
    // PointClickCare: refresh tokens of signed-out users must not be kept (revoked here, never throws).
    await pccSignOut()
    // Otherwise a super admin who signs out mid-impersonation (instead of using
    // "Exit to Super Admin") would silently land back in that org on next login.
    localStorage.removeItem('elderloop_super_admin_org')
    // 'local' ends only this device's session. The default ('global') also ended
    // the same login on every other device, and their still-unexpired tokens then
    // failed server checks (a broadcast stuck in "sending", 2026-11-04).
    await supabase.auth.signOut({ scope: 'local' })
  }

  const refreshModules = async () => {
    const orgId = organization?.id || profile?.organization_id
    if (!orgId) return
    const { data } = await supabase.from('organization_modules')
      .select('module_key, is_enabled')
      .eq('organization_id', orgId)
    setOrgModules(data?.filter(m => m.is_enabled !== false).map(m => m.module_key) || [])
  }

  const refreshProfile = async () => {
    if (!user?.id) return
    const { data } = await supabase.from('profiles').select(PROFILE_COLS).eq('id', user.id).single()
    if (data) setProfile(await withPrivateField(data))
  }

  const refreshDepartmentRoles = async () => {
    if (!user?.id) return
    const [{ data }, { data: perms }] = await Promise.all([
      supabase.from('staff_department_roles').select('department, level').eq('profile_id', user.id),
      supabase.rpc('my_permissions'),
    ])
    setDepartmentRoles(data || [])
    setPermissions(new Set((perms || []).map(p => `${p.module_key}|${p.action}`)))
  }

  const refreshOrganization = async () => {
    const orgId = organization?.id || profile?.organization_id
    if (!orgId) return
    const { data } = await supabase.from('organizations').select('*').eq('id', orgId).single()
    if (data) setOrg(data)
  }

  // ── Super Admin Org Impersonation ─────────────────────────────
  // Lets a super_admin "jump into" another org's Admin Panel / Dashboard
  // without actually belonging to it. Stashed in localStorage so it
  // survives a refresh; exitImpersonation() clears it and returns
  // to the super admin's own (org-less) view.
  const impersonateOrg = async (orgId) => {
    localStorage.setItem('elderloop_super_admin_org', orgId)
    const [orgRes, modsRes] = await Promise.all([
      supabase.from('organizations').select('*').eq('id', orgId).single(),
      supabase.from('organization_modules').select('module_key, is_enabled')
        .eq('organization_id', orgId),
    ])
    setOrg(orgRes.data)
    setOrgModules(modsRes.data?.filter(m => m.is_enabled !== false).map(m => m.module_key) || [])
    setImpersonating(true)
  }

  const exitImpersonation = () => {
    localStorage.removeItem('elderloop_super_admin_org')
    setImpersonating(false)
    setOrg(null)
    setOrgModules([])
    navigate('/superadmin')
  }

  return (
      <AuthContext.Provider value={{
      user, profile, organization, orgModules,
      loading, suspended, hasModule, canEdit, isViewOnly, accessibleModules,
      isOrgAdmin, isSuperAdmin, isCEO, signOut, refreshModules, refreshProfile, refreshOrganization,
      impersonating, impersonateOrg, exitImpersonation,
      departmentRoles, hasDepartmentAccess, hasAnyDepartmentLevel, refreshDepartmentRoles,
      isPlatformAdmin, tierFor, can, permissions,
      nhaViewOnly, canManagePlatform, emergencyEditOn, emergencyUntil, startEmergencyEdit, endEmergencyEdit,
      mfaStep, mfaStatus, recheckMfa, celebrations, refreshCelebrations,
    }}>
      {children}

      {/* HIPAA session timeout warning modal */}
      {showWarning && !isPublicScreenPath(window.location.pathname) && (
        <SessionTimeoutModal
          timeLeft={timeLeft}
          limitLabel={limitLabel}
          onExtend={extendSession}
          onLogout={doLogout}
        />
      )}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
