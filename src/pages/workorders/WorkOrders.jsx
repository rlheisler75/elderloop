import { useState, useEffect, useRef } from 'react'
import useListNav from '../../hooks/useListNav'
import { useSortable, SortTh } from '../../hooks/useSortable'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { useAiSection } from '../../hooks/useAiSection'
import {
  Plus, Search, Filter, Wrench, X, Edit2, ChevronDown, Wallet,
  Clock, AlertTriangle, CheckCircle2, User, MapPin,
  Truck, PauseCircle, XCircle, RefreshCw, Calendar,
  ChevronRight, MessageSquare, ArrowUpDown, ShieldCheck,
  Upload, Image, Package, Settings, BarChart3,
  Camera, FileText, ChevronUp, Play, Pause, Ban, Check, Sparkles, ScanLine, Printer, CalendarDays
} from 'lucide-react'
import BarcodeScanner from '../supply/BarcodeScanner'

// ── Work Order Templates ──────────────────────────────────────
const TEMPLATES = [
  { label: 'Leaky Faucet',          category: 'plumbing',     priority: 'normal', description: 'Faucet is dripping or leaking. Check washers and seals.' },
  { label: 'Clogged Drain',         category: 'plumbing',     priority: 'normal', description: 'Drain is slow or fully clogged.' },
  { label: 'Running Toilet',        category: 'plumbing',     priority: 'normal', description: 'Toilet runs continuously. Check flapper and fill valve.' },
  { label: 'Light Bulb Out',        category: 'electrical',   priority: 'low',    description: 'Light bulb needs replacement.' },
  { label: 'Outlet Not Working',    category: 'electrical',   priority: 'high',   description: 'Electrical outlet is non-functional. Check breaker and GFCI.' },
  { label: 'HVAC Not Heating',      category: 'hvac',         priority: 'high',   description: 'Heating system not working or producing insufficient heat.' },
  { label: 'HVAC Not Cooling',      category: 'hvac',         priority: 'high',   description: 'Air conditioning not working or insufficient cooling.' },
  { label: 'Filter Change',         category: 'filter_change', priority: 'low',   description: 'Routine HVAC filter replacement.' },
  { label: 'Door Won\'t Close',     category: 'carpentry',    priority: 'normal', description: 'Door is sticking, misaligned, or latch not engaging.' },
  { label: 'Broken Window',         category: 'safety',       priority: 'urgent', description: 'Window is cracked or broken. Secure area immediately.' },
  { label: 'Handrail Loose',        category: 'safety',       priority: 'urgent', description: 'Handrail is loose or detached. Safety hazard — address immediately.' },
  { label: 'Floor Damage',          category: 'carpentry',    priority: 'normal', description: 'Flooring is damaged, loose, or presents a trip hazard.' },
  { label: 'Pest Sighting',         category: 'pest_control', priority: 'high',   description: 'Pest activity reported. Note location and type if known.' },
  { label: 'Grounds Cleanup',       category: 'grounds',      priority: 'low',    description: 'General grounds maintenance or debris cleanup needed.' },
  { label: 'Appliance Not Working', category: 'appliance',    priority: 'normal', description: 'Appliance is malfunctioning or not operating correctly.' },
  { label: 'Paint Touch-Up',        category: 'painting',     priority: 'low',    description: 'Wall or surface needs paint touch-up or repair.' },
  { label: 'General Cleaning',      category: 'cleaning',     priority: 'low',    description: 'Area requires deep cleaning or sanitization.' },
  { label: 'Safety Inspection',     category: 'inspection',   priority: 'normal', description: 'Routine safety inspection of area or equipment.' },
]
import CompliancePanel from './Compliance'
import WorkOrderAssets from './WorkOrderAssets'
import PMSchedules from './PMSchedules'
import Reports from './Reports'
import MaintenanceCosts from './MaintenanceCosts'
import MaintenanceSettings from './MaintenanceSettings'
import MaintenanceCalendar from './MaintenanceCalendar'
import WorkOrderChecklist from './WorkOrderChecklist'
import LocationPickerButton from '../../components/ui/LocationPickerButton'
import BroadcastPanel from '../communication/BroadcastPanel'
import { fetchWOCategories, topLevelCategories, subcategoriesOf } from '../../lib/workOrderCategories'
import { daysUntil, parseDay } from '../../lib/dates'
import { isUpcomingRecurring } from '../../lib/upcomingWork'

// Closed/cancelled work orders loaded with the list; older ones are found by search
const RECENT_CLOSED = 500

const STATUSES = [
  { key: 'open',             label: 'Open',             color: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-400 dark:border-blue-900',     dot: 'bg-blue-500' },
  { key: 'pending_approval', label: 'Pending Approval', color: 'bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-950/50 dark:text-yellow-400 dark:border-yellow-900', dot: 'bg-yellow-500' },
  { key: 'assigned',         label: 'Assigned',         color: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-400 dark:border-indigo-900', dot: 'bg-indigo-500' },
  { key: 'in_progress',      label: 'In Progress',      color: 'bg-brand-50 text-brand-700 border-brand-200',  dot: 'bg-brand-500' },
  { key: 'awaiting_vendor',  label: 'Awaiting Vendor',  color: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-400 dark:border-orange-900', dot: 'bg-orange-500' },
  { key: 'on_hold',          label: 'On Hold',          color: 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700', dot: 'bg-slate-400' },
  { key: 'cancelled',        label: 'Cancelled',        color: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-400 dark:border-red-900',        dot: 'bg-red-400' },
  { key: 'closed',           label: 'Closed',           color: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-950/50 dark:text-green-400 dark:border-green-900',  dot: 'bg-green-500' },
]

const PRIORITIES = [
  { key: 'low',    label: 'Low',    color: 'text-slate-500' },
  { key: 'normal', label: 'Normal', color: 'text-blue-500' },
  { key: 'high',   label: 'High',   color: 'text-orange-500' },
  { key: 'urgent', label: 'Urgent', color: 'text-red-600' },
]

const getStatus   = (key) => STATUSES.find(s => s.key === key)   || STATUSES[0]
const getPriority = (key) => PRIORITIES.find(p => p.key === key) || PRIORITIES[1]

const EMPTY_FORM = {
  title: '', description: '', category: 'other', subcategory: '', priority: 'normal',
  unit: '', building: '', location_detail: '',
  location_id: null, location_path: '',
  resident_id: '',
  assigned_to: '', additional_assignees: [], due_date: '', notes: '',
  vendor_name: '', vendor_phone: '', vendor_eta: '',
  is_recurring: false, recur_type: 'interval',
  recur_interval_days: 90, recur_day: 1, recur_month: '', recur_weekdays: [],
  permission_to_enter: false,
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

// "Every Wed" / "Every 30 days" / "Day 15 of every month" — the repeat rule in words.
function recurLabel(wo) {
  if (!wo?.is_recurring) return ''
  if (wo.recur_type === 'weekly') {
    const days = [...(wo.recur_weekdays || [])].sort((a, b) => a - b)
    if (!days.length) return 'Weekly (no days picked)'
    if (days.length === 7) return 'Every day'
    if (days.join() === '1,2,3,4,5') return 'Every weekday (Mon–Fri)'
    return 'Every ' + days.map(d => WEEKDAYS[d]).join(', ')
  }
  if (wo.recur_type === 'scheduled') {
    return `Day ${wo.recur_day || 1} of ${wo.recur_month ? MONTHS[wo.recur_month - 1] + ' each year' : 'every month'}`
  }
  return `Every ${wo.recur_interval_days || 0} days`
}

// [PM] jobs come from a PM Schedule, which already makes the next one.
const isPmJob = wo => (wo?.title || '').startsWith('[PM] ')

// ── Status Badge ──────────────────────────────────────────────
function StatusBadge({ status }) {
  const s = getStatus(status)
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${s.color}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  )
}

// ── Work Order Row ────────────────────────────────────────────
// Open job past its due date or its SLA completion time (the red banner's counts;
// the banner's "View all" and the Overdue status filter use this too)
const todayLocalStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` }
const isOverdueWO = (w) => !['closed','cancelled'].includes(w.status) && (
  (w.due_date && w.due_date < todayLocalStr()) ||
  (w.sla_completion_due && new Date(w.sla_completion_due) < new Date())
)

// Short place for lists, address first. Location paths end with the house or
// apartment number ("Independent Living > Circle Lane > Duplex6 > 3190"), which
// a cut-off list cell used to hide: show "3190 Circle Lane" (or "101-B Northwoods
// B-Building"), else the last two levels ("400 Hall · 407"). Full path stays on hover.
const STREET_RE = /\b(lane|ln|drive|dr|avenue|ave|terrace|ridge|road|rd|street|st|circle|court|ct|way|blvd|place|pl|building)\b/i
const GENERIC_RE = /^(independent living|assisted living|skilled nursing|duplex\s*\d*|\d+(st|nd|rd|th) floor|apartments?|units?)$/i
function woPlace(wo) {
  if (!wo.location_path) return [wo.building, wo.unit].filter(Boolean).join(' · ')
  const parts = wo.location_path.split(' > ').map(s => s.trim()).filter(Boolean)
  const last = parts[parts.length - 1]
  if (/^\d/.test(last)) {
    const street = [...parts].slice(0, -1).reverse().find(p => STREET_RE.test(p))
    if (street) {
      // "Northwoods > B-Building": keep the complex name with its building
      const i = parts.indexOf(street)
      const complex = /building/i.test(street) && i > 0 && !GENERIC_RE.test(parts[i - 1]) ? `${parts[i - 1]} ` : ''
      return `${last} ${complex}${street}`
    }
  }
  const meaningful = parts.filter(p => !GENERIC_RE.test(p))
  return (meaningful.length ? meaningful : parts).slice(-2).join(' · ')
}

// ── Print list ────────────────────────────────────────────────
// Summary sheet of the work orders on screen (current filters + search), like
// Work Hub's printed list: one line per job with the essentials. Full detail
// stays on the work order itself.
const escHtml = (v) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

function printWorkOrderList({ rows, categories, orgName, subtitle, showCompleted }) {
  const shortDate = (d) => d ? new Date(d).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: '2-digit' }) : ''
  const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t }
  const body = rows.map(wo => {
    const cat = categories.find(c => c.key === wo.category)
    const place = woPlace(wo)
    const resident = wo.residents ? `${wo.residents.first_name} ${wo.residents.last_name}` : ''
    const extra = helpersOf(wo).length
    const assigned = wo.assigned_profiles
      ? `${wo.assigned_profiles.first_name} ${wo.assigned_profiles.last_name}${extra ? ` +${extra}` : ''}`
      : (wo.vendor_name || '')
    const desc = wo.description && wo.description.trim() !== wo.title?.trim() ? clip(wo.description, 220) : ''
    return `<tr>
      <td class="num">${escHtml(wo.wo_number ?? '')}</td>
      <td><b>${escHtml(clip(wo.title, 90))}</b>${desc ? `<div class="desc">${escHtml(desc)}</div>` : ''}${cat ? `<div class="sub">${escHtml(cat.label)}</div>` : ''}</td>
      <td>${escHtml(place)}${wo.location_detail ? `<div class="sub">${escHtml(wo.location_detail)}</div>` : ''}${resident ? `<div class="sub">${escHtml(resident)}</div>` : ''}</td>
      <td>${escHtml(getStatus(wo.status).label)}</td>
      <td>${escHtml(getPriority(wo.priority).label)}</td>
      <td>${escHtml(assigned)}</td>
      <td>${escHtml(wo.due_date ? parseDay(wo.due_date).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: '2-digit' }) : '')}</td>
      <td>${escHtml(shortDate(showCompleted ? wo.completed_at : wo.created_at))}</td>
      <td class="check"></td>
    </tr>`
  }).join('')
  const win = window.open('', '_blank')
  if (!win) return false
  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Work Orders</title>
    <style>
      * { box-sizing: border-box; }
      body { font-family: Arial, sans-serif; font-size: 10px; color: #111; margin: 0; }
      @page { size: landscape; margin: 0.4in; }
      h1 { font-size: 15px; margin: 0; }
      .meta { color: #555; margin: 2px 0 8px; }
      table { width: 100%; border-collapse: collapse; }
      th { text-align: left; font-size: 9px; text-transform: uppercase; border-bottom: 1.5px solid #111; padding: 3px 4px; }
      td { border-bottom: 1px solid #ccc; padding: 3px 4px; vertical-align: top; }
      tr { page-break-inside: avoid; break-inside: avoid; }
      thead { display: table-header-group; }
      .num { font-family: monospace; white-space: nowrap; }
      .desc { color: #333; margin-top: 1px; }
      .sub { color: #666; font-size: 9px; }
      .check { width: 22px; }
    </style></head><body>
    <h1>${escHtml(orgName)} — Work Orders</h1>
    <div class="meta">${escHtml(subtitle)} · ${rows.length} work order${rows.length === 1 ? '' : 's'} · Printed ${escHtml(new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }))}</div>
    <table>
      <thead><tr><th>WO #</th><th>Description</th><th>Location</th><th>Status</th><th>Priority</th><th>Assigned</th><th>Due</th><th>${showCompleted ? 'Completed' : 'Created'}</th><th>✓</th></tr></thead>
      <tbody>${body}</tbody>
    </table>
    <script>window.onload = () => { window.print(); window.onafterprint = () => window.close(); }<\/script>
    </body></html>`)
  win.document.close()
  return true
}

// Additional techs on a job (work_orders.additional_assignees), never repeating the lead
const helpersOf = (wo) => (wo?.additional_assignees || []).filter(id => id && id !== wo.assigned_to)
const isOnJob = (wo, id) => wo.assigned_to === id || helpersOf(wo).includes(id)

function WORow({ wo, categories, onClick, showCompleted }) {
  const pri = getPriority(wo.priority)
  const cat = categories.find(c => c.key === wo.category)
  const isOverdue = wo.due_date && daysUntil(wo.due_date) < 0 && wo.status !== 'closed' && wo.status !== 'cancelled'

  return (
    <tr onClick={onClick} className="border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors">
      <td className="px-4 py-3 text-xs font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap align-top pt-[15px]">
        {wo.wo_number != null ? `#${wo.wo_number}` : <span className="text-slate-300">—</span>}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          {wo.priority === 'urgent' && <AlertTriangle size={14} className="text-red-500 flex-shrink-0" />}
          {wo.is_recurring && !isPmJob(wo) && (
            <span title={`Repeats: ${recurLabel(wo)}`} className="flex-shrink-0"><RefreshCw size={12} className="text-brand-400" /></span>
          )}
          <div>
            <div className="font-medium text-slate-800 dark:text-slate-100 text-sm">{wo.title}</div>
            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
              {wo.source === 'family' && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-400 text-xs font-semibold rounded-full">
                  👨‍👩‍👧 Family
                </span>
              )}
              {wo.source === 'resident' && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-400 text-xs font-semibold rounded-full">
                  🏠 Resident
                </span>
              )}
              {wo.permission_to_enter && (
                <span title="Permission to enter the home" className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-400 text-xs font-semibold rounded-full">
                  🔑 OK to enter
                </span>
              )}
            </div>
            <div className="text-xs text-slate-400 mt-0.5">
              {cat?.label} {wo.location_detail ? `· ${wo.location_detail}` : ''}
              {wo.submitted_by_name && wo.source !== 'staff' && (
                <span className="ml-1">· Submitted by {wo.submitted_by_name}</span>
              )}
            </div>
          </div>
        </div>
      </td>
      <td className="px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
        {(wo.location_path || wo.unit || wo.building) ? (
          <div className="flex items-start gap-1 text-xs" title={wo.location_path || ''}>
            <MapPin size={12} className="text-slate-400 flex-shrink-0 mt-0.5" />
            <span className="max-w-[200px] break-words">
              <span className="font-medium text-slate-700 dark:text-slate-200">{woPlace(wo)}</span>
            </span>
          </div>
        ) : <span className="text-slate-300">—</span>}
        {wo.residents && (
          <div className="text-xs text-slate-400 mt-0.5">
            {wo.residents.first_name} {wo.residents.last_name}
          </div>
        )}
      </td>
      <td className="px-4 py-3"><StatusBadge status={wo.status} /></td>
      <td className="px-4 py-3">
        <span className={`text-xs font-medium ${pri.color}`}>{pri.label}</span>
      </td>
      <td className="px-4 py-3 text-xs text-slate-500">
        {wo.assigned_profiles
          ? <>{wo.assigned_profiles.first_name} {wo.assigned_profiles.last_name}
              {helpersOf(wo).length > 0 && <span className="ml-1 text-slate-400" title="Additional techs on this job">+{helpersOf(wo).length}</span>}</>
          : <span className="text-slate-300">Unassigned</span>}
      </td>
      <td className={`px-4 py-3 text-xs ${isOverdue ? 'text-red-600 font-medium' : 'text-slate-500'}`}>
        {wo.due_date
          ? parseDay(wo.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
          : <span className="text-slate-300">—</span>}
        {isOverdue && <span className="ml-1">⚠</span>}
      </td>
      <td className="px-4 py-3 text-xs text-slate-400 whitespace-nowrap">
        {showCompleted
          ? (wo.completed_at
              ? new Date(wo.completed_at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
              : '—')
          : new Date(wo.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
      </td>
    </tr>
  )
}

// ── Work Order Detail Modal ───────────────────────────────────
// ── Close-out (budget layer Phase 4) ─────────────────────────────
// Parts and vendor cost on a closed job count toward the Maintenance budget the day
// it closes (spend_ledger). Parts taken from Central Supply stock already count when
// issued, so only parts bought for this job are entered here. Hours aren't priced.
const WORK_TYPES = [
  { key: 'planned',   label: 'Planned' },
  { key: 'routine',   label: 'Routine repair' },
  { key: 'emergency', label: 'Emergency' },
]
const numOrNull = (v) => (v === '' || v == null ? null : Math.max(0, Number(v)))
// billing: the community has Resident Charges on (bill-the-resident fields are sent only then,
// so a community without it never touches them).
function closeOutPayload(form, billing = false) {
  return {
    work_type: form.work_type || 'routine',
    actual_hours: numOrNull(form.actual_hours),
    parts_cost: numOrNull(form.parts_cost),
    vendor_cost: numOrNull(form.vendor_cost),
    ...(billing ? {
      bill_resident: !!form.bill_resident && !!form.resident_id,
      bill_hours: form.bill_resident ? numOrNull(form.bill_hours) : null,
      bill_parts_amount: form.bill_resident ? numOrNull(form.bill_parts_amount) : null,
      bill_note: form.bill_resident ? (form.bill_note.trim() || null) : null,
    } : {}),
  }
}
const fmtCost = (n) => n == null || n === '' ? null : `$${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

// Bill the resident (20261217_wo_bill_resident.sql): when the job is Completed, labor hours and a
// parts amount become Resident Charges for the business office to review and export.
// locked = the business office already billed them.
function BillResidentFields({ form, set, residentName, locked }) {
  const cls = 'w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white dark:bg-slate-800 dark:text-slate-100 disabled:opacity-60'
  if (!form.resident_id) {
    return <p className="text-[11px] text-slate-400">To bill a resident for this job, pick the resident above.</p>
  }
  function toggle(on) {
    set('bill_resident', on)
    if (on) {
      if (form.bill_hours === '' && form.actual_hours !== '') set('bill_hours', form.actual_hours)
      if (form.bill_parts_amount === '' && form.parts_cost !== '') set('bill_parts_amount', form.parts_cost)
    }
  }
  return (
    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2">
      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={!!form.bill_resident} disabled={locked} onChange={e => toggle(e.target.checked)}
          className="w-4 h-4 rounded text-brand-600" />
        <span className="text-sm font-medium text-slate-700 dark:text-slate-200">Bill the resident{residentName ? ` (${residentName})` : ''}</span>
      </label>
      {form.bill_resident && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-slate-500">Labor hours to bill
              <input type="number" min="0" step="0.25" value={form.bill_hours} disabled={locked}
                onChange={e => set('bill_hours', e.target.value)} className={cls} />
            </label>
            <label className="text-xs text-slate-500">Parts to bill ($)
              <input type="number" min="0" step="0.01" value={form.bill_parts_amount} disabled={locked}
                onChange={e => set('bill_parts_amount', e.target.value)} className={cls} />
            </label>
          </div>
          <label className="block text-xs text-slate-500">Note for the bill (optional)
            <input value={form.bill_note} maxLength={120} disabled={locked} onChange={e => set('bill_note', e.target.value)}
              placeholder="e.g. Replaced garbage disposal" className={cls} />
          </label>
          <p className="text-[11px] text-slate-400">
            {locked ? 'The business office already billed this. Ask them to make any change in Resident Charges.'
              : 'When the job is Completed, these go to Resident Charges at your community\'s labor rate. The business office reviews them before they\'re billed. Leave either blank to skip it.'}
          </p>
        </>
      )}
    </div>
  )
}

function CloseOutFields({ form, set, billing = null }) {
  const cls = 'w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white dark:bg-slate-800 dark:text-slate-100'
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {WORK_TYPES.map(t => (
          <button key={t.key} type="button" onClick={() => set('work_type', t.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${form.work_type === t.key
              ? 'bg-brand-600 text-white border-brand-600' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'}`}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className="text-xs text-slate-500">Labor hours
          <input type="number" min="0" step="0.25" value={form.actual_hours} onChange={e => set('actual_hours', e.target.value)} className={cls} />
        </label>
        <label className="text-xs text-slate-500">Parts bought ($)
          <input type="number" min="0" step="0.01" value={form.parts_cost} onChange={e => set('parts_cost', e.target.value)} className={cls} />
        </label>
        <label className="text-xs text-slate-500">Vendor cost ($)
          <input type="number" min="0" step="0.01" value={form.vendor_cost} onChange={e => set('vendor_cost', e.target.value)} className={cls} />
        </label>
      </div>
      <p className="text-[11px] text-slate-400">Parts taken from Central Supply stock are already counted when issued. Enter only parts bought for this job.</p>
      {billing && <BillResidentFields form={form} set={set} residentName={billing.residentName} locked={billing.locked} />}
    </div>
  )
}

const residentLabel = (r) => `${r.first_name} ${r.last_name}${r.room ? ` — ${r.room}` : r.unit ? ` — Unit ${r.unit}` : ''}`

// Type-to-search resident field (name, room or unit)
function ResidentPicker({ residents, value, onChange }) {
  const selected = residents.find(r => r.id === value)
  const [query, setQuery] = useState('')
  const [open, setOpen]   = useState(false)
  const q = query.toLowerCase().trim()
  const matches = q
    ? residents.filter(r => [`${r.first_name} ${r.last_name}`, `${r.last_name} ${r.first_name}`, r.room, r.unit]
        .some(v => (v || '').toLowerCase().includes(q))).slice(0, 8)
    : []
  const pick = (r) => { onChange(r); setQuery(''); setOpen(false) }
  const nav = useListNav({ items: matches, onPick: pick, open, onClose: () => setOpen(false), resetKey: q })
  if (selected) {
    return (
      <div className="flex items-center justify-between gap-2 px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-lg text-sm">
        <span className="text-slate-700 dark:text-slate-200 truncate">{residentLabel(selected)}</span>
        <button type="button" onClick={() => onChange(null)} className="text-slate-400 hover:text-slate-600" title="Clear resident"><X size={14} /></button>
      </div>
    )
  }
  return (
    <div className="relative">
      <input value={query} onChange={e => { setQuery(e.target.value); setOpen(true) }}
        onKeyDown={nav.onKeyDown}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Start typing a resident's name or room…"
        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
      {open && matches.length > 0 && (
        <div ref={nav.listRef} className="absolute z-20 mt-1 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg overflow-hidden">
          {matches.map((r, i) => (
            <button key={r.id} type="button" onMouseDown={e => e.preventDefault()} {...nav.rowProps(i)}
              onClick={() => pick(r)}
              className={`block w-full text-left px-3 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-brand-50 dark:hover:bg-slate-800 ${nav.isActive(i) ? 'bg-brand-50 dark:bg-slate-800' : ''}`}>
              {residentLabel(r)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// showMaintFields: Linked Asset, Est. Hours, Vendor Information, Recurring Task and
// Internal Notes are for the Maintenance team only (see onMaintenanceTeam in WorkOrders below).
function WOModal({ wo, initialAsset = null, onClose, onSave, staffList, residentList, locationPaths = {}, categories, canEdit, canClose, canAssign, canTriage = true, showMaintFields = false }) {
  const { profile, organization, orgModules } = useAuth()
  const aiEnabled = useAiSection('maintenance')
  const fileRef = useRef()
  // Bill the resident: the Maintenance team, in a community with Resident Charges on.
  const billingOn = !!wo?.id && showMaintFields && (orgModules || []).includes('resident_billing')
  const [billCharges, setBillCharges] = useState([])   // wo_billing_status(): this job's charges
  useEffect(() => {
    if (!billingOn || !wo?.bill_resident) { setBillCharges([]); return }
    supabase.rpc('wo_billing_status', { p_wo: wo.id }).then(({ data }) => setBillCharges(data || []))
  }, [billingOn, wo?.id, wo?.bill_resident, wo?.status, wo?.updated_at])
  const billLocked = billCharges.some(c => c.status === 'billed')
  const [editing, setEditing]   = useState(!wo)
  // Tiered communities: a Maintenance employee works the job but can't re-triage it
  // (wo_employee_field_guard enforces the same in the database)
  const triageEditable = editing && (!wo || canTriage)
  const [form, setForm]         = useState(wo ? {
    title: wo.title, description: wo.description || '', category: wo.category, subcategory: wo.subcategory || '',
    priority: wo.priority, status: wo.status,
    unit: wo.unit || '', building: wo.building || '',
    location_detail: wo.location_detail || '',
    location_id: wo.location_id || null,
    location_path: wo.location_path || '',
    resident_id: wo.resident_id || '',
    assigned_to: wo.assigned_to || '',
    additional_assignees: helpersOf(wo),
    due_date: wo.due_date || '',
    scheduled_time: wo.scheduled_time?.slice(0, 5) || '',
    notes: wo.notes || '',
    asset_id: wo.asset_id || '',
    estimated_hours: wo.estimated_hours || '',
    vendor_name: wo.vendor_name || '', vendor_phone: wo.vendor_phone || '', vendor_eta: wo.vendor_eta || '',
    is_recurring: wo.is_recurring || false, recur_type: wo.recur_type || 'interval',
    recur_interval_days: wo.recur_interval_days || 90,
    recur_day: wo.recur_day || 1, recur_month: wo.recur_month || '',
    recur_weekdays: wo.recur_weekdays || [],
    permission_to_enter: wo.permission_to_enter || false,
    // Close-out (budget layer): labor hours, parts bought for the job, vendor cost, type
    work_type: wo.work_type || 'routine', actual_hours: wo.actual_hours ?? '',
    parts_cost: wo.parts_cost ?? '', vendor_cost: wo.vendor_cost ?? '',
    bill_resident: !!wo.bill_resident, bill_hours: wo.bill_hours ?? '',
    bill_parts_amount: wo.bill_parts_amount ?? '', bill_note: wo.bill_note || '',
  } : { ...EMPTY_FORM, ...(initialAsset ? {
    // Started from a scanned asset label: link the asset and start from its location
    asset_id: initialAsset.id,
    building: initialAsset.building || '',
    location_detail: initialAsset.location || '',
  } : {}) })
  const billResident = (residentList || []).find(r => r.id === form.resident_id)
  const billingProp = billingOn ? {
    residentName: billResident ? `${billResident.first_name} ${billResident.last_name}` : '',
    locked: billLocked,
  } : null
  const [closing, setClosing]     = useState(false) // Mark Complete opens the close-out form first
  // Cancelling asks for a reason (Maranatha's WorxHub "Rejected" reasons: duplicate,
  // incorrect or incomplete information, ...). It's the note on the status-change
  // entry in wo_activity and shows at the top of a cancelled ticket.
  const [cancelling, setCancelling]     = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  // Checklist progress (WorkOrderChecklist): unanswered steps only warn at close-out
  const [checklistSum, setChecklistSum] = useState(null)
  const checklistWarning = checklistSum?.unanswered > 0 && (
    <p className="mb-2 text-xs font-medium text-amber-700 dark:text-amber-400">
      {checklistSum.unanswered} of {checklistSum.total} checklist steps aren’t answered yet. You can still close the job.
    </p>
  )
  // The assigned tech can pass the job to another Maintenance staff member
  // (handoff_work_order: reassigns, logs the note, bells the new tech + supervisors)
  const [handingOff, setHandingOff]         = useState(false) // false | 'actions' | 'field' (where it was opened)
  const [handoffTargets, setHandoffTargets] = useState(null)
  const [handoffTo, setHandoffTo]           = useState('')
  const [handoffNote, setHandoffNote]       = useState('')
  const canHandOff = !!wo && wo.assigned_to === profile?.id && !['closed', 'cancelled'].includes(wo.status)
  const [note, setNote]           = useState('')
  const [notePhoto, setNotePhoto]   = useState(null)
  const [activity, setActivity]     = useState([])
  const [photos, setPhotos]         = useState([])
  const [pendingPhotos, setPendingPhotos] = useState([]) // staged for new WOs
  const [assets, setAssets]         = useState([])
  const [slaInfo, setSlaInfo]       = useState(null)
  const [saving, setSaving]         = useState(false)
  const [uploading, setUploading]   = useState(false)
  const [error, setError]           = useState('')
  const [showTemplates, setShowTemplates] = useState(false)
  const [aiLoading, setAiLoading]   = useState(false)
  const [aiResult, setAiResult]     = useState(null) // { reason, description } after a suggestion is applied, or { error }
  const [descBeforeAI, setDescBeforeAI] = useState(null) // original text, kept so "Use this description" can be undone

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  // Residents <-> locations (residents.location_id): picking a resident fills in their
  // location; picking a location fills in the resident who lives there (or offers a choice).
  const residentsAt = (locationId) => locationId ? residentList.filter(r => r.location_id === locationId) : []
  const pickResident = (r) => setForm(f => {
    const next = { ...f, resident_id: r?.id || '' }
    if (r?.location_id && locationPaths[r.location_id] && (!f.location_id || f.location_auto)) {
      Object.assign(next, { location_id: r.location_id, location_path: locationPaths[r.location_id], location_auto: true })
    }
    return next
  })
  const pickLocation = (loc) => setForm(f => {
    const next = { ...f, location_id: loc?.id || null, location_path: loc?.path || '', location_auto: false }
    const here = residentsAt(loc?.id)
    if (here.length === 1 && !f.resident_id) next.resident_id = here[0].id
    return next
  })
  const residentsHere = residentsAt(form.location_id).filter(r => r.id !== form.resident_id)

  // AI Assist: suggest category / subcategory / priority from title + description.
  // Fills the form; the person still reviews and can change anything before saving.
  async function suggestWithAI() {
    setAiLoading(true)
    setAiResult(null)
    setDescBeforeAI(null)
    const { data, error: fnErr } = await supabase.functions.invoke('ai-assist', {
      body: { task: 'wo_triage', title: form.title, description: form.description, organization_id: organization?.id },
    })
    const s = data?.suggestion
    if (fnErr || !s) {
      setAiResult({ error: 'Couldn’t get a suggestion right now — please pick the fields manually.' })
    } else {
      setForm(f => ({ ...f, category: s.category, subcategory: s.subcategory || '', priority: s.priority }))
      setAiResult({ reason: s.reason, description: s.description })
    }
    setAiLoading(false)
  }

  useEffect(() => {
    if (wo?.id) { fetchActivity(); fetchPhotos() }
    fetchAssets()
    if (wo?.priority) fetchSLA(wo.priority)
  }, [wo?.id])

  async function fetchActivity() {
    const { data } = await supabase.from('wo_activity')
      .select('*, profiles(first_name, last_name)')
      .eq('work_order_id', wo.id)
      .order('created_at', { ascending: false })
    setActivity(data || [])
  }

  // Latest cancel entry with a reason (activity is newest first)
  const cancelledEntry = wo?.status === 'cancelled'
    ? activity.find(a => a.action_type === 'status_change' && /to Cancelled$/.test(a.action || '') && a.note)
    : null

  async function cancelTicket() {
    const reason = cancelReason.trim()
    if (reason.length < 3) return
    setSaving(true); setError('')
    const { error: err } = await supabase.from('work_orders')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', wo.id)
    if (err) { setError(err.message); setSaving(false); return }
    await supabase.from('wo_activity').insert({
      work_order_id: wo.id, user_id: profile.id,
      action: 'Status changed to Cancelled', note: reason, action_type: 'status_change',
    })
    setSaving(false)
    onSave()
  }

  async function fetchPhotos() {
    const { data } = await supabase.from('wo_photos').select('*, profiles(first_name,last_name)')
      .eq('work_order_id', wo.id).order('created_at')
    setPhotos(data || [])
  }

  async function fetchAssets() {
    const { data } = await supabase.from('maintenance_assets')
      .select('id,name,asset_number').eq('organization_id', profile.organization_id).eq('is_active', true)
    setAssets(data || [])
  }

  async function fetchSLA(priority) {
    const { data } = await supabase.from('wo_sla_rules')
      .select('*').eq('organization_id', profile.organization_id).eq('priority', priority).single()
    setSlaInfo(data || null)
  }

  // When priority changes, reload SLA
  useEffect(() => { if (form.priority) fetchSLA(form.priority) }, [form.priority])

  async function addNote() {
    if (!note.trim() || !wo?.id) return
    let photoUrl = null
    if (notePhoto) {
      const path = `wo-notes/${wo.id}/${Date.now()}.${notePhoto.name.split('.').pop()}`
      const { error: upErr } = await supabase.storage.from('announcement-images').upload(path, notePhoto)
      if (!upErr) {
        const { data } = supabase.storage.from('announcement-images').getPublicUrl(path)
        photoUrl = data.publicUrl
      }
    }
    await supabase.from('wo_activity').insert({
      work_order_id: wo.id, user_id: profile.id,
      action: 'Note added', note: note.trim(),
      action_type: 'comment', photo_url: photoUrl,
    })
    setNote(''); setNotePhoto(null)
    fetchActivity()
  }

  async function uploadWOPhoto(file) {
    if (!wo?.id || !file) return
    setUploading(true)
    const path = `wo-photos/${wo.id}/${Date.now()}.${file.name.split('.').pop()}`
    const { error: upErr } = await supabase.storage.from('announcement-images').upload(path, file)
    if (!upErr) {
      const { data } = supabase.storage.from('announcement-images').getPublicUrl(path)
      await supabase.from('wo_photos').insert({
        work_order_id: wo.id, photo_url: data.publicUrl,
        photo_name: file.name, uploaded_by: profile.id,
      })
      await supabase.from('wo_activity').insert({
        work_order_id: wo.id, user_id: profile.id,
        action: 'Photo uploaded', action_type: 'photo', photo_url: data.publicUrl,
      })
      fetchPhotos(); fetchActivity()
    }
    setUploading(false)
  }

  async function openHandoff(where) {
    setClosing(false); setHandingOff(where)
    if (handoffTargets === null) {
      const { data, error: err } = await supabase.rpc('wo_handoff_targets')
      if (err) setError(err.message)
      setHandoffTargets(data || [])
    }
  }

  async function handOff() {
    setSaving(true); setError('')
    const { error: err } = await supabase.rpc('handoff_work_order', {
      p_work_order: wo.id, p_to: handoffTo, p_note: handoffNote,
    })
    setSaving(false)
    if (err) { setError(err.message); return }
    onSave()
  }

  async function handleSave() {
    if (!form.title.trim()) { setError('Title is required'); return }
    if (form.is_recurring && form.recur_type === 'weekly' && !form.recur_weekdays?.length) {
      setError('Pick at least one day of the week for this recurring task'); return
    }
    const newlyCancelled = !!wo?.id && form.status === 'cancelled' && wo.status !== 'cancelled'
    if (newlyCancelled && cancelReason.trim().length < 3) { setError('Give a reason for cancelling this ticket'); return }
    setSaving(true)

    // Auto-assign if no assignee set
    let assignedTo = form.assigned_to || null
    if (!assignedTo && !wo?.id) {
      const { data: rule } = await supabase.from('wo_auto_assign_rules')
        .select('assign_to').eq('organization_id', profile.organization_id)
        .eq('category', form.category).eq('is_active', true).single()
      if (rule?.assign_to) assignedTo = rule.assign_to
    }

    // Calculate SLA due dates for new WOs
    let slaResponseDue = null, slaCompletionDue = null
    if (!wo?.id && slaInfo) {
      const now = new Date()
      slaResponseDue   = new Date(now.getTime() + slaInfo.response_hours   * 3600000).toISOString()
      slaCompletionDue = new Date(now.getTime() + slaInfo.completion_hours * 3600000).toISOString()
    }

    const payload = {
      organization_id: profile.organization_id,
      title: form.title.trim(), description: form.description || null,
      category: form.category, subcategory: form.subcategory || null, priority: form.priority,
      unit: form.unit || null, building: form.building || null,
      location_detail: form.location_detail || null,
      location_id: form.location_id || null,
      location_path: form.location_path || null,
      resident_id: form.resident_id || null,
      assigned_to: assignedTo,
      additional_assignees: (form.additional_assignees || []).filter(id => id !== assignedTo),
      due_date: form.due_date || null,
      scheduled_time: form.due_date && form.scheduled_time ? form.scheduled_time : null,
      notes: form.notes || null,
      asset_id: form.asset_id || null,
      estimated_hours: form.estimated_hours ? parseFloat(form.estimated_hours) : null,
      vendor_name: form.vendor_name || null,
      vendor_phone: form.vendor_phone || null,
      vendor_eta: form.vendor_eta || null,
      is_recurring: form.is_recurring,
      recur_type: form.is_recurring ? form.recur_type : null,
      recur_interval_days: form.is_recurring && form.recur_type === 'interval' ? form.recur_interval_days : null,
      recur_day: form.is_recurring && form.recur_type === 'scheduled' ? form.recur_day : null,
      recur_month: form.is_recurring && form.recur_type === 'scheduled' ? (form.recur_month || null) : null,
      recur_weekdays: form.is_recurring && form.recur_type === 'weekly' ? [...form.recur_weekdays].sort((a, b) => a - b) : null,
      permission_to_enter: !!form.permission_to_enter,
      updated_at: new Date().toISOString(),
    }
    let err
    if (wo?.id) {
      if (form.status !== wo.status) {
        await supabase.from('wo_activity').insert({
          work_order_id: wo.id, user_id: profile.id,
          action: `Status changed from ${getStatus(wo.status).label} to ${getStatus(form.status).label}`,
          note: newlyCancelled ? cancelReason.trim() : null,
          action_type: 'status_change',
        })
        // Mark SLA responded if first assignment
        if (!wo.sla_responded_at && assignedTo) {
          payload.sla_responded_at = new Date().toISOString()
        }
      }
      if (form.assigned_to !== wo.assigned_to && form.assigned_to) {
        await supabase.from('wo_activity').insert({
          work_order_id: wo.id, user_id: profile.id,
          action: `Assigned to ${staffList.find(s => s.id === form.assigned_to)?.first_name || 'staff'}`,
          action_type: 'assigned',
        })
        if (!wo.sla_responded_at) payload.sla_responded_at = new Date().toISOString()
      }
      const before = helpersOf(wo)
      const after  = payload.additional_assignees
      const added   = after.filter(id => !before.includes(id))
      const removed = before.filter(id => !after.includes(id))
      const firstName = (id) => staffList.find(s => s.id === id)?.first_name || 'staff'
      if (added.length || removed.length) {
        await supabase.from('wo_activity').insert({
          work_order_id: wo.id, user_id: profile.id,
          action: [added.length && `Added ${added.map(firstName).join(', ')} to the job`,
                   removed.length && `Removed ${removed.map(firstName).join(', ')} from the job`].filter(Boolean).join('; '),
          action_type: 'assigned',
        })
      }
      payload.status = form.status
      Object.assign(payload, closeOutPayload(form, billingOn && !billLocked))
      if (form.status === 'closed' && wo.status !== 'closed') payload.completed_at = new Date().toISOString();
      ({ error: err } = await supabase.from('work_orders').update(payload).eq('id', wo.id))
    } else {
      payload.status = 'open'
      payload.submitted_by = profile.id
      if (slaResponseDue)   payload.sla_response_due   = slaResponseDue
      if (slaCompletionDue) payload.sla_completion_due = slaCompletionDue
      if (assignedTo)       payload.sla_responded_at   = new Date().toISOString()
      const { data: newWo, error: insErr } = await supabase.from('work_orders').insert(payload).select().single()
      err = insErr
      if (newWo) {
        await supabase.from('wo_activity').insert({
          work_order_id: newWo.id, user_id: profile.id,
          action: assignedTo
            ? `Work order created and auto-assigned to ${staffList.find(s => s.id === assignedTo)?.first_name || 'staff'}`
            : 'Work order created',
          action_type: 'created',
        })
        // Upload any photos staged before save
        for (const file of pendingPhotos) {
          const path = `wo-photos/${newWo.id}/${Date.now()}-${file.name}`
          const { error: upErr } = await supabase.storage.from('announcement-images').upload(path, file)
          if (!upErr) {
            const { data: urlData } = supabase.storage.from('announcement-images').getPublicUrl(path)
            await supabase.from('wo_photos').insert({
              work_order_id: newWo.id, photo_url: urlData.publicUrl,
              photo_name: file.name, uploaded_by: profile.id,
            })
            await supabase.from('wo_activity').insert({
              work_order_id: newWo.id, user_id: profile.id,
              action: 'Photo uploaded with ticket', action_type: 'photo', photo_url: urlData.publicUrl,
            })
          }
        }
      }
    }
    if (err) { setError(err.message); setSaving(false); return }
    onSave()
  }

  const isNew = !wo

  // Opened from Quick Actions or from the Assigned To field
  const handoffPanel = (
    <div className="mt-3 p-4 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 rounded-xl">
      <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-2">Hand off this job</div>
      {handoffTargets === null ? (
        <p className="text-xs text-slate-500">Loading Maintenance staff...</p>
      ) : handoffTargets.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">There's no one else in Maintenance to hand this to. Ask a Maintenance Supervisor.</p>
      ) : (
        <div className="space-y-2">
          <select value={handoffTo} onChange={e => setHandoffTo(e.target.value)}
            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white dark:bg-slate-800 dark:text-slate-100">
            <option value="">Choose who takes it...</option>
            {handoffTargets.map(t => (
              <option key={t.id} value={t.id}>{t.first_name} {t.last_name}{t.is_supervisor ? ' (Supervisor)' : ''}</option>
            ))}
          </select>
          <textarea value={handoffNote} onChange={e => setHandoffNote(e.target.value)} rows={2}
            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white dark:bg-slate-800 dark:text-slate-100 resize-none"
            placeholder="Why you're handing it off and where you left it..." />
          <p className="text-[11px] text-slate-400">They and the Maintenance Supervisors get a notification. The note goes on the activity timeline.</p>
        </div>
      )}
      {editing && (
        <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400">Handing off closes this ticket without saving your other edits. Save them first if you need them.</p>
      )}
      <div className="flex justify-end gap-2 mt-3">
        <button type="button" onClick={() => setHandingOff(false)} className="px-3 py-1.5 text-xs text-slate-500">Cancel</button>
        <button type="button" onClick={handOff}
          disabled={saving || !handoffTo || handoffNote.trim().length < 3}
          className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg">
          {saving ? 'Handing off...' : 'Hand off'}
        </button>
      </div>
    </div>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <div className="flex items-center gap-3">
            <Wrench size={18} className="text-brand-600" />
            <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">
              {!isNew && wo.wo_number != null && <span className="font-mono text-slate-400 dark:text-slate-500 mr-2">#{wo.wo_number}</span>}
              {isNew ? 'New Work Order' : editing ? 'Edit Work Order' : wo.title}
            </h2>
            {!isNew && <StatusBadge status={form.status} />}
          </div>
          <div className="flex items-center gap-2">
            {/* Tiered Maintenance employees take jobs from the open queue themselves */}
            {!isNew && !canTriage && !wo.assigned_to && !editing && (
              <button onClick={async () => {
                  setError('')
                  const { error: err } = await supabase.from('work_orders')
                    .update({ assigned_to: profile.id, updated_at: new Date().toISOString() }).eq('id', wo.id)
                  if (err) setError(err.message); else onSave()
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors">
                <Check size={14} /> Claim this job
              </button>
            )}
            {!isNew && canEdit && !editing && (
              <button onClick={() => setEditing(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-slate-600 dark:text-slate-300 hover:text-brand-600 border border-slate-200 dark:border-slate-700 hover:border-brand-300 rounded-lg transition-colors">
                <Edit2 size={14} /> Edit
              </button>
            )}
            <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {/* Form / View */}
          <div className="px-6 py-5 space-y-4">
            {error && <div className="px-4 py-2 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>}

            {cancelledEntry && (
              <div className="px-4 py-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl">
                <div className="text-sm">
                  <span className="font-semibold text-red-700 dark:text-red-400">Cancelled: </span>
                  <span className="text-slate-700 dark:text-slate-200 whitespace-pre-line">{cancelledEntry.note}</span>
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {[cancelledEntry.profiles && `${cancelledEntry.profiles.first_name || ''} ${cancelledEntry.profiles.last_name || ''}`.trim(),
                    new Date(cancelledEntry.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })]
                    .filter(Boolean).join(' · ')}
                </div>
              </div>
            )}

            {/* Template picker — new tickets only */}
            {isNew && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowTemplates(t => !t)}
                  className="flex items-center gap-2 px-3 py-2 border border-dashed border-brand-300 rounded-xl text-sm text-brand-600 hover:bg-brand-50 transition-colors w-full">
                  <FileText size={14} />
                  <span className="flex-1 text-left">Pick a template...</span>
                  {showTemplates ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
                {showTemplates && (
                  <div className="mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg overflow-hidden max-h-56 overflow-y-auto">
                    {TEMPLATES.map(t => (
                      <button
                        key={t.label}
                        type="button"
                        onClick={() => {
                          setForm(f => ({
                            ...f,
                            title:       t.label,
                            category:    t.category,
                            subcategory: '',
                            priority:    t.priority,
                            description: t.description,
                          }))
                          setShowTemplates(false)
                        }}
                        className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-left border-b border-slate-50 dark:border-slate-800 last:border-0">
                        <div>
                          <div className="text-sm font-medium text-slate-800 dark:text-slate-100">{t.label}</div>
                          <div className="text-xs text-slate-400 capitalize">
                            {categories.find(c => c.key === t.category)?.label} · {t.priority}
                          </div>
                        </div>
                        <ChevronRight size={14} className="text-slate-300 flex-shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* SLA Banner for new work orders */}
            {isNew && slaInfo && (
              <div className="flex items-center gap-3 px-4 py-3 bg-brand-50 border border-brand-200 rounded-xl text-xs">
                <Clock size={13} className="text-brand-600 flex-shrink-0" />
                <span className="text-brand-700">
                  <strong>{form.priority}</strong> priority SLA:
                  respond within <strong>{slaInfo.response_hours}h</strong>,
                  complete within <strong>{slaInfo.completion_hours}h</strong>
                </span>
              </div>
            )}
            {/* SLA breach warning for existing WOs */}
            {!isNew && wo.sla_completion_due && new Date(wo.sla_completion_due) < new Date() && wo.status !== 'closed' && (
              <div className="flex items-center gap-2 px-4 py-2 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
                <AlertTriangle size={13} /> SLA breached — completion was due {new Date(wo.sla_completion_due).toLocaleString()}
              </div>
            )}

            {/* Title */}
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Title *</label>
              {editing
                ? <input value={form.title} onChange={e => set('title', e.target.value)}
                    className="w-full px-4 py-2.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                    placeholder="Describe the issue..." />
                : <p className="text-slate-800 dark:text-slate-100 font-medium">{wo.title}</p>}
              {!editing && wo.source && wo.source !== 'staff' && (
                <div className="mt-2 flex items-center gap-2 text-xs">
                  <span className={`px-2 py-0.5 rounded-full font-semibold ${
                    wo.source === 'family'   ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-400' :
                    wo.source === 'resident' ? 'bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-400'   : ''
                  }`}>
                    {wo.source === 'family' ? '👨‍👩‍👧 Submitted by Family' : '🏠 Submitted by Resident'}
                  </span>
                  {wo.submitted_by_name && <span className="text-slate-400">{wo.submitted_by_name}</span>}
                </div>
              )}
            </div>

            {/* Category / Priority / Status row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Category</label>
                {triageEditable
                  ? <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value, subcategory: '' }))}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500">
                      {topLevelCategories(categories).map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
                    </select>
                  : <p className="text-sm text-slate-700 dark:text-slate-300">{categories.find(c => c.key === wo.category)?.label ?? wo.category}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Priority</label>
                {triageEditable
                  ? <select value={form.priority} onChange={e => set('priority', e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500">
                      {PRIORITIES.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
                    </select>
                  : <span className={`text-sm font-medium ${getPriority(wo.priority).color}`}>{getPriority(wo.priority).label}</span>}
              </div>
              {!isNew && (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Status</label>
                  {editing
                    ? <select value={form.status} onChange={e => set('status', e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500">
                        {STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                      </select>
                    : <StatusBadge status={wo.status} />}
                </div>
              )}
            </div>

            {editing && wo?.id && form.status === 'cancelled' && wo.status !== 'cancelled' && (
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Reason for cancelling *</label>
                <textarea value={cancelReason} onChange={e => setCancelReason(e.target.value)} rows={2}
                  placeholder="e.g. Duplicate of #77412, or incorrect / incomplete information"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
            )}

            {/* Subcategory — only shown when the selected category has any */}
            {(() => {
              const catId = categories.find(c => c.key === form.category)?.id
              const subs  = catId ? subcategoriesOf(categories, catId) : []
              if (!subs.length && !wo?.subcategory) return null
              return (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Subcategory</label>
                  {triageEditable
                    ? <select value={form.subcategory} onChange={e => set('subcategory', e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500">
                        <option value="">— None —</option>
                        {subs.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                      </select>
                    : <p className="text-sm text-slate-700 dark:text-slate-300">{categories.find(c => c.key === wo.subcategory)?.label ?? wo.subcategory ?? '—'}</p>}
                </div>
              )
            })()}

            {/* Location */}
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Location</label>
              {editing ? (
                <LocationPickerButton
                  value={form.location_id ? { id: form.location_id, path: form.location_path } : null}
                  onChange={pickLocation}
                />
              ) : (
                <p className="text-sm text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <MapPin size={14} className="text-slate-400" />
                  {form.location_path || [wo.building, wo.unit, wo.location_detail].filter(Boolean).join(' · ') || '—'}
                </p>
              )}
            </div>

            {/* Asset Link + estimate (Maintenance team only) */}
            {showMaintFields && <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Linked Asset</label>
                {editing
                  ? <select value={form.asset_id || ''} onChange={e => set('asset_id', e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500">
                      <option value="">No specific asset</option>
                      {assets.map(a => <option key={a.id} value={a.id}>{a.name}{a.asset_number ? ` (${a.asset_number})` : ''}</option>)}
                    </select>
                  : <p className="text-sm text-slate-700 dark:text-slate-300">
                      {wo?.asset_id ? (assets.find(a => a.id === wo.asset_id)?.name || '—') : '—'}
                    </p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Est. Hours</label>
                {editing
                  ? <input type="number" step="0.5" value={form.estimated_hours} onChange={e => set('estimated_hours', e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                      placeholder="e.g. 2.0" />
                  : <p className="text-sm text-slate-700 dark:text-slate-300">{wo?.estimated_hours ? `${wo.estimated_hours}h` : '—'}</p>}
              </div>
            </div>}

            {/* Resident */}
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Resident</label>
              {editing
                ? <>
                    <ResidentPicker residents={residentList} value={form.resident_id} onChange={pickResident} />
                    {residentsHere.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-xs text-slate-500">
                        {form.resident_id ? 'Also lives here:' : 'Lives here:'}
                        {residentsHere.map(r => (
                          <button key={r.id} type="button" onClick={() => set('resident_id', r.id)}
                            className="px-2 py-0.5 rounded-full border border-brand-200 dark:border-brand-900 text-brand-700 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-slate-800">
                            {r.first_name} {r.last_name}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                : <p className="text-sm text-slate-700 dark:text-slate-300">
                    {wo.residents ? `${wo.residents.first_name} ${wo.residents.last_name} — Unit ${wo.residents.unit}` : '—'}
                  </p>}
            </div>

            {/* Assigned To / Due Date */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Assigned To</label>
                {editing && canAssign
                  ? <select value={form.assigned_to} onChange={e => set('assigned_to', e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500">
                      <option value="">Unassigned</option>
                      {/* Assigned before the list became Maintenance-only: keep showing them */}
                      {form.assigned_to && !staffList.some(s => s.id === form.assigned_to) && wo?.assigned_profiles && (
                        <option value={form.assigned_to}>{wo.assigned_profiles.first_name} {wo.assigned_profiles.last_name} (not in Maintenance)</option>
                      )}
                      {staffList.map(s => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
                    </select>
                  : <p className="text-sm text-slate-700 dark:text-slate-300 flex items-center gap-2 flex-wrap">
                      {wo?.assigned_profiles ? `${wo.assigned_profiles.first_name} ${wo.assigned_profiles.last_name}` : '—'}
                      {/* Technicians can't pick an assignee, but can pass their own job on */}
                      {canHandOff && !canAssign && handingOff !== 'field' && (
                        <button type="button" onClick={() => openHandoff('field')}
                          className="flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 dark:text-indigo-400">
                          <ArrowUpDown size={11} /> Hand off
                        </button>
                      )}
                    </p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Due Date</label>
                {triageEditable
                  ? <div className="flex gap-2">
                      <input type="date" value={form.due_date} onChange={e => set('due_date', e.target.value)}
                        className="flex-1 min-w-0 px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                      {showMaintFields && <input type="time" value={form.scheduled_time || ''} onChange={e => set('scheduled_time', e.target.value)} disabled={!form.due_date}
                        title="Optional time, for the Calendar" className="w-28 px-2 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:opacity-50" />}
                    </div>
                  : <p className="text-sm text-slate-700 dark:text-slate-300">{wo.due_date ? parseDay(wo.due_date).toLocaleDateString() : '—'}{wo.scheduled_time ? ' at ' + new Date('2000-01-01T' + wo.scheduled_time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ''}</p>}
              </div>
            </div>

            {/* Additional techs — more than one person working the job */}
            {(() => {
              const lead = form.assigned_to || wo?.assigned_to
              const helpers = (form.additional_assignees || []).filter(id => id !== lead)
              const nameOf = (id) => { const s = staffList.find(x => x.id === id); return s ? `${s.first_name} ${s.last_name}` : 'Former staff' }
              if (editing && canAssign) {
                const options = staffList.filter(s => s.id !== lead)
                if (!options.length) return null
                return (
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Additional Techs</label>
                    <div className="flex flex-wrap gap-1.5">
                      {options.map(s => {
                        const on = helpers.includes(s.id)
                        return (
                          <button key={s.id} type="button"
                            onClick={() => set('additional_assignees', on ? helpers.filter(id => id !== s.id) : [...helpers, s.id])}
                            className={`flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-medium transition-colors ${on ? 'bg-brand-600 border-brand-600 text-white' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300'}`}>
                            {on ? <Check size={11} /> : <Plus size={11} />} {s.first_name} {s.last_name}
                          </button>
                        )
                      })}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">They see this job under "My jobs" and can work it. Assigned To stays the lead.</p>
                  </div>
                )
              }
              if (!helpers.length) return null
              return (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Additional Techs</label>
                  <p className="text-sm text-slate-700 dark:text-slate-300">{helpers.map(nameOf).join(', ')}</p>
                </div>
              )
            })()}

            {handingOff === 'field' && handoffPanel}

            {/* Description */}
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Description</label>
              {editing
                ? <textarea value={form.description} onChange={e => set('description', e.target.value)} rows={3}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none"
                    placeholder="Details about the issue..." />
                : <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{wo.description || '—'}</p>}

              {/* AI Assist — new tickets only, when the org has it enabled */}
              {isNew && aiEnabled && (
                <div className="mt-2">
                  <button type="button" onClick={suggestWithAI}
                    disabled={aiLoading || (!form.title.trim() && !form.description.trim())}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 dark:text-brand-400 bg-brand-50 dark:bg-brand-950/50 border border-brand-200 dark:border-brand-900 rounded-lg hover:bg-brand-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                    <Sparkles size={13} className={aiLoading ? 'animate-pulse' : ''} />
                    {aiLoading ? 'Thinking...' : 'Suggest category, priority & description'}
                  </button>
                  {aiResult?.reason && (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-brand-600">AI suggested</span> — {categories.find(c => c.key === form.category)?.label ?? form.category}, {getPriority(form.priority).label} priority. {aiResult.reason} Review the fields above before saving.
                    </p>
                  )}
                  {aiResult?.description && aiResult.description !== form.description && descBeforeAI === null && (
                    <div className="mt-2 p-3 bg-brand-50/60 dark:bg-brand-950/30 border border-brand-100 dark:border-brand-900 rounded-lg">
                      <div className="text-xs font-semibold text-brand-700 dark:text-brand-400 mb-1">Suggested description</div>
                      <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{aiResult.description}</p>
                      <button type="button"
                        onClick={() => { setDescBeforeAI(form.description); set('description', aiResult.description) }}
                        className="mt-2 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors">
                        <Check size={13} /> Use this description
                      </button>
                    </div>
                  )}
                  {descBeforeAI !== null && (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                      Description replaced with the AI suggestion.{' '}
                      <button type="button" onClick={() => { set('description', descBeforeAI); setDescBeforeAI(null) }}
                        className="font-semibold text-brand-600 hover:underline">Undo</button>
                    </p>
                  )}
                  {aiResult?.error && <p className="mt-2 text-xs text-red-600">{aiResult.error}</p>}
                </div>
              )}
            </div>

            {/* Permission to enter — anyone opening a work order can set it */}
            {editing
              ? <label className="flex items-start gap-2.5 p-3 bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl cursor-pointer">
                  <input type="checkbox" checked={!!form.permission_to_enter} onChange={e => set('permission_to_enter', e.target.checked)}
                    className="w-4 h-4 mt-0.5 rounded text-brand-600" />
                  <span>
                    <span className="block text-sm font-medium text-slate-700 dark:text-slate-300">Permission to enter the home</span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">Maintenance may go in if no one is home.</span>
                  </span>
                </label>
              : <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Permission to Enter Home</label>
                  <p className="text-sm text-slate-700 dark:text-slate-300">{wo?.permission_to_enter ? 'Yes' : 'No'}</p>
                </div>}

            {/* Vendor Info — Maintenance team only; shown when editing, awaiting a vendor, or one is set */}
            {showMaintFields && (editing || form.status === 'awaiting_vendor' || wo?.vendor_name) && (
              <div className="p-4 bg-orange-50 dark:bg-orange-950/30 border border-orange-100 dark:border-orange-900 rounded-xl">
                <label className="block text-xs font-semibold text-orange-700 dark:text-orange-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                  <Truck size={13} /> Vendor Information
                </label>
                {triageEditable ? (
                  <div className="grid grid-cols-2 gap-2">
                    <input value={form.vendor_name} onChange={e => set('vendor_name', e.target.value)}
                      className="px-3 py-2 border border-orange-200 dark:border-orange-900 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white dark:bg-slate-800 dark:text-slate-100"
                      placeholder="Vendor / Company name" />
                    <input value={form.vendor_phone} onChange={e => set('vendor_phone', e.target.value)}
                      className="px-3 py-2 border border-orange-200 dark:border-orange-900 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white dark:bg-slate-800 dark:text-slate-100"
                      placeholder="Phone" />
                    <input type="datetime-local" value={form.vendor_eta} onChange={e => set('vendor_eta', e.target.value)}
                      className="col-span-2 px-3 py-2 border border-orange-200 dark:border-orange-900 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white dark:bg-slate-800 dark:text-slate-100" />
                  </div>
                ) : (
                  <div className="text-sm text-slate-700 dark:text-slate-300 space-y-0.5">
                    {wo.vendor_name && <div><span className="font-medium">Vendor:</span> {wo.vendor_name}</div>}
                    {wo.vendor_phone && <div><span className="font-medium">Phone:</span> {wo.vendor_phone}</div>}
                    {wo.vendor_eta && <div><span className="font-medium">ETA:</span> {new Date(wo.vendor_eta).toLocaleString()}</div>}
                  </div>
                )}
              </div>
            )}

            {/* Close-out: type, hours, parts, vendor cost */}
            {wo && (editing || wo.status === 'closed') && (
              <div className="p-4 bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl">
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Close-out</label>
                {editing && form.status === 'closed' && wo.status !== 'closed' && checklistWarning}
                {editing ? <CloseOutFields form={form} set={set} billing={billingProp} /> : (
                  <>
                    <div className="text-sm text-slate-700 dark:text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
                      <span>{WORK_TYPES.find(t => t.key === wo.work_type)?.label ?? 'Routine repair'}</span>
                      {wo.actual_hours != null && <span>{Number(wo.actual_hours)} h labor</span>}
                      {fmtCost(wo.parts_cost) && <span>Parts {fmtCost(wo.parts_cost)}</span>}
                      {fmtCost(wo.vendor_cost) && <span>Vendor {fmtCost(wo.vendor_cost)}</span>}
                      {wo.actual_hours == null && wo.parts_cost == null && wo.vendor_cost == null && <span className="text-slate-400">No costs recorded</span>}
                    </div>
                    {billingOn && wo.bill_resident && (
                      <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span className="font-medium">Billed to {billingProp?.residentName || 'the resident'}:</span>
                        {billCharges.length === 0 && <span className="text-slate-400">goes to Resident Charges when the job is Completed</span>}
                        {billCharges.map(c => (
                          <span key={c.source}>
                            {c.source === 'wo_labor' ? `${Number(c.quantity)} h labor` : 'Parts'}
                            {c.amount != null && ` ${fmtCost(c.amount)}`}
                            <span className={`ml-1.5 text-[11px] px-1.5 py-0.5 rounded ${c.status === 'billed'
                              ? 'bg-green-50 text-green-700 dark:bg-green-950/50 dark:text-green-300'
                              : c.status === 'void' ? 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                              : 'bg-yellow-50 text-yellow-700 dark:bg-yellow-950/50 dark:text-yellow-300'}`}>
                              {c.status === 'billed' ? 'Billed' : c.status === 'void' ? 'Void' : 'Waiting for the business office'}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Recurring — Maintenance team only */}
            {showMaintFields && !editing && wo?.is_recurring && !isPmJob(wo) && (
              <p className="text-sm text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <RefreshCw size={14} className="text-brand-500" /> Repeats: {recurLabel(wo)}
              </p>
            )}
            {showMaintFields && !editing && isUpcomingRecurring(wo) && (
              <p className="text-sm text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl px-3 py-2">
                Not due yet. This shows up in the work order list on {parseDay(wo.due_date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}. Completing or cancelling it now skips that date.
              </p>
            )}
            {showMaintFields && editing && isPmJob(form) && (
              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <RefreshCw size={12} /> This job comes from a PM Schedule, which makes the next one. Change how often it repeats in Maintenance → PM Schedules.
              </p>
            )}
            {showMaintFields && editing && !isPmJob(form) && (
              <div className="p-4 bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl">
                <label className="flex items-center gap-2 cursor-pointer mb-3">
                  <input type="checkbox" checked={form.is_recurring} onChange={e => set('is_recurring', e.target.checked)}
                    className="w-4 h-4 rounded text-brand-600" />
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <RefreshCw size={14} /> Recurring Task
                  </span>
                </label>
                {form.is_recurring && (
                  <div className="space-y-3 pl-6">
                    <div className="flex flex-wrap gap-x-4 gap-y-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="radio" checked={form.recur_type === 'weekly'} onChange={() => {
                          set('recur_type', 'weekly')
                          // Start with the due date's weekday so one click is enough for "same day every week"
                          if (!form.recur_weekdays?.length) {
                            set('recur_weekdays', [form.due_date ? new Date(form.due_date + 'T12:00:00').getDay() : new Date().getDay()])
                          }
                        }} />
                        <span className="text-sm text-slate-700 dark:text-slate-300">Weekly</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="radio" checked={form.recur_type === 'interval'} onChange={() => set('recur_type', 'interval')} />
                        <span className="text-sm text-slate-700 dark:text-slate-300">Every X days</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="radio" checked={form.recur_type === 'scheduled'} onChange={() => set('recur_type', 'scheduled')} />
                        <span className="text-sm text-slate-700 dark:text-slate-300">Specific date</span>
                      </label>
                    </div>
                    {form.recur_type === 'weekly' ? (
                      <div>
                        <div className="flex flex-wrap gap-1.5">
                          {WEEKDAYS.map((d, i) => {
                            const on = (form.recur_weekdays || []).includes(i)
                            return (
                              <button key={d} type="button"
                                onClick={() => set('recur_weekdays', on ? form.recur_weekdays.filter(x => x !== i) : [...(form.recur_weekdays || []), i])}
                                className={`w-11 py-1.5 rounded-lg border text-xs font-medium transition-colors ${on
                                  ? 'bg-brand-600 border-brand-600 text-white'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'}`}>
                                {d}
                              </button>
                            )
                          })}
                        </div>
                        <div className="flex gap-3 mt-2 text-xs">
                          <button type="button" onClick={() => set('recur_weekdays', [1,2,3,4,5])} className="text-brand-600 hover:underline">Mon–Fri</button>
                          <button type="button" onClick={() => set('recur_weekdays', [0,1,2,3,4,5,6])} className="text-brand-600 hover:underline">Every day</button>
                        </div>
                      </div>
                    ) : form.recur_type === 'interval' ? (
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-slate-600 dark:text-slate-300">Every</span>
                        <input type="number" min={1} value={form.recur_interval_days} onChange={e => set('recur_interval_days', parseInt(e.target.value))}
                          className="w-20 px-3 py-1.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                        <span className="text-sm text-slate-600 dark:text-slate-300">days</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-slate-600 dark:text-slate-300">Day</span>
                        <input type="number" min={1} max={31} value={form.recur_day} onChange={e => set('recur_day', parseInt(e.target.value))}
                          className="w-16 px-3 py-1.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                        <span className="text-sm text-slate-600 dark:text-slate-300">of</span>
                        <select value={form.recur_month} onChange={e => set('recur_month', e.target.value)}
                          className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500">
                          <option value="">Every month</option>
                          {MONTHS.map((m,i) =>
                            <option key={i+1} value={i+1}>{m}</option>)}
                        </select>
                      </div>
                    )}
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {recurLabel({ ...form, recur_month: form.recur_month ? Number(form.recur_month) : null })}. When this job is completed or cancelled, the next one shows up in the list on its next date. Untick Recurring Task to stop the series.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Internal Notes — Maintenance team only */}
            {showMaintFields && <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Internal Notes</label>
              {editing
                ? <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none"
                    placeholder="Internal notes (not visible to residents)..." />
                : wo.notes && <p className="text-sm text-slate-600 dark:text-slate-300 italic">{wo.notes}</p>}
            </div>}

            {/* Checklist — copied from the PM schedule, or added by the Maintenance team */}
            {!isNew && (
              <WorkOrderChecklist wo={wo} canAddChecklist={showMaintFields} onSummary={setChecklistSum} onChanged={fetchActivity} />
            )}

            {/* Photos — staged on new tickets, live upload on existing */}
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                <Camera size={13} /> Photos
                {isNew && pendingPhotos.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 bg-brand-100 text-brand-700 rounded-full text-xs font-medium">
                    {pendingPhotos.length} staged
                  </span>
                )}
                {!isNew && photos.length > 0 && (
                  <span className="text-slate-400 font-normal">({photos.length})</span>
                )}
              </label>

              {/* Staged previews for new tickets */}
              {isNew && pendingPhotos.length > 0 && (
                <div className="flex gap-2 flex-wrap mb-2">
                  {pendingPhotos.map((file, i) => (
                    <div key={i} className="relative w-20 h-20 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 group">
                      <img src={URL.createObjectURL(file)} alt="" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setPendingPhotos(p => p.filter((_, idx) => idx !== i))}
                        className="absolute top-1 right-1 w-5 h-5 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <X size={10} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Existing ticket photos */}
              {!isNew && photos.length > 0 && (
                <div className="flex gap-2 flex-wrap mb-2">
                  {photos.map(p => (
                    <a key={p.id} href={p.photo_url} target="_blank" rel="noopener noreferrer"
                      className="relative w-20 h-20 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 hover:border-brand-300 transition-all group">
                      <img src={p.photo_url} alt={p.caption || ''} className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-all" />
                    </a>
                  ))}
                </div>
              )}

              {/* Upload button — staging for new, live for existing */}
              <label className={`flex items-center gap-2 px-3 py-2.5 border-2 border-dashed rounded-xl cursor-pointer transition-colors
                ${uploading ? 'border-brand-300 bg-brand-50' : 'border-slate-200 dark:border-slate-700 hover:border-brand-400 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
                <Camera size={14} className="text-slate-400" />
                <span className="text-xs text-slate-500">
                  {isNew
                    ? pendingPhotos.length > 0 ? 'Add another photo' : 'Attach a photo (optional)'
                    : uploading ? 'Uploading...' : 'Upload photo'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  multiple={isNew}
                  className="hidden"
                  disabled={uploading}
                  onChange={e => {
                    if (isNew) {
                      const files = Array.from(e.target.files || [])
                      setPendingPhotos(p => [...p, ...files])
                      e.target.value = ''
                    } else if (e.target.files?.[0]) {
                      uploadWOPhoto(e.target.files[0])
                    }
                  }}
                />
              </label>
            </div>

            {/* Quick-action status strip — existing tickets, not in edit mode */}
            {!isNew && !editing && (
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Quick Actions</label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { status: 'in_progress',     label: 'Start Working',   color: 'bg-brand-600 hover:bg-brand-700 text-white',         show: ['open','assigned'] },
                    { status: 'on_hold',          label: 'Put On Hold',     color: 'bg-slate-200 hover:bg-slate-300 text-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 dark:text-slate-200',      show: ['open','assigned','in_progress'] },
                    { status: 'awaiting_vendor',  label: 'Awaiting Vendor', color: 'bg-orange-100 hover:bg-orange-200 text-orange-700 dark:bg-orange-950/50 dark:hover:bg-orange-900/50 dark:text-orange-400',   show: ['open','assigned','in_progress'] },
                    { status: 'closed',           label: 'Mark Complete',   color: 'bg-green-600 hover:bg-green-700 text-white',          show: ['open','assigned','in_progress','on_hold','awaiting_vendor'] },
                    { status: 'cancelled',        label: 'Cancel Ticket',   color: 'bg-red-100 hover:bg-red-200 text-red-700 dark:bg-red-950/50 dark:hover:bg-red-900/50 dark:text-red-400',            show: ['open','pending_approval'] },
                  ]
                  .filter(a => a.show.includes(wo.status) && canClose)
                  .map(action => (
                    <button
                      key={action.status}
                      type="button"
                      onClick={async () => {
                        if (action.status === 'closed') { setHandingOff(false); setCancelling(false); setClosing(true); return }
                        if (action.status === 'cancelled') { setHandingOff(false); setClosing(false); setCancelling(true); return }
                        const updatePayload = {
                          status: action.status,
                          updated_at: new Date().toISOString(),
                          ...(action.status === 'closed' ? { completed_at: new Date().toISOString() } : {}),
                        }
                        await supabase.from('work_orders').update(updatePayload).eq('id', wo.id)
                        await supabase.from('wo_activity').insert({
                          work_order_id: wo.id, user_id: profile.id,
                          action: `Status changed to ${getStatus(action.status).label}`,
                          action_type: 'status_change',
                        })
                        onSave()
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${action.color}`}>
                      {action.label}
                    </button>
                  ))}
                  {canHandOff && (
                    <button type="button" onClick={() => openHandoff('actions')}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors bg-indigo-100 hover:bg-indigo-200 text-indigo-700 dark:bg-indigo-950/50 dark:hover:bg-indigo-900/50 dark:text-indigo-400">
                      <ArrowUpDown size={12} /> Hand Off
                    </button>
                  )}
                </div>
                {handingOff === 'actions' && handoffPanel}
                {cancelling && (
                  <div className="mt-3 p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl">
                    <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-2">Cancel this ticket</div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Reason *</label>
                    <textarea value={cancelReason} onChange={e => setCancelReason(e.target.value)} rows={2} autoFocus
                      placeholder="e.g. Duplicate of #77412, or incorrect / incomplete information"
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-400" />
                    <p className="text-[11px] text-slate-400 mt-1">Shown at the top of the ticket and saved on the activity timeline.</p>
                    <div className="flex justify-end gap-2 mt-3">
                      <button type="button" onClick={() => { setCancelling(false); setCancelReason('') }}
                        className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-800">
                        Keep ticket
                      </button>
                      <button type="button" onClick={cancelTicket} disabled={saving || cancelReason.trim().length < 3}
                        className="px-3 py-1.5 rounded-xl text-xs font-medium bg-red-600 hover:bg-red-700 text-white disabled:opacity-50">
                        {saving ? 'Cancelling...' : 'Cancel ticket'}
                      </button>
                    </div>
                  </div>
                )}
                {closing && (
                  <div className="mt-3 p-4 bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-900 rounded-xl">
                    <div className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-2">Close this job</div>
                    {checklistWarning}
                    <CloseOutFields form={form} set={set} billing={billingProp} />
                    <div className="flex justify-end gap-2 mt-3">
                      <button type="button" onClick={() => setClosing(false)} className="px-3 py-1.5 text-xs text-slate-500">Cancel</button>
                      <button type="button" disabled={saving}
                        onClick={async () => {
                          setSaving(true); setError('')
                          const now = new Date().toISOString()
                          const costs = closeOutPayload(form, billingOn && !billLocked)
                          const { error: err } = await supabase.from('work_orders')
                            .update({ status: 'closed', completed_at: now, updated_at: now, ...costs }).eq('id', wo.id)
                          if (err) { setError(err.message); setSaving(false); return }
                          const parts = [
                            WORK_TYPES.find(t => t.key === costs.work_type)?.label,
                            costs.actual_hours != null && `${costs.actual_hours} h`,
                            costs.parts_cost != null && `parts ${fmtCost(costs.parts_cost)}`,
                            costs.vendor_cost != null && `vendor ${fmtCost(costs.vendor_cost)}`,
                          ].filter(Boolean).join(', ')
                          await supabase.from('wo_activity').insert({
                            work_order_id: wo.id, user_id: profile.id,
                            action: `Status changed to Closed (${parts})`, action_type: 'status_change',
                          })
                          setSaving(false); setClosing(false)
                          onSave()
                        }}
                        className="px-4 py-1.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg">
                        {saving ? 'Closing...' : 'Close job'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Activity Log */}
            {!isNew && (
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                  <MessageSquare size={13} /> Activity Timeline
                </label>
                <div className="space-y-2 mb-3 max-h-48 overflow-y-auto">
                  {activity.length === 0
                    ? <p className="text-xs text-slate-400 italic">No activity yet</p>
                    : activity.map(a => {
                      const dotColor = {
                        created: 'bg-green-500', status_change: 'bg-brand-500',
                        assigned: 'bg-indigo-500', comment: 'bg-slate-400',
                        photo: 'bg-purple-500', completed: 'bg-green-600',
                      }[a.action_type] || 'bg-slate-300'
                      return (
                        <div key={a.id} className="flex gap-2.5 text-xs">
                          <div className={`w-2 h-2 rounded-full mt-1.5 flex-shrink-0 ${dotColor}`} />
                          <div className="flex-1">
                            <span className="text-slate-700 dark:text-slate-300 font-medium">{a.action}</span>
                            {a.note && <p className="text-slate-500 dark:text-slate-400 mt-0.5 bg-slate-50 dark:bg-slate-800 px-2 py-1 rounded-lg">{a.note}</p>}
                            {a.photo_url && (
                              <a href={a.photo_url} target="_blank" rel="noopener noreferrer">
                                <img src={a.photo_url} alt="" className="mt-1 w-24 h-16 object-cover rounded-lg border border-slate-200 dark:border-slate-700 hover:border-brand-300 transition-all" />
                              </a>
                            )}
                            <div className="text-slate-400 mt-0.5">
                              {a.profiles ? `${a.profiles.first_name} ${a.profiles.last_name} · ` : ''}
                              {new Date(a.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} {new Date(a.created_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                </div>
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input value={note} onChange={e => setNote(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && !e.shiftKey && addNote()}
                      className="flex-1 px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                      placeholder="Add a comment..." />
                    <button onClick={addNote} className="px-3 py-2 bg-brand-600 text-white rounded-lg text-sm hover:bg-brand-700 transition-colors">Add</button>
                  </div>
                  {/* Attach photo to comment */}
                  <label className="flex items-center gap-1.5 cursor-pointer text-xs text-slate-400 hover:text-brand-600 transition-colors">
                    <Upload size={11} />
                    {notePhoto ? <span className="text-green-600">{notePhoto.name} attached</span> : 'Attach photo to comment'}
                    <input type="file" accept="image/*" className="hidden"
                      onChange={e => setNotePhoto(e.target.files?.[0] || null)} />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        {editing && (
          <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3 flex-shrink-0">
            <button onClick={isNew ? onClose : () => setEditing(false)}
              className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 hover:text-slate-800 dark:hover:text-slate-100 font-medium">Cancel</button>
            <button onClick={handleSave} disabled={saving}
              className="px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-medium rounded-lg transition-colors">
              {saving ? 'Saving...' : isNew ? 'Create Work Order' : 'Save Changes'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Scanned asset label (AssetBarcodeLabels → /app/maintenance?asset=<id>) ──
// Shows the asset's work order history (Maintenance staff: every job; others: the
// ones they submitted) and starts a new work order with the asset already linked.
function AssetScanPanel({ asset, workOrders, isPrivileged, canCreate, onOpen, onNew, onClose }) {
  const history = workOrders.filter(w => w.asset_id === asset.id)
  const openJobs = history.filter(w => !['closed', 'cancelled'].includes(w.status))
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4" onClick={onClose}>
      <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2"><Package size={18} className="text-brand-600 flex-shrink-0" /><h2 className="font-display font-semibold text-slate-800 dark:text-slate-100 truncate">{asset.name}</h2></div>
            <div className="text-xs text-slate-400 mt-1">{[asset.asset_number && `#${asset.asset_number}`, asset.location, asset.building].filter(Boolean).join(' · ') || 'Asset'}</div>
            {asset.status === 'out_of_service' && <div className="text-xs font-semibold text-red-600 mt-1">Out of service</div>}
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">
            {isPrivileged ? 'Work order history' : 'Your work orders for this asset'} · {history.length}{openJobs.length ? ` (${openJobs.length} open)` : ''}
          </div>
          {history.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">No work orders for this asset yet.</p>
          ) : (
            <div className="space-y-2">
              {history.map(w => (
                <button key={w.id} onClick={() => onOpen(w)}
                  className="w-full text-left p-3 rounded-xl border border-slate-100 dark:border-slate-800 hover:border-brand-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                      {w.wo_number != null && <span className="font-mono text-xs text-slate-400 mr-1.5">#{w.wo_number}</span>}{w.title}
                    </span>
                    <StatusBadge status={w.status} />
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    Opened {new Date(w.created_at).toLocaleDateString()}
                    {w.completed_at && ` · Closed ${new Date(w.completed_at).toLocaleDateString()}`}
                    {w.assigned_profiles && ` · ${w.assigned_profiles.first_name} ${w.assigned_profiles.last_name}`}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-300 font-medium">Close</button>
          {canCreate && (
            <button onClick={onNew}
              className="flex items-center gap-2 px-5 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-xl">
              <Plus size={15} /> New Work Order
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────
export default function WorkOrders() {
  const { profile, organization, hasDepartmentAccess, tierFor, departmentRoles, isSuperAdmin } = useAuth()
  // Who sees Linked Asset, Est. Hours, Vendor Information, Recurring Task and Internal Notes on a work
  // order: anyone in the Maintenance department (any level), Org Admins and ElderLoop
  // support. Not the Administrator or other departments' managers and supervisors, so
  // hasDepartmentAccess (true for ceo and for meter-only permissions) isn't used here.
  const onMaintenanceTeam = profile?.role === 'org_admin' || isSuperAdmin
    || profile?.department === 'maintenance'
    || (departmentRoles || []).some(d => d.department === 'maintenance')
  // By tier (src/lib/accessTiers.js): a Maintenance employee sees every job,
  // works their own or unassigned ones, and can't change priority/category/due/vendor.
  const tieredEmployee = tierFor('work_orders') === 'employee'
    && hasDepartmentAccess('maintenance', 'employee')
  // 'mine' | 'queue' | 'all'. Every Maintenance member gets the tabs; employees
  // start on their own jobs, supervisors and managers on all jobs.
  const showJobTabs = hasDepartmentAccess('maintenance', 'employee')
  const [jobView, setJobView]         = useState(tieredEmployee ? 'mine' : 'all')
  const [allOrders, setAllOrders]     = useState([])
  // Next jobs in a recurring series wait off the lists and counts until their day
  const workOrders = allOrders.filter(w => !isUpcomingRecurring(w))
  const upcoming   = allOrders.filter(isUpcomingRecurring)
  const [staffList, setStaffList]     = useState([])
  const [residentList, setResidentList] = useState([])
  const [locationPaths, setLocationPaths] = useState({})
  const [categories, setCategories]   = useState([])
  const [loading, setLoading]         = useState(true)
  const [search, setSearch]           = useState('')
  const [filterStatus, setFilterStatus] = useState('all')
  const [filterCat, setFilterCat]     = useState('all')
  const [filterPriority, setFilterPriority] = useState('all')
  const [filterAssignee, setFilterAssignee] = useState('all') // 'all' | 'unassigned' | profile id
  const [showModal, setShowModal]     = useState(false)
  const [selected, setSelected]       = useState(null)
  const [sortBy, setSortBy]           = useState('created_at')
  const [mainView, setMainView]       = useState('work_orders') // 'work_orders' | 'calendar' | 'compliance' | …
  const [calKey, setCalKey]           = useState(0)             // bumps after a save so the Calendar reloads
  // Asset labels: ?asset=<id> from a scanned QR code, or the in-app scanner
  const [searchParams, setSearchParams] = useSearchParams()
  const [scanAsset, setScanAsset]     = useState(null)
  const [newForAsset, setNewForAsset] = useState(null)
  const [showScanner, setShowScanner] = useState(false)
  const [scanError, setScanError]     = useState('')
  // Costs tab: only when maintenance_cost_report returns rows (Budgets add-on + may see the Maintenance budget)
  const [canSeeCosts, setCanSeeCosts] = useState(false)
  useEffect(() => {
    if (!organization?.id) return
    supabase.rpc('maintenance_cost_report', { p_months: 1, p_org: organization.id }).then(({ data }) => setCanSeeCosts(!!data?.length))
  }, [organization?.id])

  const canCreate      = profile && ['super_admin','org_admin','ceo','staff'].includes(profile.role)
  // Any level (employee/supervisor/manager) in the maintenance department works the shared queue;
  // assigning a work order to someone else requires supervisor+ within that department.
  const canEdit        = hasDepartmentAccess('maintenance', 'employee')
  const canAssign      = hasDepartmentAccess('maintenance', 'supervisor')
  const canClose       = hasDepartmentAccess('maintenance', 'employee')
  // Privileged roles see all WOs; others only see their own submissions
  const isPrivileged   = hasDepartmentAccess('maintenance', 'employee')

  useEffect(() => {
    if (!isPrivileged && mainView !== 'work_orders') setMainView('work_orders')
  }, [isPrivileged, mainView])

  useEffect(() => { if (organization) { fetchAll() } }, [organization])

  function woBaseQuery(orderBy = 'created_at') {
    let q = supabase.from('work_orders')
      .select('*, residents(first_name,last_name,unit), assigned_profiles:profiles!work_orders_assigned_to_fkey(first_name,last_name)')
      .eq('organization_id', organization.id)
      .order(orderBy, { ascending: false, nullsFirst: false })
    // Non-privileged staff only see WOs they submitted
    if (!isPrivileged) q = q.eq('submitted_by', profile.id)
    return q
  }

  // Search reaches the whole history, not just what's loaded
  const [historyHits, setHistoryHits] = useState([])
  useEffect(() => {
    const term = search.trim().replace(/[,()*%\\]/g, ' ').trim()
    if (!organization || term.length < 3) { setHistoryHits([]); return }
    const t = setTimeout(async () => {
      const like = `%${term}%`
      const ors = [`title.ilike.${like}`, `description.ilike.${like}`, `location_path.ilike.${like}`, `submitted_by_name.ilike.${like}`]
      if (/^\d+$/.test(term)) ors.push(`wo_number.eq.${term}`)
      const { data } = await woBaseQuery().or(ors.join(',')).limit(200)
      setHistoryHits(data || [])
    }, 400)
    return () => clearTimeout(t)
  }, [search, organization?.id])

  async function fetchAll() {
    setLoading(true)
    // Every open job, plus the most recent closed/cancelled ones; older history
    // (imported Work Hub records go back years) comes from the search box.
    const [openRes, doneRes, staffRes, resRes, cats, locRes] = await Promise.all([
      woBaseQuery().not('status', 'in', '(closed,cancelled)').range(0, 4999),
      // Most recently completed first, so the Closed view works like Work Hub's Pulse tab
      woBaseQuery('completed_at').in('status', ['closed', 'cancelled']).limit(RECENT_CLOSED),
      // Everyone with Work Orders edit permission (techs are role 'staff' under Job Roles)
      supabase.rpc('wo_assign_targets'),
      supabase.from('residents').select('id,first_name,last_name,unit,building,room,location_id')
        .eq('organization_id', organization.id).eq('is_active', true).order('last_name'),
      fetchWOCategories(organization.id),
      // For filling in a resident's location path (residents.location_id)
      supabase.from('locations').select('id,parent_id,name').eq('organization_id', organization.id).range(0, 4999),
    ])
    const locById = Object.fromEntries((locRes.data || []).map(l => [l.id, l]))
    const paths = {}
    ;(locRes.data || []).forEach(l => {
      const parts = []
      for (let cur = l; cur; cur = cur.parent_id ? locById[cur.parent_id] : null) parts.unshift(cur.name)
      paths[l.id] = parts.join(' > ')
    })
    setLocationPaths(paths)
    setAllOrders([...(openRes.data || []), ...(doneRes.data || [])])
    setStaffList(staffRes.data || [])
    setResidentList(resRes.data || [])
    setCategories(cats)
    setLoading(false)
  }

  const handleOpen = (wo) => { setSelected(wo); setNewForAsset(null); setShowModal(true) }
  const handleNew  = () => { setSelected(null); setNewForAsset(null); setShowModal(true) }

  // Open the asset named in ?asset=<id> (a scanned label), then drop it from the URL
  const assetParam = searchParams.get('asset')
  useEffect(() => {
    if (!assetParam || !organization) return
    openAsset(assetParam)
    setSearchParams(p => { p.delete('asset'); return p }, { replace: true })
  }, [assetParam, organization])

  // Open the work order named in ?wo=<id> (e.g. from a Property walkthrough), then drop it from the URL
  const woParam = searchParams.get('wo')
  useEffect(() => {
    if (!woParam || !organization) return
    setMainView('work_orders')
    woBaseQuery().eq('id', woParam).maybeSingle().then(({ data }) => { if (data) handleOpen(data) })
    setSearchParams(p => { p.delete('wo'); return p }, { replace: true })
  }, [woParam, organization])

  async function openAsset(id) {
    setScanError('')
    setMainView('work_orders')
    const { data } = await supabase.from('maintenance_assets')
      .select('id, name, asset_number, location, building, status')
      .eq('organization_id', organization.id).eq('id', id).maybeSingle()
    if (data) setScanAsset(data)
    else setScanError('That label isn’t an asset in this community.')
  }

  // In-app scanner: the label holds a link; take the asset id from it
  const handleScan = (text) => {
    setShowScanner(false)
    let id = null
    try { id = new URL(text).searchParams.get('asset') } catch { /* not a link */ }
    if (!id && /^[0-9a-f-]{36}$/i.test(text)) id = text
    if (id) openAsset(id)
    else setScanError('That code isn’t an ElderLoop asset label.')
  }
  const handleSave = () => { setShowModal(false); fetchAll(); setCalKey(k => k + 1) }

  // "My incomplete work": jobs assigned to me that aren't closed or cancelled
  const isMyIncompleteWO = (w) => isOnJob(w, profile.id) && !['closed','cancelled'].includes(w.status)

  // Filter + search
  const loadedIds = new Set(allOrders.map(w => w.id))
  const searchPool = search ? [...allOrders, ...historyHits.filter(w => !loadedIds.has(w.id))]
    : filterStatus === 'upcoming' ? upcoming : workOrders
  const filtered = searchPool.filter(wo => {
    const matchSearch = !search || [wo.title, wo.unit, wo.building, wo.location_detail, wo.location_path,
      wo.submitted_by_name, wo.wo_number != null ? String(wo.wo_number) : null,
      wo.residents?.first_name, wo.residents?.last_name, wo.description]
      .filter(Boolean).some(f => f.toLowerCase().includes(search.toLowerCase()))
    const matchStatus   = filterStatus === 'all'
      || (filterStatus === 'overdue'    ? isOverdueWO(wo)
        : filterStatus === 'incomplete' ? !['closed','cancelled'].includes(wo.status)
        : filterStatus === 'upcoming'   ? isUpcomingRecurring(wo)
        : wo.status === filterStatus)
    const matchAssignee = filterAssignee === 'all'
      || (filterAssignee === 'unassigned' ? !wo.assigned_to : isOnJob(wo, filterAssignee))
    const matchCat      = filterCat === 'all' || wo.category === filterCat
    const matchPriority = filterPriority === 'all' || wo.priority === filterPriority
    // Picking someone in "Assigned to" looks across all jobs, whatever the tab
    const matchJobView  = !showJobTabs || jobView === 'all' || filterAssignee !== 'all'
      || (jobView === 'mine' ? (isOnJob(wo, profile.id) || wo.submitted_by === profile.id)
        : jobView === 'mine_open' ? isMyIncompleteWO(wo)
        : !wo.assigned_to)
    return matchSearch && matchStatus && matchCat && matchPriority && matchAssignee && matchJobView
  })

  // Assigned-to filter: current techs plus anyone (e.g. former staff) who still holds jobs
  const assigneeOptions = (() => {
    const m = new Map(staffList.map(s => [s.id, `${s.first_name} ${s.last_name}`]))
    workOrders.forEach(w => {
      if (w.assigned_to && w.assigned_profiles && !m.has(w.assigned_to))
        m.set(w.assigned_to, `${w.assigned_profiles.first_name} ${w.assigned_profiles.last_name}`)
    })
    const lastName = (n) => n.split(' ').slice(-1)[0]
    return [...m.entries()].sort((a, b) => lastName(a[1]).localeCompare(lastName(b[1])) || a[1].localeCompare(b[1]))
  })()
  // Closed = completed-jobs feed (Work Hub "Pulse"): newest completion first
  const completedView = filterStatus === 'closed'
  if (completedView) filtered.sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || ''))
  // Overdue view: most overdue first
  if (filterStatus === 'overdue') filtered.sort((a, b) => (a.due_date || a.sla_completion_due || '').localeCompare(b.due_date || b.sla_completion_due || ''))
  // Upcoming recurring: soonest first
  if (filterStatus === 'upcoming') filtered.sort((a, b) => a.due_date.localeCompare(b.due_date))
  // Column headers sort on top of the view order above
  const woSort = useSortable(filtered, {
    num:      w => w.wo_number,
    issue:    w => w.title,
    location: w => (w.location_path || w.unit || w.building) ? woPlace(w) : null,
    status:   w => STATUSES.findIndex(x => x.key === w.status),
    priority: w => PRIORITIES.findIndex(x => x.key === w.priority),
    assigned: w => w.assigned_profiles ? `${w.assigned_profiles.last_name} ${w.assigned_profiles.first_name}` : null,
    due:      w => w.due_date,
    when:     w => completedView ? w.completed_at : w.created_at,
  })

  // Stats
  const stats = {
    open:     workOrders.filter(w => w.status === 'open').length,
    progress: workOrders.filter(w => w.status === 'in_progress').length,
    vendor:   workOrders.filter(w => w.status === 'awaiting_vendor').length,
    urgent:   workOrders.filter(w => w.priority === 'urgent' && !['closed','cancelled'].includes(w.status)).length,
  }

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-800 dark:text-slate-100">Maintenance</h1>
          <p className="text-slate-500 text-sm mt-0.5">Work orders, inspections, and Life Safety compliance</p>
        </div>
        {mainView === 'work_orders' && (
          <div className="flex gap-2">
            <button onClick={() => setShowScanner(true)}
              className="flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300 hover:text-brand-600 rounded-xl text-sm font-medium transition-colors">
              <ScanLine size={16} /> Scan Asset
            </button>
            {canCreate && (
              <button onClick={handleNew}
                className="flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-sm font-medium transition-colors">
                <Plus size={16} /> New Work Order
              </button>
            )}
          </div>
        )}
      </div>

      {scanError && (
        <div className="mb-4 px-4 py-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl text-sm text-amber-800 dark:text-amber-300 flex items-center justify-between gap-3">
          {scanError}
          <button onClick={() => setScanError('')} className="text-amber-500 hover:text-amber-700"><X size={14} /></button>
        </div>
      )}

      {/* Main view tabs — Assets/PM/Life Safety/Reports/Communication/Settings need
          Maintenance department access (any level, or org_admin/ceo/super_admin);
          non-Maintenance staff (e.g. a Housekeeper submitting their own work order)
          only get the shared Work Orders tab, scoped to their own submissions. */}
      <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl mb-6 w-fit flex-wrap">
        {[
          { key: 'work_orders', label: 'Work Orders', icon: Wrench },
          ...(isPrivileged ? [
            { key: 'calendar',    label: 'Calendar',    icon: CalendarDays },
            { key: 'assets',      label: 'Assets',      icon: Package },
            { key: 'pm',          label: 'Preventive Maintenance', icon: RefreshCw },
            { key: 'compliance',  label: 'Life Safety',  icon: ShieldCheck },
            { key: 'reports',     label: 'Reports',      icon: BarChart3 },
            ...(canSeeCosts ? [{ key: 'costs', label: 'Costs', icon: Wallet }] : []),
            { key: 'communication', label: 'Communication', icon: MessageSquare },
            { key: 'settings',    label: 'Settings',     icon: Settings },
          ] : []),
        ].map(v => {
          const Icon = v.icon
          return (
            <button key={v.key} onClick={() => setMainView(v.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${mainView === v.key ? 'bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}>
              <Icon size={14} /> {v.label}
            </button>
          )
        })}
      </div>

      {mainView === 'calendar'   && isPrivileged && (
        <MaintenanceCalendar orgId={organization?.id} orgName={organization?.name} profile={profile} staffList={staffList}
          categories={categories} canDrag={canAssign} refreshKey={calKey} onOpenWO={handleOpen} />
      )}
      {mainView === 'assets'     && isPrivileged && <WorkOrderAssets   orgId={organization?.id} profile={profile} />}
      {mainView === 'pm'         && isPrivileged && <PMSchedules        orgId={organization?.id} profile={profile} />}
      {mainView === 'compliance' && isPrivileged && <CompliancePanel    orgId={organization?.id} profile={profile} />}
      {mainView === 'reports'    && isPrivileged && <Reports            orgId={organization?.id} profile={profile} />}
      {mainView === 'costs'      && canSeeCosts && <MaintenanceCosts orgId={organization?.id} />}
      {mainView === 'communication' && isPrivileged && (
        <BroadcastPanel
          isStarter={organization?.plan === 'starter'}
          restrictToDepartment="maintenance"
          title="Maintenance Communication"
          subtitle="Internal messages to the maintenance department — not visible to other departments"
        />
      )}
      {mainView === 'settings'   && isPrivileged && <MaintenanceSettings orgId={organization?.id} profile={profile} />}

      {/* Work Orders view */}
      {mainView === 'work_orders' && (<>

      {/* Overdue alert banner */}
      {(() => {
        const _now = new Date()
        const _todayStr = `${_now.getFullYear()}-${String(_now.getMonth()+1).padStart(2,'0')}-${String(_now.getDate()).padStart(2,'0')}`
        const overdue = workOrders.filter(w =>
          w.due_date && w.due_date < _todayStr &&
          !['closed','cancelled'].includes(w.status)
        )
        const slaBreached = workOrders.filter(w =>
          w.sla_completion_due && new Date(w.sla_completion_due) < new Date() &&
          !['closed','cancelled'].includes(w.status)
        )
        if (overdue.length === 0 && slaBreached.length === 0) return null
        return (
          <div className="mb-4 p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-2xl flex items-center gap-3">
            <AlertTriangle size={16} className="text-red-500 flex-shrink-0" />
            <div className="flex-1 text-sm text-red-700 dark:text-red-400">
              {overdue.length > 0 && <span className="font-medium">{overdue.length} overdue work order{overdue.length > 1 ? 's' : ''}</span>}
              {overdue.length > 0 && slaBreached.length > 0 && <span className="mx-2">·</span>}
              {slaBreached.length > 0 && <span className="font-medium">{slaBreached.length} SLA breach{slaBreached.length > 1 ? 'es' : ''}</span>}
            </div>
            <button onClick={() => { setFilterStatus('overdue'); setSearch('') }} className="text-xs text-red-600 hover:text-red-800 font-medium">View all →</button>
          </div>
        )
      })()}

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {[
          { label: 'Open',        value: stats.open,     color: 'text-blue-600',   bg: 'bg-blue-50' },
          { label: 'In Progress', value: stats.progress, color: 'text-brand-600',  bg: 'bg-brand-50' },
          { label: 'Awaiting Vendor', value: stats.vendor, color: 'text-orange-600', bg: 'bg-orange-50' },
          { label: 'Urgent',      value: stats.urgent,   color: 'text-red-600',    bg: 'bg-red-50' },
        ].map(s => (
          <div key={s.label} className={`${s.bg} dark:bg-slate-900 rounded-2xl p-4 border border-white dark:border-slate-800`}>
            <div className={`text-3xl font-display font-bold ${s.color}`}>{s.value}</div>
            <div className="text-slate-500 dark:text-slate-400 text-xs mt-1">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Tiered Maintenance employees: my jobs, the unassigned queue they can claim, or every job */}
      {showJobTabs && mainView === 'work_orders' && (
        <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl mb-4 w-fit" role="group" aria-label="Which jobs">
          {[
            { key: 'mine',  label: 'My jobs',    count: workOrders.filter(w => (isOnJob(w, profile.id) || w.submitted_by === profile.id) && !['closed','cancelled'].includes(w.status)).length },
            { key: 'mine_open', label: 'My incomplete work', count: workOrders.filter(isMyIncompleteWO).length },
            { key: 'queue', label: 'Open queue', count: workOrders.filter(w => !w.assigned_to).length },
            { key: 'all',   label: 'All jobs',   count: workOrders.filter(w => !['closed','cancelled'].includes(w.status)).length },
          ].map(v => (
            <button key={v.key} onClick={() => setJobView(v.key)} aria-pressed={jobView === v.key}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${jobView === v.key
                ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-sm'
                : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}>
              {v.label} <span className="ml-1 text-xs text-slate-400">{v.count}</span>
            </button>
          ))}
        </div>
      )}

      {/* Search + Filters */}
      <div className="flex flex-wrap gap-2 mb-4">
        <div className="relative flex-1 min-w-64">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search by title, unit, building, resident..."
            className="w-full pl-9 pr-4 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
        </div>
        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
          className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white dark:bg-slate-800 dark:text-slate-100">
          <option value="all">All Statuses</option>
          <option value="incomplete">Incomplete (not closed)</option>
          <option value="overdue">Overdue (past due or SLA)</option>
          <option value="upcoming">Upcoming recurring ({upcoming.length})</option>
          {STATUSES.map(s => <option key={s.key} value={s.key}>{s.key === 'closed' ? 'Closed (newest completed first)' : s.label}</option>)}
        </select>
        <select value={filterCat} onChange={e => setFilterCat(e.target.value)}
          className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white dark:bg-slate-800 dark:text-slate-100">
          <option value="all">All Categories</option>
          {topLevelCategories(categories).map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        <select value={filterPriority} onChange={e => setFilterPriority(e.target.value)}
          className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white dark:bg-slate-800 dark:text-slate-100">
          <option value="all">All Priorities</option>
          {PRIORITIES.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
        <select value={filterAssignee} onChange={e => setFilterAssignee(e.target.value)}
          className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white dark:bg-slate-800 dark:text-slate-100">
          <option value="all">Anyone assigned</option>
          <option value="unassigned">Unassigned</option>
          {assigneeOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <button type="button" disabled={!filtered.length}
          onClick={() => printWorkOrderList({
            rows: woSort.rows, categories, orgName: organization?.name || '',
            showCompleted: completedView,
            subtitle: [
              filterAssignee === 'unassigned' ? 'Unassigned'
                : filterAssignee !== 'all' && `Assigned to ${assigneeOptions.find(([id]) => id === filterAssignee)?.[1] || ''}`,
              filterStatus === 'all' ? 'All statuses'
                : filterStatus === 'incomplete' ? 'Incomplete'
                : filterStatus === 'overdue' ? 'Overdue'
                : filterStatus === 'upcoming' ? 'Upcoming recurring'
                : getStatus(filterStatus).label,
              filterCat !== 'all' && (categories.find(c => c.key === filterCat)?.label || filterCat),
              filterPriority !== 'all' && `${getPriority(filterPriority).label} priority`,
              search && `Search: "${search}"`,
            ].filter(Boolean).join(' · '),
          })}
          className="flex items-center gap-2 px-3 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300 hover:text-brand-600 rounded-xl text-sm font-medium transition-colors disabled:opacity-40">
          <Printer size={15} /> Print List
        </button>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="text-center py-16 text-slate-400">Loading work orders...</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-slate-400">
            <Wrench size={40} className="mx-auto mb-3 opacity-30" />
            <p className="font-display text-lg">No work orders found</p>
            {canCreate && <p className="text-sm mt-1">Click "New Work Order" to create one.</p>}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px]">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800">
                  <SortTh sort={woSort} col="num" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide whitespace-nowrap">WO #</SortTh>
                  <SortTh sort={woSort} col="issue" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Issue</SortTh>
                  <SortTh sort={woSort} col="location" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Location</SortTh>
                  <SortTh sort={woSort} col="status" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Status</SortTh>
                  <SortTh sort={woSort} col="priority" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Priority</SortTh>
                  <SortTh sort={woSort} col="assigned" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Assigned</SortTh>
                  <SortTh sort={woSort} col="due" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Due</SortTh>
                  <SortTh sort={woSort} col="when" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">{completedView ? 'Completed' : 'Created'}</SortTh>
                </tr>
              </thead>
              <tbody>
                {woSort.rows.map(wo => <WORow key={wo.id} wo={wo} categories={categories} showCompleted={completedView} onClick={() => handleOpen(wo)} />)}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-3 text-xs text-slate-400 text-right">{filtered.length} work order{filtered.length !== 1 ? 's' : ''}</div>

      {showModal && (
        <WOModal
          wo={selected}
          initialAsset={selected ? null : newForAsset}
          onClose={() => setShowModal(false)}
          onSave={handleSave}
          staffList={staffList}
          residentList={residentList}
          locationPaths={locationPaths}
          categories={categories}
          canEdit={canEdit}
          canClose={canClose}
          canAssign={canAssign}
          canTriage={!tieredEmployee}
          showMaintFields={onMaintenanceTeam}
        />
      )}
      </>)}

      {scanAsset && (
        <AssetScanPanel asset={scanAsset} workOrders={workOrders} isPrivileged={isPrivileged} canCreate={canCreate}
          onOpen={(wo) => { setScanAsset(null); handleOpen(wo) }}
          onNew={() => { setSelected(null); setNewForAsset(scanAsset); setScanAsset(null); setShowModal(true) }}
          onClose={() => setScanAsset(null)} />
      )}
      {showScanner && (
        <BarcodeScanner title="Scan Asset Label" onScan={handleScan} onClose={() => setShowScanner(false)} />
      )}
    </div>
  )
}
