import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { RESIDENT_COLS, withResidentDates } from '../../lib/residentPrivate'
import { useAuth } from '../../context/AuthContext'
import { portalHidesClinical } from '../../lib/pointClickCare'
import UserProfileModal from '../../components/UserProfileModal'
import FeedbackModal from '../../components/FeedbackModal'
import MealOrderModal, { MEAL_TYPES, MEAL_STATUS } from '../../components/MealOrderModal'
import RSVPButton from '../../components/RSVPButton'
import PortalMenu from '../../components/dining/PortalMenu'
import PortalHousekeeping from '../../components/housekeeping/PortalHousekeeping'
import PortalGuestStays, { useGuestStaysAvailable } from '../../components/property/PortalGuestStays'
import PortalSurveys, { usePortalSurveys } from '../../components/surveys/PortalSurveys'
import { residentPlace } from '../../lib/residentPlace'
import { activitiesInRange, activityOccurrences } from '../../lib/activityDates'
import {
  Heart, Bell, MessageSquare, CalendarDays, ChevronRight,
  Plus, X, Send, Star, Activity, ArrowLeft, LogOut, LifeBuoy,
  Wrench, Camera, Phone, User, Home, ChevronDown,
  CheckCircle2, Clock, AlertCircle, Image, Users,
  Cake, MapPin, HeartHandshake, Shield, ClipboardList,
  Church, Play, Radio, UtensilsCrossed, SprayCan, BedDouble,
} from 'lucide-react'
import { RichBody } from '../../components/RichText'
import PastServicesList from '../../components/chapel/PastServicesList'
import { useTextSize, TextSizePicker, SectionHeader, usePortalNav, greeting, portalCardCls, portalHeadBtnCls, PortalTiles } from '../../components/portal/SeniorPortal'

// ── Helpers ───────────────────────────────────────────────────
const relativeTime = (iso) => {
  const diff = (Date.now() - new Date(iso)) / 1000
  if (diff < 60)      return 'just now'
  if (diff < 3600)    return `${Math.floor(diff/60)}m ago`
  if (diff < 86400)   return `${Math.floor(diff/3600)}h ago`
  if (diff < 604800)  return `${Math.floor(diff/86400)}d ago`
  return new Date(iso).toLocaleDateString('en-US',{month:'short',day:'numeric'})
}

const fmt12 = (t) => {
  if (!t) return ''
  const [h, m] = t.split(':')
  const hr = parseInt(h)
  return `${hr > 12 ? hr-12 : hr || 12}:${m} ${hr >= 12 ? 'PM' : 'AM'}`
}

const extractYouTubeId = (url) => {
  if (!url) return null
  const match = url.match(/(?:youtube\.com\/(?:watch\?v=|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/)
  return match ? match[1] : url.length === 11 ? url : null
}

const CARE_LEVEL_LABELS = {
  independent:    'Independent Living',
  assisted:       'Assisted Living',
  memory_care:    'Memory Care',
  skilled_nursing:'Skilled Nursing',
  rehab:          'Rehabilitation',
}

const CARE_LEVEL_COLORS = {
  independent:    'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400',
  assisted:       'bg-brand-100 dark:bg-brand-950/50 text-brand-700 dark:text-brand-400',
  memory_care:    'bg-purple-100 dark:bg-purple-950/50 text-purple-700 dark:text-purple-400',
  skilled_nursing:'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400',
  rehab:          'bg-blue-100 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400',
}

const WO_STATUS_CONFIG = {
  open:        { label: 'Open',        color: 'text-amber-600',  bg: 'bg-amber-50 dark:bg-amber-950/50',  icon: Clock },
  in_progress: { label: 'In Progress', color: 'text-blue-600',   bg: 'bg-blue-50 dark:bg-blue-950/50',   icon: Activity },
  on_hold:     { label: 'On Hold',     color: 'text-slate-500',  bg: 'bg-slate-50 dark:bg-slate-800',  icon: AlertCircle },
  closed:      { label: 'Completed',   color: 'text-green-600',  bg: 'bg-green-50 dark:bg-green-950/50',  icon: CheckCircle2 },
  cancelled:   { label: 'Cancelled',   color: 'text-slate-400',  bg: 'bg-slate-50 dark:bg-slate-800',  icon: AlertCircle },
}

// il_cleaning_requests uses its own status vocabulary — map it onto the same
// badges used for work_orders so the merged "Your Requests" list is consistent.
const IL_STATUS_TO_WO = {
  pending: 'open', booked: 'in_progress', in_progress: 'in_progress',
  completed: 'closed', cancelled: 'cancelled',
}

const WO_CATEGORIES = [
  { key: 'plumbing',      label: 'Plumbing',       emoji: '🔧' },
  { key: 'electrical',    label: 'Electrical',     emoji: '⚡' },
  { key: 'hvac',          label: 'HVAC / Heating', emoji: '🌡️' },
  { key: 'appliance',     label: 'Appliance',      emoji: '🏠' },
  { key: 'pest',          label: 'Pest Control',   emoji: '🐛' },
  { key: 'general',       label: 'General',        emoji: '🔨' },
  { key: 'housekeeping',  label: 'Housekeeping',   emoji: '🧹' },
  { key: 'other',         label: 'Other',          emoji: '📋' },
]

const UPDATE_ICONS = {
  health:      { icon: Heart,          bg: 'bg-red-50 dark:bg-red-950/50',    color: 'text-red-500' },
  activity:    { icon: CalendarDays,   bg: 'bg-purple-50 dark:bg-purple-950/50', color: 'text-purple-500' },
  dining:      { icon: Activity,       bg: 'bg-orange-50 dark:bg-orange-950/50', color: 'text-orange-500' },
  general:     { icon: Bell,           bg: 'bg-brand-50 dark:bg-brand-950/50',  color: 'text-brand-500' },
  milestone:   { icon: Star,           bg: 'bg-amber-50 dark:bg-amber-950/50',  color: 'text-amber-500' },
  photo:       { icon: Camera,         bg: 'bg-pink-50 dark:bg-pink-950/50',   color: 'text-pink-500' },
}

// Departments are fetched dynamically from org settings (organization.departments,
// managed in Admin Panel > Lists & Pick Lists > Departments), falling back to
// DEPARTMENTS_DEFAULT below if not configured.
const DEPARTMENTS_DEFAULT = [
  { key: 'nursing',        label: 'Nursing' },
  { key: 'maintenance',    label: 'Maintenance' },
  { key: 'dietary',        label: 'Dietary' },
  { key: 'housekeeping',   label: 'Housekeeping' },
  { key: 'transportation', label: 'Transportation' },
  { key: 'administration', label: 'Administration' },
  { key: 'activities',     label: 'Activities' },
  { key: 'security',       label: 'Security' },
  { key: 'other',          label: 'Other' },
]

// ── Maintenance Request Modal ─────────────────────────────────
function MaintenanceModal({ resident, orgId, profile, onClose, onSubmitted }) {
  const [form, setForm] = useState({
    title: '', description: '', category: 'general', priority: 'normal',
    unit: resident?.unit || '', building: resident?.building || '',
    permission_to_enter: false,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSubmit = async () => {
    if (!form.title.trim()) { setError('Please tell us what needs fixing'); return }
    setSaving(true)
    // Housekeeping requests go into the same il_cleaning_requests bucket the
    // Housekeeping team already manages, rather than the general Work Orders queue.
    const { error: err } = form.category === 'housekeeping'
      ? await supabase.from('il_cleaning_requests').insert({
          organization_id: orgId,
          resident_id:     resident.id,
          resident_name:   `${resident.first_name} ${resident.last_name}`,
          unit:            form.unit || resident.unit || null,
          request_notes:   form.description.trim() ? `${form.title.trim()} — ${form.description.trim()}` : form.title.trim(),
          status:          'pending',
          source:          'family',
          requested_by:    profile.id,
          requested_by_name: `${profile.first_name} ${profile.last_name} (Family)`,
        })
      : await supabase.from('work_orders').insert({
          organization_id: orgId,
          title:           form.title.trim(),
          description:     form.description.trim() || null,
          category:        form.category,
          priority:        form.priority,
          status:          'open',
          resident_id:     resident.id,
          unit:            form.unit || null,
          building:        form.building || null,
          location_detail: `Resident room: ${resident.room || resident.unit || 'See resident record'}`,
          submitted_by:    profile.id,
          submitted_by_name: `${profile.first_name} ${profile.last_name} (Family)`,
          source:          'family',
          permission_to_enter: !!form.permission_to_enter,
        })
    if (err) { setError(err.message); setSaving(false); return }
    onSubmitted()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-lg max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Request a Repair</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              For {resident.first_name} {resident.last_name} · {residentPlace(resident, { withUnit: true }) || 'N/A'}
            </p>
          </div>
          <button onClick={onClose} aria-label="Close"
            className="flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-slate-600 dark:text-slate-300 border-2 border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex-shrink-0">
            <X size={18} /> Close
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          <div className="flex items-start gap-3 p-3.5 bg-red-50 dark:bg-red-950/30 border-2 border-red-200 dark:border-red-900 rounded-xl">
            <AlertCircle size={22} className="text-red-600 mt-0.5 flex-shrink-0" />
            <p className="text-sm font-semibold text-red-800 dark:text-red-300">Emergency? Don't use this form. Call the front desk right away.</p>
          </div>

          {error && <div className="px-3 py-2.5 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl text-red-700 dark:text-red-400 text-sm font-medium">{error}</div>}

          <div>
            <label className="block text-base font-semibold text-slate-700 dark:text-slate-200 mb-2">What needs fixing? <span className="text-red-500">*</span></label>
            <input value={form.title} onChange={e => set('title', e.target.value)}
              placeholder="For example: dripping faucet, heat not working"
              className="w-full px-4 py-3 border-2 border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent" />
          </div>

          <div>
            <label className="block text-base font-semibold text-slate-700 dark:text-slate-200 mb-2">What kind of problem?</label>
            <div className="grid grid-cols-2 min-[440px]:grid-cols-4 gap-2">
              {WO_CATEGORIES.map(cat => (
                <button key={cat.key} type="button" onClick={() => set('category', cat.key)}
                  className={`flex flex-col items-center justify-center gap-1.5 min-h-[76px] p-2 rounded-xl border-2 transition-all ${form.category === cat.key ? 'border-brand-600 bg-brand-50 dark:bg-brand-950/50 ring-2 ring-brand-200 dark:ring-brand-900' : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'}`}>
                  <span className="text-2xl leading-none">{cat.emoji}</span>
                  <span className={`text-sm leading-tight text-center ${form.category === cat.key ? 'font-bold text-brand-800 dark:text-brand-300' : 'font-medium text-slate-700 dark:text-slate-300'}`}>{cat.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-base font-semibold text-slate-700 dark:text-slate-200 mb-2">How soon does it need fixing?</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'low', label: 'No rush', cls: 'border-slate-500 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200' },
                { key: 'normal', label: 'Soon', cls: 'border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300' },
                { key: 'high', label: 'Right away', cls: 'border-red-500 bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300' },
              ].map(p => (
                <button key={p.key} type="button" onClick={() => set('priority', p.key)}
                  className={`py-3 px-1 rounded-xl border-2 text-base font-semibold transition-all ${form.priority === p.key ? p.cls : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'}`}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-base font-semibold text-slate-700 dark:text-slate-200 mb-2">Anything else we should know? <span className="text-slate-500 font-normal">(optional)</span></label>
            <textarea value={form.description} onChange={e => set('description', e.target.value)}
              placeholder="Where it is, when it started..." rows={3}
              className="w-full px-4 py-3 border-2 border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none" />
          </div>

          {form.category !== 'housekeeping' && (
            <label className="flex items-start gap-3 p-4 bg-slate-50 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer">
              <input type="checkbox" checked={form.permission_to_enter} onChange={e => set('permission_to_enter', e.target.checked)}
                className="mt-0.5 rounded text-brand-600 flex-shrink-0" />
              <span>
                <span className="block text-base font-semibold text-slate-800 dark:text-slate-200">It's OK to go in if no one is home</span>
                <span className="block text-sm text-slate-500 dark:text-slate-400">Maintenance may enter to do the repair.</span>
              </span>
            </label>
          )}

          <p className="text-sm text-slate-500 dark:text-slate-400">You'll get an email when the repair is finished.</p>
        </div>

        <div className="px-5 py-4 border-t border-slate-100 dark:border-slate-800 flex gap-3 flex-shrink-0">
          <button onClick={onClose} className="flex-1 py-3.5 border-2 border-slate-300 dark:border-slate-600 rounded-xl text-base text-slate-700 dark:text-slate-300 font-semibold">Cancel</button>
          <button onClick={handleSubmit} disabled={saving}
            className="flex-[2] py-3.5 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-base font-bold rounded-xl transition-colors flex items-center justify-center gap-2">
            {saving ? 'Sending...' : <><Send size={18} /> Send Request</>}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── New Message Modal ─────────────────────────────────────────
function NewMessageModal({ resident, orgId, profile, onClose, onSent }) {
  const { organization } = useAuth()
  const [form, setForm] = useState({ department: 'administration', subject: '', body: '' })
  const [sending, setSending] = useState(false)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const depts = organization?.departments?.length ? organization.departments : DEPARTMENTS_DEFAULT

  const handleSend = async () => {
    if (!form.body.trim()) return
    setSending(true)
    const threadId = crypto.randomUUID()
    await supabase.from('messages').insert({
      thread_id:       threadId,
      organization_id: orgId,
      resident_id:     resident.id,
      sender_id:       profile.id,
      sender_type:     'family',
      to_department:   form.department,
      subject:         form.subject || `Message about ${resident.first_name}`,
      body:            form.body.trim(),
      is_read_by_staff:   false,
      is_read_by_family:  true,
      is_active:          true,
    })
    setSending(false)
    onSent()
  }

  const fieldCls = 'w-full px-4 py-3 border-2 border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-brand-500'
  const labelCls = 'block text-base font-semibold text-slate-700 dark:text-slate-200 mb-2'

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-lg max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">New Message</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">About {resident.first_name} {resident.last_name}</p>
          </div>
          <button onClick={onClose} aria-label="Close"
            className="flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-slate-600 dark:text-slate-300 border-2 border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex-shrink-0">
            <X size={18} /> Close
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          <div>
            <label className={labelCls}>Who should get it?</label>
            <select value={form.department} onChange={e => set('department', e.target.value)} className={fieldCls}>
              {depts.map(d => <option key={d.key} value={d.key}>{d.label}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Subject <span className="text-slate-500 font-normal">(optional)</span></label>
            <input value={form.subject} onChange={e => set('subject', e.target.value)}
              placeholder={`Message about ${resident.first_name}`} className={fieldCls} />
          </div>
          <div>
            <label className={labelCls}>Your message <span className="text-red-500">*</span></label>
            <textarea value={form.body} onChange={e => set('body', e.target.value)}
              placeholder="Type your message here" rows={5} className={`${fieldCls} resize-none`} />
          </div>
        </div>
        <div className="px-5 py-4 border-t border-slate-100 dark:border-slate-800 flex gap-3 flex-shrink-0">
          <button onClick={onClose} className="flex-1 py-3.5 border-2 border-slate-300 dark:border-slate-600 rounded-xl text-base text-slate-700 dark:text-slate-300 font-semibold">Cancel</button>
          <button onClick={handleSend} disabled={sending || !form.body.trim()}
            className="flex-[2] py-3.5 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-base font-bold rounded-xl transition-colors flex items-center justify-center gap-2">
            <Send size={18} /> {sending ? 'Sending...' : 'Send Message'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Thread View ───────────────────────────────────────────────
function ThreadView({ thread, profile, onReply, onBack }) {
  const { organization: threadOrg } = useAuth()
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const bottomRef = useRef(null)
  const first = thread[0]
  const _depts = threadOrg?.departments?.length ? threadOrg.departments : DEPARTMENTS_DEFAULT
  const dept  = _depts.find(d => d.key === first?.to_department)

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [thread.length])

  const handleSend = async () => {
    if (!reply.trim()) return
    setSending(true)
    await onReply(first.thread_id || first.id, reply.trim())
    setReply('')
    setSending(false)
  }

  return (
    <div className="flex flex-col h-full">
      {/* Thread header */}
      <div className="p-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex-shrink-0">
        <button onClick={onBack}
          className="flex items-center gap-2 px-3 py-2 mb-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 text-base font-semibold text-slate-700 dark:text-slate-200 hover:border-brand-500">
          <ArrowLeft size={20} /> All messages
        </button>
        <div className="text-lg font-bold text-slate-800 dark:text-slate-100 break-words">{first?.subject || 'Message'}</div>
        <div className="text-base text-slate-500 dark:text-slate-400">To {dept?.label || 'Staff'} · {thread.length} message{thread.length !== 1 ? 's' : ''}</div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {thread.map(msg => {
          const isFamily = msg.sender_type === 'family'
          return (
            <div key={msg.id} className={`flex ${isFamily ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                isFamily
                  ? 'bg-brand-600 text-white rounded-br-md'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-md'
              }`}>
                <div className={`text-sm font-bold mb-1 ${isFamily ? 'text-brand-100' : 'text-brand-700 dark:text-brand-400'}`}>{isFamily ? 'You' : (dept?.label || 'Staff')}</div>
                <p className="text-base leading-relaxed whitespace-pre-wrap break-words">{msg.body}</p>
                {msg.image_url && (
                  <img src={msg.image_url} alt="" className="mt-2 rounded-xl w-full object-cover max-h-48" />
                )}
                <div className={`text-sm mt-1 ${isFamily ? 'text-brand-100' : 'text-slate-500 dark:text-slate-400'}`}>
                  {relativeTime(msg.created_at)}
                </div>
              </div>
            </div>
          )
        })}
        <div ref={bottomRef} />
      </div>

      {/* Reply box */}
      <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex-shrink-0 space-y-2">
        <textarea
          value={reply}
          onChange={e => setReply(e.target.value)}
          placeholder="Type your reply here"
          rows={3}
          className="w-full px-4 py-3 border-2 border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none"
        />
        <button onClick={handleSend} disabled={sending || !reply.trim()}
          className="w-full flex items-center justify-center gap-2 py-3.5 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-base font-bold rounded-xl transition-colors">
          <Send size={18} /> {sending ? 'Sending...' : 'Send Reply'}
        </button>
      </div>
    </div>
  )
}

// ── Profile Tab ───────────────────────────────────────────────
function ProfileTab({ resident, emergencyContacts, medicalContacts, link }) {
  const careLabel = CARE_LEVEL_LABELS[resident.care_level] || resident.care_level || 'N/A'
  const careColor = CARE_LEVEL_COLORS[resident.care_level] || 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'

  return (
    <div className="space-y-4">
      {/* Resident hero card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="h-16 bg-gradient-to-r from-brand-500 to-brand-700" />
        <div className="px-5 pb-5 -mt-8">
          <div className="flex items-end gap-4 mb-4">
            {resident.photo_url ? (
              <img src={resident.photo_url} alt=""
                className="w-16 h-16 rounded-2xl object-cover border-2 border-white dark:border-slate-900 shadow-md flex-shrink-0" />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-brand-100 dark:bg-brand-950/50 border-2 border-white dark:border-slate-900 shadow-md flex items-center justify-center text-brand-700 dark:text-brand-400 text-2xl font-bold flex-shrink-0"
                style={{ fontFamily: '"Playfair Display", serif' }}>
                {resident.first_name?.[0]}
              </div>
            )}
            <div className="pb-1">
              <h3 className="font-semibold text-slate-800 dark:text-slate-100 text-base leading-tight">
                {resident.first_name} {resident.middle_name ? resident.middle_name + ' ' : ''}{resident.last_name}
              </h3>
              <span className={`inline-block text-xs font-medium px-2 py-0.5 rounded-full mt-1 ${careColor}`}>
                {careLabel}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {resident.room && (
              <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                <Home size={13} className="text-slate-400 flex-shrink-0" />
                <span>{residentPlace(resident)}{resident.building ? ` · ${resident.building}` : ''}</span>
              </div>
            )}
            {resident.date_of_birth && (
              <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                <Cake size={13} className="text-slate-400 flex-shrink-0" />
                <span>{new Date(resident.date_of_birth + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</span>
              </div>
            )}
            {resident.admission_date && (
              <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                <CalendarDays size={13} className="text-slate-400 flex-shrink-0" />
                <span>Admitted {new Date(resident.admission_date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</span>
              </div>
            )}
            {link && (
              <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                <HeartHandshake size={13} className="text-slate-400 flex-shrink-0" />
                <span className="capitalize">{link.relationship || 'Family'}{link.is_primary ? ' · Primary' : ''}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Emergency Contacts */}
      {emergencyContacts.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm">
          <div className="px-5 py-3 border-b border-slate-50 dark:border-slate-800">
            <h4 className="font-semibold text-slate-700 dark:text-slate-300 text-sm flex items-center gap-2">
              <Shield size={14} className="text-red-500" /> Emergency Contacts
            </h4>
          </div>
          <div className="divide-y divide-slate-50 dark:divide-slate-800">
            {emergencyContacts.map(ec => (
              <div key={ec.id} className="px-5 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 dark:text-slate-100 text-sm">
                      {ec.name}
                      {ec.is_primary && (
                        <span className="ml-2 text-xs bg-brand-100 dark:bg-brand-950/50 text-brand-600 dark:text-brand-400 px-1.5 py-0.5 rounded font-medium">Primary</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5 capitalize">{ec.relationship}</div>
                  </div>
                  {ec.phone && (
                    <a href={`tel:${ec.phone}`}
                      className="flex items-center gap-1 text-brand-600 dark:text-brand-400 text-xs font-medium px-2 py-1 bg-brand-50 dark:bg-brand-950/50 rounded-lg whitespace-nowrap flex-shrink-0">
                      <Phone size={11} /> {ec.phone}
                    </a>
                  )}
                </div>
                {ec.email && <div className="text-xs text-slate-400 mt-1 break-all">{ec.email}</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Medical Contacts */}
      {medicalContacts.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm">
          <div className="px-5 py-3 border-b border-slate-50 dark:border-slate-800">
            <h4 className="font-semibold text-slate-700 dark:text-slate-300 text-sm flex items-center gap-2">
              <ClipboardList size={14} className="text-blue-500" /> Medical Contacts
            </h4>
          </div>
          <div className="divide-y divide-slate-50 dark:divide-slate-800">
            {medicalContacts.map(mc => (
              <div key={mc.id} className="px-5 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 dark:text-slate-100 text-sm">{mc.name}</div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {mc.contact_type && <span className="capitalize">{mc.contact_type.replace('_', ' ')}</span>}
                      {mc.practice && <span> · {mc.practice}</span>}
                    </div>
                  </div>
                  {mc.phone && (
                    <a href={`tel:${mc.phone}`}
                      className="flex items-center gap-1 text-brand-600 dark:text-brand-400 text-xs font-medium px-2 py-1 bg-brand-50 dark:bg-brand-950/50 rounded-lg whitespace-nowrap flex-shrink-0">
                      <Phone size={11} /> {mc.phone}
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {emergencyContacts.length === 0 && medicalContacts.length === 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center text-slate-400 text-sm">
          <Users size={24} className="mx-auto mb-2 opacity-30" />
          Contact information will appear here once added by staff.
        </div>
      )}
    </div>
  )
}

// ── Photos Tab ────────────────────────────────────────────────
function PhotosTab({ photos }) {
  const [lightbox, setLightbox] = useState(null)

  if (photos.length === 0) {
    return (
      <div className="text-center py-16 text-slate-400">
        <Camera size={36} className="mx-auto mb-3 opacity-30" />
        <p className="font-medium text-slate-500 dark:text-slate-400">No photos yet</p>
        <p className="text-sm mt-1">Photos shared by staff will appear here.</p>
      </div>
    )
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        {photos.map(p => (
          <button key={p.id} onClick={() => setLightbox(p)}
            className="aspect-square rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 relative group">
            <img src={p.photo_url} alt={p.title || ''} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
            {p.category === 'milestone' && (
              <div className="absolute top-2 left-2 bg-amber-400 rounded-lg px-1.5 py-0.5">
                <Star size={10} className="text-white fill-white" />
              </div>
            )}
          </button>
        ))}
      </div>

      {lightbox && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}>
          <div className="max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <img src={lightbox.photo_url} alt="" className="w-full rounded-2xl object-contain max-h-[60vh]" />
            {(lightbox.title || lightbox.body) && (
              <div className="mt-3 text-white">
                {lightbox.title && <div className="font-semibold">{lightbox.title}</div>}
                {lightbox.body  && <p className="text-sm text-white/70 mt-1">{lightbox.body}</p>}
                <div className="text-xs text-white/50 mt-2">{relativeTime(lightbox.created_at)}</div>
              </div>
            )}
            <button onClick={() => setLightbox(null)}
              className="mt-4 w-full py-2 bg-white/20 hover:bg-white/30 text-white rounded-xl text-sm font-medium transition-colors">
              Close
            </button>
          </div>
        </div>
      )}
    </>
  )
}

// ── Maintenance Tab ───────────────────────────────────────────
function MaintenanceTab({ myWorkOrders, onNewRequest }) {
  const openCount = myWorkOrders.filter(w => !['closed', 'cancelled'].includes(w.status)).length

  return (
    <div className="space-y-4">
      {/* Submit button */}
      <button onClick={onNewRequest}
        className="w-full flex items-center justify-center gap-2 py-4 bg-brand-600 hover:bg-brand-700 text-white text-lg font-bold rounded-2xl transition-colors shadow-sm">
        <Plus size={24} /> Request a Repair
      </button>

      {/* Status summary */}
      {myWorkOrders.length > 0 && (
        <div className="flex gap-2">
          <div className="flex-1 bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900 rounded-xl p-3 text-center">
            <div className="text-2xl font-bold text-amber-700 dark:text-amber-400">{openCount}</div>
            <div className="text-xs text-amber-600 dark:text-amber-400 font-medium">Open</div>
          </div>
          <div className="flex-1 bg-green-50 dark:bg-green-950/30 border border-green-100 dark:border-green-900 rounded-xl p-3 text-center">
            <div className="text-2xl font-bold text-green-700 dark:text-green-400">{myWorkOrders.length - openCount}</div>
            <div className="text-xs text-green-600 dark:text-green-400 font-medium">Completed</div>
          </div>
        </div>
      )}

      {/* Work order list */}
      {myWorkOrders.length === 0 ? (
        <div className="text-center py-12 text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
          <Wrench size={32} className="mx-auto mb-3 opacity-30" />
          <p className="font-medium text-slate-500 dark:text-slate-400">No requests yet</p>
          <p className="text-sm mt-1">Submit a request above and we'll take care of it.</p>
        </div>
      ) : (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide px-1">Your Requests</h4>
          {myWorkOrders.map(wo => {
            const cfg = WO_STATUS_CONFIG[wo.status] || WO_STATUS_CONFIG.open
            const Icon = cfg.icon
            const cat  = WO_CATEGORIES.find(c => c.key === wo.category)
            return (
              <div key={wo.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4">
                <div className="flex items-start gap-3">
                  <div className={`w-9 h-9 ${cfg.bg} rounded-xl flex items-center justify-center flex-shrink-0`}>
                    <Icon size={16} className={cfg.color} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-lg font-semibold text-slate-800 dark:text-slate-100 break-words">{wo.title}</p>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${cfg.bg} ${cfg.color}`}>
                        {cfg.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-x-2 gap-y-0.5 flex-wrap mt-1 text-xs text-slate-400">
                      {cat && <span>{cat.emoji} {cat.label}</span>}
                      <span>·</span>
                      <span>#{wo.wo_number || wo.id.slice(0,6)}</span>
                      <span>·</span>
                      <span>{relativeTime(wo.created_at)}</span>
                    </div>
                    {wo.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">{wo.description}</p>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div className="p-4 bg-slate-50 dark:bg-slate-800 rounded-2xl text-xs text-slate-500 dark:text-slate-400 text-center">
        For urgent emergencies, please call the front desk directly.
      </div>
    </div>
  )
}

// ── Dining Tab (order meal delivery for the selected resident) ─
function DiningTab({ resident, dietProfile, mealOrders, onNewOrder, canOrder, orgId }) {
  const { organization } = useAuth()
  return (
    <div className="space-y-4">
      {canOrder && (
        <button onClick={onNewOrder}
          className="w-full flex items-center justify-center gap-2 py-4 bg-brand-600 hover:bg-brand-700 text-white text-lg font-bold rounded-2xl transition-colors shadow-sm">
          <UtensilsCrossed size={24} /> Order Meal Delivery for {resident?.first_name}
        </button>
      )}

      <PortalMenu orgId={orgId} residentId={resident?.id} careLevel={resident?.care_level} bigTitle />

      {!portalHidesClinical(organization) && dietProfile && (dietProfile.diet_type || dietProfile.allergens?.length > 0) && (
        <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl text-xs text-slate-600 dark:text-slate-300 space-y-1">
          {dietProfile.diet_type && (
            <div><span className="font-semibold">Diet type:</span> <span className="capitalize">{dietProfile.diet_type.replace('_', ' ')}</span></div>
          )}
          {dietProfile.consistency && (
            <div><span className="font-semibold">Texture:</span> <span className="capitalize">{dietProfile.consistency.replace(/_/g, ' ')}</span></div>
          )}
          {dietProfile.allergens?.length > 0 && (
            <div><span className="font-semibold">Allergies:</span> {dietProfile.allergens.join(', ')}</div>
          )}
        </div>
      )}

      {mealOrders.length > 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm">
          <div className="px-5 py-3 border-b border-slate-50 dark:border-slate-800">
            <h4 className="font-semibold text-slate-700 dark:text-slate-300 text-sm">Recent Orders</h4>
          </div>
          <div className="divide-y divide-slate-50 dark:divide-slate-800">
            {mealOrders.slice(0, 5).map(o => {
              const st = MEAL_STATUS[o.status] || MEAL_STATUS.pending
              const mt = MEAL_TYPES.find(m => m.key === o.meal_type)
              return (
                <div key={o.id} className="px-5 py-3 flex items-center gap-3">
                  <div className={`w-8 h-8 ${st.bg} rounded-xl flex items-center justify-center flex-shrink-0`}>
                    {mt && <mt.icon size={14} className={st.color} />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">{o.items}</div>
                    <div className="text-xs text-slate-400">{mt?.label} · {relativeTime(o.created_at)}</div>
                  </div>
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${st.bg} ${st.color} flex-shrink-0`}>{st.label}</span>
                </div>
              )
            })}
          </div>
        </div>
      ) : canOrder && (
        <div className="text-center py-12 text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
          <UtensilsCrossed size={32} className="mx-auto mb-3 opacity-30" />
          <p className="font-medium text-slate-500 dark:text-slate-400">No orders yet</p>
          <p className="text-sm mt-1">Order a meal delivery above and the kitchen will be notified.</p>
        </div>
      )}
    </div>
  )
}

// ── Main Family Portal ─────────────────────────────────────────
export default function FamilyPortal() {
  const { profile, organization, orgModules, signOut } = useAuth()
  const navigate = useNavigate()

  const [residents, setResidents]           = useState([])
  const [selectedResident, setSelectedResident] = useState(null)
  const [updates, setUpdates]               = useState([])
  const [announcements, setAnnouncements]   = useState([])
  const [activities, setActivities]         = useState([])
  const [rsvps, setRsvps]                   = useState(new Set())
  const [threads, setThreads]               = useState([])
  const [activeThread, setActiveThread]     = useState(null)
  const [photos, setPhotos]                 = useState([])
  const [myWorkOrders, setMyWorkOrders]     = useState([])
  const [chapelServices, setChapelServices] = useState([])
  const [liveService, setLiveService]       = useState(null)
  const [emergencyContacts, setEmergencyContacts] = useState([])
  const [medicalContacts, setMedicalContacts]     = useState([])
  const [dietProfile, setDietProfile]       = useState(null)
  const [mealOrders, setMealOrders]         = useState([])
  const [showOrderModal, setShowOrderModal] = useState(false)
  const [loading, setLoading]               = useState(true)
  const [showProfile, setShowProfile]       = useState(false)
  const [showFeedback, setShowFeedback] = useState(false)
  const [notifs, setNotifs]         = useState([])
  const [showNotifs, setShowNotifs] = useState(false)
  const notifRef = useRef(null)
  const unread = notifs.filter(n => !n.is_read).length

  useEffect(() => {
    if (profile?.id) fetchPortalNotifs()
    const interval = setInterval(() => { if (profile?.id) fetchPortalNotifs() }, 30000)
    return () => clearInterval(interval)
  }, [profile?.id])

  useEffect(() => {
    const handleClick = (e) => { if (notifRef.current && !notifRef.current.contains(e.target)) setShowNotifs(false) }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  async function fetchPortalNotifs() {
    const { data } = await supabase.from('push_notifications')
      .select('*, broadcast_messages(subject, body, created_at)')
      .eq('recipient_id', profile.id)
      .order('created_at', { ascending: false }).limit(20)
    setNotifs(data || [])
  }

  async function markAllRead() {
    const ids = notifs.filter(n => !n.is_read).map(n => n.id)
    if (!ids.length) return
    await supabase.from('push_notifications').update({ is_read: true }).in('id', ids)
    setNotifs(ns => ns.map(n => ({ ...n, is_read: true })))
  }

  const handleOpenNotifs = () => { setShowNotifs(v => !v); if (!showNotifs) markAllRead() }
  const [tab, go]                           = usePortalNav()
  const [textSize, setTextSize]             = useTextSize()
  const [showNewMsg, setShowNewMsg]         = useState(false)
  const [showMaintenanceModal, setShowMaintenanceModal] = useState(false)
  const [unreadCount, setUnreadCount]       = useState(0)
  const [openWOCount, setOpenWOCount]       = useState(0)

  useEffect(() => { if (profile?.id) fetchLinkedResidents() }, [profile?.id])
  useEffect(() => { if (selectedResident) fetchResidentData() }, [selectedResident])

  async function fetchLinkedResidents() {
    const { data: links } = await supabase
      .from('family_resident_links')
      .select(`*, residents(${RESIDENT_COLS})`)
      .eq('family_user_id', profile.id)
    const linked = await withResidentDates(links?.filter(l => l.residents)?.map(l => ({ ...l.residents, link: l })) || [])
    setResidents(linked)
    if (linked.length > 0) setSelectedResident(linked[0])
    else setLoading(false)
  }

  async function fetchResidentData() {
    setLoading(true)
    const orgId   = organization?.id || profile?.organization_id
    const now     = new Date().toISOString()
    const _today = new Date()
    const todayStr = `${_today.getFullYear()}-${String(_today.getMonth()+1).padStart(2,'0')}-${String(_today.getDate()).padStart(2,'0')}`
    const _next = new Date(Date.now() + 7*24*60*60*1000)
    const nextWeek = `${_next.getFullYear()}-${String(_next.getMonth()+1).padStart(2,'0')}-${String(_next.getDate()).padStart(2,'0')}`

    const [updatesRes, msgsRes, annRes, actRes, ecRes, mcRes, woRes, ilRes, chapRes, dietRes, mealRes, rsvpRes] = await Promise.all([
      supabase.from('resident_updates')
        .select('*, profiles(first_name,last_name,role)')
        .eq('resident_id', selectedResident.id)
        .eq('is_family_visible', true).eq('is_active', true)
        .order('created_at', { ascending: false }).limit(40),
      supabase.from('messages').select('*')
        .eq('organization_id', orgId)
        .eq('resident_id', selectedResident.id)
        .eq('is_active', true)
        .order('created_at'),
      supabase.from('announcements').select('*')
        .eq('organization_id', orgId).eq('is_active', true)
        .lte('starts_at', now)
        .or(`expires_at.is.null,expires_at.gte.${now}`)
        .order('pinned', { ascending: false }).order('starts_at', { ascending: false }).limit(5),
      activitiesInRange(supabase.from('activities').select('*')
        .eq('organization_id', orgId).eq('is_active', true)
        .eq('show_on_portal', true), todayStr, nextWeek),
      supabase.from('resident_emergency_contacts')
        .select('*').eq('resident_id', selectedResident.id).order('sort_order').order('is_primary', { ascending: false }),
      supabase.from('resident_medical_contacts')
        .select('*').eq('resident_id', selectedResident.id).order('sort_order'),
      supabase.from('work_orders')
        .select('id,title,description,category,priority,status,wo_number,created_at')
        .eq('submitted_by', profile.id)
        .eq('resident_id', selectedResident.id)
        .eq('source', 'family')
        .order('created_at', { ascending: false }),
      supabase.from('il_cleaning_requests')
        .select('id,request_notes,status,created_at')
        .eq('requested_by', profile.id)
        .eq('resident_id', selectedResident.id)
        .eq('source', 'family')
        .order('created_at', { ascending: false }),
      supabase.from('chapel_services').select('*')
        .eq('organization_id', orgId).eq('is_active', true)
        .order('service_date', { ascending: false }).limit(20),
      supabase.from('resident_dietary_profiles')
        .select('*').eq('resident_id', selectedResident.id).eq('is_active', true).limit(1),
      supabase.from('meal_delivery_orders')
        .select('*').eq('resident_id', selectedResident.id)
        .order('created_at', { ascending: false }).limit(10),
      supabase.from('activity_rsvps')
        .select('activity_id, occurrence_date').eq('resident_id', selectedResident.id),
    ])

    setUpdates(updatesRes.data || [])
    setAnnouncements(annRes.data || [])
    setActivities(activityOccurrences(actRes.data || [], todayStr, nextWeek))
    setRsvps(new Set((rsvpRes.data || []).map(r => `${r.activity_id}|${r.occurrence_date}`)))
    setEmergencyContacts(ecRes.data || [])
    setMedicalContacts(mcRes.data || [])

    const ilAsWO = (ilRes.data || []).map(r => ({
      id: r.id,
      title: r.request_notes || 'Housekeeping Request',
      description: null,
      category: 'housekeeping',
      status: IL_STATUS_TO_WO[r.status] || 'open',
      wo_number: null,
      created_at: r.created_at,
    }))
    const wos = [...(woRes.data || []), ...ilAsWO].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    setMyWorkOrders(wos)
    setOpenWOCount(wos.filter(w => !['closed', 'cancelled'].includes(w.status)).length)

    const svcs = chapRes.data || []
    setChapelServices(svcs)
    setLiveService(svcs.find(s => s.is_live) || null)

    setDietProfile(dietRes.data?.[0] || null)
    setMealOrders(mealRes.data || [])

    // Photos: extract updates with photos
    const photoUpdates = (updatesRes.data || []).filter(u => u.photo_url)
    setPhotos(photoUpdates)

    // Thread grouping
    const msgList = msgsRes.data || []
    const threadMap = {}
    msgList.forEach(m => {
      const tid = m.thread_id || m.id
      if (!threadMap[tid]) threadMap[tid] = []
      threadMap[tid].push(m)
    })
    const threadList = Object.values(threadMap).sort((a, b) =>
      new Date(b[b.length-1].created_at) - new Date(a[a.length-1].created_at)
    )
    setThreads(threadList)

    const unread = msgList.filter(m => m.sender_type === 'staff' && !m.is_read_by_family).length
    setUnreadCount(unread)

    setLoading(false)
  }

  const handleReply = async (threadId, body) => {
    const parentThread = threads.find(t => t[0].thread_id === threadId || t[0].id === threadId)
    const first = parentThread?.[0]
    const orgId = organization?.id || profile?.organization_id
    await supabase.from('messages').insert({
      thread_id: threadId, organization_id: orgId,
      resident_id: selectedResident.id,
      sender_id: profile.id, sender_type: 'family',
      to_department: first?.to_department, subject: first?.subject,
      body, is_read_by_family: true, is_read_by_staff: false, is_active: true,
    })
    await supabase.from('messages')
      .update({ is_read_by_family: true, read_by_family_at: new Date().toISOString() })
      .eq('thread_id', threadId).eq('sender_type', 'staff')
    fetchResidentData()
  }

  const handleSignOut = async () => { await signOut(); navigate('/login') }

  const toggleRsvpLocal = (key) => {
    setRsvps(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key); else next.add(key)
      return next
    })
  }

  const viewingThread = tab === 'messages' && activeThread
  const isIL = selectedResident?.care_level === 'independent'
  const hasGuestStays = useGuestStaysAvailable(orgModules.includes('property_management'))
  const portalSurveys = usePortalSurveys()
  // Home tiles = the portal's sections
  const SECTIONS = [
    { key: 'updates',     label: 'Updates',      hint: 'News from staff',          icon: Bell,            color: 'bg-brand-100 text-brand-700 dark:bg-brand-950/60 dark:text-brand-400' },
    { key: 'messages',    label: 'Messages',     hint: 'Write to the staff',       icon: MessageSquare,   color: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-400', badge: unreadCount, badgeLabel: 'new' },
    { key: 'maintenance', label: 'Repairs',      hint: 'Report something broken',  icon: Wrench,          color: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400', badge: openWOCount, badgeLabel: 'open' },
    orgModules.includes('dietary') && { key: 'dining', label: 'Dining', hint: organization?.meal_ordering_enabled !== false ? 'Menu and meal delivery' : 'Menu', icon: UtensilsCrossed, color: 'bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-400' },
    orgModules.includes('housekeeping') && isIL && { key: 'housekeeping', label: 'Housekeeping', hint: 'Cleaning visits', icon: SprayCan, color: 'bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-400' },
    hasGuestStays && { key: 'guests', label: 'Guest Stays', hint: 'Book the guest apartment', icon: BedDouble, color: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-400' },
    portalSurveys.surveys.length > 0 && { key: 'surveys', label: 'Surveys', hint: 'Tell us how we are doing', icon: ClipboardList, color: 'bg-lime-100 text-lime-700 dark:bg-lime-950/60 dark:text-lime-400', badge: portalSurveys.open, badgeLabel: 'new' },
    { key: 'activities',  label: 'Activities',   hint: "This week's events",       icon: CalendarDays,    color: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400' },
    { key: 'chapel',      label: 'Chapel',       hint: liveService ? 'Live now' : 'Services and videos', icon: Church, color: 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-400' },
    { key: 'photos',      label: 'Photos',       hint: 'Pictures from staff',      icon: Camera,          color: 'bg-pink-100 text-pink-700 dark:bg-pink-950/60 dark:text-pink-400' },
    { key: 'profile',     label: 'Profile',      hint: 'Contacts and details',     icon: User,            color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400' },
  ].filter(Boolean)
  const section = SECTIONS.find(s => s.key === tab)
  const cardCls = portalCardCls
  const headBtnCls = portalHeadBtnCls
  const orgId = organization?.id || profile?.organization_id

  if (loading && residents.length === 0) {
    return (
      <div className="senior-portal min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="text-lg text-slate-500">Loading your family portal...</div>
      </div>
    )
  }

  if (!selectedResident && !loading) {
    return (
      <div className="senior-portal min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        <div className="text-center max-w-sm">
          <Heart size={44} className="text-slate-300 mx-auto mb-4" />
          <h2 className="font-bold text-slate-800 dark:text-slate-100 text-2xl mb-2">No Residents Linked</h2>
          <p className="text-slate-600 dark:text-slate-300 text-base mb-6">Your account hasn't been linked to a resident yet. Please call the community office.</p>
          <button onClick={handleSignOut} className="px-6 py-3 rounded-xl border-2 border-slate-300 dark:border-slate-600 text-base font-semibold text-slate-700 dark:text-slate-200">Sign Out</button>
        </div>
      </div>
    )
  }

  const latestUpdate = updates[0]

  return (
    <div className="senior-portal min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-40">
        <div className="max-w-2xl mx-auto px-3 sm:px-4 py-1.5 flex items-center justify-between gap-2">
          <button onClick={() => go('home')} className="flex items-center gap-2 min-w-0" aria-label="Home">
            <div className="w-9 h-9 bg-brand-600 rounded-lg flex items-center justify-center overflow-hidden flex-shrink-0">
              <img src="/icon-192.png" alt="" className="w-full h-full object-cover" />
            </div>
            <span className="font-semibold text-slate-800 dark:text-slate-100 truncate hidden min-[520px]:block" style={{ fontFamily: '"Playfair Display", serif' }}>
              {organization?.name || 'ElderLoop'}
            </span>
          </button>
          <div ref={notifRef} className="flex items-center gap-0.5 flex-shrink-0 relative">
            <button onClick={handleOpenNotifs} className={headBtnCls}>
              <Bell size={22} /><span className="text-xs font-semibold">Alerts</span>
              {unread > 0 && (
                <span className="absolute top-0 right-1 min-w-[22px] h-[22px] px-1 bg-red-600 text-white text-sm font-bold rounded-full flex items-center justify-center">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>
            <button onClick={() => setShowProfile(true)} className={headBtnCls}>
              <User size={22} /><span className="text-xs font-semibold">Account</span>
            </button>
            <button onClick={() => setShowFeedback(true)} className={headBtnCls}>
              <LifeBuoy size={22} /><span className="text-xs font-semibold">Help</span>
            </button>
            <button onClick={handleSignOut} className={headBtnCls}>
              <LogOut size={22} /><span className="text-xs font-semibold">Sign Out</span>
            </button>
            {showNotifs && (
              <div className="absolute right-0 top-full mt-2 w-96 max-w-[calc(100vw-1.5rem)] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 z-50 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                  <span className="font-bold text-slate-800 dark:text-slate-100 text-lg">Alerts</span>
                  <button onClick={() => setShowNotifs(false)} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border-2 border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-300">
                    <X size={16} /> Close
                  </button>
                </div>
                <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {notifs.length === 0 ? (
                    <div className="px-4 py-8 text-center text-slate-500 text-base">No alerts yet</div>
                  ) : notifs.map(n => {
                    const msg = n.broadcast_messages
                    return (
                      <div key={n.id} className={`px-4 py-3 ${n.is_read ? '' : 'bg-brand-50 dark:bg-brand-950/30'}`}>
                        <p className="text-base font-semibold text-slate-800 dark:text-slate-100 break-words">{n.title || msg?.subject}</p>
                        <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5 whitespace-pre-wrap break-words">{n.body || msg?.body}</p>
                        <p className="text-sm text-slate-500 mt-1">{relativeTime(n.created_at)}</p>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {showProfile && <UserProfileModal onClose={() => setShowProfile(false)} />}
      {showFeedback && <FeedbackModal onClose={() => setShowFeedback(false)} />}

      <div className="max-w-2xl mx-auto px-4 pb-12">
        {/* ── HOME ── */}
        {tab === 'home' && (
          <div className="space-y-5">
            <div className="mt-6">
              <h1 className="text-3xl font-bold text-slate-800 dark:text-slate-100" style={{ fontFamily: '"Playfair Display", serif' }}>
                {greeting()}, {profile?.first_name}
              </h1>
              <p className="text-lg text-slate-600 dark:text-slate-300 mt-1">
                {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
              </p>
            </div>

            {/* Who you're viewing */}
            {residents.length > 1 && (
              <div>
                <div className="text-base font-semibold text-slate-600 dark:text-slate-300 mb-2 px-1">Choose who to see:</div>
                <div className="grid grid-cols-2 gap-2">
                  {residents.map(r => (
                    <button key={r.id} onClick={() => { setSelectedResident(r); setActiveThread(null) }}
                      className={`px-3 py-3 rounded-xl text-base font-bold border-2 transition-all text-left break-words ${
                        selectedResident?.id === r.id
                          ? 'bg-brand-600 border-brand-600 text-white'
                          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'
                      }`}>
                      {r.first_name} {r.last_name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button onClick={() => go('profile')} className={`${cardCls} w-full p-4 flex items-center gap-4 text-left border-2 hover:border-brand-400`}>
              {selectedResident.photo_url ? (
                <img src={selectedResident.photo_url} alt="" className="w-16 h-16 rounded-2xl object-cover flex-shrink-0" />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-brand-100 dark:bg-brand-950/50 flex items-center justify-center text-brand-700 dark:text-brand-400 text-2xl font-bold flex-shrink-0"
                  style={{ fontFamily: '"Playfair Display", serif' }}>
                  {selectedResident.first_name?.[0]}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="text-xl font-bold text-slate-800 dark:text-slate-100 break-words">
                  {selectedResident.first_name} {selectedResident.last_name}
                </div>
                {residentPlace(selectedResident) && (
                  <div className="flex items-center gap-1.5 text-base text-slate-600 dark:text-slate-300"><MapPin size={16} /> {residentPlace(selectedResident)}</div>
                )}
                {selectedResident.care_level && (
                  <span className={`inline-block mt-1 px-2 py-0.5 rounded-lg text-sm font-semibold ${CARE_LEVEL_COLORS[selectedResident.care_level] || 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                    {CARE_LEVEL_LABELS[selectedResident.care_level] || selectedResident.care_level}
                  </span>
                )}
              </div>
              <ChevronRight size={26} className="text-slate-400 flex-shrink-0" />
            </button>

            {loading ? (
              <div className="text-center py-12 text-lg text-slate-500">Loading...</div>
            ) : (
              <>
                {liveService && (
                  <button onClick={() => go('chapel')}
                    className="w-full bg-gradient-to-r from-brand-700 to-brand-900 rounded-2xl p-5 text-left flex items-center gap-4 shadow-md">
                    <div className="w-14 h-14 bg-white/20 rounded-2xl flex items-center justify-center flex-shrink-0">
                      <Radio size={28} className="text-white animate-pulse" />
                    </div>
                    <div className="flex-1 min-w-0 text-white">
                      <span className="inline-block text-sm bg-red-500 text-white font-bold px-2.5 py-0.5 rounded-full mb-1">LIVE NOW</span>
                      <div className="text-lg font-bold break-words">{liveService.title}</div>
                      <div className="text-base text-brand-100">Tap here to watch the chapel service</div>
                    </div>
                    <ChevronRight size={28} className="text-white flex-shrink-0" />
                  </button>
                )}

                {/* Section tiles */}
                <PortalTiles sections={SECTIONS} onOpen={go} />

                {/* Latest update */}
                <div className={cardCls}>
                  <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                    <Bell size={22} className="text-brand-600" />
                    <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Latest Update</h2>
                  </div>
                  {latestUpdate ? (
                    <div className="px-5 py-4">
                      {latestUpdate.title && <div className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-1 break-words">{latestUpdate.title}</div>}
                      <p className="text-base text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words line-clamp-4">{latestUpdate.body}</p>
                      <div className="text-sm text-slate-500 dark:text-slate-400 mt-2">
                        {latestUpdate.profiles ? `${latestUpdate.profiles.first_name} ${latestUpdate.profiles.last_name}` : 'Staff'} · {relativeTime(latestUpdate.created_at)}
                      </div>
                    </div>
                  ) : (
                    <p className="px-5 py-5 text-base text-slate-500 dark:text-slate-400">No updates about {selectedResident.first_name} yet.</p>
                  )}
                  <button onClick={() => go('updates')}
                    className="w-full flex items-center justify-center gap-2 px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 text-base font-bold text-brand-700 dark:text-brand-400 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-b-2xl">
                    See all updates <ChevronRight size={20} />
                  </button>
                </div>

                {/* Announcements */}
                {announcements.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="flex items-center gap-2 text-xl font-bold text-slate-800 dark:text-slate-100 px-1 pt-1">
                      <Star size={22} className="text-amber-500" /> Community Announcements
                    </h2>
                    {announcements.map(a => (
                      <div key={a.id} className={`${cardCls} p-5 ${a.pinned ? 'border-2 border-amber-300 dark:border-amber-800' : ''}`}>
                        {a.pinned && <div className="text-sm text-amber-700 dark:text-amber-400 font-bold mb-2">Important</div>}
                        <div className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-1.5 break-words">{a.title}</div>
                        <RichBody value={a.body} className="text-slate-700 dark:text-slate-300 text-base leading-relaxed" />
                        <div className="text-sm text-slate-500 dark:text-slate-400 mt-3">
                          Posted {new Date(a.starts_at).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <TextSizePicker size={textSize} onChange={setTextSize} />

                <p className="text-center text-base text-slate-500 dark:text-slate-400 px-4">
                  For an emergency, call the community's front desk.
                </p>
              </>
            )}
          </div>
        )}

        {section && (
          <SectionHeader icon={section.icon} title={section.label} color={section.color} onHome={() => go('home')}
            subtitle={tab !== 'profile' ? `For ${selectedResident.first_name} ${selectedResident.last_name}` : null} />
        )}

        {tab !== 'home' && (loading ? (
          <div className="text-center py-16 text-lg text-slate-500">Loading...</div>
        ) : (
          <>
            {/* ── UPDATES ── */}
            {tab === 'updates' && (
              <div className="space-y-3">
                {updates.length === 0 ? (
                  <div className="text-center py-12 text-base text-slate-500 bg-white dark:bg-slate-900 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 px-4">
                    <Bell size={36} className="mx-auto mb-3 opacity-40" />
                    <p className="font-semibold">No updates yet</p>
                    <p className="mt-1">Staff will post updates here about {selectedResident.first_name}.</p>
                  </div>
                ) : updates.map(u => {
                  const config = UPDATE_ICONS[u.category] || UPDATE_ICONS.general
                  const Icon   = config.icon
                  return (
                    <div key={u.id} className={`${cardCls} p-5`}>
                      <div className="flex items-start gap-3">
                        <div className={`w-11 h-11 ${config.bg} rounded-xl flex items-center justify-center flex-shrink-0`}>
                          <Icon size={22} className={config.color} />
                        </div>
                        <div className="flex-1 min-w-0">
                          {u.title && <div className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-1 break-words">{u.title}</div>}
                          <p className="text-base text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words">{u.body}</p>
                          {u.photo_url && (
                            <img src={u.photo_url} alt="" className="mt-3 rounded-xl w-full object-cover max-h-72" />
                          )}
                          <div className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                            {u.profiles ? `${u.profiles.first_name} ${u.profiles.last_name}` : 'Staff'} · {relativeTime(u.created_at)}
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {/* ── PROFILE ── */}
            {tab === 'profile' && (
              <ProfileTab
                resident={selectedResident}
                emergencyContacts={emergencyContacts}
                medicalContacts={medicalContacts}
                link={selectedResident.link}
              />
            )}

            {/* ── MESSAGES ── */}
            {tab === 'messages' && (
              viewingThread ? (
                <div className={`${cardCls} overflow-hidden`} style={{ minHeight: '60vh' }}>
                  <ThreadView
                    thread={activeThread}
                    profile={profile}
                    onReply={handleReply}
                    onBack={() => setActiveThread(null)}
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <button onClick={() => setShowNewMsg(true)}
                    className="w-full flex items-center justify-center gap-2 py-4 bg-brand-600 hover:bg-brand-700 text-white text-lg font-bold rounded-2xl transition-colors shadow-sm">
                    <Plus size={24} /> Write a New Message
                  </button>
                  {threads.length === 0 ? (
                    <div className="text-center py-10 text-base text-slate-500 bg-white dark:bg-slate-900 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 px-4">
                      No messages yet. You can write to any department.
                    </div>
                  ) : threads.map(thread => {
                    const first = thread[0]
                    const last  = thread[thread.length - 1]
                    const _depts = organization?.departments?.length ? organization.departments : DEPARTMENTS_DEFAULT
                    const dept  = _depts.find(d => d.key === first?.to_department)
                    const unreadN = thread.filter(m => m.sender_type === 'staff' && !m.is_read_by_family).length
                    return (
                      <button key={first.thread_id || first.id}
                        onClick={() => setActiveThread(thread)}
                        className={`${cardCls} w-full p-4 text-left border-2 ${unreadN > 0 ? 'border-brand-400 dark:border-brand-700' : ''} hover:border-brand-400 transition-all`}>
                        <div className="flex items-start gap-3">
                          <div className="w-11 h-11 bg-brand-50 dark:bg-brand-950/50 rounded-xl flex items-center justify-center flex-shrink-0">
                            <MessageSquare size={22} className="text-brand-600 dark:text-brand-400" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-lg font-bold text-slate-800 dark:text-slate-100 break-words">
                                {first.subject || `Message to ${dept?.label || 'Staff'}`}
                              </span>
                              {unreadN > 0 && <span className="px-2 py-0.5 bg-red-600 text-white text-sm font-bold rounded-full">New reply</span>}
                            </div>
                            <p className="text-base text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">{last.body}</p>
                            <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                              {dept?.label || 'Staff'} · {relativeTime(last.created_at)} · {thread.length} message{thread.length !== 1 ? 's' : ''}
                            </div>
                          </div>
                          <ChevronRight size={24} className="text-slate-400 flex-shrink-0 mt-2" />
                        </div>
                      </button>
                    )
                  })}
                </div>
              )
            )}

            {/* ── MAINTENANCE ── */}
            {tab === 'maintenance' && (
              <MaintenanceTab
                myWorkOrders={myWorkOrders}
                onNewRequest={() => setShowMaintenanceModal(true)}
              />
            )}

            {/* ── HOUSEKEEPING (Independent Living) ── */}
            {tab === 'housekeeping' && selectedResident && (
              <PortalHousekeeping resident={selectedResident} source="family" profile={profile} orgId={orgId} />
            )}

            {tab === 'guests' && selectedResident && <PortalGuestStays resident={selectedResident} />}

            {tab === 'surveys' && <PortalSurveys surveys={portalSurveys.surveys} reload={portalSurveys.reload} />}

            {/* ── DINING ── */}
            {tab === 'dining' && (
              <DiningTab
                resident={selectedResident}
                dietProfile={dietProfile}
                mealOrders={mealOrders}
                onNewOrder={() => setShowOrderModal(true)}
                canOrder={organization?.meal_ordering_enabled !== false}
                orgId={organization?.id}
              />
            )}

            {/* ── PHOTOS ── */}
            {tab === 'photos' && <PhotosTab photos={photos} />}

            {/* ── ACTIVITIES ── */}
            {tab === 'activities' && (
              <div className="space-y-3">
                {activities.length === 0 ? (
                  <div className="text-center py-12 text-base text-slate-500 bg-white dark:bg-slate-900 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 px-4">
                    <CalendarDays size={36} className="mx-auto mb-3 opacity-40" />
                    <p className="font-semibold">No activities this week yet</p>
                    <p className="mt-1">Check back soon.</p>
                  </div>
                ) : activities.map(a => {
                  const _now = new Date()
                  const todayLocal = `${_now.getFullYear()}-${String(_now.getMonth()+1).padStart(2,'0')}-${String(_now.getDate()).padStart(2,'0')}`
                  const isToday = a.start_date === todayLocal
                  return (
                    <div key={`${a.id}|${a.start_date}`} className={`${cardCls} border-l-[6px] p-4`} style={{ borderLeftColor: a.color || '#0c90e1' }}>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-lg font-bold text-slate-800 dark:text-slate-100 break-words">{a.title}</span>
                        {isToday && <span className="text-sm bg-brand-100 dark:bg-brand-950/50 text-brand-800 dark:text-brand-300 px-2 py-0.5 rounded-full font-bold">Today</span>}
                      </div>
                      <div className="text-base font-semibold text-brand-700 dark:text-brand-400 mt-1">
                        {new Date(a.start_date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                        {a.start_time && ` at ${fmt12(a.start_time)}`}
                      </div>
                      {a.location && <div className="text-base text-slate-600 dark:text-slate-300">{a.location}</div>}
                      {a.description && <p className="text-base text-slate-600 dark:text-slate-300 mt-2 break-words">{a.description}</p>}
                      <div className="mt-3">
                        <RSVPButton activity={a} occurrenceDate={a.start_date} resident={selectedResident} profile={profile}
                          orgId={orgId} large
                          isRSVPd={rsvps.has(`${a.id}|${a.start_date}`)}
                          onToggled={() => toggleRsvpLocal(`${a.id}|${a.start_date}`)} />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {/* ── CHAPEL ── */}
            {tab === 'chapel' && (() => {
              const today = new Date()
              const upcoming = chapelServices
                .filter(s => new Date(s.service_date + 'T12:00:00') >= today)
                .slice(0, 3).reverse()
              return (
                <div className="space-y-4">
                  {liveService && (
                    <div className="bg-brand-900 rounded-2xl overflow-hidden shadow-lg">
                      <div className="aspect-video w-full">
                        <iframe
                          src={`https://www.youtube.com/embed/${extractYouTubeId(liveService.stream_youtube_id || liveService.recording_youtube_id)}?autoplay=1&rel=0`}
                          className="w-full h-full" frameBorder="0" allowFullScreen
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" />
                      </div>
                      <div className="p-4">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <span className="text-sm bg-red-500 text-white font-bold px-2.5 py-0.5 rounded-full">LIVE</span>
                          <span className="text-white font-bold text-lg">{liveService.title}</span>
                        </div>
                        {liveService.description && <p className="text-brand-100 text-base">{liveService.description}</p>}
                        <p className="text-brand-200 text-base mt-1">Watch the chapel service live from home.</p>
                      </div>
                    </div>
                  )}

                  {upcoming.length > 0 && (
                    <div className={cardCls}>
                      <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
                        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Upcoming Services</h2>
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {upcoming.map(s => (
                          <div key={s.id} className="px-5 py-4">
                            <div className="text-lg font-semibold text-slate-800 dark:text-slate-100">{s.title}</div>
                            <div className="text-base font-semibold text-brand-700 dark:text-brand-400 mt-0.5">
                              {new Date(s.service_date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                              {s.service_time ? ` at ${fmt12(s.service_time)}` : ''}
                            </div>
                            {s.speaker && <div className="text-base text-slate-600 dark:text-slate-300 mt-0.5">Speaker: {s.speaker}</div>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Past recordings, paged and searchable (same as the resident portal) */}
                  <PastServicesList orgId={orgId} />
                </div>
              )
            })()}
          </>
        ))}
      </div>

      {/* Modals */}
      {showNewMsg && selectedResident && (
        <NewMessageModal
          resident={selectedResident}
          orgId={orgId}
          profile={profile}
          onClose={() => setShowNewMsg(false)}
          onSent={() => { setShowNewMsg(false); fetchResidentData(); if (tab !== 'messages') go('messages') }}
        />
      )}

      {showMaintenanceModal && selectedResident && (
        <MaintenanceModal
          resident={selectedResident}
          orgId={orgId}
          profile={profile}
          onClose={() => setShowMaintenanceModal(false)}
          onSubmitted={() => { setShowMaintenanceModal(false); fetchResidentData() }}
        />
      )}

      {showOrderModal && selectedResident && (
        <MealOrderModal
          resident={selectedResident}
          profile={profile}
          orgId={orgId}
          onClose={() => setShowOrderModal(false)}
          onSaved={() => { setShowOrderModal(false); fetchResidentData() }}
        />
      )}
    </div>
  )
}
