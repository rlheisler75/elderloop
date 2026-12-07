// Shared pieces for the senior-friendly resident and family portals
// (ResidentPortal.jsx, FamilyPortal.jsx). The page wraps itself in .senior-portal
// (index.css) for larger, darker text; these add the text-size switch, the big
// "Back to Home" header, and section navigation that the phone's Back button follows.
import { useEffect, useState } from 'react'
import { ArrowLeft } from 'lucide-react'

// ── Text size (saved on this device) ─────────────────────────
// Scales the whole portal through the root font size; reset when the portal closes.
const TEXT_SIZES = [
  { key: 'normal',  label: 'Normal',  pct: 100, sample: 'text-base' },
  { key: 'large',   label: 'Large',   pct: 115, sample: 'text-xl' },
  { key: 'largest', label: 'Largest', pct: 130, sample: 'text-2xl' },
]
const TEXT_SIZE_KEY = 'elderloop_resident_text_size'

export function useTextSize() {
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

export function TextSizePicker({ size, onChange }) {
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
export function SectionHeader({ icon: Icon, title, subtitle, color, onHome }) {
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
      {subtitle && <p className="mt-1 text-base text-slate-500 dark:text-slate-400">{subtitle}</p>}
    </div>
  )
}

// Home + sections. Sections are history entries, so the phone's Back button
// returns to Home instead of leaving the portal.
export function usePortalNav(initial = 'home') {
  const [tab, setTab] = useState(initial)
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
  return [tab, go]
}

export const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

export const portalCardCls = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm'
export const portalHeadBtnCls = 'relative flex flex-col items-center justify-center gap-0.5 min-w-[56px] px-1.5 py-1.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors'

// Home tiles in two columns. With an odd number of sections the last tile spans
// both columns (icon beside the label) so the grid never ends with a gap.
export function PortalTiles({ sections, onOpen }) {
  const odd = sections.length % 2 === 1
  return (
    <div className="grid grid-cols-2 gap-3">
      {sections.map((s, i) => {
        const Icon = s.icon
        const wide = odd && i === sections.length - 1
        return (
          <button key={s.key} onClick={() => onOpen(s.key)}
            className={`${portalCardCls} relative p-4 text-left border-2 hover:border-brand-400 dark:hover:border-brand-600 active:scale-[0.98] transition-all ${wide ? 'col-span-2 flex items-center gap-4 min-h-[96px]' : 'min-h-[150px] flex flex-col justify-between'}`}>
            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0 ${s.color}`}>
              <Icon size={30} />
            </div>
            <div className={wide ? 'min-w-0 pr-20' : 'mt-3'}>
              <div className="text-xl font-bold text-slate-800 dark:text-slate-100 leading-tight">{s.label}</div>
              <div className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{s.hint}</div>
            </div>
            {s.badge > 0 && (
              <span className={`absolute right-3 px-2.5 py-1 bg-red-600 text-white text-sm font-bold rounded-full ${wide ? 'top-1/2 -translate-y-1/2' : 'top-3'}`}>
                {s.badge} {s.badgeLabel}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
