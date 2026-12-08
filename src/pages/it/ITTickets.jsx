import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { useTierAccess } from '../../hooks/useTierAccess'
import {
  Plus, X, Search, Check, AlertTriangle, Monitor, Wifi,
  Printer, Phone, Server, Package, HelpCircle, Edit2,
  User, Calendar, Tag, MapPin, Wrench, Laptop, Tv,
  ToggleLeft, ToggleRight, ChevronRight, RefreshCw,
  ClipboardList, Box, AlertCircle, Clock, KeyRound, ScanLine
} from 'lucide-react'
import BarcodeScanner from '../supply/BarcodeScanner'
import ITAssetLabels from './ITAssetLabels'
import { daysUntil } from '../../lib/dates'
import { useSortable, SortTh } from '../../hooks/useSortable'

// ── Helpers ────────────────────────────────────────────────────
const fmtDate = (ts) => ts
  ? new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  : '—'
const fmtDateShort = (ts) => ts
  ? new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  : '—'

const STATUS_COLORS = {
  open:        'bg-blue-100 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-900',
  in_progress: 'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-900',
  waiting:     'bg-purple-100 dark:bg-purple-950/50 text-purple-700 dark:text-purple-400 border-purple-200 dark:border-purple-900',
  resolved:    'bg-green-100 dark:bg-green-950/50 text-green-700 dark:text-green-400 border-green-200 dark:border-green-900',
  closed:      'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700',
}
const STATUS_LABELS = {
  open: 'Open', in_progress: 'In Progress', waiting: 'Waiting',
  resolved: 'Resolved', closed: 'Closed',
}
const PRIORITY_COLORS = {
  low:    'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  normal: 'bg-blue-100 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-900',
  high:   'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-900',
  urgent: 'bg-red-100 dark:bg-red-950/50 text-red-700 dark:text-red-400 border-red-200 dark:border-red-900',
}
const ASSET_STATUS_COLORS = {
  active:  'bg-green-100 dark:bg-green-950/50 text-green-700 dark:text-green-400',
  retired: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400',
  repair:  'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400',
  missing: 'bg-red-100 dark:bg-red-950/50 text-red-700 dark:text-red-400',
  storage: 'bg-blue-100 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400',
}
const LICENSE_STATUS_COLORS = {
  active:    'bg-green-100 dark:bg-green-950/50 text-green-700 dark:text-green-400',
  expired:   'bg-red-100 dark:bg-red-950/50 text-red-700 dark:text-red-400',
  cancelled: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400',
}
const LICENSE_TYPES = [
  { value: 'subscription', label: 'Subscription' },
  { value: 'perpetual',    label: 'Perpetual' },
  { value: 'volume',       label: 'Volume License' },
  { value: 'trial',        label: 'Trial' },
  { value: 'open_source',  label: 'Open Source / Free' },
]
const BILLING_CYCLES = [
  { value: 'monthly',  label: 'Monthly' },
  { value: 'annual',   label: 'Annual' },
  { value: 'one_time', label: 'One-Time' },
]

// ── New Ticket Modal ───────────────────────────────────────────
function NewTicketModal({ orgId, userId, categories, assets, staffList, onClose, onSave }) {
  const [form, setForm] = useState({
    title: '', description: '', category: categories[0]?.value || 'other',
    priority: 'normal', asset_id: ''
  })
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSave = async () => {
    if (!form.title.trim()) { setError('Title is required'); return }
    setSaving(true)
    const { error: err } = await supabase.from('it_tickets').insert({
      organization_id: orgId,
      submitted_by:    userId,
      title:           form.title.trim(),
      description:     form.description || null,
      category:        form.category,
      priority:        form.priority,
      asset_id:        form.asset_id || null,
      status:          'open',
    })
    if (err) { setError(err.message); setSaving(false) } else onSave()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">Submit IT Ticket</h2>
          <button onClick={onClose}><X size={20} className="text-slate-400" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && <div className="px-4 py-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-red-700 dark:text-red-400 text-sm">{error}</div>}
          <div>
            <label className="label">Title</label>
            <input value={form.title} onChange={e => set('title', e.target.value)}
              placeholder="Brief description of the issue..."
              className="input w-full" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Category</label>
              <select value={form.category} onChange={e => set('category', e.target.value)} className="input w-full">
                {categories.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Priority</label>
              <select value={form.priority} onChange={e => set('priority', e.target.value)} className="input w-full">
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label">Related Asset (optional)</label>
            <select value={form.asset_id} onChange={e => set('asset_id', e.target.value)} className="input w-full">
              <option value="">No specific asset</option>
              {assets.map(a => <option key={a.id} value={a.id}>{a.asset_tag ? `[${a.asset_tag}] ` : ''}{a.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Details</label>
            <textarea value={form.description} onChange={e => set('description', e.target.value)}
              rows={3} placeholder="Error messages, steps to reproduce, urgency..."
              className="input w-full resize-none" />
          </div>
        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3 flex-shrink-0">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300">Cancel</button>
          <button onClick={handleSave} disabled={saving}
            className="px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-medium rounded-lg transition-colors">
            {saving ? 'Submitting...' : 'Submit Ticket'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Ticket Detail / Edit Modal ─────────────────────────────────
function TicketModal({ ticket, categories, assets, staffList, isAdmin, onClose, onSave }) {
  const [status,   setStatus]   = useState(ticket.status)
  const [assignee, setAssignee] = useState(ticket.assigned_to || '')
  const [notes,    setNotes]    = useState(ticket.resolution_notes || '')
  const [priority, setPriority] = useState(ticket.priority)
  const [saving,   setSaving]   = useState(false)
  const [error,    setError]    = useState('')

  const handleSave = async () => {
    setSaving(true); setError('')
    const { error: err } = await supabase.from('it_tickets').update({
      status, assigned_to: assignee || null, priority,
      resolution_notes: notes || null,
      resolved_at: ['resolved','closed'].includes(status) ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    }).eq('id', ticket.id)
    setSaving(false)
    if (err) { setError(err.message); return }
    onSave()
  }

  const catLabel = categories.find(c => c.value === ticket.category)?.label || ticket.category
  const relAsset = assets.find(a => a.id === ticket.asset_id)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <div className="flex-1 min-w-0 pr-4">
            <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100 truncate">{ticket.title}</h2>
            <div className="text-xs text-slate-400 mt-0.5">#{ticket.id.slice(-8).toUpperCase()} · {catLabel} · {fmtDate(ticket.created_at)}</div>
          </div>
          <button onClick={onClose}><X size={20} className="text-slate-400 flex-shrink-0" /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {error && <div className="px-4 py-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-red-700 dark:text-red-400 text-sm">{error}</div>}
          {ticket.description && (
            <div className="p-4 bg-slate-50 dark:bg-slate-800 rounded-xl text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{ticket.description}</div>
          )}

          <div className="flex items-center gap-2 text-xs text-slate-400">
            <User size={12} /> Submitted by {ticket.submitter?.first_name} {ticket.submitter?.last_name}
            {relAsset && <><span>·</span><Monitor size={12} /> {relAsset.name}</>}
          </div>

          {isAdmin ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Status</label>
                  <select value={status} onChange={e => setStatus(e.target.value)} className="input w-full">
                    {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Priority</label>
                  <select value={priority} onChange={e => setPriority(e.target.value)} className="input w-full">
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Assign To</label>
                <select value={assignee} onChange={e => setAssignee(e.target.value)} className="input w-full">
                  <option value="">Unassigned</option>
                  {staffList.map(s => (
                    <option key={s.id} value={s.id}>{s.first_name} {s.last_name} ({s.role?.replace('_',' ')})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Resolution Notes</label>
                <textarea value={notes} onChange={e => setNotes(e.target.value)}
                  rows={3} placeholder="What was done to resolve this?"
                  className="input w-full resize-none" />
              </div>
            </>
          ) : (
            <>
              <div className="flex gap-2 flex-wrap">
                <span className={`text-xs px-2.5 py-1 rounded-full border font-medium ${STATUS_COLORS[ticket.status]}`}>{STATUS_LABELS[ticket.status]}</span>
                <span className={`text-xs px-2.5 py-1 rounded-full border font-medium ${PRIORITY_COLORS[ticket.priority]}`}>{ticket.priority}</span>
              </div>
              {ticket.resolution_notes && (
                <div className="p-3 bg-green-50 dark:bg-green-950/50 border border-green-100 dark:border-green-900 rounded-xl text-sm text-green-800 dark:text-green-400">
                  <div className="font-semibold text-xs text-green-600 dark:text-green-400 mb-1">Resolution</div>
                  {ticket.resolution_notes}
                </div>
              )}
            </>
          )}
        </div>

        {isAdmin && (
          <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3 flex-shrink-0">
            <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300">Cancel</button>
            <button onClick={handleSave} disabled={saving}
              className="px-5 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg transition-colors">
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Asset Modal ────────────────────────────────────────────────
function AssetModal({ asset, orgId, assetTypes, locations, staffList, onClose, onSave }) {
  const isNew = !asset
  const [form, setForm] = useState(asset || {
    asset_tag: '', name: '', asset_type: assetTypes[0]?.value || 'desktop',
    make: '', model: '', serial_number: '', barcode: '',
    purchase_date: '', warranty_expiry: '',
    location: locations[0]?.value || '',
    assigned_to: '', status: 'active', notes: '',
  })
  const [saving, setSaving] = useState(false)
  const [showScan, setShowScan] = useState(false)
  const [error, setError] = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSave = async () => {
    if (!form.name.trim()) return
    setSaving(true); setError('')
    const payload = {
      organization_id: orgId,
      asset_tag:       form.asset_tag  || null,
      name:            form.name.trim(),
      asset_type:      form.asset_type,
      make:            form.make        || null,
      model:           form.model       || null,
      serial_number:   form.serial_number || null,
      barcode:         form.barcode     || null,
      purchase_date:   form.purchase_date  || null,
      warranty_expiry: form.warranty_expiry || null,
      location:        form.location    || null,
      assigned_to:     form.assigned_to || null,
      status:          form.status,
      notes:           form.notes       || null,
      updated_at:      new Date().toISOString(),
    }
    const { error: err } = isNew
      ? await supabase.from('it_assets').insert(payload)
      : await supabase.from('it_assets').update(payload).eq('id', asset.id)
    setSaving(false)
    if (err) { setError(err.message); return }
    onSave()
  }

  return (
    <>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">{isNew ? 'Add Asset' : 'Edit Asset'}</h2>
          <button onClick={onClose}><X size={20} className="text-slate-400" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && <div className="px-4 py-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-red-700 dark:text-red-400 text-sm">{error}</div>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Asset Tag</label>
              <input value={form.asset_tag || ''} onChange={e => set('asset_tag', e.target.value)}
                placeholder="e.g. SG-025" className="input w-full" />
            </div>
            <div>
              <label className="label">Asset Type</label>
              <select value={form.asset_type} onChange={e => set('asset_type', e.target.value)} className="input w-full">
                {assetTypes.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label">Asset Name *</label>
            <input value={form.name} onChange={e => set('name', e.target.value)}
              placeholder="e.g. Nursing Station PC #3" className="input w-full" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Make / Brand</label>
              <input value={form.make || ''} onChange={e => set('make', e.target.value)}
                placeholder="Dell, HP, Apple..." className="input w-full" />
            </div>
            <div>
              <label className="label">Model</label>
              <input value={form.model || ''} onChange={e => set('model', e.target.value)}
                placeholder="OptiPlex 7090..." className="input w-full" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Serial Number</label>
              <input value={form.serial_number || ''} onChange={e => set('serial_number', e.target.value)}
                className="input w-full" />
            </div>
            <div>
              <label className="label">Barcode</label>
              <div className="flex gap-1.5">
                <input value={form.barcode || ''} onChange={e => set('barcode', e.target.value)}
                  placeholder="Scan or type" className="input w-full" />
                <button type="button" onClick={() => setShowScan(true)}
                  className="flex-shrink-0 px-2.5 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-brand-600 hover:border-brand-300 rounded-lg transition-colors" title="Scan with camera">
                  <ScanLine size={15} />
                </button>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Purchase Date</label>
              <input type="date" value={form.purchase_date || ''} onChange={e => set('purchase_date', e.target.value)}
                className="input w-full" />
            </div>
            <div>
              <label className="label">Warranty Expires</label>
              <input type="date" value={form.warranty_expiry || ''} onChange={e => set('warranty_expiry', e.target.value)}
                className="input w-full" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Location</label>
              <select value={form.location || ''} onChange={e => set('location', e.target.value)} className="input w-full">
                <option value="">— Select —</option>
                {locations.map(l => <option key={l.value} value={l.label}>{l.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Status</label>
              <select value={form.status} onChange={e => set('status', e.target.value)} className="input w-full">
                <option value="active">Active</option>
                <option value="repair">In Repair</option>
                <option value="storage">In Storage</option>
                <option value="retired">Retired</option>
                <option value="missing">Missing</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label">Assigned To</label>
            <select value={form.assigned_to || ''} onChange={e => set('assigned_to', e.target.value)} className="input w-full">
              <option value="">Unassigned / Shared</option>
              {staffList.map(s => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Notes</label>
            <textarea value={form.notes || ''} onChange={e => set('notes', e.target.value)}
              rows={2} className="input w-full resize-none" />
          </div>
        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3 flex-shrink-0">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300">Cancel</button>
          <button onClick={handleSave} disabled={saving}
            className="px-5 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg transition-colors">
            {saving ? 'Saving...' : isNew ? 'Add Asset' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
    {showScan && (
      <BarcodeScanner title="Scan Asset Barcode"
        onScan={(code) => { set('barcode', code); setShowScan(false) }}
        onClose={() => setShowScan(false)} />
    )}
    </>
  )
}

// ── License Modal ────────────────────────────────────────────
function LicenseModal({ license, orgId, staffList, onClose, onSave }) {
  const isNew = !license
  const [form, setForm] = useState(license || {
    name: '', vendor: '', license_type: 'subscription', license_key: '',
    seats_total: '', seats_used: '', cost: '', billing_cycle: 'annual',
    purchase_date: '', renewal_date: '', assigned_to: '', status: 'active', notes: '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSave = async () => {
    if (!form.name.trim()) { setError('Name is required'); return }
    setSaving(true)
    setError('')
    const payload = {
      organization_id: orgId,
      name:            form.name.trim(),
      vendor:          form.vendor || null,
      license_type:    form.license_type,
      license_key:     form.license_key || null,
      seats_total:     form.seats_total === '' ? null : Number(form.seats_total),
      seats_used:      form.seats_used === '' ? null : Number(form.seats_used),
      cost:            form.cost === '' ? null : Number(form.cost),
      billing_cycle:   form.billing_cycle,
      purchase_date:   form.purchase_date || null,
      renewal_date:    form.renewal_date || null,
      assigned_to:     form.assigned_to || null,
      status:          form.status,
      notes:           form.notes || null,
      updated_at:      new Date().toISOString(),
    }
    const { error: err } = isNew
      ? await supabase.from('it_licenses').insert(payload)
      : await supabase.from('it_licenses').update(payload).eq('id', license.id)
    setSaving(false)
    if (err) { setError(err.message); return }
    onSave()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">{isNew ? 'Add License' : 'Edit License'}</h2>
          <button onClick={onClose}><X size={20} className="text-slate-400" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && <div className="px-4 py-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-red-700 dark:text-red-400 text-sm">{error}</div>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Software Name *</label>
              <input value={form.name} onChange={e => set('name', e.target.value)}
                placeholder="Microsoft 365, Adobe Acrobat..." className="input w-full" />
            </div>
            <div>
              <label className="label">Vendor</label>
              <input value={form.vendor || ''} onChange={e => set('vendor', e.target.value)}
                placeholder="Microsoft, Adobe..." className="input w-full" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">License Type</label>
              <select value={form.license_type} onChange={e => set('license_type', e.target.value)} className="input w-full">
                {LICENSE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Billing Cycle</label>
              <select value={form.billing_cycle} onChange={e => set('billing_cycle', e.target.value)} className="input w-full">
                {BILLING_CYCLES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label">License Key</label>
            <input value={form.license_key || ''} onChange={e => set('license_key', e.target.value)}
              placeholder="Optional" className="input w-full" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Seats Total</label>
              <input type="number" min="0" value={form.seats_total ?? ''} onChange={e => set('seats_total', e.target.value)}
                className="input w-full" />
            </div>
            <div>
              <label className="label">Seats Used</label>
              <input type="number" min="0" value={form.seats_used ?? ''} onChange={e => set('seats_used', e.target.value)}
                className="input w-full" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Cost</label>
              <input type="number" min="0" step="0.01" value={form.cost ?? ''} onChange={e => set('cost', e.target.value)}
                placeholder="Per billing cycle" className="input w-full" />
            </div>
            <div>
              <label className="label">Status</label>
              <select value={form.status} onChange={e => set('status', e.target.value)} className="input w-full">
                <option value="active">Active</option>
                <option value="expired">Expired</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Purchase Date</label>
              <input type="date" value={form.purchase_date || ''} onChange={e => set('purchase_date', e.target.value)}
                className="input w-full" />
            </div>
            <div>
              <label className="label">Renewal / Expiration Date</label>
              <input type="date" value={form.renewal_date || ''} onChange={e => set('renewal_date', e.target.value)}
                className="input w-full" />
            </div>
          </div>
          <div>
            <label className="label">License Owner</label>
            <select value={form.assigned_to || ''} onChange={e => set('assigned_to', e.target.value)} className="input w-full">
              <option value="">Unassigned</option>
              {staffList.map(s => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Notes</label>
            <textarea value={form.notes || ''} onChange={e => set('notes', e.target.value)}
              rows={2} className="input w-full resize-none" />
          </div>
        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3 flex-shrink-0">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300">Cancel</button>
          <button onClick={handleSave} disabled={saving}
            className="px-5 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg transition-colors">
            {saving ? 'Saving...' : isNew ? 'Add License' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Main ───────────────────────────────────────────────────────
export default function ITTickets() {
  const { profile, organization, hasDepartmentAccess } = useAuth()
  const [tickets, setTickets]       = useState([])
  const [assets, setAssets]         = useState([])
  const [licenses, setLicenses]     = useState([])
  const [staffList, setStaffList]   = useState([])
  // Org-defined dropdowns
  const [categories, setCategories] = useState([])
  const [assetTypes, setAssetTypes] = useState([])
  const [assetLocations, setAssetLocations] = useState([])
  const [loading, setLoading]       = useState(true)
  const [tab, setTab]               = useState('tickets')
  const [ticketView, setTicketView] = useState(
    hasDepartmentAccess('it', 'employee') ? 'all' : 'mine'
  ) // Anyone in the IT department (any level) defaults to the full queue; everyone else only ever sees their own
  const [filterStatus, setFilterStatus]   = useState('open')
  const [filterPriority, setFilterPriority] = useState('all')
  const [search, setSearch]         = useState('')
  const [showNew, setShowNew]       = useState(false)
  const [viewTicket, setViewTicket] = useState(null)
  const [viewAsset, setViewAsset]   = useState(null)
  const [newAsset, setNewAsset]     = useState(false)
  const [assetSearch, setAssetSearch] = useState('')
  const [assetTypeFilter, setAssetTypeFilter] = useState('all')
  const [scanLookup, setScanLookup]   = useState(false)
  const [showAssetLabels, setShowAssetLabels] = useState(false)
  const [viewLicense, setViewLicense] = useState(null)
  const [newLicense, setNewLicense]   = useState(false)
  const [licenseSearch, setLicenseSearch] = useState('')
  const [licenseStatusFilter, setLicenseStatusFilter] = useState('all')

  // Anyone in the IT department (any level) + org admins can see and work the full ticket queue;
  // everyone else can only submit tickets and see their own (query-scoped below, not just UI-hidden).
  const isITStaff = hasDepartmentAccess('it', 'employee')
  const admin  = isITStaff  // boolean — not a function call
  // Assets are IT-only and added by the IT Manager; licenses (with their costs) are
  // the IT Manager's alone
  const tierAccess = useTierAccess('it')
  const canAddAsset  = tierAccess.atLeast('manager')
  const showAssets   = isITStaff
  const showLicenses = tierAccess.atLeast('manager')
  const orgId  = organization?.id || profile?.organization_id
  const userId = profile?.id

  useEffect(() => { if (orgId) fetchAll() ; else setLoading(false) }, [orgId])

  async function fetchAll() {
    setLoading(true)
    let ticketQuery = supabase.from('it_tickets')
      .select('*, submitter:submitted_by(first_name,last_name), assignee:assigned_to(first_name,last_name)')
      .eq('organization_id', orgId).order('created_at', { ascending: false })
    // Non-IT-staff only ever see their own submissions — enforced in the query, not just the UI.
    if (!isITStaff) ticketQuery = ticketQuery.eq('submitted_by', userId)

    const [ticketRes, assetRes, licenseRes, staffRes, dropdownRes] = await Promise.all([
      ticketQuery,
      supabase.from('it_assets').select('*, assignee:assigned_to(first_name,last_name)')
        .eq('organization_id', orgId).eq('is_active', true).order('asset_tag'),
      supabase.from('it_licenses').select('*, assignee:assigned_to(first_name,last_name)')
        .eq('organization_id', orgId).eq('is_active', true).order('renewal_date', { ascending: true, nullsFirst: false }),
      supabase.from('profiles').select('id,first_name,last_name,role')
        .eq('organization_id', orgId).not('role','in','(resident,family)').order('last_name'),
      supabase.from('org_dropdown_items')
        .select('*').eq('organization_id', orgId).eq('is_active', true)
        .in('list_type', ['it_category','asset_type','asset_location'])
        .order('sort_order'),
    ])

    setTickets(ticketRes.data || [])
    setAssets(assetRes.data || [])
    setLicenses(licenseRes.data || [])
    setStaffList(staffRes.data || [])

    const dropdowns = dropdownRes.data || []
    setCategories(dropdowns.filter(d => d.list_type === 'it_category'))
    setAssetTypes(dropdowns.filter(d => d.list_type === 'asset_type'))
    setAssetLocations(dropdowns.filter(d => d.list_type === 'asset_location'))
    setLoading(false)
  }

  const filteredTickets = tickets.filter(t => {
    if (ticketView === 'mine'     && t.submitted_by !== userId) return false
    if (ticketView === 'assigned' && t.assigned_to  !== userId) return false
    if (filterStatus !== 'all'   && t.status   !== filterStatus)  return false
    if (filterPriority !== 'all' && t.priority !== filterPriority) return false
    if (search && !t.title.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  const filteredAssets = assets.filter(a => {
    if (assetTypeFilter !== 'all' && a.asset_type !== assetTypeFilter) return false
    if (assetSearch && ![a.name, a.asset_tag, a.make, a.model, a.location, a.serial_number]
      .filter(Boolean).some(f => f.toLowerCase().includes(assetSearch.toLowerCase()))) return false
    return true
  })

  const handleAssetScan = (code) => {
    setScanLookup(false)
    const found = assets.find(a => a.barcode === code || a.asset_tag === code || a.serial_number === code)
    if (found) setViewAsset(found)
    else alert(`No asset found with barcode: ${code}`)
  }

  const filteredLicenses = licenses.filter(l => {
    if (licenseStatusFilter !== 'all' && l.status !== licenseStatusFilter) return false
    if (licenseSearch && ![l.name, l.vendor].filter(Boolean).some(f => f.toLowerCase().includes(licenseSearch.toLowerCase()))) return false
    return true
  })
  const licensesExpiringSoon = licenses.filter(l => {
    if (l.status !== 'active' || !l.renewal_date) return false
    const days = daysUntil(l.renewal_date)
    return days >= 0 && days <= 30
  }).length

  const counts = {
    open:        tickets.filter(t => t.status === 'open').length,
    in_progress: tickets.filter(t => t.status === 'in_progress').length,
    my_open:     tickets.filter(t => t.assigned_to === userId && !['resolved','closed'].includes(t.status)).length,
  }

  const assetSort = useSortable(filteredAssets, {
    Tag: a => a.asset_tag,
    Name: a => a.name,
    Type: a => assetTypes.find(t => t.value === a.asset_type)?.label || a.asset_type,
    "Make / Model": a => [a.make, a.model].filter(Boolean).join(' '),
    Location: a => a.location,
    "Assigned To": a => a.assignee ? `${a.assignee.last_name} ${a.assignee.first_name}` : null,
    Warranty: a => a.warranty_expiry,
    Status: a => a.status,
  })
  const licenseSort = useSortable(filteredLicenses, {
    Software: l => l.name,
    Vendor: l => l.vendor,
    Type: l => LICENSE_TYPES.find(t => t.value === l.license_type)?.label || l.license_type,
    Seats: l => l.seats_total,
    Owner: l => l.assignee ? `${l.assignee.last_name} ${l.assignee.first_name}` : null,
    Renewal: l => l.renewal_date,
    Status: l => l.status,
  })
  // css helpers (Tailwind classes can't be dynamic so we inline)
  const labelClass = "block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5"
  const inputClass = "w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"

  return (
    <div className="max-w-6xl mx-auto">
      <style>{`.label{display:block;font-size:.65rem;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.375rem}.input{width:100%;padding:.5rem .75rem;border:1px solid #e2e8f0;border-radius:.5rem;font-size:.875rem;outline:none}.input:focus{ring:2px solid #0c90e1}.dark .input{background:#1e293b;border-color:#334155;color:#f1f5f9}.dark .label{color:#94a3b8}`}</style>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-800 dark:text-slate-100">IT & Technology</h1>
          <p className="text-slate-500 text-sm mt-0.5">Support tickets and device inventory</p>
        </div>
        <button onClick={() => setShowNew(true)}
          className="flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-sm font-medium transition-colors">
          <Plus size={16} /> New Ticket
        </button>
      </div>

      {/* Stat strip */}
      <div className="grid grid-cols-3 gap-3 mb-6">
        <div className="bg-blue-50 dark:bg-blue-950/50 border border-blue-100 dark:border-blue-900 rounded-2xl p-4">
          <div className="text-2xl font-bold text-blue-600 dark:text-blue-400" style={{ fontFamily: '"Playfair Display", serif' }}>{counts.open}</div>
          <div className="text-xs text-slate-500 font-medium mt-0.5">Open Tickets</div>
        </div>
        <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-100 dark:border-amber-900 rounded-2xl p-4">
          <div className="text-2xl font-bold text-amber-600 dark:text-amber-400" style={{ fontFamily: '"Playfair Display", serif' }}>{counts.in_progress}</div>
          <div className="text-xs text-slate-500 font-medium mt-0.5">In Progress</div>
        </div>
        <div className="bg-brand-50 border border-brand-100 rounded-2xl p-4">
          <div className="text-2xl font-bold text-brand-600" style={{ fontFamily: '"Playfair Display", serif' }}>{assets.length}</div>
          <div className="text-xs text-slate-500 font-medium mt-0.5">Tracked Assets</div>
        </div>
      </div>

      {/* Main tabs */}
      <div className="flex gap-1 mb-6 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl w-fit">
        {[
          { key: 'tickets',  label: 'Tickets',  icon: ClipboardList },
          showAssets   && { key: 'assets',   label: 'Assets',   icon: Monitor },
          showLicenses && { key: 'licenses', label: 'Licenses', icon: KeyRound },
        ].filter(Boolean).map(t => {
          const Icon = t.icon
          return (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${tab === t.key ? 'bg-white dark:bg-slate-700 text-brand-700 dark:text-brand-400 shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}>
              <Icon size={15} />{t.label}
            </button>
          )
        })}
      </div>

      {/* ── TICKETS TAB ── */}
      {tab === 'tickets' && (
        <>
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs">
              {[
                ...(admin ? [{ key: 'all', label: 'All' }] : []),
                { key: 'mine',     label: 'My Tickets' },
                ...(admin ? [{ key: 'assigned', label: 'Assigned to Me' }] : []),
              ].map(v => (
                <button key={v.key} onClick={() => setTicketView(v.key)}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-all ${ticketView === v.key ? 'bg-white dark:bg-slate-700 text-brand-700 dark:text-brand-400 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
                  {v.label}
                </button>
              ))}
            </div>
            <div className="relative flex-1 min-w-44">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search tickets..."
                className="w-full pl-9 pr-4 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
            <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
              className="px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-sm focus:outline-none">
              <option value="all">All Statuses</option>
              {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select value={filterPriority} onChange={e => setFilterPriority(e.target.value)}
              className="px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-sm focus:outline-none">
              <option value="all">All Priorities</option>
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>

          {loading ? (
            <div className="text-center py-16 text-slate-400">Loading tickets...</div>
          ) : filteredTickets.length === 0 ? (
            <div className="text-center py-16 text-slate-400">
              <ClipboardList size={36} className="mx-auto mb-3 opacity-30" />
              <p className="font-display text-lg">No tickets found</p>
              <p className="text-sm mt-1">
                {filterStatus !== 'all' ? `No ${STATUS_LABELS[filterStatus]?.toLowerCase()} tickets` : 'Try adjusting your filters'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredTickets.map(t => {
                const relAsset = assets.find(a => a.id === t.asset_id)
                const catLabel = categories.find(c => c.value === t.category)?.label || t.category
                return (
                  <button key={t.id} onClick={() => setViewTicket(t)}
                    className="w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-4 flex items-center gap-4 text-left hover:border-brand-200 hover:shadow-md transition-all group">
                    <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center flex-shrink-0">
                      <Monitor size={18} className="text-brand-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium text-slate-800 dark:text-slate-100 text-sm truncate">{t.title}</span>
                        {t.priority === 'urgent' && <AlertTriangle size={13} className="text-red-500 flex-shrink-0" />}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-400">
                        <span>{catLabel}</span>
                        <span>·</span>
                        <span className="flex items-center gap-1"><User size={10} />{t.submitter?.first_name} {t.submitter?.last_name}</span>
                        <span>·</span>
                        <span>{fmtDateShort(t.created_at)}</span>
                        {relAsset && <><span>·</span><span className="flex items-center gap-1"><Monitor size={10} />{relAsset.asset_tag || relAsset.name}</span></>}
                        {t.assignee && <><span>·</span><span className="flex items-center gap-1 text-brand-500"><User size={10} />{t.assignee.first_name}</span></>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className={`text-xs px-2.5 py-1 rounded-full border font-medium ${PRIORITY_COLORS[t.priority]}`}>
                        {t.priority.charAt(0).toUpperCase() + t.priority.slice(1)}
                      </span>
                      <span className={`text-xs px-2.5 py-1 rounded-full border font-medium ${STATUS_COLORS[t.status]}`}>
                        {STATUS_LABELS[t.status]}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </>
      )}

      {/* ── ASSETS TAB ── */}
      {tab === 'assets' && (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <div className="relative flex-1 min-w-44">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={assetSearch} onChange={e => setAssetSearch(e.target.value)} placeholder="Search by name, tag, serial..."
                className="w-full pl-9 pr-4 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
            <select value={assetTypeFilter} onChange={e => setAssetTypeFilter(e.target.value)}
              className="px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-sm focus:outline-none">
              <option value="all">All Types</option>
              {assetTypes.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <button onClick={() => setScanLookup(true)}
              className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl text-xs font-medium transition-colors">
              <ScanLine size={14} /> Scan
            </button>
            {admin && (
              <>
                <button onClick={() => setShowAssetLabels(true)}
                  className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl text-xs font-medium transition-colors">
                  <Printer size={13} /> Print Labels
                </button>
                {canAddAsset && <button onClick={() => setNewAsset(true)}
                  className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-sm font-medium transition-colors">
                  <Plus size={15} /> Add Asset
                </button>}
              </>
            )}
          </div>

          {filteredAssets.length === 0 ? (
            <div className="text-center py-16 text-slate-400">
              <Monitor size={36} className="mx-auto mb-3 opacity-30" />
              <p className="font-display text-lg">No assets found</p>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-x-auto">
              <table className="w-full text-sm min-w-[960px]">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800">
                    {['Tag','Name','Type','Make / Model','Location','Assigned To','Warranty','Status',''].map(h => (
                      h ? <SortTh key={h} sort={assetSort} col={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</SortTh> : <th key="_blank" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap" />
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {assetSort.rows.map(a => {
                    const typeLabel = assetTypes.find(t => t.value === a.asset_type)?.label || a.asset_type
                    const now = new Date()
                    const warrantyExpired = a.warranty_expiry && new Date(a.warranty_expiry) < now
                    const warrantySoon = a.warranty_expiry && !warrantyExpired && new Date(a.warranty_expiry) < new Date(now.getTime() + 90*24*60*60*1000)
                    return (
                      <tr key={a.id} className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                        <td className="px-4 py-3">
                          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">{a.asset_tag || '—'}</span>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-100 max-w-48 truncate">{a.name}</td>
                        <td className="px-4 py-3 text-slate-500 text-xs whitespace-nowrap">{typeLabel}</td>
                        <td className="px-4 py-3 text-slate-500 text-xs">
                          {[a.make, a.model].filter(Boolean).join(' ') || '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-500 text-xs whitespace-nowrap">{a.location || '—'}</td>
                        <td className="px-4 py-3 text-slate-500 text-xs whitespace-nowrap">
                          {a.assignee ? `${a.assignee.first_name} ${a.assignee.last_name}` : <span className="text-slate-300">Shared</span>}
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          {a.warranty_expiry ? (
                            <span className={warrantyExpired ? 'text-red-500' : warrantySoon ? 'text-amber-600' : 'text-slate-400'}>
                              {warrantyExpired ? '⚠ Expired' : fmtDate(a.warranty_expiry)}
                            </span>
                          ) : <span className="text-slate-300">—</span>}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ASSET_STATUS_COLORS[a.status]}`}>
                            {a.status.charAt(0).toUpperCase() + a.status.slice(1)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {admin && (
                            <button onClick={() => setViewAsset(a)}
                              className="p-1.5 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-colors">
                              <Edit2 size={14} />
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* ── LICENSES TAB ── */}
      {tab === 'licenses' && (
        <>
          {licensesExpiringSoon > 0 && (
            <div className="flex items-center gap-2 mb-4 px-4 py-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 rounded-xl text-amber-700 dark:text-amber-400 text-sm">
              <Clock size={15} className="flex-shrink-0" />
              {licensesExpiringSoon} license{licensesExpiringSoon === 1 ? '' : 's'} renewing within 30 days
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <div className="relative flex-1 min-w-44">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={licenseSearch} onChange={e => setLicenseSearch(e.target.value)} placeholder="Search by name or vendor..."
                className="w-full pl-9 pr-4 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
            <select value={licenseStatusFilter} onChange={e => setLicenseStatusFilter(e.target.value)}
              className="px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-sm focus:outline-none">
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="expired">Expired</option>
              <option value="cancelled">Cancelled</option>
            </select>
            {admin && (
              <button onClick={() => setNewLicense(true)}
                className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-sm font-medium transition-colors">
                <Plus size={15} /> Add License
              </button>
            )}
          </div>

          {filteredLicenses.length === 0 ? (
            <div className="text-center py-16 text-slate-400">
              <KeyRound size={36} className="mx-auto mb-3 opacity-30" />
              <p className="font-display text-lg">No licenses found</p>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-x-auto">
              <table className="w-full text-sm min-w-[840px]">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800">
                    {['Software','Vendor','Type','Seats','Owner','Renewal','Status',''].map(h => (
                      h ? <SortTh key={h} sort={licenseSort} col={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</SortTh> : <th key="_blank" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap" />
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {licenseSort.rows.map(l => {
                    const typeLabel = LICENSE_TYPES.find(t => t.value === l.license_type)?.label || l.license_type
                    const now = new Date()
                    const renewalPassed = l.renewal_date && daysUntil(l.renewal_date) < 0
                    const renewalSoon = l.renewal_date && !renewalPassed && daysUntil(l.renewal_date) < 30
                    return (
                      <tr key={l.id} className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                        <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-100 max-w-48 truncate">{l.name}</td>
                        <td className="px-4 py-3 text-slate-500 text-xs whitespace-nowrap">{l.vendor || '—'}</td>
                        <td className="px-4 py-3 text-slate-500 text-xs whitespace-nowrap">{typeLabel}</td>
                        <td className="px-4 py-3 text-slate-500 text-xs whitespace-nowrap">
                          {l.seats_total != null ? `${l.seats_used ?? 0} / ${l.seats_total}` : '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-500 text-xs whitespace-nowrap">
                          {l.assignee ? `${l.assignee.first_name} ${l.assignee.last_name}` : <span className="text-slate-300">Unassigned</span>}
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          {l.renewal_date ? (
                            <span className={renewalPassed ? 'text-red-500' : renewalSoon ? 'text-amber-600' : 'text-slate-400'}>
                              {renewalPassed && l.status === 'active' ? '⚠ ' : ''}{fmtDate(l.renewal_date)}
                            </span>
                          ) : <span className="text-slate-300">—</span>}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${LICENSE_STATUS_COLORS[l.status]}`}>
                            {l.status.charAt(0).toUpperCase() + l.status.slice(1)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {admin && (
                            <button onClick={() => setViewLicense(l)}
                              className="p-1.5 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-colors">
                              <Edit2 size={14} />
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* Modals */}
      {showNew && (
        <NewTicketModal orgId={orgId} userId={userId} categories={categories} assets={assets} staffList={staffList}
          onClose={() => setShowNew(false)} onSave={() => { setShowNew(false); fetchAll() }} />
      )}
      {viewTicket && (
        <TicketModal ticket={viewTicket} categories={categories} assets={assets} staffList={staffList} isAdmin={admin}
          onClose={() => setViewTicket(null)} onSave={() => { setViewTicket(null); fetchAll() }} />
      )}
      {(viewAsset || newAsset) && (
        <AssetModal
          asset={newAsset ? null : viewAsset} orgId={orgId}
          assetTypes={assetTypes} locations={assetLocations} staffList={staffList}
          onClose={() => { setViewAsset(null); setNewAsset(false) }}
          onSave={() => { setViewAsset(null); setNewAsset(false); fetchAll() }} />
      )}
      {(viewLicense || newLicense) && (
        <LicenseModal
          license={newLicense ? null : viewLicense} orgId={orgId} staffList={staffList}
          onClose={() => { setViewLicense(null); setNewLicense(false) }}
          onSave={() => { setViewLicense(null); setNewLicense(false); fetchAll() }} />
      )}
      {scanLookup && (
        <BarcodeScanner title="Scan Asset Barcode" onScan={handleAssetScan} onClose={() => setScanLookup(false)} />
      )}
      {showAssetLabels && (
        <ITAssetLabels assetTypes={assetTypes} onClose={() => setShowAssetLabels(false)} />
      )}
    </div>
  )
}
