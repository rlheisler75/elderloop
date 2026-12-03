// Resident Charges → Meter Moves (20261201_meter_proration.sql). The business office records when
// residents move in or out of a home with a utility meter. Each reading is then split by days, the
// way Maranatha's business office prorated on the meter spreadsheet: the cycle is the days between
// two readings (not counting either reading day); a move-in counts from the move-in date, a move-out
// up to the day before it. Vacant days aren't billed. Billed readings never change.
// Since 20261203_lease_meter_moves.sql each meter is linked to its Property Management home
// (meters.il_unit_id) and saving a lease there writes the move here (lease_id). A move changed
// by hand here is marked hand_edited and later lease edits leave it alone.
import { useState, useEffect, useMemo, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { Search, X, LogIn, LogOut, Gauge, ChevronDown, ChevronRight, Trash2, Home, FileText } from 'lucide-react'
import { parseDay } from '../../lib/dates'

const input = 'w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100'
const label = 'block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1.5'
const fmt = d => d ? parseDay(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''
const pad = n => String(n).padStart(2, '0')
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const isCurrent = (o, today) => (!o.move_out || o.move_out > today) && (!o.move_in || o.move_in <= today)
const isFuture = (o, today) => o.move_in && o.move_in > today

function MoveModal({ meter, kind, occupants, residents, onClose, onSaved }) {
  const today = todayIso()
  const current = occupants.filter(o => isCurrent(o, today) && !o.move_out)
  const [date, setDate] = useState(today)
  const [who, setWho] = useState(current[0]?.id || '')
  const [residentId, setResidentId] = useState('')
  const [name, setName] = useState('')
  const [q, setQ] = useState('')
  const [alsoOut, setAlsoOut] = useState(current.length > 0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const list = useMemo(() => residents.filter(r => r.is_active && `${r.last_name}, ${r.first_name}`.toLowerCase().includes(q.toLowerCase())).slice(0, 60), [residents, q])

  async function save() {
    setSaving(true); setError('')
    let err
    if (kind === 'out') {
      ({ error: err } = await supabase.from('meter_occupancies').update({ move_out: date }).eq('id', who))
    } else {
      if (alsoOut && current.length) {
        ({ error: err } = await supabase.from('meter_occupancies').update({ move_out: date }).in('id', current.map(o => o.id)))
      }
      if (!err) {
        const r = residents.find(x => x.id === residentId)
        ;({ error: err } = await supabase.from('meter_occupancies').insert({
          organization_id: meter.organization_id, meter_id: meter.id, move_in: date,
          resident_id: residentId || null, resident_name: r ? `${r.last_name}, ${r.first_name}` : name.trim(),
        }))
      }
    }
    setSaving(false)
    if (err) setError(err.message); else onSaved()
  }
  const ok = date && (kind === 'out' ? who : (residentId || name.trim()))

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="font-semibold text-slate-800 dark:text-slate-100">{kind === 'out' ? 'Record a move-out' : 'Record a move-in'}</h2>
            <p className="text-xs text-slate-500">{meter.unit || meter.building} · meter {meter.meter_number}</p>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600"><X size={18} /></button>
        </div>
        <div className="p-5 space-y-4">
          {error && <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>}
          {kind === 'out' ? (
            <div><label className={label}>Who moved out</label>
              <select value={who} onChange={e => setWho(e.target.value)} className={input}>
                {current.length === 0 && <option value="">Nobody lives here now</option>}
                {current.map(o => <option key={o.id} value={o.id}>{o.resident_name}</option>)}
              </select></div>
          ) : (
            <div><label className={label}>Who moved in</label>
              <div className="relative mb-2"><Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search residents" className={`${input} pl-8`} /></div>
              <select value={residentId} onChange={e => setResidentId(e.target.value)} size={6} className={input}>
                {list.map(r => <option key={r.id} value={r.id}>{r.last_name}, {r.first_name}{r.resident_number ? ` (#${r.resident_number})` : ''}</option>)}
              </select>
              {!residentId && <input value={name} onChange={e => setName(e.target.value)} placeholder="Or type a name (not yet in ElderLoop)" className={`${input} mt-2`} />}
            </div>
          )}
          <div><label className={label}>{kind === 'out' ? 'Move-out date' : 'Move-in date'}</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} className={input} /></div>
          {kind === 'in' && current.length > 0 && (
            <label className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
              <input type="checkbox" checked={alsoOut} onChange={e => setAlsoOut(e.target.checked)} className="mt-0.5" />
              <span>{current.map(o => o.resident_name).join(' and ')} moved out the same day</span>
            </label>
          )}
          <p className="text-xs text-slate-400">
            {kind === 'out'
              ? 'They pay for the days up to the day before they moved out. Days nobody lives here aren\'t billed.'
              : 'They pay from the move-in date through the day before the next reading.'}
          </p>
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100 dark:border-slate-800">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
          <button onClick={save} disabled={!ok || saving} className="px-4 py-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm rounded-lg">{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </div>
  )
}

function HistoryRow({ o, canEdit, billed, onSaved }) {
  const [mi, setMi] = useState(o.move_in || '')
  const [mo, setMo] = useState(o.move_out || '')
  const [error, setError] = useState('')
  const dirty = (mi || null) !== (o.move_in || null) || (mo || null) !== (o.move_out || null)
  async function save() {
    setError('')
    const { error: err } = await supabase.from('meter_occupancies').update({ move_in: mi || null, move_out: mo || null }).eq('id', o.id)
    if (err) setError(err.message); else onSaved()
  }
  async function remove() {
    setError('')
    const { error: err } = await supabase.from('meter_occupancies').delete().eq('id', o.id)
    if (err) setError(err.message); else onSaved()
  }
  return (
    <div className="py-2">
      <div className="grid grid-cols-[1fr_auto_auto_auto] gap-2 items-center text-sm">
        <span className="text-slate-700 dark:text-slate-200">
          {o.resident_name}
          {o.lease_id && (
            <span title={o.hand_edited ? 'Linked to a lease, but changed here, so lease edits no longer change it' : 'Kept in step with the lease in Property Management'}
              className="ml-2 inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300">
              <FileText size={10} /> {o.hand_edited ? 'Lease, changed here' : 'From lease'}
            </span>
          )}
        </span>
        <input type="date" value={mi} disabled={!canEdit} onChange={e => setMi(e.target.value)} className="px-2 py-1 border border-slate-200 rounded text-xs dark:bg-slate-800 dark:border-slate-700" title="Moved in (blank = before billing started)" />
        <input type="date" value={mo} disabled={!canEdit} onChange={e => setMo(e.target.value)} className="px-2 py-1 border border-slate-200 rounded text-xs dark:bg-slate-800 dark:border-slate-700" title="Moved out (blank = still lives here)" />
        <span className="flex gap-1">
          {canEdit && dirty && <button onClick={save} className="px-2 py-1 bg-brand-600 text-white text-xs rounded">Save</button>}
          {canEdit && !billed && <button onClick={remove} title="Remove (entered by mistake)" className="p-1 text-slate-400 hover:text-red-600"><Trash2 size={14} /></button>}
        </span>
      </div>
      {error && <div className="text-xs text-red-600 mt-1">{error}</div>}
    </div>
  )
}

export default function MeterMoves({ residents, canEdit, onChanged }) {
  const { organization } = useAuth()
  const [meters, setMeters] = useState(null)
  const [occ, setOcc] = useState([])
  const [billedOcc, setBilledOcc] = useState(new Set())
  const [types, setTypes] = useState({})
  const [q, setQ] = useState('')
  const [onlyMoves, setOnlyMoves] = useState(false)
  const [open, setOpen] = useState(null)
  const [modal, setModal] = useState(null)
  const [homes, setHomes] = useState([])
  const [linkErr, setLinkErr] = useState('')
  const today = todayIso()
  useEffect(() => {
    if (!canEdit) return
    supabase.rpc('meter_unit_options').then(({ data }) => setHomes(data || []))
  }, [canEdit])
  const homeLabel = h => h ? `${h.unit_number}${h.building ? ' · ' + h.building : ''}` : ''
  async function linkHome(meterId, unitId) {
    setLinkErr('')
    const { error } = await supabase.rpc('meter_link_unit', { p_meter: meterId, p_unit: unitId || null })
    if (error) setLinkErr(error.message); else refresh()
  }

  const load = useCallback(async () => {
    if (!organization) return
    const [m, o, t, s] = await Promise.all([
      supabase.from('meters').select('id, organization_id, meter_number, unit, building, resident_name, utility_type_id, is_active, il_unit_id')
        .eq('organization_id', organization.id).eq('billing_type', 'revenue').eq('is_active', true).order('unit'),
      supabase.from('meter_occupancies').select('*').eq('organization_id', organization.id).order('move_in', { nullsFirst: true }),
      supabase.from('utility_types').select('id, name, unit').eq('organization_id', organization.id),
      supabase.from('meter_reading_shares').select('occupancy_id, id').eq('organization_id', organization.id),
    ])
    setMeters(m.data || []); setOcc(o.data || [])
    setTypes(Object.fromEntries((t.data || []).map(x => [x.id, x])))
    // which occupancies have a billed share (can't be removed)
    const shareIds = (s.data || []).map(x => x.id)
    let billed = new Set()
    if (shareIds.length) {
      const { data: c } = await supabase.from('resident_charges').select('source_id').eq('source', 'meter').eq('status', 'billed').in('source_id', shareIds.slice(0, 900))
      const billedShares = new Set((c || []).map(x => x.source_id))
      billed = new Set((s.data || []).filter(x => billedShares.has(x.id)).map(x => x.occupancy_id))
    }
    setBilledOcc(billed)
  }, [organization])
  useEffect(() => { load() }, [load])
  const refresh = () => { load(); onChanged?.() }

  const byMeter = useMemo(() => {
    const out = {}
    occ.forEach(o => { (out[o.meter_id] ||= []).push(o) })
    return out
  }, [occ])

  const rows = useMemo(() => (meters || []).filter(m => {
    const os = byMeter[m.id] || []
    if (onlyMoves && !os.some(o => o.move_in || o.move_out)) return false
    if (!q) return true
    const hay = `${m.unit} ${m.building} ${m.meter_number} ${os.map(o => o.resident_name).join(' ')}`.toLowerCase()
    return hay.includes(q.toLowerCase())
  }), [meters, byMeter, q, onlyMoves])

  if (!meters) return <div className="text-center py-16 text-slate-400">Loading…</div>
  if (!meters.length) return (
    <div className="text-center py-16 text-slate-400">
      <Gauge size={32} className="mx-auto mb-2 opacity-50" />
      No meters are billed to residents. Set a meter's billing to "Resident billed" on the Meters screen.
    </div>
  )

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">
        Record when someone moves in or out of a home with a meter. Each reading is split by the days each resident lived there,
        and the days nobody lived there aren't billed. Readings already billed never change.
        Leases in Property Management fill these in for you: the tenant moves in on the lease start date and out on its move-out date.
      </p>
      {linkErr && <div className="px-4 py-2 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{linkErr}</div>}
      {canEdit && meters.some(m => !m.il_unit_id) && (
        <div className="px-4 py-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg text-amber-800 dark:text-amber-300 text-sm">
          {meters.filter(m => !m.il_unit_id).length} meter{meters.filter(m => !m.il_unit_id).length === 1 ? ' isn’t' : 's aren’t'} linked to a home in Property Management, so leases can’t update {meters.filter(m => !m.il_unit_id).length === 1 ? 'it' : 'them'}.
          Open the meter below and pick its home.
        </div>
      )}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px]"><Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search address, meter or resident" className={`${input} pl-8`} /></div>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={onlyMoves} onChange={e => setOnlyMoves(e.target.checked)} /> Only homes with moves
        </label>
      </div>
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map(m => {
          const os = byMeter[m.id] || []
          const cur = os.filter(o => isCurrent(o, today))
          const coming = os.filter(o => isFuture(o, today))
          const recent = os.filter(o => o.move_out && o.move_out <= today)
          const isOpen = open === m.id
          return (
            <div key={m.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <button onClick={() => setOpen(isOpen ? null : m.id)} className="flex items-center gap-2 text-left flex-1 min-w-[200px]">
                  {isOpen ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronRight size={16} className="text-slate-400" />}
                  <span>
                    <span className="font-medium text-slate-800 dark:text-slate-100">{m.unit || m.building || 'Meter'}</span>
                    <span className="text-xs text-slate-400 ml-2">{types[m.utility_type_id]?.name} · {m.meter_number}</span>
                    {canEdit && !m.il_unit_id && <span className="text-[11px] text-amber-600 ml-2">no home linked</span>}
                    <span className="block text-sm text-slate-600 dark:text-slate-300">
                      {cur.length ? cur.map(o => o.resident_name + (o.move_in ? ` (in ${fmt(o.move_in)})` : '') + (o.move_out ? ` (out ${fmt(o.move_out)})` : '')).join(' · ')
                        : <span className="text-amber-600">Vacant</span>}
                      {coming.map(o => <span key={o.id} className="text-brand-600"> · {o.resident_name} moves in {fmt(o.move_in)}</span>)}
                      {recent.length > 0 && !cur.length && <span className="text-slate-400"> · last: {recent[recent.length - 1].resident_name}, out {fmt(recent[recent.length - 1].move_out)}</span>}
                    </span>
                  </span>
                </button>
                {canEdit && (
                  <div className="flex gap-2">
                    <button onClick={() => setModal({ meter: m, kind: 'out' })} disabled={!cur.some(o => !o.move_out)}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"><LogOut size={14} /> Move out</button>
                    <button onClick={() => setModal({ meter: m, kind: 'in' })}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-brand-600 hover:bg-brand-700 text-white rounded-lg"><LogIn size={14} /> Move in</button>
                  </div>
                )}
              </div>
              {isOpen && (
                <div className="mt-3 ml-6 pl-3 border-l-2 border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2 mb-2 text-sm">
                    <Home size={14} className="text-slate-400" />
                    <span className="text-slate-500">Home in Property Management:</span>
                    {canEdit ? (
                      <select value={m.il_unit_id || ''} onChange={e => linkHome(m.id, e.target.value)}
                        className="px-2 py-1 border border-slate-200 rounded text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 max-w-xs">
                        <option value="">Not linked</option>
                        {homes.map(h => <option key={h.id} value={h.id}>{homeLabel(h)}</option>)}
                      </select>
                    ) : <span className="text-slate-700 dark:text-slate-200">{m.il_unit_id ? 'Linked' : 'Not linked'}</span>}
                  </div>
                  <div className="grid grid-cols-[1fr_auto_auto_auto] gap-2 text-[11px] uppercase tracking-wide text-slate-400"><span>Resident</span><span>Moved in</span><span>Moved out</span><span /></div>
                  {os.length ? os.map(o => <HistoryRow key={o.id + (o.updated_at || '')} o={o} canEdit={canEdit} billed={billedOcc.has(o.id)} onSaved={refresh} />)
                    : <div className="text-sm text-slate-400 py-2">Nobody recorded for this meter.</div>}
                  <p className="text-xs text-slate-400 mt-1">Blank move-in = lived here before billing started. Blank move-out = still lives here.</p>
                </div>
              )}
            </div>
          )
        })}
        {!rows.length && <div className="px-4 py-8 text-center text-sm text-slate-400">No meters match.</div>}
      </div>
      {modal && <MoveModal meter={modal.meter} kind={modal.kind} occupants={byMeter[modal.meter.id] || []} residents={residents}
        onClose={() => setModal(null)} onSaved={() => { setModal(null); refresh() }} />}
    </div>
  )
}
