import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { RichBody } from '../../components/RichText'
import { supabase } from '../../lib/supabase'
import { RESIDENT_COLS, withResidentDates } from '../../lib/residentPrivate'
import { useAuth } from '../../context/AuthContext'
import { portalHidesClinical } from '../../lib/pointClickCare'
import UserProfileModal from '../../components/UserProfileModal'
import FeedbackModal from '../../components/FeedbackModal'
import MealOrderModal, { MEAL_TYPES, MEAL_STATUS } from '../../components/MealOrderModal'
import RSVPButton from '../../components/RSVPButton'
import PortalMenu from '../../components/dining/PortalMenu'
import PastServicesList from '../../components/chapel/PastServicesList'
import {
  Bell, Wrench, UtensilsCrossed, Calendar, Church,
  Play, Plus, X, LogOut, LifeBuoy, ChevronRight, Clock,
  CheckCircle2, AlertCircle, Activity, Send,
  ThumbsUp, ThumbsDown, Save, Home, Radio,
  Maximize, Star, Sun, Coffee, Soup, Cookie,
  MapPin, User, Car, SprayCan, ArrowLeft,
} from 'lucide-react'
import { TripRequestModal, TripRequestList } from '../../components/transportation/TripRequests'
import PortalHousekeeping from '../../components/housekeeping/PortalHousekeeping'
import { daysUntil } from '../../lib/dates'
import { residentPlace } from '../../lib/residentPlace'

// ── Helpers ───────────────────────────────────────────────────
const relativeTime = (iso) => {
  const diff = (Date.now() - new Date(iso)) / 1000
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

const fmt12 = (t) => {
  if (!t) return ''
  const [h, m] = t.split(':')
  const hr = parseInt(h)
  return `${hr > 12 ? hr - 12 : hr || 12}:${m} ${hr >= 12 ? 'PM' : 'AM'}`
}

const extractYouTubeId = (url) => {
  if (!url) return null
  const match = url.match(/(?:youtube\.com\/(?:watch\?v=|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/)
  return match ? match[1] : url.length === 11 ? url : null
}

const WO_CATEGORIES = [
  { key: 'plumbing',     label: 'Plumbing',     emoji: '🔧' },
  { key: 'electrical',   label: 'Electrical',   emoji: '⚡' },
  { key: 'hvac',         label: 'HVAC',         emoji: '🌡️' },
  { key: 'appliance',    label: 'Appliance',    emoji: '🏠' },
  { key: 'housekeeping', label: 'Housekeeping', emoji: '🧹' },
  { key: 'general',      label: 'General',      emoji: '🔨' },
  { key: 'pest',         label: 'Pest Control', emoji: '🐛' },
  { key: 'other',        label: 'Other',        emoji: '📋' },
]

const WO_STATUS = {
  open:        { label: 'Submitted',   color: 'text-amber-600',  bg: 'bg-amber-50 dark:bg-amber-950/50',  icon: Clock },
  in_progress: { label: 'In Progress', color: 'text-blue-600',   bg: 'bg-blue-50 dark:bg-blue-950/50',   icon: Activity },
  on_hold:     { label: 'On Hold',     color: 'text-slate-500',  bg: 'bg-slate-50 dark:bg-slate-800',  icon: AlertCircle },
  closed:      { label: 'Completed',   color: 'text-green-600',  bg: 'bg-green-50 dark:bg-green-950/50',  icon: CheckCircle2 },
  cancelled:   { label: 'Cancelled',   color: 'text-slate-400',  bg: 'bg-slate-50 dark:bg-slate-800',  icon: AlertCircle },
}

// il_cleaning_requests uses its own status vocabulary — map it onto the same
// badges used for work_orders so the merged request list is consistent.
const IL_STATUS_TO_WO = {
  pending: 'open', booked: 'in_progress', in_progress: 'in_progress',
  completed: 'closed', cancelled: 'cancelled',
}

// ── Maintenance Request Modal ─────────────────────────────────
function MaintenanceModal({ resident, profile, orgId, onClose, onSaved }) {
  const [form, setForm] = useState({ title: '', description: '', category: 'general', priority: 'normal', permission_to_enter: false })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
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
          unit:            resident.unit || resident.room || null,
          request_notes:   form.description.trim() ? `${form.title.trim()} — ${form.description.trim()}` : form.title.trim(),
          status:          'pending',
          source:          'resident',
          requested_by:    profile.id,
          requested_by_name: `${profile.first_name} ${profile.last_name} (Resident)`,
        })
      : await supabase.from('work_orders').insert({
          organization_id: orgId,
          title: form.title.trim(),
          description: form.description.trim() || null,
          category: form.category,
          priority: form.priority,
          status: 'open',
          resident_id: resident.id,
          unit: resident.unit || resident.room,
          building: resident.building || null,
          location_detail: residentPlace(resident, { withUnit: true }),
          submitted_by: profile.id,
          submitted_by_name: `${profile.first_name} ${profile.last_name} (Resident)`,
          source: 'resident',
          permission_to_enter: !!form.permission_to_enter,
        })
    if (err) { setError(err.message); setSaving(false); return }
    onSaved()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl w-full sm:max-w-lg max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Request a Repair</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{residentPlace(resident, { withUnit: true }) || 'N/A'}</p>
          </div>
          <button onClick={onClose} aria-label="Close"
            className="flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-slate-600 dark:text-slate-300 border-2 border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex-shrink-0">
            <X size={18} /> Close
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          <div className="flex items-start gap-3 p-3.5 bg-red-50 dark:bg-red-950/30 border-2 border-red-200 dark:border-red-900 rounded-xl">
            <AlertCircle size={22} className="text-red-600 mt-0.5 flex-shrink-0" />
            <p className="text-sm font-semibold text-red-800 dark:text-red-300">Emergency? Don't use this form. Call the front desk or press your call button.</p>
          </div>

          {error && <div className="px-3 py-2.5 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl text-red-700 dark:text-red-400 text-sm font-medium">{error}</div>}

          <div>
            <label className="block text-base font-semibold text-slate-700 dark:text-slate-200 mb-2">What needs fixing? <span className="text-red-500">*</span></label>
            <input value={form.title} onChange={e => set('title', e.target.value)}
              placeholder="For example: dripping faucet, light out, too cold"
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
                <span className="block text-base font-semibold text-slate-800 dark:text-slate-200">It's OK to come in if I'm not home</span>
                <span className="block text-sm text-slate-500 dark:text-slate-400">Maintenance may enter to do the repair.</span>
              </span>
            </label>
          )}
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

// ── Dining Preferences Tab ────────────────────────────────────
function DiningTab({ resident, orgId }) {
  const [dietProfile, setDietProfile] = useState(null)
  const [likes, setLikes] = useState('')
  const [dislikes, setDislikes] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [orders, setOrders] = useState([])
  const [showOrderModal, setShowOrderModal] = useState(false)
  const { profile, organization } = useAuth()

  useEffect(() => { if (resident) fetchDining() }, [resident])

  async function fetchDining() {
    const [dpRes, ordRes] = await Promise.all([
      supabase.from('resident_dietary_profiles')
        .select('*').eq('resident_id', resident.id).limit(1),
      supabase.from('meal_delivery_orders')
        .select('*').eq('resident_id', resident.id)
        .order('created_at', { ascending: false }).limit(10),
    ])
    const dp = dpRes.data?.[0] || null
    if (dp) {
      setDietProfile(dp)
      setLikes(dp.likes || '')
      setDislikes(dp.dislikes || '')
    }
    setOrders(ordRes.data || [])
  }

  const handleSavePrefs = async () => {
    if (!dietProfile) return
    setSaving(true)
    await supabase.from('resident_dietary_profiles')
      .update({ likes, dislikes, updated_at: new Date().toISOString() })
      .eq('id', dietProfile.id)
    setSaving(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
  }

  return (
    <div className="space-y-4">
      {/* Order button — only where the community offers meal delivery (Org Settings) */}
      {organization?.meal_ordering_enabled !== false && (
        <button onClick={() => setShowOrderModal(true)}
          className="w-full flex items-center justify-center gap-2 py-4 bg-brand-600 hover:bg-brand-700 text-white text-lg font-bold rounded-2xl transition-colors shadow-sm">
          <UtensilsCrossed size={24} /> Order Meal Delivery
        </button>
      )}

      <PortalMenu orgId={orgId} residentId={resident?.id} careLevel={resident?.care_level} bigTitle />

      {/* Recent orders */}
      {orders.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">My Recent Orders</h2>
          </div>
          <div className="divide-y divide-slate-50 dark:divide-slate-800">
            {orders.slice(0, 5).map(o => {
              const st = MEAL_STATUS[o.status] || MEAL_STATUS.pending
              const mt = MEAL_TYPES.find(m => m.key === o.meal_type)
              return (
                <div key={o.id} className="px-5 py-3 flex items-center gap-3">
                  <div className={`w-8 h-8 ${st.bg} rounded-xl flex items-center justify-center flex-shrink-0`}>
                    {mt && <mt.icon size={14} className={st.color} />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-base font-semibold text-slate-800 dark:text-slate-100 break-words">{o.items}</div>
                    <div className="text-xs text-slate-400">{mt?.label} · {relativeTime(o.created_at)}</div>
                  </div>
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${st.bg} ${st.color} flex-shrink-0`}>{st.label}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Food preferences */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">My Food Likes and Dislikes</h2>
          <p className="text-base text-slate-500 dark:text-slate-400 mt-0.5">Tell the kitchen what you love and what to skip</p>
        </div>
        <div className="px-5 py-4 space-y-4">
          {dietProfile ? (
            <>
              {/* Diet type / allergens — read only; hidden once PointClickCare data can flow (Appendix A) */}
              {!portalHidesClinical(organization) && (dietProfile.diet_type || (dietProfile.allergens?.length > 0)) && (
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

              <div>
                <label className="flex items-center gap-2 text-base font-bold text-green-700 dark:text-green-400 mb-2">
                  <ThumbsUp size={20} /> Foods I Love
                </label>
                <textarea value={likes} onChange={e => setLikes(e.target.value)} rows={3}
                  placeholder="e.g. Chicken soup, apple pie, sweet tea, scrambled eggs..."
                  className="w-full px-4 py-3 border-2 border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-green-400 resize-none" />
              </div>

              <div>
                <label className="flex items-center gap-2 text-base font-bold text-red-700 dark:text-red-400 mb-2">
                  <ThumbsDown size={20} /> Foods I Don't Like
                </label>
                <textarea value={dislikes} onChange={e => setDislikes(e.target.value)} rows={3}
                  placeholder="e.g. Liver, Brussels sprouts, spicy food..."
                  className="w-full px-4 py-3 border-2 border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-red-400 resize-none" />
              </div>

              <button onClick={handleSavePrefs} disabled={saving}
                className={`w-full py-3.5 rounded-xl text-base font-bold transition-all flex items-center justify-center gap-2 ${
                  saved ? 'bg-green-500 text-white' : 'bg-brand-600 hover:bg-brand-700 text-white'
                }`}>
                {saved ? <><CheckCircle2 size={20} /> Saved!</> : saving ? 'Saving...' : <><Save size={20} /> Save My Likes</>}
              </button>
            </>
          ) : (
            <div className="text-center py-6 text-slate-400">
              <UtensilsCrossed size={28} className="mx-auto mb-2 opacity-30" />
              <p className="text-sm">Your dietary profile hasn't been set up yet. Contact the dietary team to get started.</p>
            </div>
          )}
        </div>
      </div>

      {showOrderModal && resident && (
        <MealOrderModal
          resident={resident}
          profile={profile}
          orgId={orgId}
          onClose={() => setShowOrderModal(false)}
          onSaved={() => { setShowOrderModal(false); fetchDining() }}
        />
      )}
    </div>
  )
}

// ── Text size (saved on this device) ─────────────────────────
// Scales the whole portal through the root font size; reset when the portal closes.
const TEXT_SIZES = [
  { key: 'normal',  label: 'Normal',  pct: 100, sample: 'text-base' },
  { key: 'large',   label: 'Large',   pct: 115, sample: 'text-xl' },
  { key: 'largest', label: 'Largest', pct: 130, sample: 'text-2xl' },
]
const TEXT_SIZE_KEY = 'elderloop_resident_text_size'

function useTextSize() {
  const [size, setSize] = useState(() => {
    try { return localStorage.getItem(TEXT_SIZE_KEY) || 'normal' } catch { return 'normal' }
  })
  useEffect(() => {
    const pct = (TEXT_SIZES.find(s => s.key === size) || TEXT_SIZES[0]).pct
    document.documentElement.style.fontSize = pct === 100 ? '' : `${pct}%`
    try { localStorage.setItem(TEXT_SIZE_KEY, size) } catch { /* private mode */ }
  }, [size])
  useEffect(() => () => { document.documentElement.style.fontSize = '' }, [])
  return [size, setSize]
}

function TextSizePicker({ size, onChange }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-3">
      <div className="text-sm font-semibold text-slate-600 dark:text-slate-300 mb-2 px-1">Text size</div>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Text size">
        {TEXT_SIZES.map(s => (
          <button key={s.key} role="radio" aria-checked={size === s.key} onClick={() => onChange(s.key)}
            className={`flex flex-col items-center justify-end gap-0.5 py-2 rounded-xl border-2 transition-colors ${size === s.key ? 'border-brand-600 bg-brand-50 dark:bg-brand-950/50 text-brand-800 dark:text-brand-300' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}>
            <span className={`${s.sample} font-bold leading-none`}>A</span>
            <span className="text-sm font-medium">{s.label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

// Big "back to Home" bar shown at the top of every section
function SectionHeader({ icon: Icon, title, color, onHome }) {
  return (
    <div className="mt-4 mb-5">
      <button onClick={onHome}
        className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-300 dark:border-slate-600 text-base font-bold text-slate-700 dark:text-slate-200 hover:border-brand-500 shadow-sm">
        <ArrowLeft size={22} /> Back to Home
      </button>
      <h1 className="mt-4 text-2xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-3" style={{ fontFamily: '"Playfair Display", serif' }}>
        <span className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${color}`}><Icon size={24} /></span>
        {title}
      </h1>
    </div>
  )
}

const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

// ── Main Resident Portal ──────────────────────────────────────
export default function ResidentPortal() {
  const { profile, organization, orgModules, signOut } = useAuth()
  const navigate = useNavigate()

  const [resident, setResident]         = useState(null)
  const [announcements, setAnnouncements] = useState([])
  const [activities, setActivities]     = useState([])
  const [rsvps, setRsvps]               = useState(new Set())
  const [chapelServices, setChapelServices] = useState([])
  const [liveService, setLiveService]   = useState(null)
  const [workOrders, setWorkOrders]     = useState([])
  const [loading, setLoading]           = useState(true)
  const [tab, setTab]                   = useState('home')
  const [showWOModal, setShowWOModal]   = useState(false)
  const [showProfile, setShowProfile]   = useState(false)
  const [showFeedback, setShowFeedback] = useState(false)
  const [openWOs, setOpenWOs]           = useState(0)
  // Rides: the resident's own trips and ride requests only (RLS portal_scope on
  // trips / trip_requests, 20261022_trip_requests.sql)
  const [myTrips, setMyTrips]           = useState([])
  const [rideRequests, setRideRequests] = useState([])
  const [showRideModal, setShowRideModal] = useState(false)
  const hasRides = (orgModules || []).includes('transportation')
  const [textSize, setTextSize] = useTextSize()

  const orgId = organization?.id || profile?.organization_id

  useEffect(() => { if (profile?.id && orgId) fetchAll() }, [profile?.id, orgId])

  // Sections are history entries, so the phone's Back button returns to Home
  // instead of leaving the portal.
  useEffect(() => {
    const onPop = (e) => setTab(e.state?.rtab || 'home')
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const go = (key) => {
    const st = window.history.state || {}
    if (key === 'home') {
      if (st.rtab) window.history.back(); else setTab('home')
    } else {
      if (st.rtab) window.history.replaceState({ ...st, rtab: key }, '')
      else window.history.pushState({ ...st, rtab: key }, '')
      setTab(key)
    }
    window.scrollTo(0, 0)
  }

  async function fetchAll() {
    setLoading(true)
    const now = new Date().toISOString()
    const _today = new Date()
    const todayStr = `${_today.getFullYear()}-${String(_today.getMonth()+1).padStart(2,'0')}-${String(_today.getDate()).padStart(2,'0')}`
    const _next = new Date(Date.now() + 7*24*60*60*1000)
    const nextWeek = `${_next.getFullYear()}-${String(_next.getMonth()+1).padStart(2,'0')}-${String(_next.getDate()).padStart(2,'0')}`

    const [residentRes, annRes, actRes, chapRes, woRes, ilRes] = await Promise.all([
      // Find resident record linked to this auth user
      supabase.from('residents').select(RESIDENT_COLS)
        .eq('profile_id', profile.id).limit(1),
      supabase.from('announcements').select('*')
        .eq('organization_id', orgId).eq('is_active', true)
        .lte('starts_at', now).or(`expires_at.is.null,expires_at.gte.${now}`)
        .order('pinned', { ascending: false }).order('starts_at', { ascending: false }).limit(15),
      supabase.from('activities').select('*')
        .eq('organization_id', orgId).eq('is_active', true).eq('show_on_portal', true)
        .gte('start_date', todayStr).lte('start_date', nextWeek)
        .order('start_date').order('start_time').limit(20),
      supabase.from('chapel_services').select('*')
        .eq('organization_id', orgId).eq('is_active', true)
        .order('service_date', { ascending: false }).limit(20),
      supabase.from('work_orders').select('id,title,category,status,priority,wo_number,created_at')
        .eq('submitted_by', profile.id).eq('source', 'resident')
        .order('created_at', { ascending: false }).limit(20),
      supabase.from('il_cleaning_requests').select('id,request_notes,status,created_at')
        .eq('requested_by', profile.id).eq('source', 'resident')
        .order('created_at', { ascending: false }).limit(20),
    ])

    const residentRecord = (await withResidentDates(residentRes.data))?.[0] || null
    setResident(residentRecord)

    if (residentRecord) {
      const [tripRes, reqRes] = await Promise.all([
        supabase.from('trips').select('id,trip_date,pickup_time,return_time,appointment_type,provider_name,status')
          .eq('resident_id', residentRecord.id).gte('trip_date', todayStr)
          .order('trip_date').order('pickup_time').limit(20),
        supabase.from('trip_requests').select('*')
          .eq('requested_by', profile.id).order('requested_at', { ascending: false }).limit(20),
      ])
      setMyTrips(tripRes.data || [])
      setRideRequests(reqRes.data || [])
    }
    setAnnouncements(annRes.data || [])
    setActivities(actRes.data || [])

    if (residentRecord) {
      const { data: rsvpData } = await supabase.from('activity_rsvps').select('activity_id, occurrence_date').eq('resident_id', residentRecord.id)
      setRsvps(new Set((rsvpData || []).map(r => `${r.activity_id}|${r.occurrence_date}`)))
    }

    const svcs = chapRes.data || []
    setChapelServices(svcs)
    setLiveService(svcs.find(s => s.is_live) || null)

    const ilAsWO = (ilRes.data || []).map(r => ({
      id: r.id,
      title: r.request_notes || 'Housekeeping Request',
      category: 'housekeeping',
      status: IL_STATUS_TO_WO[r.status] || 'open',
      wo_number: null,
      created_at: r.created_at,
    }))
    const wos = [...(woRes.data || []), ...ilAsWO].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    setWorkOrders(wos)
    setOpenWOs(wos.filter(w => !['closed', 'cancelled'].includes(w.status)).length)

    setLoading(false)
  }

  const handleSignOut = async () => { await signOut(); navigate('/login') }

  const toggleRsvpLocal = (key) => {
    setRsvps(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key); else next.add(key)
      return next
    })
  }

  const today = new Date()
  const upcomingChapel = chapelServices
    .filter(s => new Date(s.service_date + 'T12:00:00') >= today)
    .slice(0, 3).reverse()
  const pastChapel = chapelServices
    .filter(s => new Date(s.service_date + 'T12:00:00') < today && s.recording_youtube_id)
    .slice(0, 5)

  const _t2 = new Date()
  const todayStr = `${_t2.getFullYear()}-${String(_t2.getMonth()+1).padStart(2,'0')}-${String(_t2.getDate()).padStart(2,'0')}`

  const todayActivities = activities.filter(a => a.start_date === todayStr)
  const laterActivities = activities.filter(a => a.start_date !== todayStr)

  // IL housekeeping requests, visits and cancelling (20261130_il_cleaning_portal.sql)
  const hasHousekeeping = (orgModules || []).includes('housekeeping') && resident?.care_level === 'independent'
  const mealOrdering = organization?.meal_ordering_enabled !== false
  const pendingRides = rideRequests.filter(r => r.status === 'pending').length

  // Home tiles = the portal's sections
  const SECTIONS = [
    { key: 'maintenance', label: 'Repairs',     hint: 'Report something broken', icon: Wrench,          color: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400', badge: openWOs, badgeLabel: 'open' },
    { key: 'dining',      label: 'Dining',      hint: mealOrdering ? 'Menu and meal delivery' : 'Menu and food likes', icon: UtensilsCrossed, color: 'bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-400' },
    { key: 'activities',  label: 'Activities',  hint: "This week's events",      icon: Calendar,        color: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400' },
    { key: 'chapel',      label: 'Chapel',      hint: liveService ? 'Live now' : 'Services and videos', icon: Church, color: 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-400' },
    hasRides && { key: 'rides', label: 'Rides', hint: 'Request a ride', icon: Car, color: 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400', badge: pendingRides, badgeLabel: 'waiting' },
    hasHousekeeping && { key: 'housekeeping', label: 'Housekeeping', hint: 'Cleaning visits', icon: SprayCan, color: 'bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-400' },
  ].filter(Boolean)
  const section = SECTIONS.find(s => s.key === tab)

  const cardCls = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm'
  const headBtnCls = 'flex flex-col items-center justify-center gap-0.5 min-w-[60px] px-2 py-1.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors'

  return (
    <div className="senior-portal min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-40">
        <div className="max-w-2xl mx-auto px-3 sm:px-4 py-1.5 flex items-center justify-between gap-2">
          <button onClick={() => go('home')} className="flex items-center gap-2 min-w-0" aria-label="Home">
            <div className="w-9 h-9 bg-brand-600 rounded-lg flex items-center justify-center overflow-hidden flex-shrink-0">
              <img src="/icon-192.png" alt="" className="w-full h-full object-cover" />
            </div>
            <span className="font-semibold text-slate-800 dark:text-slate-100 truncate hidden min-[420px]:block" style={{ fontFamily: '"Playfair Display", serif' }}>
              {organization?.name || 'ElderLoop'}
            </span>
          </button>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button onClick={() => setShowProfile(true)} className={headBtnCls}>
              <User size={22} /><span className="text-xs font-semibold">Account</span>
            </button>
            <button onClick={() => setShowFeedback(true)} className={headBtnCls}>
              <LifeBuoy size={22} /><span className="text-xs font-semibold">Help</span>
            </button>
            <button onClick={handleSignOut} className={headBtnCls}>
              <LogOut size={22} /><span className="text-xs font-semibold">Sign Out</span>
            </button>
          </div>
        </div>
      </div>

      {showProfile && <UserProfileModal onClose={() => setShowProfile(false)} />}
      {showFeedback && <FeedbackModal onClose={() => setShowFeedback(false)} />}

      <div className="max-w-2xl mx-auto px-4 pb-12">
        {loading ? (
          <div className="text-center py-20 text-lg text-slate-500">Loading...</div>
        ) : (
          <>
            {/* ── HOME ── */}
            {tab === 'home' && (
              <div className="space-y-5">
                {/* Greeting */}
                <div className="mt-6">
                  <h1 className="text-3xl font-bold text-slate-800 dark:text-slate-100" style={{ fontFamily: '"Playfair Display", serif' }}>
                    {greeting()}, {profile?.first_name}
                  </h1>
                  <p className="text-lg text-slate-600 dark:text-slate-300 mt-1">
                    {today.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
                  </p>
                  {resident && residentPlace(resident, { withUnit: true }) && (
                    <p className="flex items-center gap-1.5 text-base text-slate-500 dark:text-slate-400 mt-0.5">
                      <MapPin size={16} /> {residentPlace(resident, { withUnit: true })}
                    </p>
                  )}
                </div>

                {/* Live chapel banner */}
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
                <div className="grid grid-cols-2 gap-3">
                  {SECTIONS.map(s => {
                    const Icon = s.icon
                    return (
                      <button key={s.key} onClick={() => go(s.key)}
                        className={`${cardCls} relative p-4 min-h-[150px] text-left flex flex-col justify-between border-2 hover:border-brand-400 dark:hover:border-brand-600 active:scale-[0.98] transition-all`}>
                        <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${s.color}`}>
                          <Icon size={30} />
                        </div>
                        <div className="mt-3">
                          <div className="text-xl font-bold text-slate-800 dark:text-slate-100 leading-tight">{s.label}</div>
                          <div className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{s.hint}</div>
                        </div>
                        {s.badge > 0 && (
                          <span className="absolute top-3 right-3 px-2.5 py-1 bg-red-600 text-white text-sm font-bold rounded-full">
                            {s.badge} {s.badgeLabel}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>

                {/* Today's activities */}
                <div className={cardCls}>
                  <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                    <Sun size={22} className="text-amber-500" />
                    <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Today's Activities</h2>
                  </div>
                  {todayActivities.length === 0 ? (
                    <p className="px-5 py-5 text-base text-slate-500 dark:text-slate-400">Nothing on the calendar today.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {todayActivities.slice(0, 5).map(a => (
                        <div key={a.id} className="px-5 py-3.5 flex items-start gap-4">
                          <div className="w-24 flex-shrink-0 text-base font-bold text-brand-700 dark:text-brand-400">
                            {a.start_time ? fmt12(a.start_time) : 'All day'}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-lg font-semibold text-slate-800 dark:text-slate-100 break-words">{a.title}</div>
                            {a.location && <div className="text-base text-slate-500 dark:text-slate-400">{a.location}</div>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <button onClick={() => go('activities')}
                    className="w-full flex items-center justify-center gap-2 px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 text-base font-bold text-brand-700 dark:text-brand-400 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-b-2xl">
                    See this week's activities <ChevronRight size={20} />
                  </button>
                </div>

                {/* Today's menu */}
                {resident && <PortalMenu orgId={orgId} residentId={resident.id} careLevel={resident.care_level} todayOnly title="Today's Menu" />}

                {/* Announcements */}
                <div className="space-y-3">
                  <h2 className="flex items-center gap-2 text-xl font-bold text-slate-800 dark:text-slate-100 px-1 pt-1">
                    <Bell size={22} className="text-brand-600" /> Announcements
                  </h2>
                  {announcements.length === 0 ? (
                    <div className="text-center py-8 text-base text-slate-500 bg-white dark:bg-slate-900 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700">
                      No announcements right now.
                    </div>
                  ) : announcements.map(a => (
                    <div key={a.id} className={`${cardCls} p-5 ${a.pinned ? 'border-2 border-amber-300 dark:border-amber-800' : ''}`}>
                      {a.pinned && (
                        <div className="flex items-center gap-1.5 text-sm text-amber-700 dark:text-amber-400 font-bold mb-2">
                          <Star size={16} className="fill-amber-500 text-amber-500" /> Important
                        </div>
                      )}
                      <div className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-1.5 break-words">{a.title}</div>
                      <RichBody value={a.body} className="text-slate-700 dark:text-slate-300 text-base leading-relaxed" />
                      <div className="text-sm text-slate-500 dark:text-slate-400 mt-3">
                        Posted {new Date(a.starts_at).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                      </div>
                    </div>
                  ))}
                </div>

                <TextSizePicker size={textSize} onChange={setTextSize} />

                <p className="text-center text-base text-slate-500 dark:text-slate-400 px-4">
                  For an emergency, call the front desk or press your call button.
                </p>
              </div>
            )}

            {section && <SectionHeader icon={section.icon} title={section.label} color={section.color} onHome={() => go('home')} />}

            {/* ── MAINTENANCE ── */}
            {tab === 'maintenance' && (
              <div className="space-y-4">
                <button onClick={() => setShowWOModal(true)}
                  className="w-full flex items-center justify-center gap-2 py-4 bg-brand-600 hover:bg-brand-700 text-white text-lg font-bold rounded-2xl transition-colors shadow-sm">
                  <Plus size={24} /> Request a Repair
                </button>

                <div className="flex items-start gap-3 p-4 bg-red-50 dark:bg-red-950/30 border-2 border-red-200 dark:border-red-900 rounded-2xl">
                  <AlertCircle size={22} className="text-red-600 mt-0.5 flex-shrink-0" />
                  <p className="text-base font-semibold text-red-800 dark:text-red-300">For an emergency, call the front desk or press your call button.</p>
                </div>

                <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 px-1 pt-2">My requests</h2>
                {workOrders.length === 0 ? (
                  <div className="text-center py-10 text-base text-slate-500 bg-white dark:bg-slate-900 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 px-4">
                    You haven't asked for any repairs yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {workOrders.map(wo => {
                      const cfg = WO_STATUS[wo.status] || WO_STATUS.open
                      const Icon = cfg.icon
                      const cat = WO_CATEGORIES.find(c => c.key === wo.category)
                      return (
                        <div key={wo.id} className={`${cardCls} p-4`}>
                          <div className="flex items-start gap-3">
                            <div className={`w-11 h-11 ${cfg.bg} rounded-xl flex items-center justify-center flex-shrink-0`}>
                              <Icon size={22} className={cfg.color} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-lg font-semibold text-slate-800 dark:text-slate-100 break-words">{wo.title}</p>
                              <span className={`inline-block mt-1 text-sm font-bold px-2.5 py-0.5 rounded-full ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
                              <div className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 flex items-center gap-1.5 flex-wrap">
                                {cat && <span>{cat.emoji} {cat.label}</span>}
                                <span>·</span>
                                <span>Asked {relativeTime(wo.created_at)}</span>
                                {wo.wo_number != null && <><span>·</span><span>#{wo.wo_number}</span></>}
                              </div>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── HOUSEKEEPING (Independent Living) ── */}
            {tab === 'housekeeping' && resident && (
              <PortalHousekeeping resident={resident} source="resident" profile={profile} orgId={orgId} />
            )}

            {/* ── RIDES ── */}
            {tab === 'rides' && !resident && (
              <div className="text-center py-16 text-base text-slate-500">
                <Car size={36} className="mx-auto mb-3 opacity-40" />
                <p>Your account isn't linked to your resident record yet. Please call the front desk.</p>
              </div>
            )}
            {tab === 'rides' && resident && (
              <div className="space-y-4">
                <button onClick={() => setShowRideModal(true)}
                  className="w-full flex items-center justify-center gap-2 py-4 bg-brand-600 hover:bg-brand-700 text-white text-lg font-bold rounded-2xl transition-colors shadow-sm">
                  <Plus size={24} /> Request a Ride
                </button>
                <div>
                  <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 px-1 mb-2">My upcoming rides</h2>
                  {myTrips.length === 0 ? (
                    <div className="text-center py-8 text-base text-slate-500 bg-white dark:bg-slate-900 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700">No rides scheduled.</div>
                  ) : (
                    <div className="space-y-3">
                      {myTrips.map(t => (
                        <div key={t.id} className={`${cardCls} p-4 flex items-start gap-3`}>
                          <div className="w-11 h-11 bg-blue-50 dark:bg-blue-950/50 rounded-xl flex items-center justify-center flex-shrink-0"><Car size={22} className="text-blue-600" /></div>
                          <div className="flex-1 min-w-0">
                            <p className="text-lg font-semibold text-slate-800 dark:text-slate-100">
                              {new Date(t.trip_date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                            </p>
                            <p className="text-base text-slate-600 dark:text-slate-300 mt-0.5">
                              {t.pickup_time ? `Pickup at ${fmt12(t.pickup_time.slice(0, 5))}` : 'Pickup time to be set'}{t.provider_name ? ` · ${t.provider_name}` : ''}
                            </p>
                            {t.status !== 'scheduled' && <p className="text-sm text-slate-500 capitalize mt-0.5">{t.status.replace('_', ' ')}</p>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 px-1 mb-2">My requests</h2>
                  <TripRequestList requests={rideRequests} onChanged={fetchAll} emptyText="No ride requests yet." />
                </div>
              </div>
            )}

            {/* ── DINING ── */}
            {tab === 'dining' && resident && <DiningTab resident={resident} orgId={orgId} />}
            {tab === 'dining' && !resident && (
              <div className="text-center py-16 text-base text-slate-500">
                <UtensilsCrossed size={36} className="mx-auto mb-3 opacity-40" />
                <p>Your account isn't linked to your resident record yet. Please call the front desk.</p>
              </div>
            )}

            {/* ── ACTIVITIES ── */}
            {tab === 'activities' && (
              <div className="space-y-6">
                {activities.length === 0 ? (
                  <div className="text-center py-12 text-base text-slate-500 bg-white dark:bg-slate-900 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 px-4">
                    <Calendar size={36} className="mx-auto mb-3 opacity-40" />
                    <p className="font-semibold">No activities this week yet</p>
                    <p className="mt-1">Check back soon.</p>
                  </div>
                ) : (
                  <>
                    {todayActivities.length > 0 && (
                      <div>
                        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 px-1 mb-3 flex items-center gap-2">
                          <Sun size={22} className="text-amber-500" /> Today
                        </h2>
                        <div className="space-y-3">
                          {todayActivities.map(a => (
                            <div key={a.id} className={`${cardCls} border-l-[6px] p-4`} style={{ borderLeftColor: a.color || '#0c90e1' }}>
                              <div className="text-lg font-bold text-slate-800 dark:text-slate-100 break-words">{a.title}</div>
                              <div className="text-base font-semibold text-brand-700 dark:text-brand-400 mt-1">
                                {a.start_time ? fmt12(a.start_time) : 'All day'}
                                {a.end_time ? ` to ${fmt12(a.end_time)}` : ''}
                              </div>
                              {a.location && <div className="text-base text-slate-600 dark:text-slate-300">{a.location}</div>}
                              {a.description && <p className="text-base text-slate-600 dark:text-slate-300 mt-2 break-words">{a.description}</p>}
                              {resident && (
                                <div className="mt-3">
                                  <RSVPButton activity={a} occurrenceDate={a.start_date} resident={resident} profile={profile} orgId={orgId}
                                    isRSVPd={rsvps.has(`${a.id}|${a.start_date}`)}
                                    onToggled={() => toggleRsvpLocal(`${a.id}|${a.start_date}`)} large />
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {laterActivities.length > 0 && (
                      <div>
                        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 px-1 mb-3">Coming up this week</h2>
                        <div className="space-y-3">
                          {laterActivities.map(a => (
                            <div key={a.id} className={`${cardCls} border-l-[6px] p-4`} style={{ borderLeftColor: a.color || '#0c90e1' }}>
                              <div className="text-lg font-bold text-slate-800 dark:text-slate-100 break-words">{a.title}</div>
                              <div className="text-base font-semibold text-brand-700 dark:text-brand-400 mt-1">
                                {new Date(a.start_date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                                {a.start_time ? ` at ${fmt12(a.start_time)}` : ''}
                              </div>
                              {a.location && <div className="text-base text-slate-600 dark:text-slate-300">{a.location}</div>}
                              {a.description && <p className="text-base text-slate-600 dark:text-slate-300 mt-2 break-words">{a.description}</p>}
                              {resident && (
                                <div className="mt-3">
                                  <RSVPButton activity={a} occurrenceDate={a.start_date} resident={resident} profile={profile} orgId={orgId}
                                    isRSVPd={rsvps.has(`${a.id}|${a.start_date}`)}
                                    onToggled={() => toggleRsvpLocal(`${a.id}|${a.start_date}`)} large />
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* ── CHAPEL ── */}
            {tab === 'chapel' && (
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
                    </div>
                  </div>
                )}

                {upcomingChapel.length > 0 && (
                  <div className={cardCls}>
                    <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
                      <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Upcoming Services</h2>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {upcomingChapel.map(s => (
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

                <PastServicesList orgId={orgId} />

                {!liveService && upcomingChapel.length === 0 && pastChapel.length === 0 && (
                  <div className="text-center py-12 text-base text-slate-500 bg-white dark:bg-slate-900 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700">
                    <Church size={36} className="mx-auto mb-3 opacity-40" />
                    <p className="font-semibold">No chapel services scheduled</p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Ride and repair forms */}
      {showRideModal && resident && (
        <TripRequestModal resident={resident} onClose={() => setShowRideModal(false)}
          onSaved={() => { setShowRideModal(false); fetchAll() }} />
      )}
      {showWOModal && resident && (
        <MaintenanceModal
          resident={resident}
          profile={profile}
          orgId={orgId}
          onClose={() => setShowWOModal(false)}
          onSaved={() => { setShowWOModal(false); fetchAll() }}
        />
      )}
      {showWOModal && !resident && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 max-w-sm w-full text-center shadow-2xl">
            <AlertCircle size={36} className="text-amber-500 mx-auto mb-3" />
            <h3 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2">Account Not Linked</h3>
            <p className="text-base text-slate-600 dark:text-slate-300 mb-5">Your account isn't linked to your resident record yet. Please call the front desk.</p>
            <button onClick={() => setShowWOModal(false)} className="w-full py-3.5 bg-brand-600 text-white rounded-xl font-bold text-base">OK</button>
          </div>
        </div>
      )}
    </div>
  )
}
