// Security → top of the page: guest apartments with someone staying now, and their vehicle.
// Security has no Property access, so this reads security_guest_stays()
// (20261228_str_vehicle_security.sql), which returns only the rental, guest names, dates and
// vehicle. A stay drops off once Property checks it out. Hidden when nobody is staying.
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { parseDay } from '../../lib/dates'
import { vehicleText, plateText } from '../../lib/guestVehicle'
import { BedDouble, Car } from 'lucide-react'

const fmtDay = s => parseDay(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const fmtTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

export default function GuestStaysPanel() {
  const [stays, setStays] = useState([])
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    const load = async () => {
      const { data, error } = await supabase.rpc('security_guest_stays')
      if (!live) return
      setFailed(!!error)
      if (!error) setStays(data || [])
    }
    load()
    const timer = setInterval(load, 60000)
    return () => { live = false; clearInterval(timer) }
  }, [])

  if (failed && !stays.length) return <p className="mb-6 text-sm text-amber-600">Couldn't load who is in the short-term rentals. Trying again in a minute.</p>
  if (!stays.length) return null

  return (
    <section className="mb-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-5">
      <h2 className="flex items-center gap-2 font-display font-semibold text-slate-800 dark:text-slate-100 mb-3">
        <BedDouble size={18} className="text-brand-600" />Short-term rentals occupied ({stays.length})
      </h2>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {stays.map(s => {
          const vehicle = vehicleText(s)
          const plate = plateText(s)
          const late = s.status === 'checked_in' && s.check_out < today()
          return (
            <div key={s.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-700">
              <div className="font-semibold text-slate-800 dark:text-slate-100">{s.rental_name}</div>
              <div className="text-sm text-slate-600 dark:text-slate-300">{s.guest_names}{s.guest_count > 1 ? ` (${s.guest_count})` : ''}</div>
              <div className={`text-xs mt-0.5 ${late ? 'text-amber-600' : 'text-slate-500 dark:text-slate-400'}`}>
                {late ? `Was due to leave ${fmtDay(s.check_out)}, not checked out` : `Leaves ${fmtDay(s.check_out)}${s.check_out_time ? ` by ${fmtTime(s.check_out_time)}` : ''}`}
              </div>
              {s.status === 'confirmed' && <div className="text-xs text-slate-500 dark:text-slate-400">Not checked in yet</div>}
              <div className="flex items-start gap-2 mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-200">
                <Car size={16} className="mt-0.5 flex-shrink-0 text-slate-400" />
                {vehicle || plate
                  ? <div>{vehicle && <div>{vehicle}</div>}{plate && <div className="font-semibold tracking-wide">{plate}</div>}</div>
                  : <span className="text-slate-400">No vehicle listed</span>}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
