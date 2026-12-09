import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import {
  LayoutDashboard, Wrench, MessageSquare, UtensilsCrossed, SprayCan,
  Settings, LogOut, Menu, X, ChevronRight, Megaphone, Home, Church,
  CalendarDays, BookUser, Car, Gauge, Shield, UserCheck, CalendarCheck,
  Stethoscope, HeartHandshake, ClipboardList, AlertTriangle, Clock,
  Monitor, TrendingUp, Heart, Users, UserCog, Wallet, LifeBuoy, GraduationCap, Receipt, Siren
} from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import { Bell } from 'lucide-react'
import { ShoppingBag } from 'lucide-react'
import { Eye } from 'lucide-react'
import { Briefcase } from 'lucide-react'
import { getOrgDepartments, STAFF_LEVELS, LEVEL_RANK } from '../../lib/departments'
import EmergencyEditBar from './EmergencyEditBar'
import ErrorBoundary from '../ErrorBoundary'
import FeedbackModal from '../FeedbackModal'
import { MODULE_DEPARTMENTS } from '../../lib/accessTiers'
import { BUDGET_DEPARTMENT_KEYS } from '../../lib/budgets'

// Bells (push_notifications.link) open their screen. Old bells from
// grievance_bell() point at /app/social-services, which isn't a route.
const BELL_LINK_ALIASES = { '/app/social-services': '/app/social' }
function bellLink(n) {
  const link = n?.link
  if (!link || !link.startsWith('/app')) return null
  const [path, query] = link.split('?')
  return (BELL_LINK_ALIASES[path] || path) + (query ? `?${query}` : '')
}
function bellAgo(ts) {
  const diff = Math.floor((Date.now() - new Date(ts)) / 60000)
  if (diff < 1) return 'Just now'
  if (diff < 60) return `${diff}m ago`
  if (diff < 1440) return `${Math.floor(diff / 60)}h ago`
  return `${Math.floor(diff / 1440)}d ago`
}

// One bell in the dropdown: with a link it opens that screen; without one,
// clicking shows the whole message (the list cuts it to two lines).
function BellItem({ n, expanded, onOpen }) {
  const msg = n.broadcast_messages
  const to = bellLink(n)
  return (
    <button type="button" onClick={() => onOpen(n)}
      className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors ${n.is_read ? '' : 'bg-brand-50 dark:bg-brand-950/30'}`}>
      <div className="flex items-start gap-2">
        {!n.is_read && <div className="w-2 h-2 rounded-full bg-brand-500 mt-1.5 flex-shrink-0" />}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">{n.title || msg?.subject}</p>
          <p className={`text-xs text-slate-500 dark:text-slate-400 mt-0.5 whitespace-pre-line ${expanded ? '' : 'line-clamp-2'}`}>{n.body || msg?.body}</p>
          <p className="text-xs text-slate-400 mt-1">{bellAgo(n.created_at)}</p>
        </div>
        {to && <ChevronRight size={16} className="text-slate-300 dark:text-slate-600 mt-0.5 flex-shrink-0" aria-label="Open" />}
      </div>
    </button>
  )
}

// These modules are readable only by their own department
// (20260930_access_tiers_remaining_modules.sql), so the sidebar hides them from
// everyone else instead of opening an empty page.
const DEPARTMENT_ONLY_MODULES = ['security', 'marketing', 'property_management', 'meters']
const ABOVE_EMPLOYEE = ['supervisor', 'manager', 'administrator', 'org_admin', 'super_admin']

// Grouped + ordered sidebar nav. A group with no visible items (module access,
// see visibleGroups below) is skipped entirely — no empty headers.
const NAV_GROUPS = [
  {
    label: null, // top-level essentials, no header
    items: [
      { to: '/app/dashboard',     label: 'Dashboard',     icon: LayoutDashboard, module: null },
      { to: '/app/communication', label: 'Communication', icon: MessageSquare,   module: 'communication' },
    ],
  },
  {
    label: 'Residents & Care',
    items: [
      { to: '/app/directory', label: 'Residents',         icon: BookUser,       module: 'directory' },
      { to: '/app/nursing',   label: 'Nursing Notes',     icon: Stethoscope,    module: 'nursing' },
      { to: '/app/social',    label: 'Social Services',   icon: HeartHandshake, module: 'social_services' },
      { to: '/app/family',    label: 'Family Messaging',  icon: Heart,          module: 'family' },
      { to: '/app/incidents', label: 'Incident Reports',  icon: AlertTriangle,  module: 'incidents' },
      { to: '/app/surveys',   label: 'Surveys',           icon: ClipboardList,  module: 'surveys' },
    ],
  },
  {
    label: 'Community & Programs',
    items: [
      { to: '/app/activities', label: 'Activities', icon: CalendarDays, module: 'activities' },
      { to: '/app/chapel',     label: 'Chapel',      icon: Church,      module: 'chapel' },
      { to: '/app/marketing',  label: 'Marketing',   icon: Megaphone,   module: 'marketing' },
    ],
  },
  {
    label: 'Facilities & Operations',
    items: [
      { to: '/app/maintenance',         label: 'Maintenance',    icon: Wrench,          module: 'work_orders' },
      { to: '/app/housekeeping',        label: 'Housekeeping',   icon: SprayCan,        module: 'housekeeping' },
      { to: '/app/property-management', label: 'Property Mgmt', icon: Home,            module: 'property_management' },
      { to: '/app/meters',              label: 'Meter Readings', icon: Gauge,           module: 'meters' },
      { to: '/app/central-supply',      label: 'Central Supply', icon: ShoppingBag,     module: 'central_supply', allStaff: true },
      { to: '/app/transportation',      label: 'Transportation', icon: Car,             module: 'transportation' },
      { to: '/app/security',            label: 'Security',       icon: Shield,          module: 'security' },
      { to: '/app/emergency',           label: 'Emergency Prep', icon: Siren,           module: 'emergency_prep' },
      { to: '/app/dietary',             label: 'Dietary',        icon: UtensilsCrossed, module: 'dietary' },
      { to: '/app/budgets',             label: 'Budgets',        icon: Wallet,          module: 'budgets' },
      { to: '/app/resident-charges',    label: 'Resident Charges', icon: Receipt,       module: 'resident_billing' },
    ],
  },
  {
    label: 'Staff & HR',
    items: [
      { to: '/app/staff',           label: 'Staff',           icon: UserCheck,     module: 'staff' },
      { to: '/app/directory-staff', label: 'Staff Directory', icon: Users,         module: 'staff', allStaff: true },
      { to: '/app/scheduling',      label: 'Scheduling',      icon: CalendarCheck, module: 'scheduling' },
      { to: '/app/hiring',          label: 'Hiring',          icon: Briefcase,     module: 'hiring' },
      { to: '/app/education',       label: 'Education',       icon: GraduationCap, module: 'education' },
      { to: '/app/timeclock',       label: 'Time Clock',      icon: Clock,         module: 'timeclock' },
    ],
  },
  {
    label: 'IT',
    items: [
      { to: '/app/it', label: 'IT & Technology', icon: Monitor, module: 'it' },
    ],
  },
]

export default function Layout() {
  const { profile, organization, orgModules, hasModule, isOrgAdmin, isSuperAdmin, signOut, impersonating, exitImpersonation, departmentRoles, tierFor, hasDepartmentAccess, isViewOnly, can } = useAuth()
  const location = useLocation()
  // Module of the page being shown, for the "View only" bar (Role Template set to View)
  const currentModule = NAV_GROUPS.flatMap(g => g.items)
    .find(item => item.module && (location.pathname === item.to || location.pathname.startsWith(item.to + '/')))?.module
  // Only where role_view_only_guard applies: department modules and Residents
  const viewOnlyHere = !!currentModule && (!!MODULE_DEPARTMENTS[currentModule] || currentModule === 'directory') && isViewOnly(currentModule)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [notifs, setNotifs]       = useState([])
  const [showNotifs, setShowNotifs] = useState(false)
  const [showFeedback, setShowFeedback] = useState(false)
  const notifRef = useRef(null)
  const notifRefMobile = useRef(null)   // the phone bar has its own bell
  const [expandedNotif, setExpandedNotif] = useState(null)

  const unread = notifs.filter(n => !n.is_read).length

  const SPECIAL_ROLE_LABELS = { ceo: 'Administrator', org_admin: 'Org Admin', super_admin: 'Super Admin' }
  const deptLabel = (key) => getOrgDepartments(organization).find(d => d.key === key)?.label ?? key
  const levelLabel = (key) => STAFF_LEVELS.find(l => l.key === key)?.label ?? key

  let sidebarSubtitle = profile?.role?.replace('_', ' ')
  let sidebarSubtitleTitle
  if (profile?.role && SPECIAL_ROLE_LABELS[profile.role]) {
    sidebarSubtitle = SPECIAL_ROLE_LABELS[profile.role]
  } else if (departmentRoles?.length) {
    const sorted = [...departmentRoles].sort((a, b) => (LEVEL_RANK[b.level] ?? 0) - (LEVEL_RANK[a.level] ?? 0))
    const top = sorted[0]
    sidebarSubtitle = `${deptLabel(top.department)} ${levelLabel(top.level)}`
    if (departmentRoles.length > 1) {
      sidebarSubtitle += ` +${departmentRoles.length - 1}`
      sidebarSubtitleTitle = sorted.map(d => `${deptLabel(d.department)} ${levelLabel(d.level)}`).join(', ')
    }
  }

  useEffect(() => {
    if (profile?.id) fetchNotifs()
    const interval = setInterval(() => { if (profile?.id) fetchNotifs() }, 30000)
    return () => clearInterval(interval)
  }, [profile?.id])

  useEffect(() => {
    const handleClick = (e) => {
      const inside = [notifRef, notifRefMobile].some(r => r.current?.contains(e.target))
      if (!inside) setShowNotifs(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  async function fetchNotifs() {
    const { supabase } = await import('../../lib/supabase')
    const { data } = await supabase.from('push_notifications')
      .select('*, broadcast_messages(subject, body, category, created_at)')
      .eq('recipient_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(20)
    setNotifs(data || [])
  }

  async function markAllRead() {
    const { supabase } = await import('../../lib/supabase')
    const unreadIds = notifs.filter(n => !n.is_read).map(n => n.id)
    if (!unreadIds.length) return
    await supabase.from('push_notifications').update({ is_read: true }).in('id', unreadIds)
    setNotifs(ns => ns.map(n => ({ ...n, is_read: true })))
  }

  const handleOpenNotifs = () => {
    setShowNotifs(v => !v)
    if (!showNotifs) markAllRead()
  }
  const navigate = useNavigate()
  const openNotif = (n) => {
    const to = bellLink(n)
    if (to) { setShowNotifs(false); setExpandedNotif(null); navigate(to) }
    else setExpandedNotif(id => id === n.id ? null : n.id)
  }
  const handleSignOut = async () => { await signOut(); navigate('/login') }

  // Maintenance (Work Orders edit) also uses Property for units and walkthroughs (il_maintenance_access())
  const hiddenByTier = (mod) => DEPARTMENT_ONLY_MODULES.includes(mod)
    && !ABOVE_EMPLOYEE.includes(tierFor(mod)) && !hasDepartmentAccess(MODULE_DEPARTMENTS[mod], 'employee')
    && !(mod === 'property_management' && can('work_orders', 'edit'))
  // Budgets: only people who can see a budget (department Managers of the budget
  // departments, the NHA, Org Admins), matching can_see_budget() in the database
  const seesBudgets = isOrgAdmin || isSuperAdmin
    || BUDGET_DEPARTMENT_KEYS.some(d => can(d === 'maintenance' ? 'work_orders' : d, 'costs'))
  const visibleGroups = NAV_GROUPS
    .map(group => ({ ...group, items: group.items.filter(item => !item.module || ((item.allStaff ? orgModules.includes(item.module) : hasModule(item.module)) && !hiddenByTier(item.module) && (item.module !== 'budgets' || seesBudgets))) }))
    .filter(group => group.items.length > 0)

  return (
    <div className="flex h-screen bg-slate-50 dark:bg-slate-950">
      {sidebarOpen && <div className="fixed inset-0 z-20 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      <aside className={`fixed inset-y-0 left-0 z-30 w-64 bg-brand-950 flex flex-col transform transition-transform duration-200 lg:translate-x-0 lg:static lg:z-auto ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        {/* Logo */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-brand-800">
          <div className="flex items-center gap-3 min-w-0">
            {organization?.logo_url ? (
              <img src={organization.logo_url} alt={organization.name} className="w-9 h-9 rounded-lg object-cover flex-shrink-0" />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-brand-700 flex items-center justify-center flex-shrink-0 font-display text-white font-bold text-sm">
                {organization?.name?.[0] ?? 'E'}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-display text-sm font-semibold text-white truncate">{organization?.name ?? 'ElderLoop'}</div>
              <div className="text-brand-400 text-xs mt-0.5 truncate">Powered by ElderLoop</div>
            </div>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden text-brand-400 hover:text-white ml-2"><X size={18} /></button>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 overflow-y-auto">
          {visibleGroups.map((group, gi) => (
            <div key={group.label || 'top'} className={gi > 0 ? 'mt-4' : ''}>
              {group.label && (
                <div className="px-3 pb-1.5 text-[10px] font-semibold text-brand-500 uppercase tracking-wider">
                  {group.label}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map(({ to, label, icon: Icon }) => (
                  <NavLink key={to} to={to}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all group ${isActive ? 'bg-brand-700 text-white' : 'text-brand-300 hover:bg-brand-800 hover:text-white'}`}>
                    <Icon size={18} />
                    <span className="flex-1">{label}</span>
                    <ChevronRight size={14} className="opacity-0 group-hover:opacity-50 transition-opacity" />
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer */}
        <div className="px-3 py-4 border-t border-brand-800 space-y-0.5">
          <NavLink to="/app/settings"
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${isActive ? 'bg-brand-700 text-white' : 'text-brand-300 hover:bg-brand-800 hover:text-white'}`}>
            <UserCog size={18} /><span>My Settings</span>
          </NavLink>

          <button onClick={() => { setShowFeedback(true); setSidebarOpen(false) }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all text-brand-300 hover:bg-brand-800 hover:text-white text-left">
            <LifeBuoy size={18} /><span>Help &amp; Feedback</span>
          </button>

          {profile?.role === 'ceo' && (
            <NavLink to="/app/ceo"
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${isActive ? 'bg-purple-700 text-white' : 'text-purple-400 hover:bg-purple-900/50 hover:text-white'}`}>
              <TrendingUp size={18} /><span>Administrator Dashboard</span>
            </NavLink>
          )}

          {isOrgAdmin && (
            <NavLink to="/app/admin"
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${isActive ? 'bg-brand-700 text-white' : 'text-brand-300 hover:bg-brand-800 hover:text-white'}`}>
              <Settings size={18} /><span>Admin</span>
            </NavLink>
          )}

          {isSuperAdmin && (
            <NavLink to="/superadmin"
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${isActive ? 'bg-purple-700 text-white' : 'text-purple-400 hover:bg-purple-900/50 hover:text-white'}`}>
              <Shield size={18} /><span>Super Admin</span>
            </NavLink>
          )}

          <div className="flex items-center gap-3 px-3 py-2.5 mt-1">
            <div className="w-7 h-7 rounded-full bg-brand-700 flex items-center justify-center text-white text-xs font-semibold flex-shrink-0">
              {profile?.first_name?.[0]?.toUpperCase() ?? '?'}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-white text-xs font-medium truncate">{profile?.first_name} {profile?.last_name}</div>
              <div className="text-brand-400 text-xs capitalize truncate" title={sidebarSubtitleTitle}>{sidebarSubtitle}</div>
            </div>
            <button onClick={handleSignOut} className="text-brand-400 hover:text-red-400 transition-colors">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <div className="lg:hidden flex items-center gap-3 px-4 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <button onClick={() => setSidebarOpen(true)} className="text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"><Menu size={22} /></button>
          <span className="font-display font-semibold text-brand-800 dark:text-brand-400 flex-1">ElderLoop</span>
          <div ref={notifRefMobile} className="relative lg:hidden">
            <button onClick={handleOpenNotifs} className="relative p-2 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg">
              <Bell size={18} />
              {unread > 0 && <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">{unread > 9 ? '9+' : unread}</span>}
            </button>
            {showNotifs && (
              <div className="absolute right-0 top-full mt-2 w-80 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-100 dark:border-slate-800 z-50 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                  <span className="font-semibold text-slate-800 dark:text-slate-100 text-sm">Notifications</span>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-50 dark:divide-slate-800">
                  {notifs.length === 0 ? (
                    <div className="px-4 py-8 text-center text-slate-400 text-sm">No notifications yet</div>
                  ) : notifs.map(n => (
                    <BellItem key={n.id} n={n} expanded={expandedNotif === n.id} onOpen={openNotif} />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        {/* Desktop top bar */}
        <div className="hidden lg:flex items-center justify-end px-6 py-3 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
          <div ref={notifRef} className="relative">
            <button onClick={handleOpenNotifs}
              className="relative p-2 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors">
              <Bell size={18} />
              {unread > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>
            {showNotifs && (
              <div className="absolute right-0 top-full mt-2 w-96 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-100 dark:border-slate-800 z-50 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                  <span className="font-semibold text-slate-800 dark:text-slate-100 text-sm">Notifications</span>
                  {unread === 0 && <span className="text-xs text-slate-400">All caught up</span>}
                </div>
                <div className="max-h-96 overflow-y-auto divide-y divide-slate-50 dark:divide-slate-800">
                  {notifs.length === 0 ? (
                    <div className="px-4 py-8 text-center text-slate-400 text-sm">No notifications yet</div>
                  ) : notifs.map(n => (
                    <BellItem key={n.id} n={n} expanded={expandedNotif === n.id} onOpen={openNotif} />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        {impersonating && (
          <div className="flex items-center justify-between gap-3 px-4 py-2 bg-purple-700 text-white text-sm">
            <span className="flex items-center gap-2 min-w-0">
              <Shield size={14} className="flex-shrink-0" />
              <span className="truncate">Super Admin — viewing <strong>{organization?.name ?? 'this org'}</strong></span>
            </span>
            <button onClick={exitImpersonation}
              className="flex-shrink-0 px-3 py-1 bg-purple-800 hover:bg-purple-900 rounded-lg text-xs font-semibold transition-colors">
              Exit to Super Admin
            </button>
          </div>
        )}
        <EmergencyEditBar />
        {viewOnlyHere && (
          <div className="flex items-center gap-3 px-6 py-1.5 bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs">
            <Eye size={14} className="flex-shrink-0" />
            <span>View only: you can see this module but not make changes. Ask your Org Admin if you need edit access.</span>
          </div>
        )}
        <main className="flex-1 overflow-y-auto p-6"><ErrorBoundary key={location.pathname}><Outlet /></ErrorBoundary></main>
      </div>
      {showFeedback && <FeedbackModal showTraining onClose={() => setShowFeedback(false)} />}
    </div>

  )
}
