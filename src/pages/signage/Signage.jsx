import { useState, useEffect, useRef, useCallback } from 'react'
import { supabasePublic as supabase } from '../../lib/supabasePublic'   // never the saved sign-in
import { RichBody } from '../../components/RichText'
import { htmlToText } from '../../lib/richText'
import useSignageLive from '../../hooks/useSignageLive'
import { onScreen } from '../../components/communication/ScreenPicker'
import { screenMenu } from '../../lib/menuChoice'
import { signageWeather, dailyOutlook } from '../../lib/weather'
import ScreenFrame, { usePortrait, useScreenScale } from './ScreenFrame'
import { VideoPlayer, hasVideo } from '../../components/communication/SignageVideo'
import {
  Cake, Star, Calendar, CloudSun, Church,
  UtensilsCrossed, Bell, Megaphone, Wifi, WifiOff,
  Clock as ClockIcon, MapPin, ChevronLeft, ChevronRight,
  Heart, Sun, Utensils
} from 'lucide-react'

const SLIDE_DURATION  = 9000   // ms per slide
const TRANSITION_MS   = 500

const CATEGORIES = {
  general:            { label: 'Announcement',       icon: Megaphone,       bg: 'from-slate-900 to-slate-800',   accent: '#36aaf5' },
  birthday:           { label: 'Happy Birthday!',    icon: Cake,            bg: 'from-pink-950 to-pink-900',     accent: '#f472b6' },
  resident_spotlight: { label: 'Resident Spotlight', icon: Star,            bg: 'from-amber-950 to-amber-900',   accent: '#fbbf24' },
  event:              { label: 'Upcoming Event',      icon: Calendar,        bg: 'from-blue-950 to-blue-900',     accent: '#60a5fa' },
  weather:            { label: 'Weather',             icon: CloudSun,        bg: 'from-sky-950 to-sky-900',       accent: '#38bdf8' },
  chapel:             { label: 'Chapel',              icon: Church,          bg: 'from-purple-950 to-purple-900', accent: '#a78bfa' },
  menu:               { label: "Today's Menu",        icon: UtensilsCrossed, bg: 'from-green-950 to-green-900',   accent: '#4ade80' },
  alert:              { label: 'Important Notice',    icon: Bell,            bg: 'from-red-950 to-red-900',       accent: '#f87171' },
}
const getCat = (key) => CATEGORIES[key] || CATEGORIES.general

// Local calendar date as YYYY-MM-DD — never use toISOString() for this, it
// converts to UTC first and silently rolls to the wrong day near midnight
// in any timezone behind UTC.
const localDateStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// Once dinner service is over, the board switches to previewing tomorrow's
// menu instead of today's — matches the dinner window shown on the slide.
const DINNER_END_MINUTES = 18 * 60 + 30 // 6:30 PM

const fmtTime = (t) => {
  if (!t) return ''
  const [h, m] = t.split(':')
  const hr = parseInt(h), ampm = hr >= 12 ? 'PM' : 'AM', h12 = hr % 12 || 12
  return `${h12}:${m} ${ampm}`
}

// ── Live Clock ─────────────────────────────────────────────────
function LiveClock({ large }) {
  const [now, setNow] = useState(new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])
  return (
    <div className="text-right select-none">
      <div className={`font-light tracking-widest text-white ${large ? 'text-5xl' : 'text-2xl'}`}>
        {now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
      </div>
      <div className={`text-white/50 mt-0.5 ${large ? 'text-base' : 'text-xs'}`}>
        {now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
      </div>
    </div>
  )
}

// ── "Today at a Glance" slide — activities + time ─────────────
function TodaySlide({ activities, orgName, orgLogo, visible }) {
  const portrait = usePortrait()
  const u = useScreenScale()   // sizes below are for 1080p, times u (Robert, 2026-12-14: too small on TVs)
  const now = new Date()
  const todayStr = localDateStr(now)
  const todayActs = activities
    .filter(a => a.start_date === todayStr)
    .sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''))
  const shown = portrait ? 8 : 5

  return (
    <div className="fixed inset-0 overflow-hidden select-none flex flex-col"
      style={{
        background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #0f172a 100%)',
        opacity: visible ? 1 : 0, transition: `opacity ${TRANSITION_MS}ms ease`
      }}>
      {/* Decorative blobs */}
      <div className="absolute top-0 right-0 w-96 h-96 rounded-full pointer-events-none"
        style={{ background: '#818cf8', filter: 'blur(120px)', opacity: 0.08, transform: 'translate(30%,-30%)' }} />
      <div className="absolute bottom-0 left-0 w-96 h-96 rounded-full pointer-events-none"
        style={{ background: '#38bdf8', filter: 'blur(100px)', opacity: 0.07, transform: 'translate(-30%,30%)' }} />

      {/* Header */}
      <div className="flex items-center justify-between px-12 pt-8 relative z-10">
        <div className="flex items-center gap-4">
          {orgLogo
            ? <img src={orgLogo} alt={orgName} className="h-10 object-contain" />
            : <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-white font-bold">{orgName[0]}</div>
          }
          <div>
            <div className="text-white font-semibold text-lg" style={{ fontFamily: '"Playfair Display", serif' }}>{orgName}</div>
            <div className="text-white/40 text-xs tracking-widest uppercase">Today's Schedule</div>
          </div>
        </div>
        <LiveClock large />
      </div>

      {/* Main content */}
      <div className={`flex-1 flex px-12 relative z-10 ${portrait ? 'flex-col justify-center gap-10' : 'items-center gap-12'}`}>
        {/* Left (top when vertical): greeting */}
        <div className={`${portrait ? 'w-full' : 'w-1/3'} flex flex-col justify-center`}>
          <div className="mb-6">
            {now.getHours() < 12
              ? <><Sun size={40} className="text-amber-300 mb-3" /><div className="text-amber-300 text-xl font-medium">Good Morning!</div></>
              : now.getHours() < 17
              ? <><Heart size={40} className="text-rose-300 mb-3" /><div className="text-rose-300 text-xl font-medium">Good Afternoon!</div></>
              : <><ClockIcon size={40} className="text-indigo-300 mb-3" /><div className="text-indigo-300 text-xl font-medium">Good Evening!</div></>
            }
          </div>
          <div className="text-white/80 leading-snug" style={{ fontFamily: '"Playfair Display", serif', fontSize: Math.round(30 * u) }}>
            {todayActs.length > 0
              ? `${todayActs.length} activit${todayActs.length > 1 ? 'ies' : 'y'} planned for today`
              : 'No activities scheduled for today'}
          </div>
        </div>

        {/* Right: Activity list */}
        <div className="flex-1">
          {todayActs.length === 0 ? (
            <div className="text-white/60 text-center py-12" style={{ fontSize: Math.round(30 * u) }}>Check back tomorrow for activities</div>
          ) : (
            <div className="overflow-hidden flex flex-col" style={{ gap: 12 * u }}>
              {todayActs.slice(0, shown).map((act, i) => (
                <div key={act.id}
                  className="flex items-center rounded-2xl"
                  style={{ gap: 18 * u, padding: `${14 * u}px ${20 * u}px`, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)' }}>
                  <div className="rounded-full flex-shrink-0"
                    style={{ width: 8 * u, height: 64 * u, background: act.color || '#818cf8' }} />
                  <div className="flex-1 min-w-0">
                    <div className="text-white font-semibold truncate leading-tight" style={{ fontFamily: '"Playfair Display", serif', fontSize: Math.round(38 * u) }}>
                      {act.title}
                    </div>
                    <div className="flex items-center flex-wrap text-white/85" style={{ gap: `0 ${22 * u}px`, fontSize: Math.round(27 * u), marginTop: 4 * u }}>
                      {act.start_time && <span className="flex items-center" style={{ gap: 8 * u }}><ClockIcon size={Math.round(24 * u)} />{fmtTime(act.start_time)}{act.end_time ? ` – ${fmtTime(act.end_time)}` : ''}</span>}
                      {act.location && <span className="flex items-center" style={{ gap: 8 * u }}><MapPin size={Math.round(24 * u)} />{act.location}</span>}
                    </div>
                  </div>
                </div>
              ))}
              {todayActs.length > shown && (
                <div className="text-white/70 text-center" style={{ fontSize: Math.round(24 * u) }}>+ {todayActs.length - shown} more activities</div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="px-12 pb-6 relative z-10">
        <div className="text-center text-white/20 text-xs tracking-widest uppercase">Powered by ElderLoop</div>
      </div>
    </div>
  )
}

// ── Menu slide ─────────────────────────────────────────────────
function MenuSlide({ menu, orgName, orgLogo, visible, isTomorrow }) {
  const portrait = usePortrait()
  const accent = '#4ade80'
  return (
    <div className="fixed inset-0 overflow-hidden select-none flex flex-col"
      style={{ background: 'linear-gradient(135deg, #052e16 0%, #14532d 50%, #052e16 100%)',
        opacity: visible ? 1 : 0, transition: `opacity ${TRANSITION_MS}ms ease` }}>
      <div className="absolute top-0 right-0 w-96 h-96 rounded-full pointer-events-none"
        style={{ background: '#4ade80', filter: 'blur(120px)', opacity: 0.07, transform: 'translate(30%,-30%)' }} />

      {/* Header */}
      <div className="flex items-center justify-between px-12 pt-8 relative z-10">
        <div className="flex items-center gap-4">
          {orgLogo
            ? <img src={orgLogo} alt={orgName} className="h-10 object-contain" />
            : <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-white font-bold">{orgName[0]}</div>
          }
          <div>
            <div className="text-white font-semibold text-lg" style={{ fontFamily: '"Playfair Display", serif' }}>{orgName}</div>
            <div className="flex items-center gap-2 text-green-400 text-xs tracking-widest uppercase">
              <Utensils size={12} /> {isTomorrow ? "Tomorrow's Dining" : "Today's Dining"}
            </div>
          </div>
        </div>
        <LiveClock large />
      </div>

      {/* Meal columns */}
      <div className={`flex-1 min-h-0 flex items-stretch gap-4 px-12 pb-8 pt-4 relative z-10 ${portrait ? 'flex-col' : ''}`}>
        {menu.map(meal => (
          <div key={meal.period} className="flex-1 flex flex-col rounded-3xl overflow-hidden"
            style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(74,222,128,0.15)' }}>
            <div className="px-6 py-4 border-b border-white/10">
              <div className="text-green-400 font-semibold text-base tracking-widest uppercase">{meal.period}</div>
              {meal.time && <div className="text-white/40 text-xs mt-0.5">{meal.time}</div>}
            </div>
            <div className="flex-1 px-6 py-4 space-y-3 overflow-hidden">
              {meal.courses.map((course, i) => (
                <div key={i}>
                  <div className="text-white/40 text-xs uppercase tracking-wide">{course.course_name}</div>
                  <div className="text-white font-medium text-base mt-0.5" style={{ fontFamily: '"Playfair Display", serif' }}>
                    {course.name}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Weather slide (signage_settings; lib/weather.js) ───────────
function WeatherSlide({ weather, orgName, orgLogo, visible }) {
  const portrait = usePortrait()
  const days = dailyOutlook(weather.periods, 5)
  const first = weather.periods[0]
  const now = weather.now || (first && { temp: first.temp, text: first.text, icon: first.icon })
  return (
    <div className="fixed inset-0 overflow-hidden select-none flex flex-col"
      style={{ background: 'linear-gradient(135deg, #082f49 0%, #0c4a6e 50%, #082f49 100%)',
        opacity: visible ? 1 : 0, transition: `opacity ${TRANSITION_MS}ms ease` }}>
      <div className="absolute top-0 right-0 w-96 h-96 rounded-full pointer-events-none"
        style={{ background: '#38bdf8', filter: 'blur(120px)', opacity: 0.1, transform: 'translate(30%,-30%)' }} />

      <div className="flex items-center justify-between px-12 pt-8 relative z-10">
        <div className="flex items-center gap-4">
          {orgLogo
            ? <img src={orgLogo} alt={orgName} className="h-10 object-contain" />
            : <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-white font-bold">{orgName[0]}</div>}
          <div>
            <div className="text-white font-semibold text-lg" style={{ fontFamily: '"Playfair Display", serif' }}>{orgName}</div>
            <div className="flex items-center gap-2 text-sky-300 text-xs tracking-widest uppercase"><CloudSun size={12} /> Weather · {weather.place}</div>
          </div>
        </div>
        <LiveClock large />
      </div>

      {weather.alerts.length > 0 && (
        <div className="mx-12 mt-6 px-6 py-4 rounded-2xl flex items-center gap-4 relative z-10"
          style={{ background: 'rgba(220,38,38,0.25)', border: '2px solid rgba(248,113,113,0.6)' }}>
          <Bell size={28} className="text-red-300 flex-shrink-0" />
          <div className="text-white text-2xl font-semibold">{weather.alerts.map(a => a.event).join(' · ')}</div>
        </div>
      )}

      <div className={`flex-1 min-h-0 flex px-12 pb-16 relative z-10 ${portrait ? 'flex-col justify-center gap-10 pt-8' : 'items-center gap-12'}`}>
        {now && (
          <div className={`${portrait ? 'w-full justify-center' : 'w-2/5'} flex items-center gap-6`}>
            {now.icon && <img src={now.icon} alt="" className="w-40 h-40 rounded-3xl shadow-2xl" />}
            <div>
              <div className="text-white font-light leading-none" style={{ fontSize: '8rem' }}>{now.temp}°</div>
              <div className="text-sky-100 text-3xl mt-2" style={{ fontFamily: '"Playfair Display", serif' }}>{now.text}</div>
            </div>
          </div>
        )}
        <div className={`grid gap-4 ${portrait ? '' : 'flex-1'}`} style={{ gridTemplateColumns: portrait ? '1fr' : `repeat(${Math.max(days.length, 1)}, minmax(0, 1fr))` }}>
          {days.map((d, i) => (
            <div key={i} className={`rounded-3xl px-6 flex ${portrait ? 'py-3 flex-row items-center gap-6 text-left' : 'py-6 flex-col items-center text-center'}`}
              style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(125,211,252,0.2)' }}>
              <div className={`text-sky-300 text-lg font-semibold tracking-widest uppercase ${portrait ? 'w-36 flex-shrink-0' : ''}`}>{d.name}</div>
              {d.icon && <img src={d.icon} alt="" className={`w-20 h-20 rounded-2xl ${portrait ? 'flex-shrink-0' : 'my-4'}`} />}
              <div className="text-white text-3xl font-semibold">
                {d.high != null ? `${d.high}°` : ''}{d.low != null && <span className="text-white/50 font-light">{d.high != null ? ' / ' : ''}{d.low}°</span>}
              </div>
              <div className="text-white/70 text-base mt-2 leading-snug">{d.text}</div>
              {d.rain > 0 && <div className="text-sky-300 text-sm mt-1">{d.rain}% rain</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ── Announcement slide ─────────────────────────────────────────
function AnnouncementSlide({ slide, orgName, orgLogo, visible, accent, withVideo, onVideoEnded }) {
  const portrait = usePortrait()
  const cat  = getCat(slide.category)
  const Icon = cat.icon
  const bg   = slide.bg_custom ? { background: slide.bg_custom } : null
  const longBody = htmlToText(slide.body || '').length > 160
  const videoBeside = withVideo && slide.video_layout !== 'full'
  const mediaRight  = videoBeside && slide.video_layout === 'right'

  // Full-screen clip with the title along the bottom
  if (withVideo && slide.video_layout === 'full') {
    return (
      <div className="fixed inset-0 bg-black overflow-hidden select-none"
        style={{ opacity: visible ? 1 : 0, transition: `opacity ${TRANSITION_MS}ms ease` }}>
        <VideoPlayer announcement={slide} onEnded={onVideoEnded} className="absolute inset-0 w-full h-full object-contain" />
        <div className="absolute top-0 left-0 right-0 flex items-center justify-between px-12 pt-8 pb-10 z-10 pointer-events-none"
          style={{ background: 'linear-gradient(to bottom, rgba(0,0,0,0.65), transparent)' }}>
          <div className="text-white/60 text-xs tracking-widest uppercase font-sans">{orgName}</div>
          <LiveClock large />
        </div>
        <div className="absolute bottom-0 left-0 right-0 px-12 pt-16 pb-14 z-10 pointer-events-none"
          style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.75), transparent)' }}>
          <div className="flex items-center gap-3 mb-2">
            <Icon size={22} style={{ color: accent }} />
            <span className="text-sm tracking-widest uppercase font-sans font-medium" style={{ color: accent }}>{cat.label}</span>
          </div>
          <h1 className="text-white font-bold leading-tight"
            style={{ fontFamily: '"Playfair Display", serif', fontSize: slide.title.length > 40 ? '2.5rem' : '3.25rem' }}>
            {slide.title}
          </h1>
        </div>
      </div>
    )
  }

  return (
    <div className={`fixed inset-0 flex flex-col overflow-hidden select-none ${!bg ? `bg-gradient-to-br ${cat.bg}` : ''}`}
      style={{ opacity: visible ? 1 : 0, transition: `opacity ${TRANSITION_MS}ms ease`, ...(bg || {}) }}>
      {/* Blobs */}
      <div className="absolute top-0 right-0 w-96 h-96 rounded-full pointer-events-none"
        style={{ background: accent, filter: 'blur(100px)', opacity: 0.1, transform: 'translate(30%,-30%)' }} />
      <div className="absolute bottom-0 left-0 w-80 h-80 rounded-full pointer-events-none"
        style={{ background: accent, filter: 'blur(80px)', opacity: 0.08, transform: 'translate(-30%,30%)' }} />

      {/* Header */}
      <div className="flex items-center justify-between px-12 pt-8 relative z-10">
        <div className="flex items-center gap-4">
          {orgLogo
            ? <img src={orgLogo} alt={orgName} className="h-10 object-contain" />
            : <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-white font-bold"
                style={{ fontFamily: '"Playfair Display", serif' }}>{orgName[0]}</div>
          }
          <div className="text-white/30 text-xs tracking-widest uppercase font-sans">{orgName}</div>
        </div>
        <LiveClock large />
      </div>

      {/* Content */}
      {(slide.image_url || videoBeside) ? (
        <div className={`flex-1 min-h-0 flex px-12 py-8 relative z-10 ${portrait ? 'flex-col gap-8' : 'items-center gap-14'} ${mediaRight ? (portrait ? 'flex-col-reverse' : 'flex-row-reverse') : ''}`}>
          {videoBeside ? (
            <div className={`flex-shrink-0 ${portrait ? 'w-full h-[42%]' : 'w-1/2 aspect-video max-h-[70vh]'}`}><div className="w-full h-full rounded-3xl overflow-hidden shadow-2xl border-4 border-white/10 bg-black flex items-center justify-center">
              <VideoPlayer announcement={slide} onEnded={onVideoEnded} className="w-full h-full object-contain" />
            </div></div>
          ) : (
          <div className={`flex-shrink-0 rounded-3xl ${portrait ? 'w-full h-[42%]' : 'w-2/5 h-full max-h-[70vh]'}`}><div className="w-full h-full rounded-3xl overflow-hidden shadow-2xl border-4 border-white/10 bg-black/20 flex items-center justify-center">
            <img src={slide.image_url} alt={slide.title} className="max-w-full max-h-full object-contain" />
          </div></div>
          )}
          <div className="flex-1 min-w-0 min-h-0 max-h-full flex flex-col justify-center">
            <div className="flex items-center gap-3 mb-6 flex-shrink-0">
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center"
                style={{ background: accent + '22', border: `2px solid ${accent}44` }}>
                <Icon size={24} style={{ color: accent }} />
              </div>
              <div className="text-base tracking-widest uppercase font-sans font-medium" style={{ color: accent }}>{cat.label}</div>
            </div>
            <h1 className="text-white font-bold leading-tight mb-6 flex-shrink-0"
              style={{ fontFamily: '"Playfair Display", serif',
                fontSize: (slide.title.length > 40 || longBody) ? '2.75rem' : slide.title.length > 25 ? '3.5rem' : '4.5rem' }}>
              {slide.title}
            </h1>
            {slide.body && <RichBody key={slide.id} value={slide.body} className="text-white/80 leading-relaxed font-sans font-light" fit fontSize={28} />}
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-16 py-8 relative z-10">
          <div className="flex items-center gap-3 mb-8 flex-shrink-0">
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center"
              style={{ background: accent + '22', border: `2px solid ${accent}44` }}>
              <Icon size={32} style={{ color: accent }} />
            </div>
            <div className="text-xl tracking-widest uppercase font-sans font-medium" style={{ color: accent }}>{cat.label}</div>
          </div>
          <h1 className="text-white text-center font-bold leading-tight mb-8 flex-shrink-0"
            style={{ fontFamily: '"Playfair Display", serif',
              fontSize: (slide.title.length > 40 || longBody) ? '3.5rem' : slide.title.length > 25 ? '4.5rem' : '6rem' }}>
            {slide.title}
          </h1>
          {slide.body && (
            <RichBody key={slide.id} value={slide.body} fit fontSize={32}
              className="text-white/80 text-center leading-relaxed max-w-5xl w-full font-sans font-light" />
          )}
        </div>
      )}
    </div>
  )
}

// ── Main Signage ───────────────────────────────────────────────
// orgSlug: set when opened from a screen address (/<facility number>-<name>)
// orientation: signage_screens.orientation (ScreenFrame.jsx)
export default function Signage({ orientation, ...rest }) {
  return <ScreenFrame orientation={orientation}><SignageSlides {...rest} /></ScreenFrame>
}

function SignageSlides({ orgSlug, screenId, menuId }) {
  const [org, setOrg]                   = useState(null)
  const [announcements, setAnnouncements] = useState([])
  const [activities, setActivities]     = useState([])
  const [todayMenu, setTodayMenu]       = useState([])
  const [menuIsTomorrow, setMenuIsTomorrow] = useState(false)
  const [weather, setWeather]           = useState(null)
  const [slides, setSlides]             = useState([])
  const [current, setCurrent]           = useState(0)
  const [run, setRun]                   = useState(0)
  const [visible, setVisible]           = useState(true)
  const [online, setOnline]             = useState(navigator.onLine)
  const [screenSize, setScreenSize]     = useState('tv')
  const timerRef = useRef(null)

  // Screen size
  useEffect(() => {
    const check = () => setScreenSize(window.innerWidth < 1024 ? 'tablet' : 'tv')
    check(); window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  // Network
  useEffect(() => {
    window.addEventListener('online',  () => setOnline(true))
    window.addEventListener('offline', () => setOnline(false))
    return () => {}
  }, [])

  // Fetch org by slug
  useEffect(() => {
    const slug = orgSlug || new URLSearchParams(window.location.search).get('org') || 'sunrise-gardens'
    supabase.from('organizations').select('id,name,slug,logo_url')
      .eq('slug', slug).single()
      .then(({ data }) => { if (data) setOrg(data) })
  }, [])

  // Fetch all data when org loaded
  useEffect(() => { if (org) fetchAll() }, [org])

  const fetchAll = useCallback(async () => {
    if (!org) return
    const now = new Date().toISOString()

    // Weather page: off unless the community turned it on (never holds up the rest)
    signageWeather(org.slug).then(w => setWeather(w?.periods?.length ? w : null)).catch(() => {})

    const [annRes, actRes, menuRes] = await Promise.all([
      supabase.from('announcements').select('*')
        .eq('organization_id', org.id).eq('is_active', true)
        .lte('starts_at', now)
        .or(`expires_at.is.null,expires_at.gte.${now}`)
        .order('pinned', { ascending: false }).order('created_at', { ascending: false }),

      supabase.from('activities').select('*')
        .eq('organization_id', org.id).eq('is_active', true)
        .eq('show_on_signage', true),

      // Today's meals from this screen's cycle menu (screenMenu below)
      supabase.from('cycle_menus').select(`
        id, start_date, cycle_length, is_current, is_active, care_levels,
        cycle_menu_days(id, week_number, day_of_week,
          cycle_menu_meals(id, meal_period,
            meal_courses(course_name, sort_order,
              menu_items:menu_items!meal_courses_menu_item_id_fkey(name))))
      `).eq('organization_id', org.id).eq('is_active', true)
    ])
    const screenMenuRow = screenMenu(menuRes.data, menuId)

    // Items limited to certain screens show only there
    setAnnouncements((annRes.data || []).filter(a => onScreen(a, screenId)))
    setActivities((actRes.data || []).filter(a => onScreen(a, screenId)))

    // Calculate which day of the cycle to show — after dinner service ends,
    // switch to previewing tomorrow's menu instead of today's, so residents
    // see what's actually coming up rather than a menu that's already done.
    if (screenMenuRow) {
      const menu  = screenMenuRow
      const nowLocal    = new Date()
      const pastDinner  = (nowLocal.getHours() * 60 + nowLocal.getMinutes()) >= DINNER_END_MINUTES
      const targetDate  = new Date(nowLocal)
      if (pastDinner) targetDate.setDate(targetDate.getDate() + 1)

      const start  = new Date(menu.start_date + 'T12:00:00')
      // Local calendar date, not toISOString() — see localDateStr comment above.
      const target = new Date(localDateStr(targetDate) + 'T12:00:00')
      const dayDiff  = Math.floor((target - start) / (1000 * 60 * 60 * 24))
      const cycleDays = menu.cycle_length * 7
      const dayInCycle = ((dayDiff % cycleDays) + cycleDays) % cycleDays
      const weekNum  = Math.floor(dayInCycle / 7) + 1
      const dayOfWeek = target.getDay() // 0=Sun … 6=Sat, matches cycle_menu_days.day_of_week

      const dayEntry = menu.cycle_menu_days?.find(
        d => d.week_number === weekNum && d.day_of_week === dayOfWeek
      )

      setMenuIsTomorrow(pastDinner)

      if (dayEntry) {
        const PERIODS = [
          { key: 'breakfast', label: 'Breakfast', time: '7:30 – 9:00 AM' },
          { key: 'lunch',     label: 'Lunch',     time: '11:30 AM – 1:00 PM' },
          { key: 'dinner',    label: 'Dinner',    time: '5:00 – 6:30 PM' },
        ]
        const mealSlides = PERIODS.map(p => {
          const meal = dayEntry.cycle_menu_meals?.find(m => m.meal_period === p.key)
          const courses = (meal?.meal_courses || [])
            .sort((a, b) => a.sort_order - b.sort_order)
            .map(c => ({ course_name: c.course_name, name: c.menu_items?.name }))
            .filter(c => c.name)
          return { period: p.label, time: p.time, courses }
        }).filter(m => m.courses.length > 0)
        setTodayMenu(mealSlides)
      } else {
        setTodayMenu([])
      }
    }
  }, [org])

  useSignageLive(org?.id, fetchAll)

  // Build slide deck: today + announcements + menu (if populated).
  // run = times through the slideshow; an announcement's video plays on runs
  // where run % video_every === 0 (every / every other / every third time).
  useEffect(() => {
    const deck = [
      { type: 'today' },
      ...(weather ? [{ type: 'weather' }] : []),
      ...announcements.slice(0, 8).map(a => ({
        type: 'announcement', data: a,
        video: hasVideo(a) && run % (a.video_every || 1) === 0,
      })),
      ...(todayMenu.length > 0 ? [{ type: 'menu' }] : []),
    ]
    setSlides(deck)
    setCurrent(c => (c < deck.length ? c : 0))
  }, [announcements, todayMenu, activities, !!weather, run])

  const advance = useCallback(() => {
    clearTimeout(timerRef.current)
    setVisible(false)
    setTimeout(() => {
      setCurrent(c => {
        const next = slides.length ? (c + 1) % slides.length : 0
        if (next === 0) setRun(r => r + 1)
        return next
      })
      setVisible(true)
    }, TRANSITION_MS)
  }, [slides.length])

  // Auto-advance (a video slide advances when its clip ends instead)
  useEffect(() => {
    const s = slides[current]
    if (s?.video) return
    if (slides.length <= 1 && !slides.some(x => x.data && hasVideo(x.data))) return
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(advance, SLIDE_DURATION)
    return () => clearTimeout(timerRef.current)
  }, [current, slides, advance])

  const slide = slides[current]
  const curAnnouncement = slide?.type === 'announcement' ? slide.data : null
  const accent = curAnnouncement ? getCat(curAnnouncement.category).accent : slide?.type === 'weather' ? '#38bdf8' : '#818cf8'
  const orgName = org?.name || 'ElderLoop'
  const orgLogo = org?.logo_url || null

  if (!org || slides.length === 0) {
    return (
      <div className="fixed inset-0 bg-slate-950 flex flex-col items-center justify-center gap-4"
        style={{ fontFamily: '"Playfair Display", Georgia, serif' }}>
        <div className="text-white/10 text-8xl">📺</div>
        <div className="text-white/40 text-3xl font-light">{orgName}</div>
        <div className="text-white/20 text-sm">Loading...</div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 bg-slate-950 overflow-hidden">
      {/* Slides */}
      {slide?.type === 'today' && (
        <TodaySlide activities={activities} orgName={orgName} orgLogo={orgLogo} visible={visible} />
      )}
      {slide?.type === 'weather' && weather && (
        <WeatherSlide weather={weather} orgName={orgName} orgLogo={orgLogo} visible={visible} />
      )}
      {slide?.type === 'announcement' && (
        <AnnouncementSlide key={`${slide.data.id}-${run}-${current}`} slide={slide.data} orgName={orgName} orgLogo={orgLogo}
          visible={visible} accent={accent} withVideo={slide.video} onVideoEnded={advance} />
      )}
      {slide?.type === 'menu' && (
        <MenuSlide menu={todayMenu} orgName={orgName} orgLogo={orgLogo} visible={visible} isTomorrow={menuIsTomorrow} />
      )}

      {/* Global footer overlay */}
      <div className="absolute bottom-0 left-0 right-0 z-50 px-12 pb-6 pointer-events-none">
        <div className="flex items-center justify-between mt-3 pointer-events-auto">
          <div className="flex items-center gap-2">
            {online
              ? <Wifi size={13} className="text-white/20" />
              : <WifiOff size={13} className="text-red-400" />
            }
            {!online && <span className="text-red-400 text-xs">Offline</span>}
          </div>
        </div>
      </div>
    </div>
  )
}
