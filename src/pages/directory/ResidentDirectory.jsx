import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { RESIDENT_COLS, withResidentDates } from '../../lib/residentPrivate'
import { useAuth } from '../../context/AuthContext'
import { CAPPED_PLANS } from '../../lib/planModules'
import LocationPickerButton, { fetchLocationPath } from '../../components/ui/LocationPickerButton'
import { residentPlace, splitRoomBed, joinRoomBed } from '../../lib/residentPlace'
import usePhiView from '../../hooks/usePhiView'
import {
  Plus, X, Edit2, Trash2, Search, Printer, Phone,
  Mail, MapPin, User, Heart, Stethoscope, Calendar,
  ChevronRight, Upload, Camera, Shield, Building2,
  AlertTriangle, Check, Wifi, WifiOff, Users
} from 'lucide-react'

const CARE_LEVELS = [
  { key: 'independent',    label: 'Independent Living',  color: 'bg-green-100 text-green-700 border-green-200 dark:bg-green-950/50 dark:text-green-400 dark:border-green-800' },
  { key: 'assisted',       label: 'Assisted Living',     color: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-400 dark:border-blue-800' },
  { key: 'memory_care',    label: 'Memory Care',         color: 'bg-purple-100 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-400 dark:border-purple-800' },
  { key: 'skilled_nursing',label: 'Skilled Nursing',     color: 'bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-400 dark:border-orange-800' },
  { key: 'rehab',          label: 'Rehab',               color: 'bg-cyan-100 text-cyan-700 border-cyan-200 dark:bg-cyan-950/50 dark:text-cyan-400 dark:border-cyan-800' },
]

const MEDICAL_TYPES = [
  { key: 'physician',   label: 'Primary Physician' },
  { key: 'specialist',  label: 'Specialist' },
  { key: 'dentist',     label: 'Dentist' },
  { key: 'pharmacy',    label: 'Pharmacy' },
  { key: 'hospital',    label: 'Hospital' },
  { key: 'other',       label: 'Other' },
]

const getCareLevel = (key) => CARE_LEVELS.find(c => c.key === key) || CARE_LEVELS[0]

const calcAge = (dob) => {
  if (!dob) return null
  const diff = Date.now() - new Date(dob).getTime()
  return Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25))
}

// ── Resident Print Card ────────────────────────────────────────
function PrintResidentCard({ resident, emergencyContacts, medicalContacts, orgName, onClose }) {
  const printRef = useRef()
  const handlePrint = () => {
    const win = window.open('', '_blank')
    win.document.write(`
      <html><head><title>${resident.first_name} ${resident.last_name} — Resident Profile</title>
      <style>
        body{font-family:Arial,sans-serif;padding:24px;font-size:12px;max-width:700px;margin:0 auto}
        h2{margin:0;font-size:18px;color:#1e293b}
        .sub{color:#64748b;font-size:12px;margin-bottom:16px}
        .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}
        .section{margin-bottom:14px}
        .section-title{font-weight:bold;font-size:10px;text-transform:uppercase;letter-spacing:0.5px;color:#64748b;border-bottom:1px solid #e2e8f0;padding-bottom:3px;margin-bottom:8px}
        .row{display:flex;gap:8px;margin-bottom:4px}
        .label{color:#94a3b8;min-width:100px;font-size:11px}
        .contact{border:1px solid #e2e8f0;border-radius:6px;padding:8px;margin-bottom:6px}
        .primary{border-color:#0c90e1;background:#f0f9ff}
        @media print{button{display:none}}
      </style></head>
      <body>
        <h2>${resident.first_name} ${resident.last_name}</h2>
        <div class="sub">${orgName} · ${getCareLevel(resident.care_level).label}${resident.room || resident.unit ? ` · ${residentPlace(resident, { withUnit: true })}` : ''}</div>
        <div class="grid">
          <div>
            <div class="section">
              <div class="section-title">Personal Information</div>
              ${resident.date_of_birth ? `<div class="row"><span class="label">Date of Birth</span><span>${new Date(resident.date_of_birth + 'T12:00:00').toLocaleDateString()} (Age ${calcAge(resident.date_of_birth)})</span></div>` : ''}
              ${resident.phone ? `<div class="row"><span class="label">Phone</span><span>${resident.phone}</span></div>` : ''}
              ${resident.email ? `<div class="row"><span class="label">Email</span><span>${resident.email}</span></div>` : ''}
              ${resident.admission_date ? `<div class="row"><span class="label">Admission</span><span>${new Date(resident.admission_date + 'T12:00:00').toLocaleDateString()}</span></div>` : ''}
              ${resident.building ? `<div class="row"><span class="label">Building</span><span>${resident.building}</span></div>` : ''}
            </div>
          </div>
          <div>
            <div class="section">
              <div class="section-title">Emergency Contacts</div>
              ${emergencyContacts.map(c => `
                <div class="contact ${c.is_primary ? 'primary' : ''}">
                  <strong>${c.name}</strong>${c.relationship ? ` (${c.relationship})` : ''}${c.is_primary ? ' ★ Primary' : ''}<br>
                  ${c.phone ? `📞 ${c.phone}` : ''}${c.alt_phone ? ` / ${c.alt_phone}` : ''}
                  ${c.email ? `<br>✉ ${c.email}` : ''}
                </div>`).join('') || '<p style="color:#94a3b8;font-size:11px">No emergency contacts on file</p>'}
            </div>
          </div>
        </div>
        <div class="section">
          <div class="section-title">Medical Contacts</div>
          <div class="grid">
            ${medicalContacts.map(c => `
              <div class="contact">
                <strong>${c.name}</strong> — ${MEDICAL_TYPES.find(t=>t.key===c.contact_type)?.label || c.contact_type}<br>
                ${c.practice ? `${c.practice}<br>` : ''}
                ${c.phone ? `📞 ${c.phone}` : ''}
                ${c.address ? `<br>📍 ${c.address}` : ''}
              </div>`).join('') || '<p style="color:#94a3b8;font-size:11px">No medical contacts on file</p>'}
          </div>
        </div>
        <div style="margin-top:16px;font-size:10px;color:#94a3b8;text-align:center;border-top:1px solid #e2e8f0;padding-top:8px">
          CONFIDENTIAL — ElderLoop Resident Directory · ${orgName} · Printed ${new Date().toLocaleDateString()}
        </div>
      </body></html>`)
    win.document.close()
    win.print()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">Print Resident Profile</h2>
          <button onClick={onClose} className="text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300"><X size={20} /></button>
        </div>
        <div className="px-6 py-5">
          <div className="flex items-center gap-4 p-4 bg-slate-50 dark:bg-slate-800 rounded-xl mb-4">
            <div className="w-12 h-12 rounded-full bg-brand-100 flex items-center justify-center text-brand-700 font-display font-bold text-lg flex-shrink-0">
              {resident.first_name[0]}
            </div>
            <div>
              <div className="font-semibold text-slate-800 dark:text-slate-100">{resident.first_name} {resident.last_name}</div>
              <div className="text-xs text-slate-400">{getCareLevel(resident.care_level).label}{resident.room ? ` · ${residentPlace(resident)}` : ''}</div>
            </div>
          </div>
          <div className="text-xs text-slate-500 space-y-1">
            <div className="flex justify-between"><span>Emergency contacts</span><span className="font-medium">{emergencyContacts.length}</span></div>
            <div className="flex justify-between"><span>Medical contacts</span><span className="font-medium">{medicalContacts.length}</span></div>
          </div>
        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 font-medium">Cancel</button>
          <button onClick={handlePrint}
            className="flex items-center gap-2 px-5 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg transition-colors">
            <Printer size={15} /> Print Profile
          </button>
        </div>
      </div>
    </div>
  )
}

// Change a portal login's sign-in email (change-user-email; Org Admin / Administrator).
// The new address is their login right away and the password stays the same.
function PortalEmailChange({ profileId, email, onChanged }) {
  const [value, setValue] = useState(null) // null = closed
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  async function save() {
    setBusy(true); setErr(''); setMsg('')
    const { data, error } = await supabase.functions.invoke('change-user-email', {
      body: { target_user_id: profileId, new_email: value },
    })
    setBusy(false)
    if (error || data?.success === false) { setErr(data?.error || error.message); return }
    setValue(null)
    setMsg('Changed. Same password; the old and new addresses were notified.')
    onChanged(data.email)
  }

  if (value === null) return (
    <>
      <button onClick={() => { setValue(email || ''); setMsg('') }}
        className="ml-2 text-xs text-brand-600 hover:text-brand-800 font-medium">Change</button>
      {msg && <span className="block text-xs text-green-600 mt-0.5">{msg}</span>}
    </>
  )
  return (
    <div className="mt-1.5 space-y-1.5">
      <input type="email" value={value} onChange={e => setValue(e.target.value)} autoFocus
        className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-500" />
      <p className="text-[11px] text-slate-400">Becomes their login right away. Password stays the same; no new setup needed.</p>
      {err && <p className="text-xs text-red-500">{err}</p>}
      <div className="flex gap-2 justify-end">
        <button onClick={() => { setValue(null); setErr('') }} disabled={busy} className="text-xs text-slate-500 px-2 py-1">Cancel</button>
        <button onClick={save} disabled={busy || !value.trim() || value.trim().toLowerCase() === (email || '').toLowerCase()}
          className="text-xs px-3 py-1 rounded-lg bg-brand-600 text-white font-medium disabled:opacity-50">
          {busy ? 'Changing…' : 'Change Email'}
        </button>
      </div>
    </div>
  )
}

// ── Resident Detail / Edit ─────────────────────────────────────
// limited: staff without contact access see only name, room/address, care level and phone
// (no emergency/medical contacts, family, or print); showDates: birth and admission date
// (resident_private_fields(): also every Nursing level and Property)
function ResidentDetail({ resident, canEdit, limited = false, showDates = !limited, onClose, onSave, onDelete, onReactivate }) {
  const { profile } = useAuth()
  const fileRef = useRef()
  const isNew = !resident
  const readOnly = !canEdit  // view-only users see all info but cannot modify
  const { organization } = useAuth()
  const [portalEmail,    setPortalEmail]    = useState('')
  const [showPortalForm, setShowPortalForm] = useState(false)
  const [portalSaving,   setPortalSaving]   = useState(false)
  const [portalError,    setPortalError]    = useState('')
  const [portalSuccess,  setPortalSuccess]  = useState('')
  // Linked profile email — resolved from resident.profile_id
  const [linkedEmail,    setLinkedEmail]    = useState(resident?.profiles?.email || '')
  // Same people enable-resident-portal / enable-family-portal / change-user-email allow
  const canChangePortalEmail = ['org_admin', 'ceo', 'super_admin'].includes(profile?.role)

  // Re-resolve if resident changes
  useEffect(() => {
    if (resident?.profile_id && !linkedEmail) {
      supabase.from('profiles').select('email').eq('id', resident.profile_id).limit(1)
        .then(({ data }) => { if (data?.[0]?.email) setLinkedEmail(data[0].email) })
    }
  }, [resident?.profile_id])

  const handleEnablePortal = async () => {
    if (!portalEmail.trim()) { setPortalError('Email address is required'); return }
    setPortalSaving(true); setPortalError(''); setPortalSuccess('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const fnUrl = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '') + '/functions/v1/enable-resident-portal'
      const res = await fetch(fnUrl, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'enable', email: portalEmail.trim().toLowerCase(), resident_id: resident.id, organization_id: organization.id })
      })
      const result = await res.json()
      if (!result.success) {
        setPortalError(typeof result.error === 'string' ? result.error : `Error: ${res.status} — ${JSON.stringify(result)}`)
        setPortalSaving(false); return
      }
      setLinkedEmail(portalEmail.trim().toLowerCase())
      setShowPortalForm(false)
      setPortalEmail('')
      setPortalSuccess('Portal access enabled — welcome email sent!')
      setTimeout(() => setPortalSuccess(''), 5000)
    } catch (err) {
      setPortalError(`Request failed: ${err.message}`)
    }
    setPortalSaving(false)
  }

  const handleRemovePortal = async () => {
    if (!confirm('Remove portal access for this resident? They will no longer be able to log in.')) return
    setPortalSaving(true)
    const { data: { session } } = await supabase.auth.getSession()
    const fnUrl2 = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '') + '/functions/v1/enable-resident-portal'
    await fetch(fnUrl2, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'disable', resident_id: resident.id })
    })
    setPortalSaving(false)
    setLinkedEmail('')
  }

  // ── Family access state ──────────────────────────────────────
  const [familyLinks,    setFamilyLinks]    = useState([])
  const [showFamilyForm, setShowFamilyForm] = useState(false)
  const [familyForm,     setFamilyForm]     = useState({ email: '', first_name: '', last_name: '', relationship: '', is_primary: false, can_view_medical: true, can_view_dietary: true, can_view_activities: true })
  const [familySaving,   setFamilySaving]   = useState(false)
  const [familyError,    setFamilyError]    = useState('')
  const [familySuccess,  setFamilySuccess]  = useState('')
  const setFf = (k, v) => setFamilyForm(f => ({ ...f, [k]: v }))

  useEffect(() => {
    if (resident?.id) fetchFamilyLinks()
  }, [resident?.id])

  async function fetchFamilyLinks() {
    const { data } = await supabase
      .from('family_resident_links')
      .select('id, relationship, is_primary, can_view_medical, can_view_dietary, can_view_activities, profiles:family_user_id(id, first_name, last_name, email)')
      .eq('resident_id', resident.id)
    setFamilyLinks(data || [])
  }

  const handleAddFamily = async () => {
    if (!familyForm.email.trim() || !familyForm.first_name.trim()) { setFamilyError('Email and first name are required.'); return }
    setFamilySaving(true); setFamilyError('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const fnUrl = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '') + '/functions/v1/enable-family-portal'
      const res = await fetch(fnUrl, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'enable', resident_id: resident.id, organization_id: organization.id, ...familyForm, email: familyForm.email.trim().toLowerCase() })
      })
      const result = await res.json()
      if (!result.success) { setFamilyError(typeof result.error === 'string' ? result.error : 'Failed to add family access.'); setFamilySaving(false); return }
      setFamilySuccess(result.existing_account ? 'Family member linked — they already had an account.' : 'Family member added — welcome email sent!')
      setFamilyForm({ email: '', first_name: '', last_name: '', relationship: '', is_primary: false, can_view_medical: true, can_view_dietary: true, can_view_activities: true })
      setShowFamilyForm(false)
      fetchFamilyLinks()
      setTimeout(() => setFamilySuccess(''), 5000)
    } catch (err) { setFamilyError('Request failed: ' + err.message) }
    setFamilySaving(false)
  }

  const handleRemoveFamily = async (linkId) => {
    if (!confirm("Remove this family member's access to this resident?")) return
    const { data: { session } } = await supabase.auth.getSession()
    const fnUrl = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '') + '/functions/v1/enable-family-portal'
    await fetch(fnUrl, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'remove', link_id: linkId })
    })
    fetchFamilyLinks()
  }

  const [form, setForm] = useState({
    first_name:         resident?.first_name         || '',
    middle_name:        resident?.middle_name        || '',
    last_name:          resident?.last_name          || '',
    date_of_birth:      resident?.date_of_birth      || '',
    phone:              resident?.phone              || '',
    // Contact email only; it never gives portal access (that login's email is on profiles)
    email:              resident?.email              || '',
    // Room and bed are saved together as "103-1", PointClickCare's room-bed
    ...splitRoomBed(resident?.room || '', resident?.care_level || 'independent'),
    unit:               resident?.unit               || '',
    building:           resident?.building           || '',
    // Place in the Locations tree; new work orders fill it in when this resident is picked
    location_id:        resident?.location_id        || null,
    admission_date:     resident?.admission_date     || '',
    care_level:         resident?.care_level         || 'independent',
    photo_url:          resident?.photo_url          || '',
    show_in_directory:  resident?.show_in_directory  ?? false,
    // Text consent; the database stamps who recorded it and when (residents_sms_opt_in_stamp)
    sms_opt_in:         resident?.sms_opt_in         ?? false,
  })
  const [locationPath, setLocationPath] = useState('')
  useEffect(() => {
    if (resident?.location_id) fetchLocationPath(resident.location_id).then(setLocationPath)
  }, [resident?.location_id])
  const pickLocation = (loc) => {
    setLocationPath(loc?.path || '')
    setForm(f => {
      const parts = (loc?.path || '').split(' > ')
      return {
        ...f,
        location_id: loc?.id || null,
        // Fill in room / building only when they're empty
        room:     f.room     || (loc ? parts.at(-1) : ''),
        building: f.building || (loc && parts.length > 1 ? parts[0] : ''),
      }
    })
  }
  const [emergencyContacts, setEmergencyContacts] = useState([])
  const [medicalContacts, setMedicalContacts]     = useState([])
  const [tab, setTab]         = useState('info')
  const [saving, setSaving]   = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError]     = useState('')
  const [showPrint, setShowPrint] = useState(false)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  useEffect(() => {
    if (resident?.id) {
      fetchContacts()
    }
  }, [resident?.id])
  // HIPAA view log: emergency/medical contacts and private dates (only shown when not limited)
  usePhiView('resident_contacts', resident?.id || null, { enabled: !!resident?.id && !limited })

  async function fetchContacts() {
    const [ecRes, mcRes] = await Promise.all([
      supabase.from('resident_emergency_contacts').select('*').eq('resident_id', resident.id).order('is_primary', { ascending: false }).order('sort_order'),
      supabase.from('resident_medical_contacts').select('*').eq('resident_id', resident.id).order('sort_order'),
    ])
    setEmergencyContacts(ecRes.data || [])
    setMedicalContacts(mcRes.data || [])
  }

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    const ext  = file.name.split('.').pop()
    const path = `residents/${profile.organization_id}/${Date.now()}.${ext}`
    const { error: upErr } = await supabase.storage.from('announcement-images').upload(path, file)
    if (upErr) { setError('Photo upload failed'); setUploading(false); return }
    const { data } = supabase.storage.from('announcement-images').getPublicUrl(path)
    set('photo_url', data.publicUrl)
    setUploading(false)
  }

  const handleSaveInfo = async () => {
    if (!form.first_name.trim() || !form.last_name.trim()) { setError('First and last name required'); return }
    const email = form.email.trim().toLowerCase()
    if (email && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email)) { setError('Check the email address. It should look like name@example.com.'); return }
    setError('')
    setSaving(true)
    const { bed, ...fields } = form
    const payload = {
      ...fields,
      email: email || null,
      room: joinRoomBed(form.room, bed, form.care_level),
      organization_id: profile.organization_id,
      date_of_birth:  form.date_of_birth  || null,
      admission_date: form.admission_date || null,
      is_active: true,
    }
    let err, data
    if (resident?.id) {
      ({ error: err } = await supabase.from('residents').update(payload).eq('id', resident.id))
    } else {
      ({ data, error: err } = await supabase.from('residents').insert(payload).select('id').single())
    }
    if (err) { setError(err.message); setSaving(false); return }
    setSaving(false)
    onSave(data?.id || resident?.id)
  }

  // Emergency contact helpers
  const addEmergencyContact = async () => {
    if (!resident?.id) { await handleSaveInfo(); return }
    const { error: err } = await supabase.from('resident_emergency_contacts').insert({
      resident_id: resident.id, name: 'New Contact',
      is_primary: emergencyContacts.length === 0, sort_order: emergencyContacts.length
    })
    if (err) setError(err.message)
    fetchContacts()
  }

  // Contact fields update on screen as you type and save once when the field
  // loses focus. Saving every keystroke queued one UPDATE per character on the
  // same row (plus an ePHI audit row each); they piled up behind the row lock,
  // hit the statement timeout, and the typed text was lost.
  const dirtyFields = useRef(new Set())
  const editContact = (setList) => (id, field, val) => {
    dirtyFields.current.add(`${id}:${field}`)
    setList(list => list.map(c => c.id === id ? { ...c, [field]: val } : c))
  }
  const pendingSaves = useRef([])
  const saveContact = (table) => (id, field, val) => {
    if (!dirtyFields.current.delete(`${id}:${field}`)) return
    const save = supabase.from(table).update({ [field]: val }).eq('id', id)
      .then(({ error: err }) => { if (err) setError(err.message) })
    pendingSaves.current.push(save)
  }
  // Clicking Done/X blurs the field first, so wait for that save before the
  // directory reloads
  const close = async () => { await Promise.all(pendingSaves.current); onClose() }

  const updateEC = editContact(setEmergencyContacts)
  const saveEC   = saveContact('resident_emergency_contacts')

  const deleteEC = async (id) => {
    await supabase.from('resident_emergency_contacts').delete().eq('id', id)
    fetchContacts()
  }

  const setPrimaryEC = async (id) => {
    await supabase.from('resident_emergency_contacts').update({ is_primary: false }).eq('resident_id', resident.id)
    await supabase.from('resident_emergency_contacts').update({ is_primary: true }).eq('id', id)
    fetchContacts()
  }

  // Medical contact helpers
  const addMedicalContact = async () => {
    if (!resident?.id) return
    const { error: err } = await supabase.from('resident_medical_contacts').insert({
      resident_id: resident.id, name: 'New Contact',
      contact_type: 'physician', sort_order: medicalContacts.length
    })
    if (err) setError(err.message)
    fetchContacts()
  }

  const updateMC = editContact(setMedicalContacts)
  const saveMC   = saveContact('resident_medical_contacts')

  const deleteMC = async (id) => {
    await supabase.from('resident_medical_contacts').delete().eq('id', id)
    fetchContacts()
  }

  const age = calcAge(form.date_of_birth)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <div className="flex items-center gap-3">
            {form.photo_url ? (
              <img src={form.photo_url} alt="" className="w-10 h-10 rounded-full object-cover flex-shrink-0" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-brand-100 flex items-center justify-center text-brand-700 font-display font-bold flex-shrink-0">
                {form.first_name?.[0] || '?'}
              </div>
            )}
            <div>
              <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">
                {isNew ? 'Add Resident' : `${form.first_name} ${form.last_name}`}
              </h2>
              {!isNew && age && showDates && <p className="text-xs text-slate-400">Age {age}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!isNew && !limited && (
              <button onClick={() => setShowPrint(true)}
                className="p-2 text-slate-400 hover:text-brand-600 rounded-lg hover:bg-brand-50 transition-colors">
                <Printer size={16} />
              </button>
            )}
            <button onClick={close} className="text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300"><X size={20} /></button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 px-6 pt-3 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          {[
            { key: 'info',      label: 'Info',              icon: User },
            { key: 'emergency', label: 'Emergency Contacts', icon: AlertTriangle },
            { key: 'medical',   label: 'Medical Contacts',  icon: Stethoscope },
          ].filter(t => !limited || t.key === 'info').map(t => {
            const Icon = t.icon
            return (
              <button key={t.key} onClick={() => setTab(t.key)}
                className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-all -mb-px ${tab === t.key ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}>
                <Icon size={14} />{t.label}
              </button>
            )
          })}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {error && <div className="mb-4 px-4 py-2 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-red-700 dark:text-red-400 text-sm">{error}</div>}

          {/* INFO TAB */}
          {tab === 'info' && (
            <fieldset disabled={readOnly} className="space-y-4 disabled:opacity-75">
              {/* Photo */}
              <div className="flex items-center gap-4">
                <div className="relative">
                  {form.photo_url ? (
                    <img src={form.photo_url} alt="" className="w-20 h-20 rounded-2xl object-cover border border-slate-200 dark:border-slate-700" />
                  ) : (
                    <div className="w-20 h-20 rounded-2xl bg-brand-100 flex items-center justify-center text-brand-700 font-display font-bold text-3xl border border-slate-200 dark:border-slate-700">
                      {form.first_name?.[0] || '?'}
                    </div>
                  )}
                  {!readOnly && (
                    <button onClick={() => fileRef.current.click()}
                      className="absolute -bottom-2 -right-2 w-7 h-7 bg-brand-600 text-white rounded-full flex items-center justify-center shadow hover:bg-brand-700 transition-colors">
                      <Camera size={13} />
                    </button>
                  )}
                  <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} disabled={readOnly} />
                </div>
                <div className="text-xs text-slate-400">
                  {uploading ? 'Uploading...' : 'Click the camera to upload a photo'}
                </div>
              </div>

              {/* Name */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">First Name *</label>
                  <input value={form.first_name} onChange={e => set('first_name', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Middle</label>
                  <input value={form.middle_name} onChange={e => set('middle_name', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Last Name *</label>
                  <input value={form.last_name} onChange={e => set('last_name', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>
              </div>

              {/* DOB + Phone */}
              <div className="grid grid-cols-2 gap-3">
                {showDates && <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Date of Birth</label>
                  <input type="date" value={form.date_of_birth} onChange={e => set('date_of_birth', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                  {age && <p className="text-xs text-slate-400 mt-1">Age {age}</p>}
                </div>}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Phone</label>
                  <input value={form.phone} onChange={e => set('phone', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                    placeholder="Resident's phone" />
                </div>
              </div>

              <div>
                <label htmlFor="resident-email" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Email</label>
                <input id="resident-email" type="email" value={form.email} onChange={e => set('email', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                  placeholder="Resident's email (optional)" />
                <p className="text-xs text-slate-400 mt-1">For contact only. This doesn't turn on portal access or send an email.</p>
              </div>

              {/* Text-message consent (send-broadcast texts only residents with this on) */}
              <label className="flex items-start gap-2.5 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input type="checkbox" checked={form.sms_opt_in} onChange={e => set('sms_opt_in', e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
                <span className="text-sm text-slate-700 dark:text-slate-300">
                  Agreed to receive community announcements by text at this phone number
                  <span className="block text-xs text-slate-400 mt-0.5">
                    Check only if the resident or their representative agreed, for example on move-in paperwork.
                    They can reply STOP to any text to opt out.
                    {resident?.sms_opt_in && resident?.sms_opt_in_at && ` Recorded ${new Date(resident.sms_opt_in_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.`}
                  </span>
                </span>
              </label>

              {/* Location */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Location</label>
                <LocationPickerButton
                  value={form.location_id ? { id: form.location_id, path: locationPath } : null}
                  onChange={pickLocation} />
                <p className="text-xs text-slate-400 mt-1">Where this resident lives in the Locations list. New work orders fill it in when this resident is chosen.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {form.care_level === 'independent' ? (
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">House / Apt #</label>
                    <input value={form.room} onChange={e => set('room', e.target.value)} placeholder="e.g. 36"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                  </div>
                ) : (
                  <div className="grid grid-cols-[1fr_5rem] gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Room</label>
                      <input value={form.room} onChange={e => set('room', e.target.value)} placeholder="e.g. 103"
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Bed</label>
                      <select value={form.bed} onChange={e => set('bed', e.target.value)} title="Saved as room-bed, e.g. 103-1, to match PointClickCare"
                        className="w-full px-2 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500">
                        <option value="">—</option>
                        <option value="1">1</option>
                        <option value="2">2</option>
                      </select>
                    </div>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">{form.care_level === 'independent' ? 'Street / Building' : 'Unit'}</label>
                  <input value={form.unit} onChange={e => set('unit', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Building</label>
                  <input value={form.building} onChange={e => set('building', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>
              </div>

              {/* Care level + Admission */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Care Level</label>
                  <div className="space-y-1.5">
                    {CARE_LEVELS.map(c => (
                      <button key={c.key} onClick={() => set('care_level', c.key)}
                        className={`w-full text-left px-3 py-2 rounded-lg border text-xs font-medium transition-all ${form.care_level === c.key ? c.color + ' ring-2 ring-offset-1 ring-brand-400' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300'}`}>
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
                {showDates && <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Admission Date</label>
                  <input type="date" value={form.admission_date} onChange={e => set('admission_date', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>}
              </div>

              {/* Portal Access */}
              {!isNew && canEdit && (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {linkedEmail ? <Wifi size={15} className="text-green-500" /> : <WifiOff size={15} className="text-slate-400" />}
                      <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Resident Portal Access</span>
                    </div>
                    {linkedEmail ? (
                      <button onClick={handleRemovePortal} disabled={portalSaving}
                        className="text-xs text-red-500 hover:text-red-700 font-medium transition-colors">
                        {portalSaving ? 'Removing...' : 'Remove Access'}
                      </button>
                    ) : (
                      <button onClick={() => { setPortalEmail(v => v || form.email.trim()); setShowPortalForm(v => !v) }}
                        className="text-xs text-brand-600 hover:text-brand-800 font-medium transition-colors">
                        {showPortalForm ? 'Cancel' : '+ Enable Access'}
                      </button>
                    )}
                  </div>

                  {linkedEmail ? (
                    <div className="text-xs text-green-700 dark:text-green-400">
                      Active · <span className="font-mono break-all">{linkedEmail}</span>
                      {canChangePortalEmail && resident?.profile_id && (
                        <PortalEmailChange profileId={resident.profile_id} email={linkedEmail} onChanged={setLinkedEmail} />
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">No portal account — resident cannot log in yet.</p>
                  )}

                  {showPortalForm && !linkedEmail && (
                    <div className="pt-2 space-y-2">
                      <input
                        value={portalEmail}
                        onChange={e => setPortalEmail(e.target.value)}
                        placeholder="Resident's email address"
                        type="email"
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                      />
                      {portalError && <p className="text-xs text-red-500">{portalError}</p>}
                      <button onClick={handleEnablePortal} disabled={portalSaving}
                        className="w-full py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-medium rounded-lg transition-colors">
                        {portalSaving ? 'Setting up...' : 'Send Welcome Email'}
                      </button>
                    </div>
                  )}

                  {portalSuccess && <p className="text-xs text-green-600 font-medium">{portalSuccess}</p>}
                </div>
              )}

              {/* Family Portal Access */}
              {!isNew && !limited && (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Users size={15} className="text-slate-400" />
                      <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Family Portal Access</span>
                    </div>
                    {canEdit && (
                      <button onClick={() => setShowFamilyForm(v => !v)}
                        className="text-xs text-brand-600 hover:text-brand-800 font-medium transition-colors">
                        {showFamilyForm ? 'Cancel' : '+ Add Family Member'}
                      </button>
                    )}
                  </div>

                  {familyLinks.length === 0 && !showFamilyForm && (
                    <p className="text-xs text-slate-400">No family members have portal access yet.</p>
                  )}

                  {familyLinks.length > 0 && (
                    <div className="space-y-2">
                      {familyLinks.map(link => {
                        const p = link.profiles
                        return (
                          <div key={link.id} className="flex items-start justify-between py-1.5 px-2 bg-white dark:bg-slate-900 rounded-lg border border-slate-100 dark:border-slate-800">
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                {p?.first_name} {p?.last_name}
                                {link.is_primary && <span className="ml-1.5 text-[10px] text-brand-600 font-semibold">PRIMARY</span>}
                              </div>
                              <div className="text-xs text-slate-400 break-all">
                                {p?.email}{link.relationship ? ` · ${link.relationship}` : ''}
                                {canChangePortalEmail && p?.id && (
                                  <PortalEmailChange profileId={p.id} email={p.email} onChanged={() => fetchFamilyLinks()} />
                                )}
                              </div>
                            </div>
                            {canEdit && (
                              <button onClick={() => handleRemoveFamily(link.id)}
                                className="text-xs text-red-400 hover:text-red-600 transition-colors ml-2">Remove</button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {showFamilyForm && canEdit && (
                    <div className="pt-2 space-y-2 border-t border-slate-200 dark:border-slate-700">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs text-slate-500 mb-1">First Name *</label>
                          <input value={familyForm.first_name} onChange={e => setFf('first_name', e.target.value)}
                            placeholder="Jane" className="w-full px-3 py-1.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-500" />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-500 mb-1">Last Name</label>
                          <input value={familyForm.last_name} onChange={e => setFf('last_name', e.target.value)}
                            placeholder="Smith" className="w-full px-3 py-1.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-500" />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">Email *</label>
                        <input type="email" value={familyForm.email} onChange={e => setFf('email', e.target.value)}
                          placeholder="jane@email.com" className="w-full px-3 py-1.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-500" />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">Relationship</label>
                        <input value={familyForm.relationship} onChange={e => setFf('relationship', e.target.value)}
                          placeholder="e.g. Daughter, Son, Spouse" className="w-full px-3 py-1.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-500" />
                      </div>
                      <div className="flex items-center gap-4 flex-wrap">
                        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                          <input type="checkbox" checked={familyForm.is_primary} onChange={e => setFf('is_primary', e.target.checked)} className="accent-brand-600" />
                          Primary contact
                        </label>
                        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                          <input type="checkbox" checked={familyForm.can_view_medical} onChange={e => setFf('can_view_medical', e.target.checked)} className="accent-brand-600" />
                          Medical info
                        </label>
                        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                          <input type="checkbox" checked={familyForm.can_view_dietary} onChange={e => setFf('can_view_dietary', e.target.checked)} className="accent-brand-600" />
                          Dietary
                        </label>
                      </div>
                      {familyError && <p className="text-xs text-red-500">{familyError}</p>}
                      <button onClick={handleAddFamily} disabled={familySaving}
                        className="w-full py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-xs font-semibold rounded-lg transition-colors">
                        {familySaving ? 'Setting up...' : 'Send Family Portal Invite'}
                      </button>
                    </div>
                  )}

                  {familySuccess && <p className="text-xs text-green-600 font-medium">{familySuccess}</p>}
                </div>
              )}

              {/* Resident directory visibility */}
              <div className={`flex items-start gap-3 p-4 rounded-xl border transition-all ${readOnly ? 'cursor-default' : 'cursor-pointer'} ${form.show_in_directory ? 'bg-green-50 border-green-200 dark:bg-green-950/50 dark:border-green-800' : 'bg-slate-50 border-slate-200 dark:bg-slate-800 dark:border-slate-700'}`}
                onClick={() => !readOnly && set('show_in_directory', !form.show_in_directory)}>
                <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 mt-0.5 transition-all ${form.show_in_directory ? 'bg-green-500 border-green-500' : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'}`}>
                  {form.show_in_directory && <Check size={12} className="text-white" />}
                </div>
                <div>
                  <div className="text-sm font-medium text-slate-700 dark:text-slate-300">Show in Resident Directory</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    When checked, this resident's name and room will be visible to other residents in the portal. Phone, emergency contacts, and medical info are never shared.
                  </div>
                </div>
              </div>
            </fieldset>
          )}

          {/* EMERGENCY CONTACTS TAB */}
          {tab === 'emergency' && (
            <fieldset disabled={readOnly} className="space-y-3 disabled:opacity-75">
              {isNew && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-700 dark:text-amber-400">
                  Save the resident info first before adding contacts.
                </div>
              )}
              {emergencyContacts.map(c => (
                <div key={c.id} className={`p-4 rounded-2xl border ${c.is_primary ? 'bg-brand-50 border-brand-200' : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800'}`}>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Heart size={14} className={c.is_primary ? 'text-brand-600' : 'text-slate-400'} />
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wide">
                        {c.is_primary ? 'Primary Contact' : 'Contact'}
                      </span>
                    </div>
                    <div className="flex gap-1">
                      {!c.is_primary && (
                        <button onClick={() => setPrimaryEC(c.id)}
                          className="text-xs px-2 py-1 text-brand-600 hover:bg-brand-50 rounded-lg transition-colors">
                          Set Primary
                        </button>
                      )}
                      <button onClick={() => deleteEC(c.id)} className="p-1.5 text-slate-300 hover:text-red-500 rounded-lg transition-colors"><Trash2 size={13} /></button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input value={c.name} onChange={e => updateEC(c.id, 'name', e.target.value)} onBlur={e => saveEC(c.id, 'name', e.target.value)}
                      className="px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                      placeholder="Full name" />
                    <input value={c.relationship || ''} onChange={e => updateEC(c.id, 'relationship', e.target.value)} onBlur={e => saveEC(c.id, 'relationship', e.target.value)}
                      className="px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                      placeholder="Relationship (e.g. Son, Daughter)" />
                    <input value={c.phone || ''} onChange={e => updateEC(c.id, 'phone', e.target.value)} onBlur={e => saveEC(c.id, 'phone', e.target.value)}
                      className="px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                      placeholder="Primary phone" />
                    <input value={c.alt_phone || ''} onChange={e => updateEC(c.id, 'alt_phone', e.target.value)} onBlur={e => saveEC(c.id, 'alt_phone', e.target.value)}
                      className="px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                      placeholder="Alt phone" />
                    <input value={c.email || ''} onChange={e => updateEC(c.id, 'email', e.target.value)} onBlur={e => saveEC(c.id, 'email', e.target.value)}
                      className="col-span-2 px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                      placeholder="Email address" />
                  </div>
                </div>
              ))}
              {!isNew && (
                <button onClick={addEmergencyContact}
                  className="w-full py-3 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl text-sm text-slate-400 hover:border-brand-400 hover:text-brand-500 transition-colors flex items-center justify-center gap-2">
                  <Plus size={15} /> Add Emergency Contact
                </button>
              )}
            </fieldset>
          )}

          {/* MEDICAL CONTACTS TAB */}
          {tab === 'medical' && (
            <fieldset disabled={readOnly} className="space-y-3 disabled:opacity-75">
              {isNew && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-700 dark:text-amber-400">
                  Save the resident info first before adding contacts.
                </div>
              )}
              {medicalContacts.map(c => (
                <div key={c.id} className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between mb-3">
                    <Stethoscope size={14} className="text-slate-400" />
                    <button onClick={() => deleteMC(c.id)} className="p-1.5 text-slate-300 hover:text-red-500 rounded-lg transition-colors"><Trash2 size={13} /></button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={c.contact_type} onChange={e => { updateMC(c.id, 'contact_type', e.target.value); saveMC(c.id, 'contact_type', e.target.value) }}
                      className="px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500">
                      {MEDICAL_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
                    </select>
                    <input value={c.name} onChange={e => updateMC(c.id, 'name', e.target.value)} onBlur={e => saveMC(c.id, 'name', e.target.value)}
                      className="px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                      placeholder="Doctor / provider name" />
                    <input value={c.practice || ''} onChange={e => updateMC(c.id, 'practice', e.target.value)} onBlur={e => saveMC(c.id, 'practice', e.target.value)}
                      className="px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                      placeholder="Practice / clinic name" />
                    <input value={c.phone || ''} onChange={e => updateMC(c.id, 'phone', e.target.value)} onBlur={e => saveMC(c.id, 'phone', e.target.value)}
                      className="px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                      placeholder="Phone" />
                    <input value={c.address || ''} onChange={e => updateMC(c.id, 'address', e.target.value)} onBlur={e => saveMC(c.id, 'address', e.target.value)}
                      className="col-span-2 px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                      placeholder="Address" />
                    <input value={c.notes || ''} onChange={e => updateMC(c.id, 'notes', e.target.value)} onBlur={e => saveMC(c.id, 'notes', e.target.value)}
                      className="col-span-2 px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                      placeholder="Notes" />
                  </div>
                </div>
              ))}
              {!isNew && (
                <button onClick={addMedicalContact}
                  className="w-full py-3 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl text-sm text-slate-400 hover:border-brand-400 hover:text-brand-500 transition-colors flex items-center justify-center gap-2">
                  <Plus size={15} /> Add Medical Contact
                </button>
              )}
            </fieldset>
          )}
        </div>

        {/* Footer — only show save on info tab */}
        {tab === 'info' && !readOnly && (
          <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 flex-shrink-0">
            {isNew ? <div /> : resident.is_active === false ? (
              <button onClick={() => onReactivate(resident)}
                className="px-4 py-2 text-sm text-green-700 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-950/40 rounded-lg font-medium transition-colors">
                Reactivate Resident
              </button>
            ) : (
              <button onClick={() => onDelete(resident.id)}
                className="px-4 py-2 text-sm text-red-500 hover:bg-red-50 rounded-lg font-medium transition-colors">
                Deactivate Resident
              </button>
            )}
            <div className="flex gap-3">
              <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 font-medium">Cancel</button>
              <button onClick={handleSaveInfo} disabled={saving}
                className="px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-medium rounded-lg transition-colors">
                {saving ? 'Saving...' : isNew ? 'Add Resident' : 'Save Changes'}
              </button>
            </div>
          </div>
        )}
        {(tab !== 'info' || readOnly) && (
          <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end flex-shrink-0">
            <button onClick={close} className="px-5 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg transition-colors">
              {readOnly && tab === 'info' ? 'Close' : 'Done'}
            </button>
          </div>
        )}
      </div>

      {showPrint && resident && (
        <PrintResidentCard
          resident={{ ...resident, ...form }}
          emergencyContacts={emergencyContacts}
          medicalContacts={medicalContacts}
          orgName=""
          onClose={() => setShowPrint(false)} />
      )}
    </div>
  )
}

// ── Main Directory Page ────────────────────────────────────────
export default function ResidentDirectory() {
  const { organization, profile, canEdit, isOrgAdmin, hasAnyDepartmentLevel, hasDepartmentAccess } = useAuth()
  // Staff-level employees view only. Adding or changing residents takes Supervisor+
  // (role or any department level), the same rule as org_admins_manage_residents.
  const supervisorUp = hasAnyDepartmentLevel('supervisor')
  const canEditDirectory = isOrgAdmin || (canEdit('directory') && supervisorUp)
  // Emergency and medical contacts (and birth date, family): Nursing Supervisor+, all of
  // Social Services, Administration, the Administrator and Org Admins. Same rule as
  // can_see_resident_contacts() (20261111_resident_contacts_scope.sql).
  const canSeeContacts = isOrgAdmin || hasDepartmentAccess('nursing', 'supervisor')
    || hasDepartmentAccess('social_services', 'employee') || hasDepartmentAccess('administration', 'employee')
  // Birth and admission date: also every Nursing level and Property (can_see_resident_dates())
  const canSeeDates = canSeeContacts || hasDepartmentAccess('nursing', 'employee') || hasDepartmentAccess('property', 'employee')
  const [residents, setResidents]   = useState([])
  const [loading, setLoading]       = useState(true)
  const [search, setSearch]         = useState('')
  const [filterCare, setFilterCare] = useState('all')
  const [selected, setSelected]     = useState(null)
  const [showDetail, setShowDetail] = useState(false)
  const [limitHit, setLimitHit]     = useState(false)
  // Former residents: deactivated ones, shown only to people who can edit the directory so they can bring someone back
  const [showInactive, setShowInactive] = useState(false)
  const [inactiveCount, setInactiveCount] = useState(0)
  const [notice, setNotice]         = useState(null)

  useEffect(() => { if (organization) fetchResidents() }, [organization, showInactive])

  async function fetchResidents() {
    setLoading(true)
    const [{ data }, { count }] = await Promise.all([
      supabase.from('residents')
        .select(`${RESIDENT_COLS}, resident_emergency_contacts(id, name, is_primary, phone, relationship)`)
        .eq('organization_id', organization.id)
        .eq('is_active', !showInactive)
        .order('last_name').order('first_name'),
      supabase.from('residents').select('id', { count: 'exact', head: true })
        .eq('organization_id', organization.id).eq('is_active', false),
    ])
    setResidents(await withResidentDates(data))
    setInactiveCount(count || 0)
    setLoading(false)
  }

  const handleOpen   = (r) => { setSelected(r); setShowDetail(true) }
  const handleNew    = () => {
    // Only Starter/Essential have limits (pilot orgs may carry column defaults); the
    // trg_enforce_resident_limit trigger enforces the same rule server-side
    const limit = CAPPED_PLANS.includes(organization?.plan) ? organization?.resident_limit : null
    if (limit !== null && limit !== undefined && residents.length >= limit) {
      setLimitHit(true); return
    }
    setSelected(null); setShowDetail(true)
  }
  const handleSave   = () => { setShowDetail(false); setSelected(null); fetchResidents() }
  const handleDelete = async (id) => {
    if (!confirm('Deactivate this resident? They will be removed from the directory but their records will be retained.')) return
    await supabase.from('residents').update({ is_active: false }).eq('id', id)
    setShowDetail(false); setSelected(null)
    fetchResidents()
  }
  const handleReactivate = async (r) => {
    if (!confirm(`Reactivate ${r.first_name} ${r.last_name}? They will appear in the directory again with their records.`)) return
    setNotice(null)
    const { data, error } = await supabase.from('residents').update({ is_active: true }).eq('id', r.id).select('id')
    if (error || !data?.length) {
      // trg_enforce_resident_limit refuses this when a capped plan is full
      if (error && /limit/i.test(error.message)) { setShowDetail(false); setSelected(null); setLimitHit(true); return }
      setNotice({ err: error?.message || "You don't have permission to reactivate residents." })
      return
    }
    setShowDetail(false); setSelected(null)
    setNotice({ ok: `${r.first_name} ${r.last_name} is active again.` })
    if (showInactive) setShowInactive(false); else fetchResidents()
  }

  const filtered = residents.filter(r => {
    const matchSearch = !search || `${r.first_name} ${r.last_name} ${r.room} ${r.unit}`.toLowerCase().includes(search.toLowerCase())
    const matchCare   = filterCare === 'all' || r.care_level === filterCare
    return matchSearch && matchCare
  })

  // Group by care level
  const grouped = CARE_LEVELS.reduce((acc, c) => {
    const group = filtered.filter(r => (r.care_level || 'independent') === c.key)
    if (group.length) acc[c.key] = group
    return acc
  }, {})

  const stats = CARE_LEVELS.reduce((acc, c) => {
    acc[c.key] = residents.filter(r => (r.care_level || 'independent') === c.key).length
    return acc
  }, {})

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-800 dark:text-slate-100">{showInactive ? 'Former Residents' : 'Resident Directory'}</h1>
          <p className="text-slate-500 text-sm mt-0.5">
            {showInactive
              ? `${residents.length} deactivated resident${residents.length !== 1 ? 's' : ''}. Open one to reactivate them.`
              : `${residents.length} resident${residents.length !== 1 ? 's' : ''} on file`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canEditDirectory && (showInactive || inactiveCount > 0) && (
            <button onClick={() => { setShowInactive(v => !v); setSearch(''); setFilterCare('all'); setNotice(null) }}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl text-sm font-medium transition-colors">
              {showInactive ? 'Back to current residents' : `Former residents (${inactiveCount})`}
            </button>
          )}
          {canEditDirectory && !showInactive && (
            <button onClick={handleNew}
              className="flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-sm font-medium transition-colors">
              <Plus size={15} /> Add Resident
            </button>
          )}
        </div>
      </div>
      {notice && (
        <div className={`mb-4 px-4 py-3 rounded-xl text-sm ${notice.err ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300' : 'bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-300'}`}>
          {notice.err || notice.ok}
        </div>
      )}

      {/* Care level stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {CARE_LEVELS.map(c => (
          <button key={c.key} onClick={() => setFilterCare(filterCare === c.key ? 'all' : c.key)}
            className={`rounded-2xl p-4 text-left transition-all border-2 ${filterCare === c.key ? 'ring-2 ring-brand-400 border-brand-400' : 'border-transparent'} ${c.color.replace('text-', 'border-transparent bg-').split(' ')[0]} dark:bg-slate-900`}
            style={{ background: '' }}>
            <div className={`text-3xl font-display font-bold ${c.color.split(' ')[1]}`}>{stats[c.key] || 0}</div>
            <div className="text-slate-500 text-xs mt-1">{c.label}</div>
          </button>
        ))}
      </div>

      {/* Care level filter chips + search */}
      <div className="flex flex-wrap gap-2 mb-4">
        <div className="relative flex-1 min-w-48">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name, room, or unit..."
            className="w-full pl-9 pr-4 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
        </div>
        <button onClick={() => setFilterCare('all')}
          className={`px-3 py-2 rounded-xl border text-sm font-medium transition-colors ${filterCare === 'all' ? 'bg-brand-600 text-white border-brand-600' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}>
          All
        </button>
        {CARE_LEVELS.map(c => (
          <button key={c.key} onClick={() => setFilterCare(filterCare === c.key ? 'all' : c.key)}
            className={`px-3 py-2 rounded-xl border text-sm font-medium transition-colors ${filterCare === c.key ? 'bg-brand-600 text-white border-brand-600' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}>
            {c.label}
          </button>
        ))}
      </div>

      {/* Grid */}
      {loading ? (
        <div className="text-center py-16 text-slate-400">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-slate-400">
          <User size={40} className="mx-auto mb-3 opacity-30" />
          <p className="font-display text-lg">{showInactive ? 'No former residents found' : 'No residents found'}</p>
          <p className="text-sm mt-1">{showInactive ? 'Deactivated residents show up here.' : 'Click "Add Resident" to build the directory.'}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {Object.keys(grouped).map(careKey => {
            const careLevel = getCareLevel(careKey)
            return (
              <div key={careKey}>
                <div className="flex items-center gap-2 mb-3">
                  <span className={`text-xs font-semibold uppercase tracking-wide px-2.5 py-1 rounded-full border ${careLevel.color}`}>{careLevel.label}</span>
                  <span className="text-xs text-slate-400">{grouped[careKey].length} resident{grouped[careKey].length !== 1 ? 's' : ''}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {grouped[careKey].map(r => {
                    const primaryContact = r.resident_emergency_contacts?.find(c => c.is_primary) || r.resident_emergency_contacts?.[0]
                    const age = calcAge(r.date_of_birth)
                    return (
                      <div key={r.id}
                        onClick={() => handleOpen(r)}
                        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4 cursor-pointer hover:shadow-md hover:border-brand-200 transition-all group">
                        <div className="flex items-start gap-3">
                          {r.photo_url ? (
                            <img src={r.photo_url} alt="" className="w-12 h-12 rounded-xl object-cover flex-shrink-0" />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-brand-100 flex items-center justify-center text-brand-700 font-display font-bold text-xl flex-shrink-0">
                              {r.first_name[0]}
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="font-display font-semibold text-slate-800 dark:text-slate-100 group-hover:text-brand-700 transition-colors flex items-center gap-2">
                              {r.first_name} {r.last_name}
                              {r.show_in_directory && (
                                <span className="text-xs px-1.5 py-0.5 rounded-full bg-green-100 dark:bg-green-950/50 text-green-600 dark:text-green-400 border border-green-200 dark:border-green-800 font-medium flex-shrink-0">Public</span>
                              )}
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              {[residentPlace(r, { withUnit: true }), canSeeDates && age && `Age ${age}`].filter(Boolean).join(' · ')}
                            </div>
                          </div>
                          <ChevronRight size={15} className="text-slate-300 group-hover:text-brand-400 flex-shrink-0 mt-1 transition-colors" />
                        </div>

                        {r.phone && (
                          <div className="flex items-center gap-1.5 mt-2.5 text-xs text-slate-500">
                            <Phone size={11} className="text-slate-400" />{r.phone}
                          </div>
                        )}

                        {r.email && (
                          <div className="flex items-center gap-1.5 mt-1 text-xs text-slate-500 min-w-0">
                            <Mail size={11} className="text-slate-400 flex-shrink-0" /><span className="truncate">{r.email}</span>
                          </div>
                        )}

                        {primaryContact && (
                          <div className="mt-2 pt-2 border-t border-slate-50 dark:border-slate-800">
                            <div className="flex items-center gap-1.5 text-xs text-slate-400">
                              <Heart size={11} className="text-red-400 flex-shrink-0" />
                              <span className="truncate">{primaryContact.name}{primaryContact.relationship ? ` (${primaryContact.relationship})` : ''}</span>
                              {primaryContact.phone && <span className="text-slate-300 flex-shrink-0">· {primaryContact.phone}</span>}
                            </div>
                          </div>
                        )}

                        {canSeeContacts && !primaryContact && (
                          <div className="mt-2 pt-2 border-t border-slate-50 dark:border-slate-800">
                            <div className="flex items-center gap-1 text-xs text-amber-500">
                              <AlertTriangle size={11} /> No emergency contact on file
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {limitHit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-sm p-8 text-center">
            <div className="w-14 h-14 bg-amber-100 dark:bg-amber-950/50 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <AlertTriangle size={24} className="text-amber-600" />
            </div>
            <h2 className="font-display font-bold text-slate-800 dark:text-slate-100 text-lg mb-2">Resident Limit Reached</h2>
            <p className="text-slate-500 text-sm mb-1">
              Your <strong className="capitalize">{organization?.plan}</strong> plan is limited to <strong>{organization?.resident_limit} residents</strong>.
            </p>
            <p className="text-slate-500 text-sm mb-6">
              {organization?.plan === 'starter'
                ? 'Upgrade to Essential (up to 100), Plus (up to 200), or Professional (unlimited) to add more residents.'
                : organization?.plan === 'essential'
                  ? 'Upgrade to Plus (up to 200) or Professional (unlimited) to add more residents.'
                  : 'Upgrade to Professional for unlimited residents.'}
            </p>
            <div className="flex flex-col gap-2">
              <button onClick={() => { setLimitHit(false); window.location.href = '/app/admin?tab=billing' }}
                className="w-full py-3 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-xl transition-colors">
                View Upgrade Options
              </button>
              <button onClick={() => setLimitHit(false)}
                className="w-full py-2 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 text-sm transition-colors">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {showDetail && (
        <ResidentDetail
          resident={selected}
          canEdit={canEditDirectory}
          limited={!canSeeContacts}
          showDates={canSeeDates}
          onClose={() => { setShowDetail(false); setSelected(null); fetchResidents() }}
          onSave={handleSave}
          onDelete={handleDelete}
          onReactivate={handleReactivate} />
      )}
    </div>
  )
}
