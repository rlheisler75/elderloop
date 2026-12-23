import { useState, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { PROFILE_COLS, withPrivateFields } from '../../lib/profilePrivate'
import { useAuth } from '../../context/AuthContext'
import {
  Users, Building2, Settings, Plus, X, Edit2, Trash2,
  Search, Shield, Check, Mail, Key, ToggleLeft, ToggleRight,
  ChevronRight, AlertCircle, CheckCircle2, Clock, Ban,
  Save, Globe, Phone, MapPin, User, List, Plug, FileText, Layers, Truck
} from 'lucide-react'
import AdminLists from './AdminLists'
import JobRoles from './JobRoles'
import UserAccessPanel from './UserAccessPanel'
import SupplyVendors from '../supply/SupplyVendors'
import BillingTab from './BillingTab'
import AiSettingsTab from './AiSettingsTab'
import CelebrationsTab from './CelebrationsTab'
import HealthDataAccessTab from './HealthDataAccessTab'
import PccOutboundQueue from '../../components/pcc/PccOutboundQueue'
import PccAuthorizationLetter from './PccAuthorizationLetter'
import { CreditCard, Sparkles, Lock, ShieldCheck, ShieldAlert, RotateCcw, PartyPopper, MailPlus } from 'lucide-react'
import WebsiteSettings from '../../components/website/WebsiteSettings'
import { planAllowsModule, PHI_MODULES } from '../../lib/planModules'
import { ALL_STATES } from '../../lib/complianceStates'
import { DepartmentLevelEditor, getOrgDepartments } from '../staff/StaffManagement'
import { DEFAULT_PHI_DEPARTMENTS } from '../../hooks/useSessionTimeout'
import { useSortable, SortTh } from '../../hooks/useSortable'

// Account type is only the kind of login. A staff member's job is their department &
// level (DepartmentLevelEditor); what they can do is their Job Roles (UserAccessPanel).
// The old per-job account types (Nursing, Manager, ...) were retired 2026-11-23.
const ALL_ROLES = [
  { key: 'ceo',         label: 'Administrator', desc: 'Executive Director — Administrator Dashboard + full access to this community' },
  { key: 'org_admin',   label: 'Org Admin',   desc: 'Full access to organization' },
  { key: 'staff',       label: 'Staff',       desc: 'Everyone else on staff: their department & level and Job Roles decide what they can do' },
  { key: 'resident',    label: 'Resident',    desc: 'Resident portal access' },
  { key: 'family',      label: 'Family',      desc: 'Family portal access' },
]

const isStaffRole = (role) => role === 'staff'

function AccountTypePicker({ role, onChange, cols = 3 }) {
  return (
    <div className={`grid gap-2 ${cols === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
      {ALL_ROLES.map(r => {
        const on = role === r.key
        return (
          <button key={r.key} type="button"
            onClick={() => onChange(r.key)}
            className={`text-left px-3 py-2 rounded-lg border text-xs transition-all ${on ? 'bg-brand-600 text-white border-brand-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300'}`}>
            <div className="font-semibold">{r.label}</div>
            <div className={`text-xs mt-0.5 ${on ? 'text-brand-100' : 'text-slate-400'}`}>{r.desc}</div>
          </button>
        )
      })}
    </div>
  )
}

// Staff accounts: their department(s) & level (Employee / Supervisor / Manager). Each
// assignment gives the matching Department Job Role automatically.
function StaffAccessFields({ assignments, onAssignmentsChange, departments }) {
  return (
    <div className="space-y-2">
      <DepartmentLevelEditor assignments={assignments} onChange={onAssignmentsChange} departments={departments} />
      <p className="text-xs text-slate-400">Each department & level gives the matching Job Role (for example Dietary Manager). Add other Job Roles below if they need more.</p>
    </div>
  )
}

// ALL_MODULES is now fetched from the `modules` table — no longer hardcoded

const BILLING_STATUSES = [
  { key: 'pilot',     label: 'Pilot',     color: 'bg-blue-100 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-900' },
  { key: 'active',    label: 'Active',    color: 'bg-green-100 dark:bg-green-950/50 text-green-700 dark:text-green-400 border-green-200 dark:border-green-900' },
  { key: 'past_due',  label: 'Past Due',  color: 'bg-red-100 dark:bg-red-950/50 text-red-700 dark:text-red-400 border-red-200 dark:border-red-900' },
  { key: 'cancelled', label: 'Cancelled', color: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700' },
]

const getBilling = (key, plan) => {
  if (key === 'pilot' && plan === 'starter') return { label: 'Free', color: 'bg-green-100 dark:bg-green-950/50 text-green-700 dark:text-green-400 border-green-200 dark:border-green-900' }
  return BILLING_STATUSES.find(b => b.key === key) || BILLING_STATUSES[0]
}

// ── Create User Modal ──────────────────────────────────────────
function CreateUserModal({ orgId, orgName, departments, onClose, onSave }) {
  const { profile } = useAuth()
  const [form, setForm] = useState({
    email: '', first_name: '', last_name: '',
    role: 'staff', phone: '', unit: ''
  })
  const [deptAssignments, setDeptAssignments] = useState([])
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSave = async () => {
    if (!form.email.trim() || !form.first_name.trim()) {
      setError('Email and first name are required'); return
    }
    setSaving(true)

    // Use Edge Function with service role — avoids client signUp switching the admin's session.
    // No password is sent: the function always emails a self-service password-setup link.
    const { data, error: fnErr } = await supabase.functions.invoke('create-user', {
      body: {
        email:           form.email.trim(),
        first_name:      form.first_name.trim(),
        last_name:       form.last_name.trim(),
        phone:           form.phone || null,
        role:            form.role,
        organization_id: orgId,
      },
    })

    if (fnErr || data?.error) {
      setError(fnErr?.message || data?.error || 'User creation failed')
      setSaving(false)
      return
    }

    if (deptAssignments.length > 0) {
      await supabase.from('staff_department_roles').insert(
        deptAssignments.map(a => ({ profile_id: data.user_id, organization_id: orgId, department: a.department, level: a.level }))
      )
    }

    setSaving(false)
    onSave()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <div>
            <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">Create New User</h2>
            <p className="text-xs text-slate-400 mt-0.5">{orgName}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && <div className="px-4 py-2 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-red-700 dark:text-red-400 text-sm">{error}</div>}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">First Name *</label>
              <input value={form.first_name} onChange={e => set('first_name', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Last Name</label>
              <input value={form.last_name} onChange={e => set('last_name', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Email *</label>
            <input type="email" value={form.email} onChange={e => set('email', e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              placeholder="staff@example.com" />
            <p className="text-xs text-slate-400 mt-1">They'll get an email to set their own password — no temp password to hand off.</p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Account Type</label>
            <AccountTypePicker role={form.role} onChange={v => set('role', v)} cols={2} />
          </div>

          {isStaffRole(form.role) && (
            <StaffAccessFields
              assignments={deptAssignments} onAssignmentsChange={setDeptAssignments} departments={departments} />
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Phone</label>
            <input value={form.phone} onChange={e => set('phone', e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              placeholder="Optional" />
          </div>
        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3 flex-shrink-0">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 font-medium">Cancel</button>
          <button onClick={handleSave} disabled={saving}
            className="px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-medium rounded-lg transition-colors">
            {saving ? 'Creating...' : 'Create User'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Edit User Modal ────────────────────────────────────────────
function EditUserModal({ user, orgId, departments, orgModules, onClose, onSave }) {
  const [form, setForm] = useState({
    first_name:  user.first_name  || '',
    last_name:   user.last_name   || '',
    role:        user.role        || 'staff',
    job_title:   user.job_title   || '',
    department:  user.department  || '',
    phone:       user.phone       || '',
    work_phone:  user.work_phone  || '',
    cell_phone:  user.cell_phone  || '',
    hire_date:   user.hire_date   || '',
    employment_end_date: user.employment_end_date || '',
    notes:       user.notes       || '',
    is_active:   user.is_active   ?? true,
    is_platform_admin: !!user.is_platform_admin,
  })
  const [deptAssignments, setDeptAssignments] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  // Sign-in email: changed right away by change-user-email (login + profile together).
  // With "send welcome" (the usual case: fixing an address their welcome never reached)
  // the new address gets the welcome email with a password-setup link; without it the
  // password stays the same and both addresses get a "your email changed" notice.
  const { profile: me } = useAuth()
  const isPortal = ['resident', 'family'].includes(user.role)
  const canWelcome = !isPortal && user.is_active !== false && user.id !== me?.id
  const [email, setEmail] = useState(user.email || '')
  const [newEmail, setNewEmail] = useState(null) // null = not editing
  const [sendWelcome, setSendWelcome] = useState(true)
  const [emailBusy, setEmailBusy] = useState(false)
  const [emailMsg, setEmailMsg] = useState('')

  async function changeEmail() {
    setEmailBusy(true); setError(''); setEmailMsg('')
    const { data, error: fnErr } = await supabase.functions.invoke('change-user-email', {
      body: { target_user_id: user.id, new_email: newEmail, send_welcome: canWelcome && sendWelcome },
    })
    setEmailBusy(false)
    if (fnErr || data?.success === false) { setError(data?.error || fnErr.message); return }
    setEmail(data.email); setNewEmail(null)
    if (canWelcome && sendWelcome) {
      if (data.welcome_sent) setEmailMsg(`Sign-in email changed to ${data.email}, and a welcome email with a new password-setup link went to that address.`)
      else setError(`Sign-in email changed to ${data.email}, but the welcome email didn't go out: ${data.welcome_error || 'unknown error'}. Try "Resend welcome email".`)
    } else {
      setEmailMsg(`Sign-in email changed to ${data.email}. Their password is the same; a notice went to the old and new addresses.`)
    }
  }

  // New password-setup link to the current address (first one expired, or never arrived)
  async function resendWelcome() {
    if (!confirm(`Send the welcome email to ${email} again? It has a new password-setup link that works for 24 hours.`)) return
    setEmailBusy(true); setError(''); setEmailMsg('')
    const { data, error: fnErr } = await supabase.functions.invoke('resend-welcome', { body: { target_user_id: user.id } })
    setEmailBusy(false)
    if (fnErr || data?.success === false) { setError(data?.error || fnErr.message); return }
    setEmailMsg(`Welcome email sent to ${data.email}.`)
  }

  useEffect(() => { fetchDeptRoles() }, [user.id])

  async function fetchDeptRoles() {
    const { data } = await supabase.from('staff_department_roles')
      .select('department, level').eq('profile_id', user.id)
    setDeptAssignments(data || [])
  }

  const handleSave = async () => {
    setSaving(true); setError('')
    const { error: err } = await supabase.from('profiles').update({
      first_name:  form.first_name,
      last_name:   form.last_name,
      role:        form.role,
      job_title:   form.job_title   || null,
      department:  form.department  || null,
      phone:       form.phone       || null,
      work_phone:  form.work_phone  || null,
      cell_phone:  form.cell_phone  || null,
      hire_date:   form.hire_date   || null,
      employment_end_date: form.employment_end_date || null,
      notes:       form.notes       || null,
      is_active:   form.is_active,
      // Only meaningful for an Administrator (NHA); cleared for every other account type
      is_platform_admin: form.role === 'ceo' && form.is_platform_admin,
      updated_at:  new Date().toISOString(),
    }).eq('id', user.id)
    // trg_protect_profile_privileges rejects role/access changes from non-admins
    if (err) { setError(err.message); setSaving(false); return }

    await supabase.from('staff_department_roles').delete().eq('profile_id', user.id)
    if (deptAssignments.length > 0) {
      await supabase.from('staff_department_roles').insert(
        deptAssignments.map(a => ({ profile_id: user.id, organization_id: orgId, department: a.department, level: a.level }))
      )
    }

    setSaving(false)
    onSave()
  }

  const inputCls = 'w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500'
  const labelCls = 'block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <div>
            <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">Edit User</h2>
            <p className="text-xs text-slate-400 mt-0.5 break-all">{email}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300"><X size={20} /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">

          {error && <div className="px-4 py-2 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-red-700 dark:text-red-400 text-sm">{error}</div>}

          {/* Sign-in email (portal logins change theirs from the resident record) */}
          {!isPortal && newEmail === null && (
            <div>
              <label className={labelCls}>Sign-In Email</label>
              <div className="flex gap-2">
                <div className="flex-1 min-w-0 px-3 py-2 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 dark:text-slate-100 rounded-lg text-sm break-all">{email || '—'}</div>
                <button onClick={() => { setNewEmail(email); setSendWelcome(true); setEmailMsg(''); setError('') }} disabled={emailBusy}
                  className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-brand-600 dark:text-brand-400 font-semibold hover:bg-brand-50 dark:hover:bg-brand-950/40 disabled:opacity-50 flex-shrink-0">Change Email</button>
              </div>
              {canWelcome && (
                <button onClick={resendWelcome} disabled={emailBusy}
                  className="mt-2 inline-flex items-center gap-1.5 text-sm text-brand-600 dark:text-brand-400 hover:underline font-medium disabled:opacity-50">
                  <MailPlus size={14} /> {emailBusy ? 'Sending…' : 'Resend welcome email'}
                </button>
              )}
            </div>
          )}

          {newEmail !== null && (
            <div className="p-3 rounded-xl border border-brand-200 dark:border-brand-900 bg-brand-50/50 dark:bg-brand-950/30 space-y-2">
              <label className={labelCls}>New Sign-In Email</label>
              <input type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} className={inputCls} autoFocus />
              {canWelcome && (
                <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={sendWelcome} onChange={e => setSendWelcome(e.target.checked)} className="mt-0.5 rounded" />
                  <span>Send the welcome email to the new address<span className="block text-xs text-slate-500 dark:text-slate-400">With a new password-setup link. Use this when they never got or used their first one.</span></span>
                </label>
              )}
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {canWelcome && sendWelcome
                  ? 'This becomes their login as soon as you save it, and the welcome email goes to the new address.'
                  : "This becomes their login as soon as you save it. Their password doesn't change and no new setup is needed. We'll email the old and new addresses to let them know."}
              </p>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setNewEmail(null)} disabled={emailBusy}
                  className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">Cancel</button>
                <button onClick={changeEmail} disabled={emailBusy || !newEmail.trim() || newEmail.trim().toLowerCase() === email.toLowerCase()}
                  className="px-3 py-1.5 text-sm rounded-lg bg-brand-600 text-white font-semibold disabled:opacity-50">
                  {emailBusy ? 'Changing…' : canWelcome && sendWelcome ? 'Change & Send Welcome' : 'Change Email'}
                </button>
              </div>
            </div>
          )}
          {emailMsg && <div className="px-4 py-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-lg text-emerald-700 dark:text-emerald-400 text-sm">{emailMsg}</div>}

          {/* Name */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>First Name</label>
              <input value={form.first_name} onChange={e => set('first_name', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Last Name</label>
              <input value={form.last_name} onChange={e => set('last_name', e.target.value)} className={inputCls} />
            </div>
          </div>

          {/* Role */}
          <div>
            <label className={labelCls}>Account Type</label>
            <AccountTypePicker role={form.role} onChange={v => set('role', v)} />
          </div>

          {/* Platform Admin switch — Administrator (NHA) only */}
          {form.role === 'ceo' && (
            <label className="flex items-start gap-3 cursor-pointer p-3 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
              <input type="checkbox" checked={form.is_platform_admin} onChange={e => set('is_platform_admin', e.target.checked)}
                className="w-4 h-4 mt-0.5 rounded text-brand-600" />
              <div>
                <div className="text-sm font-medium text-slate-700 dark:text-slate-300">Also a Platform Admin</div>
                <div className="text-xs text-slate-400">Lets this Administrator manage settings, users, and modules too — for communities where the NHA also runs ElderLoop.</div>
              </div>
            </label>
          )}

          {isStaffRole(form.role) && (
            <StaffAccessFields
              assignments={deptAssignments} onAssignmentsChange={setDeptAssignments} departments={departments} />
          )}

          {/* Job Roles & effective access (saved immediately, separate from Save Changes) */}
          {form.role !== 'resident' && form.role !== 'family' && (
            <div className="pt-1">
              <UserAccessPanel user={user} orgId={orgId} orgModules={orgModules} />
            </div>
          )}

          {/* Job info */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Job Title</label>
              <input value={form.job_title} onChange={e => set('job_title', e.target.value)}
                placeholder="e.g. CNA, LPN, Aide" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Department</label>
              <select value={form.department} onChange={e => set('department', e.target.value)} className={inputCls}>
                <option value="">— Select —</option>
                {departments.map(d => (
                  <option key={d.key} value={d.key}>{d.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Contact */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Work Phone</label>
              <input value={form.work_phone} onChange={e => set('work_phone', e.target.value)}
                placeholder="Extension or direct line" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Cell Phone</label>
              <input value={form.cell_phone} onChange={e => set('cell_phone', e.target.value)}
                placeholder="Mobile number" className={inputCls} />
            </div>
          </div>

          {/* Hire date / last day worked (Education stops expecting them after it) */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Hire Date</label>
              <input type="date" value={form.hire_date} onChange={e => set('hire_date', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Employment End Date</label>
              <input type="date" value={form.employment_end_date} onChange={e => set('employment_end_date', e.target.value)} className={inputCls} />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className={labelCls}>Internal Notes</label>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)}
              rows={2} placeholder="Admin-only notes about this staff member"
              className={`${inputCls} resize-none`} />
          </div>

          {/* Active status */}
          <label className="flex items-center gap-3 cursor-pointer p-3 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
            <input type="checkbox" checked={form.is_active} onChange={e => set('is_active', e.target.checked)}
              className="w-4 h-4 rounded text-brand-600" />
            <div>
              <div className="text-sm font-medium text-slate-700 dark:text-slate-300">Active Account</div>
              <div className="text-xs text-slate-400">Uncheck to disable login without deleting the account</div>
            </div>
          </label>
        </div>

        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3 flex-shrink-0">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 font-medium">Cancel</button>
          <button onClick={handleSave} disabled={saving}
            className="px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-medium rounded-lg transition-colors">
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Org Settings Modal ─────────────────────────────────────────
function OrgSettingsModal({ org, modules, allModules, onClose, onSave }) {
  const fileRef = useRef()
  const { refreshModules, refreshOrganization, isSuperAdmin } = useAuth()
  // Org admins can turn any module off, but only on if their plan includes it (DB-enforced too)
  // Health modules also need the community cleared for health data (phi_allowed, DB-enforced)
  const needsBaa  = (key) => PHI_MODULES.includes(key) && !org.phi_allowed
  const canEnable = (key) => !needsBaa(key) && (isSuperAdmin || planAllowsModule(org.plan, key))
  const [form, setForm] = useState({
    name:    org.name    || '',
    address: org.address || '',
    city:    org.city    || '',
    state:   org.state   || '',
    zip:     org.zip     || '',
    phone:   org.phone   || '',
    website: org.website || '',
    pcc_facility_id: org.pcc_facility_id || '',
    pcc_org_uuid: org.pcc_org_uuid || '',
    compliance_state: org.compliance_state || '',
    meal_ordering_enabled: org.meal_ordering_enabled !== false,
  })
  const [enabledModules, setEnabledModules] = useState(
    modules.filter(m => m.is_enabled !== false).map(m => m.module_key)
  )
  const [logoUrl, setLogoUrl]   = useState(org.logo_url || '')
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0]; if (!file) return
    setUploading(true); setError('')
    const ext  = file.name.split('.').pop()
    // A new name each time: replacing logo.png kept the same URL, so browsers and the
    // storage CDN went on showing the old picture
    const path = `logos/${org.id}/logo-${Date.now()}.${ext}`
    const { error } = await supabase.storage.from('announcement-images').upload(path, file)
    if (error) setError(`Couldn't upload the logo: ${error.message}`)
    else {
      const { data } = supabase.storage.from('announcement-images').getPublicUrl(path)
      setLogoUrl(data.publicUrl)
    }
    setUploading(false)
    e.target.value = ''
  }

  const toggleModule = (key) => setEnabledModules(m =>
    m.includes(key) ? m.filter(k => k !== key) : canEnable(key) ? [...m, key] : m)

  const handleSave = async () => {
    const zip = form.zip.trim()
    // The ZIP is also the signage weather page's location (signage_weather())
    if (zip && !/^\d{5}(-\d{4})?$/.test(zip)) { setError('ZIP code should be 5 digits (or ZIP+4, e.g. 65803-1234).'); return }
    setSaving(true); setError('')
    const { error: err } = await supabase.from('organizations').update({
      name: form.name, address: form.address.trim(), city: form.city.trim(),
      state: form.state, zip, phone: form.phone,
      website: form.website, logo_url: logoUrl || null,
      pcc_facility_id: form.pcc_facility_id.trim() || null,
      pcc_org_uuid: form.pcc_org_uuid.trim() || null,
      compliance_state: form.compliance_state || null,
      meal_ordering_enabled: form.meal_ordering_enabled,
    }).eq('id', org.id)
    if (err) { setError(err.message); setSaving(false); return }

    // Sync modules — only write what changed (rewriting an unchanged, plan-locked
    // module would be rejected by the plan_modules_* RLS policies)
    for (const mod of allModules) {
      const enabled = enabledModules.includes(mod.key)
      const exists  = modules.find(m => m.module_key === mod.key)
      if (exists) {
        if ((exists.is_enabled !== false) === enabled) continue
        const { error: modErr } = await supabase.from('organization_modules').update({ is_enabled: enabled })
          .eq('organization_id', org.id).eq('module_key', mod.key)
        if (modErr) { setError(`Couldn't update ${mod.label}: ${modErr.message}`); setSaving(false); return }
      } else if (enabled) {
        const { error: modErr } = await supabase.from('organization_modules').insert({ organization_id: org.id, module_key: mod.key, is_enabled: true })
        if (modErr) { setError(`Couldn't enable ${mod.label}: ${modErr.message}`); setSaving(false); return }
      }
    }
    setSaving(false)
    await refreshModules()      // Update sidebar immediately
    await refreshOrganization() // Update org.compliance_state etc. app-wide immediately
    onSave()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">Organization Settings</h2>
          <button onClick={onClose} className="text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {error && <div className="px-4 py-2 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-red-700 dark:text-red-400 text-sm">{error}</div>}

          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Organization Name</label>
            <input value={form.name} onChange={e => set('name', e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
          </div>

          {/* Logo */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Community Logo</label>
            <div className="flex items-center gap-4">
              {logoUrl ? (
                <div className="relative">
                  <img src={logoUrl} alt="Logo" className="w-16 h-16 rounded-xl object-contain bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700" />
                  <button onClick={() => setLogoUrl('')}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-red-500 rounded-full text-white flex items-center justify-center">
                    <X size={10} />
                  </button>
                </div>
              ) : (
                <div className="w-16 h-16 rounded-xl bg-slate-100 dark:bg-slate-800 border-2 border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center text-slate-400 text-xl font-bold">
                  {form.name?.[0] || '?'}
                </div>
              )}
              <div>
                <button onClick={() => fileRef.current.click()} disabled={uploading}
                  className="flex items-center gap-2 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-brand-300 hover:text-brand-600 transition-colors disabled:opacity-50">
                  {uploading ? 'Uploading...' : logoUrl ? 'Replace Logo' : 'Upload Logo'}
                </button>
                <p className="text-xs text-slate-400 mt-1">PNG, JPG, SVG — square recommended</p>
              </div>
            </div>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
          </div>

          {/* Address. The ZIP is also where the signage weather page looks unless a screen ZIP is set. */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Street Address</label>
              <input value={form.address} onChange={e => set('address', e.target.value)} autoComplete="street-address"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="e.g. 123 Main St" />
            </div>
            <div className="grid grid-cols-12 gap-3">
              <div className="col-span-6">
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">City</label>
                <input value={form.city} onChange={e => set('city', e.target.value)} autoComplete="address-level2" className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
              <div className="col-span-3">
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">State</label>
                <select value={form.state} onChange={e => set('state', e.target.value)} className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 px-2">
                  <option value=""></option>
                  {form.state && !ALL_STATES.some(s => s.code === form.state) && <option value={form.state}>{form.state}</option>}
                  {ALL_STATES.map(s => <option key={s.code} value={s.code}>{s.code}</option>)}
                </select>
              </div>
              <div className="col-span-3">
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">ZIP Code</label>
                <input value={form.zip} onChange={e => set('zip', e.target.value.replace(/[^\d-]/g, '').slice(0, 10))} inputMode="numeric" autoComplete="postal-code" className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
            </div>
            <p className="text-xs text-slate-400">The ZIP code is also used for the weather page on Digital Signage, unless a different ZIP is entered there.</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Phone</label>
              <input value={form.phone} onChange={e => set('phone', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Website</label>
              <input value={form.website || ''} onChange={e => set('website', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                placeholder="https://..." />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">PointClickCare Facility ID</label>
            <input value={form.pcc_facility_id} onChange={e => set('pcc_facility_id', e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-500"
              placeholder="Leave blank if this community doesn't use PointClickCare" />
            <p className="text-xs text-slate-400 mt-1">Enables a "Sync Now" button on the Import Residents screen. Optional — communities without an EMR integration can leave this blank.</p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">PointClickCare Org UUID</label>
            <input value={form.pcc_org_uuid} onChange={e => set('pcc_org_uuid', e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-500"
              placeholder="From PointClickCare when they enable the connection" />
            <p className="text-xs text-slate-400 mt-1">PointClickCare identifies the customer by this ID plus the Facility ID. Sync needs both.</p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Regulatory State</label>
            <select value={form.compliance_state} onChange={e => set('compliance_state', e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500">
              <option value="">Select state...</option>
              {ALL_STATES.map(s => <option key={s.code} value={s.code}>{s.label}</option>)}
            </select>
            <p className="text-xs text-slate-400 mt-1">The state this community is licensed and inspected under. Drives the state-specific citations shown in Maintenance Compliance (and other regulated modules) — set once here for the whole organization.</p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Resident &amp; Family Portal</label>
            <button type="button" onClick={() => set('meal_ordering_enabled', !form.meal_ordering_enabled)}
              className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-medium transition-all ${form.meal_ordering_enabled ? 'bg-brand-600 text-white border-brand-600' : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-brand-300'}`}>
              {form.meal_ordering_enabled ? <Check size={14} /> : <div className="w-3.5 h-3.5 rounded-sm border border-slate-300" />}
              <span className="flex-1 text-left">Residents &amp; families can order meal delivery</span>
            </button>
            <p className="text-xs text-slate-400 mt-1">Off hides "Order Food" in the portals. Food preferences and diet info still show.</p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Enabled Modules</label>
            <p className="text-xs text-slate-400 mb-3">Toggle which modules are visible in the sidebar for this community.</p>
            <div className="grid grid-cols-2 gap-2">
              {allModules.map(m => {
                const on = enabledModules.includes(m.key)
                const locked = !on && !canEnable(m.key)
                return (
                  <button key={m.key} onClick={() => toggleModule(m.key)} disabled={locked}
                    title={locked ? (needsBaa(m.key)
                      ? 'Holds health information — ElderLoop turns this on once the business associate agreements are signed'
                      : 'Not included in your plan — upgrade under Billing') : ''}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-medium transition-all ${on ? 'bg-brand-600 text-white border-brand-600' : locked ? 'border-slate-100 dark:border-slate-800 text-slate-300 dark:text-slate-600 cursor-not-allowed' : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-brand-300'}`}>
                    {on ? <Check size={14} /> : locked ? <Lock size={13} /> : <div className="w-3.5 h-3.5 rounded-sm border border-slate-300" />}
                    <span className="flex-1 text-left">{m.label}</span>
                    {locked && <span className="text-[10px] font-semibold uppercase tracking-wide">{needsBaa(m.key) ? 'Needs BAA' : 'Upgrade'}</span>}
                  </button>
                )
              })}
            </div>
          </div>

        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3 flex-shrink-0">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 font-medium">Cancel</button>
          <button onClick={handleSave} disabled={saving}
            className="px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-medium rounded-lg transition-colors">
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── New Org Modal ──────────────────────────────────────────────
function NewOrgModal({ allModules, onClose, onSave }) {
  const [form, setForm] = useState({ name: '', city: '', state: '', contact_name: '', contact_email: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSave = async () => {
    if (!form.name.trim()) { setError('Organization name is required'); return }
    setSaving(true)
    const slug = form.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
    const { data: org, error: err } = await supabase.from('organizations').insert({
      name: form.name.trim(), slug, city: form.city, state: form.state,
      contact_name: form.contact_name, contact_email: form.contact_email,
      billing_status: 'pilot', is_active: true
    }).select().single()
    if (err) { setError(err.message); setSaving(false); return }
    // Enable all modules by default
    await supabase.from('organization_modules').insert(
      allModules.map(m => ({ organization_id: org.id, module_key: m.key, is_enabled: true }))
    )
    setSaving(false)
    onSave()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">Add New Organization</h2>
          <button onClick={onClose} className="text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300"><X size={20} /></button>
        </div>
        <div className="px-6 py-5 space-y-4">
          {error && <div className="px-4 py-2 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-red-700 dark:text-red-400 text-sm">{error}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Organization Name *</label>
            <input value={form.name} onChange={e => set('name', e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              placeholder="e.g. Sunrise Senior Living" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">City</label>
              <input value={form.city} onChange={e => set('city', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">State</label>
              <input value={form.state} onChange={e => set('state', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="MO" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Contact Name</label>
            <input value={form.contact_name} onChange={e => set('contact_name', e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="CEO / Administrator" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Contact Email</label>
            <input type="email" value={form.contact_email} onChange={e => set('contact_email', e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
          </div>
        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 font-medium">Cancel</button>
          <button onClick={handleSave} disabled={saving}
            className="px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-medium rounded-lg transition-colors">
            {saving ? 'Creating...' : 'Create Organization'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Approval thresholds (organizations.approval_*) ─────────────
// Above these, purchase orders / vendor jobs and weekly overtime route to the
// Administrator (NHA) for approval. Stored now; the approval workflows that read
// them arrive module by module.
function ApprovalThresholds({ org, onSaved }) {
  const [po, setPo] = useState(String(org.approval_po_threshold ?? 1000))
  const [ot, setOt] = useState(String(org.approval_overtime_hours ?? 8))
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)
  useEffect(() => {
    setPo(String(org.approval_po_threshold ?? 1000))
    setOt(String(org.approval_overtime_hours ?? 8))
  }, [org.id, org.approval_po_threshold, org.approval_overtime_hours])

  const dirty = Number(po) !== Number(org.approval_po_threshold ?? 1000) || Number(ot) !== Number(org.approval_overtime_hours ?? 8)
  const save = async () => {
    const p = Number(po), o = Number(ot)
    if (!Number.isFinite(p) || p < 0 || !Number.isFinite(o) || o < 0) {
      setMsg({ type: 'error', text: 'Enter amounts of 0 or more.' }); return
    }
    setSaving(true); setMsg(null)
    const { error } = await supabase.from('organizations')
      .update({ approval_po_threshold: p, approval_overtime_hours: o }).eq('id', org.id)
    setSaving(false)
    if (error) { setMsg({ type: 'error', text: error.message }); return }
    setMsg({ type: 'success', text: 'Saved' }); onSaved?.()
  }

  const inputCls = 'w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500'
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-6">
      <h3 className="font-display font-semibold text-slate-800 dark:text-slate-100">Approval Thresholds</h3>
      <p className="text-sm text-slate-500 mt-1 mb-4">Above these amounts, the Administrator approves before it goes ahead.</p>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="appr-po" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Purchase order or vendor job over ($)</label>
          <input id="appr-po" type="number" min="0" step="50" value={po} onChange={e => setPo(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="appr-ot" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Overtime per employee per week over (hours)</label>
          <input id="appr-ot" type="number" min="0" step="0.5" value={ot} onChange={e => setOt(e.target.value)} className={inputCls} />
        </div>
      </div>
      <div className="flex items-center gap-3 mt-4">
        <button onClick={save} disabled={saving || !dirty}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors">
          {saving ? 'Saving...' : 'Save Thresholds'}
        </button>
        {msg && <span className={`text-sm ${msg.type === 'error' ? 'text-red-600' : 'text-green-600'}`}>{msg.text}</span>}
      </div>
    </div>
  )
}

// ── Online payment page (organizations.online_payment_url, 20261210_str_guest_stay_feedback.sql) ──
// The community's own payment site. ElderLoop never takes payments: it shows a "Pay online" link
// (guest stays paid to the office: portal Guest Stays and the approval / entry-instructions emails).
function OnlinePaymentUrl({ org, onSaved }) {
  const [url, setUrl] = useState(org.online_payment_url || '')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)
  useEffect(() => { setUrl(org.online_payment_url || '') }, [org.id, org.online_payment_url])
  const dirty = url.trim() !== (org.online_payment_url || '')
  const save = async () => {
    const v = url.trim()
    if (v && !/^https://S+$/i.test(v)) { setMsg({ type: 'error', text: 'Enter the full address, starting with https://' }); return }
    setSaving(true); setMsg(null)
    const { error } = await supabase.from('organizations').update({ online_payment_url: v || null }).eq('id', org.id)
    setSaving(false)
    if (error) { setMsg({ type: 'error', text: error.message }); return }
    setMsg({ type: 'success', text: 'Saved' }); onSaved?.()
  }
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-6">
      <h3 className="font-display font-semibold text-slate-800 dark:text-slate-100">Online Payment Page</h3>
      <p className="text-sm text-slate-500 mt-1 mb-4">Your community's own payment website. ElderLoop shows a "Pay online" button that opens it (for now on guest stays paid to the office). ElderLoop never handles the payment.</p>
      <label htmlFor="pay-url" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Payment page address</label>
      <input id="pay-url" type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://"
        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
      <div className="flex items-center gap-3 mt-4">
        <button onClick={save} disabled={saving || !dirty}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors">
          {saving ? 'Saving...' : 'Save'}
        </button>
        {org.online_payment_url && <a href={org.online_payment_url} target="_blank" rel="noreferrer" className="text-sm text-brand-600 hover:underline">Open it</a>}
        {msg && <span className={`text-sm ${msg.type === 'error' ? 'text-red-600' : 'text-green-600'}`}>{msg.text}</span>}
      </div>
    </div>
  )
}

// ── Idle sign-out (organizations.session_timeout_*) ─────────────
// Robert, 2026-12-03: "make the time out for elderloop selectable for the facility in
// the settings, maybe HIPAA = 30 min, non-HIPAA departments 8 hours". Staff in a ticked
// department get the HIPAA time; staff whose departments are all unticked get the other
// time. Org Admins, the Administrator, portal logins and staff with no department always
// get the HIPAA time (useSessionTimeout idleMinutesFor). Limits match the check constraints.
const PHI_CHOICES   = [5, 10, 15, 20, 30, 45, 60]
const OTHER_CHOICES = [5, 10, 15, 20, 30, 45, 60, 120, 240, 360, 480, 600, 720]
const minLabel = m => m < 60 ? m + " minutes" : (m / 60) + (m === 60 ? " hour" : " hours")
function IdleSignOut({ org, onSaved }) {
  const initDepts = () => Array.isArray(org.session_phi_departments) ? org.session_phi_departments : DEFAULT_PHI_DEPARTMENTS
  const [phi, setPhi] = useState(org.session_timeout_phi_min ?? 30)
  const [other, setOther] = useState(org.session_timeout_other_min ?? 30)
  const [depts, setDepts] = useState(initDepts)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)
  useEffect(() => {
    setPhi(org.session_timeout_phi_min ?? 30); setOther(org.session_timeout_other_min ?? 30); setDepts(initDepts())
  }, [org.id, org.session_timeout_phi_min, org.session_timeout_other_min, JSON.stringify(org.session_phi_departments)]) // eslint-disable-line

  const dirty = phi !== (org.session_timeout_phi_min ?? 30) || other !== (org.session_timeout_other_min ?? 30)
    || JSON.stringify([...depts].sort()) !== JSON.stringify([...initDepts()].sort())
  const toggle = k => setDepts(d => d.includes(k) ? d.filter(x => x !== k) : [...d, k])
  const save = async () => {
    setSaving(true); setMsg(null)
    const { error } = await supabase.from("organizations").update({
      session_timeout_phi_min: phi, session_timeout_other_min: other, session_phi_departments: depts,
    }).eq("id", org.id)
    setSaving(false)
    if (error) { setMsg({ type: "error", text: error.message }); return }
    setMsg({ type: "success", text: "Saved. Takes effect at each person's next sign-in or page reload." }); onSaved?.()
  }

  const selCls = "w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-6">
      <h3 className="font-display font-semibold text-slate-800 dark:text-slate-100">Idle Sign-out</h3>
      <p className="text-sm text-slate-500 mt-1 mb-4">How long ElderLoop waits with no activity before signing someone out.
        HIPAA expects a short time for anyone who works with resident health information.</p>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="idle-phi" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Health-information departments</label>
          <select id="idle-phi" value={phi} onChange={e => setPhi(Number(e.target.value))} className={selCls}>
            {PHI_CHOICES.map(m => <option key={m} value={m}>{minLabel(m)}</option>)}
          </select>
          <p className="text-xs text-slate-400 mt-1">Also Org Admins, the Administrator, portal logins and staff with no department.</p>
        </div>
        <div>
          <label htmlFor="idle-other" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">All other departments</label>
          <select id="idle-other" value={other} onChange={e => setOther(Number(e.target.value))} className={selCls}>
            {OTHER_CHOICES.map(m => <option key={m} value={m}>{minLabel(m)}</option>)}
          </select>
        </div>
      </div>
      <div className="mt-4">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Departments that work with resident health information</p>
        <div className="flex flex-wrap gap-2">
          {getOrgDepartments(org).map(d => {
            const on = depts.includes(d.key)
            return (
              <button key={d.key} type="button" onClick={() => toggle(d.key)} aria-pressed={on}
                className={"px-3 py-1.5 rounded-full text-xs font-medium border transition-colors " + (on
                  ? "bg-brand-600 border-brand-600 text-white"
                  : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50")}>
                {d.label}
              </button>
            )
          })}
        </div>
        <p className="text-xs text-slate-400 mt-2">Someone in several departments gets the HIPAA time if any of them is ticked.</p>
      </div>
      <div className="flex items-center gap-3 mt-4">
        <button onClick={save} disabled={saving || !dirty}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors">
          {saving ? "Saving..." : "Save Idle Sign-out"}
        </button>
        {msg && <span className={"text-sm " + (msg.type === "error" ? "text-red-600" : "text-green-600")}>{msg.text}</span>}
      </div>
    </div>
  )
}

// ── Main Admin Panel ───────────────────────────────────────────
export default function AdminPanel() {
  const { profile, organization, isSuperAdmin, refreshModules, canManagePlatform } = useAuth()
  const [searchParams] = useSearchParams()
  const orgParam = searchParams.get('org')
  // ?tab= deep links (limit-hit prompts, onboarding, Stripe return URLs)
  const tabParam = searchParams.get('tab')
  // An Administrator (NHA) without the Platform Admin switch
  // only handles billing here (plan upgrades, AI Add-on); configuration is the Org Admin's.
  const [tab, setTab]             = useState(canManagePlatform ? (tabParam || 'users') : 'billing')
  useEffect(() => {
    if (!canManagePlatform) setTab('billing')
    else if (tabParam) setTab(tabParam)
  }, [tabParam, canManagePlatform])
  const [orgs, setOrgs]           = useState([])
  const [users, setUsers]         = useState([])
  const [orgModules, setOrgModules] = useState([])
  const [allModules, setAllModules] = useState([])
  const [mfaByUser, setMfaByUser] = useState({}) // profile_id -> { enrolled, required } from org_mfa_status()
  const [loading, setLoading]     = useState(true)
  const [search, setSearch]       = useState('')
  const [selectedOrg, setSelectedOrg] = useState(null)

  // Modals
  const [showCreateUser, setShowCreateUser]   = useState(false)
  const [showEditUser, setShowEditUser]       = useState(false)
  const [editingUser, setEditingUser]         = useState(null)
  const [showOrgSettings, setShowOrgSettings] = useState(false)
  const [editingOrg, setEditingOrg]           = useState(null)
  const [showNewOrg, setShowNewOrg]           = useState(false)
  const [showPccLetter, setShowPccLetter]     = useState(false)

  const superAdmin = isSuperAdmin
  const currentOrgId = selectedOrg?.id || organization?.id

  useEffect(() => { fetchAll() }, [organization])
  useEffect(() => { if (currentOrgId) fetchUsers() }, [currentOrgId])

  async function fetchAll() {
    setLoading(true)
    if (superAdmin) {
      const { data } = await supabase.from('organizations').select('*').eq('is_active', true).order('name')
      setOrgs(data || [])
      setSelectedOrg(prev => {
        if (prev) return data?.find(o => o.id === prev.id) || prev
        // First load — prefer URL param org, then current user's org, then first
        const target = orgParam
          ? data?.find(o => o.id === orgParam)
          : data?.find(o => o.id === organization?.id) || data?.[0]
        return target || data?.[0] || null
      })
    } else if (organization?.id) {
      const { data } = await supabase.from('organizations').select('*').eq('id', organization.id).single()
      setOrgs(data ? [data] : [])
      setSelectedOrg(data || organization)
    }
    setLoading(false)
  }

  async function fetchUsers() {
    const [usersRes, modulesRes, allModsRes, mfaRes] = await Promise.all([
      supabase.from('profiles').select(PROFILE_COLS).eq('organization_id', currentOrgId).neq('role','super_admin').order('last_name'),
      supabase.from('organization_modules').select('*').eq('organization_id', currentOrgId),
      supabase.from('modules').select('key, label').eq('is_active', true).order('label'),
      supabase.rpc('org_mfa_status', { p_org: currentOrgId }),
    ])
    setUsers(await withPrivateFields(usersRes.data))
    setOrgModules(modulesRes.data || [])
    setAllModules(allModsRes.data || [])
    setMfaByUser(Object.fromEntries((mfaRes.data || []).map(r => [r.profile_id, r])))
  }

  // Lost or replaced phone: remove the person's authenticators (reset-user-mfa checks can_reset_mfa)
  const handleResetMfa = async (u) => {
    if (!confirm(`Reset two-factor sign-in for ${u.first_name} ${u.last_name}? Their authenticator app will stop working for ElderLoop${mfaByUser[u.id]?.required ? ', and they will set up a new one at their next sign-in' : ''}.`)) return
    const { data, error } = await supabase.functions.invoke('reset-user-mfa', { body: { target_user_id: u.id } })
    if (error || data?.error) { alert(data?.error || error.message); return }
    fetchUsers()
  }

  // First setup link expired (24 hours): send the welcome email again with a new one
  const handleResendWelcome = async (u) => {
    if (!confirm(`Send ${u.first_name} ${u.last_name} the welcome email again? It has a new password-setup link that works for 24 hours.`)) return
    const { data, error } = await supabase.functions.invoke('resend-welcome', { body: { target_user_id: u.id } })
    if (error || data?.success === false) { alert(data?.error || error.message); return }
    alert(`Welcome email sent to ${data.email}.`)
  }

  const handleDeactivate = async (userId) => {
    if (!confirm('Deactivate this user? They will no longer be able to log in.')) return
    await supabase.from('profiles').update({ is_active: false }).eq('id', userId)
    fetchUsers()
  }

  const filteredUsers = users.filter(u =>
    !search || `${u.first_name} ${u.last_name}`.toLowerCase().includes(search.toLowerCase())
  )

  const userSort = useSortable(filteredUsers, {
    name: u => `${u.last_name} ${u.first_name}`,
    role: u => u.role,
    phone: u => u.phone,
    status: u => u.is_active === false ? 1 : 0,
    mfa: u => mfaByUser[u.id]?.enrolled ? 0 : mfaByUser[u.id]?.required ? 1 : 2,
    joined: u => u.created_at,
  })
  const tabs = [
    { key: 'users',        label: 'Users',              icon: Users },
    { key: 'job_roles',    label: 'Job Roles',          icon: Key },
    { key: 'vendors',      label: 'Vendors',            icon: Truck },
    { key: 'settings',     label: 'Org Settings',       icon: Settings },
    { key: 'lists',        label: 'Lists & Pick Lists', icon: List },
    { key: 'pcc',          label: 'PointClickCare',     icon: Plug },
    { key: 'phi_access',   label: 'Health Data Access', icon: Shield },
    { key: 'billing',      label: 'Billing',            icon: CreditCard },
    { key: 'ai',           label: 'AI Add-on',          icon: Sparkles },
    { key: 'celebrations', label: 'Celebrations',       icon: PartyPopper },
    { key: 'website',      label: 'Website',            icon: Globe },
  ].filter(t => canManagePlatform || t.key === 'billing')

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-800 dark:text-slate-100">Admin Panel</h1>
          <p className="text-slate-500 text-sm mt-0.5">
            {superAdmin ? 'Super Admin — Platform Management' : `${organization?.name} — Organization Admin`}
          </p>
        </div>
        {superAdmin && (
          <div className="flex items-center gap-2 px-3 py-1.5 bg-purple-100 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-900 rounded-xl">
            <Shield size={14} className="text-purple-600" />
            <span className="text-xs font-semibold text-purple-700 dark:text-purple-400">Super Admin</span>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl w-fit max-w-full overflow-x-auto">
        {tabs.map(t => {
          const Icon = t.icon
          return (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg whitespace-nowrap flex-shrink-0 text-sm font-medium transition-all ${tab === t.key ? 'bg-white dark:bg-slate-900 text-brand-700 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}>
              <Icon size={15} />{t.label}
            </button>
          )
        })}
      </div>

      {/* ── USERS TAB ── */}
      {tab === 'users' && (
        <div>
          {/* Org selector for super admin */}
          {superAdmin && orgs.length > 1 && (
            <div className="mb-4">
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Viewing Organization</label>
              <div className="flex gap-2 flex-wrap">
                {orgs.map(o => (
                  <button key={o.id} onClick={() => setSelectedOrg(o)}
                    className={`px-3 py-1.5 rounded-lg border text-sm font-medium transition-all ${selectedOrg?.id === o.id ? 'bg-brand-600 text-white border-brand-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300'}`}>
                    {o.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center gap-3 mb-4">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search users..."
                className="w-full pl-9 pr-4 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
            <button onClick={() => setShowCreateUser(true)}
              className="flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-sm font-medium transition-colors flex-shrink-0">
              <Plus size={15} /> Add User
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800">
                  <SortTh sort={userSort} col="name" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Name</SortTh>
                  <SortTh sort={userSort} col="role" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Role</SortTh>
                  <SortTh sort={userSort} col="phone" className="hidden md:table-cell px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Phone</SortTh>
                  <SortTh sort={userSort} col="status" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</SortTh>
                  <SortTh sort={userSort} col="mfa" className="hidden md:table-cell px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">2FA</SortTh>
                  <SortTh sort={userSort} col="joined" className="hidden md:table-cell px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Joined</SortTh>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {userSort.rows.map(u => (
                  <tr key={u.id} className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-brand-100 flex items-center justify-center text-brand-700 text-xs font-semibold flex-shrink-0">
                          {u.first_name?.[0]?.toUpperCase() || '?'}
                        </div>
                        <div>
                          <div className="font-medium text-slate-800 dark:text-slate-100 text-sm">{u.first_name} {u.last_name}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs px-2 py-1 rounded-full bg-brand-50 text-brand-700 border border-brand-100 font-medium capitalize">
                        {u.role?.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="hidden md:table-cell px-4 py-3 text-xs text-slate-500">{u.phone || '—'}</td>
                    <td className="px-4 py-3">
                      {u.is_active !== false
                        ? <span className="flex items-center gap-1 text-xs text-green-600 font-medium"><CheckCircle2 size={13} /> Active</span>
                        : <span className="flex items-center gap-1 text-xs text-slate-400 font-medium"><Ban size={13} /> Inactive</span>}
                    </td>
                    <td className="hidden md:table-cell px-4 py-3">
                      {mfaByUser[u.id]?.enrolled
                        ? <span className="flex items-center gap-1 text-xs text-green-600 font-medium"><ShieldCheck size={13} /> On</span>
                        : mfaByUser[u.id]?.required
                          ? <span className="flex items-center gap-1 text-xs text-amber-600 font-medium" title="Required for this role; they'll be asked to set it up at their next sign-in"><ShieldAlert size={13} /> Setup due</span>
                          : <span className="text-xs text-slate-300">—</span>}
                    </td>
                    <td className="hidden md:table-cell px-4 py-3 text-xs text-slate-400">
                      {new Date(u.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 justify-end">
                        <button onClick={() => { setEditingUser(u); setShowEditUser(true) }}
                          className="p-1.5 text-slate-400 hover:text-brand-600 rounded-lg hover:bg-brand-50 transition-colors"><Edit2 size={14} /></button>
                        {u.id !== profile?.id && mfaByUser[u.id]?.enrolled && (
                          <button onClick={() => handleResetMfa(u)} title="Reset two-factor (lost phone)"
                            className="p-1.5 text-slate-400 hover:text-amber-600 rounded-lg hover:bg-amber-50 transition-colors"><RotateCcw size={14} /></button>
                        )}
                        {u.id !== profile?.id && u.is_active !== false && !['resident', 'family'].includes(u.role) && (
                          <button onClick={() => handleResendWelcome(u)} title="Resend welcome email (new password-setup link)"
                            className="p-1.5 text-slate-400 hover:text-brand-600 rounded-lg hover:bg-brand-50 transition-colors"><MailPlus size={14} /></button>
                        )}
                        {u.id !== profile?.id && u.is_active !== false && (
                          <button onClick={() => handleDeactivate(u.id)}
                            className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg hover:bg-red-50 transition-colors"><Ban size={14} /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredUsers.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-400 text-sm">No users found</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-2 text-xs text-slate-400 text-right">{filteredUsers.length} user{filteredUsers.length !== 1 ? 's' : ''}</div>
        </div>
      )}

      {/* ── SETTINGS TAB ── */}
      {tab === 'settings' && selectedOrg && (
        <div className="space-y-6">
          {/* Org card */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-6">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100 text-lg">{selectedOrg.name}</h2>
                <p className="text-slate-400 text-sm mt-0.5">{[selectedOrg.city, selectedOrg.state].filter(Boolean).join(', ')}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-xs px-2.5 py-1 rounded-full border font-medium ${getBilling(selectedOrg.billing_status, selectedOrg.plan).color}`}>
                  {getBilling(selectedOrg.billing_status, selectedOrg.plan).label}
                </span>
                <button onClick={() => { setEditingOrg(selectedOrg); setShowOrgSettings(true) }}
                  className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300 hover:text-brand-600 rounded-lg text-sm font-medium transition-colors">
                  <Edit2 size={13} /> Edit
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-sm">
              {selectedOrg.phone && (
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <Phone size={14} className="text-slate-400 flex-shrink-0" />
                  {selectedOrg.phone}
                </div>
              )}
              {(selectedOrg.address || selectedOrg.zip) && (
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <MapPin size={14} className="text-slate-400 flex-shrink-0" />
                  {[selectedOrg.address, selectedOrg.city, [selectedOrg.state, selectedOrg.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
                </div>
              )}
            </div>

            {selectedOrg.billing_note && (
              <div className="mt-4 px-3 py-2 bg-blue-50 dark:bg-blue-950/50 border border-blue-100 dark:border-blue-900 rounded-lg text-xs text-blue-700 dark:text-blue-400">
                {selectedOrg.billing_note}
              </div>
            )}
          </div>

          <ApprovalThresholds org={selectedOrg} onSaved={fetchAll} />
          <OnlinePaymentUrl org={selectedOrg} onSaved={fetchAll} />
          <IdleSignOut org={selectedOrg} onSaved={fetchAll} />

          {/* Modules */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-6">
            <h3 className="font-display font-semibold text-slate-800 dark:text-slate-100 mb-4">Active Modules</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {allModules.map(m => {
                const enabled = orgModules.find(om => om.module_key === m.key)?.is_enabled
                return (
                  <div key={m.key} className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-sm font-medium ${enabled ? 'bg-green-50 dark:bg-green-950/50 text-green-700 dark:text-green-400 border-green-200 dark:border-green-900' : 'bg-slate-50 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700'}`}>
                    {enabled ? <Check size={15} className="text-green-500" /> : <X size={15} className="text-slate-300" />}
                    {m.label}
                  </div>
                )
              })}
            </div>
            <p className="text-xs text-slate-400 mt-3">Click Edit above to toggle modules on or off.</p>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Total Users',    value: users.length },
              { label: 'Active Users',   value: users.filter(u => u.is_active !== false).length },
              { label: 'Modules Active', value: orgModules.filter(m => m.is_enabled).length },
            ].map(s => (
              <div key={s.label} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-5 text-center">
                <div className="font-display text-3xl font-bold text-brand-600">{s.value}</div>
                <div className="text-slate-500 text-xs mt-1">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── JOB ROLES TAB ── */}
      {tab === 'job_roles' && (
        <JobRoles
          orgId={currentOrgId}
          orgModules={orgModules.map(m => m.module_key || m).filter(Boolean)} />
      )}
      {/* ── VENDORS TAB ── */}
      {/* Same supply_vendors table Central Supply uses — surfaced here too so
          orgs without the Central Supply module (e.g. Dietary-only orgs using
          the Order Guide) can still manage vendors. */}
      {tab === 'vendors' && <SupplyVendors />}
      {/* ── BILLING TAB ── */}
      {tab === 'billing' && <BillingTab />}

      {tab === 'ai' && <AiSettingsTab orgId={currentOrgId} />}
      {tab === 'celebrations' && <CelebrationsTab orgId={currentOrgId} />}
      {tab === 'website' && canManagePlatform && <WebsiteSettings key={currentOrgId} orgId={currentOrgId} canEdit hiringOn={!!orgModules.find(m => m.module_key === 'hiring')?.is_enabled} />}
      {tab === 'phi_access' && <HealthDataAccessTab orgId={currentOrgId} orgName={selectedOrg?.name || organization?.name} />}

      {/* ── LISTS TAB ── */}
      {tab === 'lists' && (
        <AdminLists orgId={currentOrgId} />
      )}

      {/* ── POINTCLICKCARE TAB ── */}
      {tab === 'pcc' && selectedOrg && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-6">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100 text-lg">PointClickCare Integration</h2>
                <p className="text-slate-400 text-sm mt-0.5">Sync residents directly from PointClickCare, or request the connection be enabled.</p>
              </div>
              {selectedOrg.pcc_facility_id ? (
                <span className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-green-50 dark:bg-green-950/50 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-900 font-medium flex-shrink-0">
                  <Check size={12} /> Connected
                </span>
              ) : (
                <span className="text-xs px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 font-medium flex-shrink-0">
                  Not connected
                </span>
              )}
            </div>

            {selectedOrg.pcc_facility_id ? (
              <p className="text-sm text-slate-600 dark:text-slate-300 mb-4">
                Facility ID: <span className="font-mono text-slate-800 dark:text-slate-100">{selectedOrg.pcc_facility_id}</span>
                <span className="block text-xs text-slate-400 mt-1">To sync residents: Lists &amp; Pick Lists → Residents → Import from CSV/Excel → Sync Now.</span>
              </p>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
                Not yet connected. Once PointClickCare confirms the connection, set the Facility ID in the Org Settings tab. In the meantime, send them the authorization letter below to request it be enabled.
              </p>
            )}

            <button onClick={() => setShowPccLetter(true)}
              className="flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-xl transition-colors">
              <FileText size={15} /> Download Authorization Letter
            </button>
          </div>
          <PccOutboundQueue />
        </div>
      )}

      {/* Modals */}
      {showCreateUser && (
        <CreateUserModal
          orgId={currentOrgId}
          orgName={selectedOrg?.name || organization?.name}
          departments={getOrgDepartments(selectedOrg || organization)}
          orgModules={orgModules.map(m => m.module_key || m).filter(Boolean)}
          onClose={() => setShowCreateUser(false)}
          onSave={() => { setShowCreateUser(false); fetchUsers() }} />
      )}
      {showEditUser && editingUser && (
        <EditUserModal
          user={editingUser}
          orgId={currentOrgId}
          departments={getOrgDepartments(selectedOrg || organization)}
          orgModules={orgModules.map(m => m.module_key || m).filter(Boolean)}
          onClose={() => { setShowEditUser(false); setEditingUser(null); fetchUsers() }}
          onSave={() => { setShowEditUser(false); setEditingUser(null); fetchUsers() }} />
      )}
      {showOrgSettings && editingOrg && (
        <OrgSettingsModal
          org={editingOrg}
          modules={orgModules}
          allModules={allModules}
          onClose={() => { setShowOrgSettings(false); setEditingOrg(null) }}
          onSave={async () => { setShowOrgSettings(false); setEditingOrg(null); await fetchAll() }} />
      )}
      {showNewOrg && (
        <NewOrgModal
          allModules={allModules}
          onClose={() => setShowNewOrg(false)}
          onSave={() => { setShowNewOrg(false); fetchAll() }} />
      )}
      {showPccLetter && currentOrgId && (
        <PccAuthorizationLetter orgId={currentOrgId} onClose={() => setShowPccLetter(false)} />
      )}
    </div>
  )
}
