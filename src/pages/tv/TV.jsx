import { useEffect, useState, useCallback, useRef } from 'react'
import ScreenFrame, { usePortrait, useScreenScale } from '../signage/ScreenFrame'
import { useParams } from 'react-router-dom'
import { RichBody } from '../../components/RichText'
import { supabasePublic } from '../../lib/supabasePublic'
import useSignageLive from '../../hooks/useSignageLive'
import { onScreen } from '../../components/communication/ScreenPicker'
import { screenMenu } from '../../lib/menuChoice'
import { signageWeather, dailyOutlook } from '../../lib/weather'
import { activitiesInRange, activityOccurrences } from '../../lib/activityDates'

// Shared sign-in-free client (see lib/supabasePublic.js). Its own createClient used to read
// the browser's saved sign-in too.
const supabase = supabasePublic

const SLIDE_DURATION = 10000 // 10 seconds per slide

// ── helpers ────────────────────────────────────────────────────────────────
function formatTime(date) {
  let h = date.getHours()
  const m = String(date.getMinutes()).padStart(2, '0')
  const ampm = h >= 12 ? 'PM' : 'AM'
  h = h % 12 || 12
  return `${h}:${m} ${ampm}`
}

// Local calendar date as YYYY-MM-DD — never use toISOString() for this, it
// converts to UTC first and silently rolls to the wrong day near midnight
// in any timezone behind UTC.
function localDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Once dinner service is over, the board switches to previewing tomorrow's
// menu instead of today's.
const DINNER_END_MINUTES = 18 * 60 + 30 // 6:30 PM

function formatDate(date) {
  return date.toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  })
}

function getOrdinal(n) {
  const s = ['th','st','nd','rd'], v = n % 100
  return n + (s[(v-20)%10] || s[v] || s[0])
}

// Returns the currently-relevant menu from cycle menus via day-of-cycle math.
// Shows today's menu until dinner service ends, then switches to tomorrow's
// so residents see what's actually coming up rather than a meal that's done.
async function fetchTodayMenu(orgId, menuId) {
  const now = new Date()
  const pastDinner = (now.getHours() * 60 + now.getMinutes()) >= DINNER_END_MINUTES
  const targetDate = new Date(now)
  if (pastDinner) targetDate.setDate(targetDate.getDate() + 1)

  const target = new Date(localDateStr(targetDate) + 'T12:00:00')
  const dayOfWeek = target.getDay() // 0=Sun … 6=Sat, matches cycle_menu_days.day_of_week

  // This screen's cycle menu (screenMenu: the one picked for the screen, else
  // the community's Active menu)
  const { data: allMenus } = await supabase
    .from('cycle_menus')
    .select('id, name, cycle_length, start_date, is_current, is_active, care_levels')
    .eq('organization_id', orgId)
    .eq('is_active', true)
  const menus = screenMenu(allMenus, menuId)

  if (!menus) return null

  // Calculate which cycle day we're on
  const start = new Date(menus.start_date + 'T12:00:00')
  const diffDays = Math.floor((target - start) / 86400000)
  const cycleDay = ((diffDays % (menus.cycle_length * 7)) + (menus.cycle_length * 7)) % (menus.cycle_length * 7)
  const weekNum = Math.floor(cycleDay / 7) + 1

  // Get the menu day
  const { data: menuDay } = await supabase
    .from('cycle_menu_days')
    .select('id')
    .eq('cycle_menu_id', menus.id)
    .eq('week_number', weekNum)
    .eq('day_of_week', dayOfWeek)
    .single()

  if (!menuDay) return null

  // Get lunch meal
  const { data: meals } = await supabase
    .from('cycle_menu_meals')
    .select('id, meal_period')
    .eq('cycle_menu_day_id', menuDay.id)
    .in('meal_period', ['lunch', 'dinner'])

  if (!meals?.length) return null

  const lunch = meals.find(m => m.meal_period === 'lunch') || meals[0]

  // Get courses for that meal
  const { data: courses } = await supabase
    .from('meal_courses')
    .select('course_name, menu_items:menu_items!meal_courses_menu_item_id_fkey(name)')
    .eq('meal_id', lunch.id)
    .order('sort_order')

  return {
    period: lunch.meal_period === 'lunch' ? 'Lunch' : 'Dinner',
    courses: (courses || []).map(c => c.menu_items?.name || c.course_name).filter(Boolean),
    isTomorrow: pastDinner,
  }
}

// ── slide builders ──────────────────────────────────────────────────────────
function buildSlides(announcements, activities, chapelServices, today) {
  const slides = []

  // Announcements → slides
  for (const a of announcements) {
    slides.push({
      type: 'announcement',
      category: a.category,
      title: a.title,
      body: a.body,
      image: a.image_url,
      pinned: a.pinned,
    })
  }

  // Today's activities → slides
  const todayStr = localDateStr(today)
  const todayActivities = activities.filter(a => a.start_date === todayStr)
  for (const a of todayActivities) {
    const time = a.start_time
      ? new Date(`1970-01-01T${a.start_time}`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
      : null
    slides.push({
      type: 'activity',
      category: a.category,
      title: a.title,
      body: a.description || '',
      meta: [time, a.location].filter(Boolean).join(' · '),
    })
  }

  // Upcoming chapel services
  const upcoming = chapelServices.filter(s => s.service_date >= todayStr).slice(0, 2)
  for (const s of upcoming) {
    const d = new Date(s.service_date + 'T12:00:00')
    const dateLabel = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
    const time = s.start_time
      ? new Date(`1970-01-01T${s.start_time}`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
      : null
    slides.push({
      type: 'chapel',
      category: s.service_type,
      title: s.title,
      body: s.description || (s.officiant ? `Led by ${s.officiant}` : ''),
      meta: [dateLabel, time].filter(Boolean).join(' · '),
    })
  }

  // Sort: pinned first, then rest
  slides.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0))

  return slides.length > 0 ? slides : [{
    type: 'announcement',
    category: 'general',
    title: 'Welcome',
    body: 'Good day! Check back soon for announcements and activities.',
  }]
}

// ── tag config ──────────────────────────────────────────────────────────────
const TAG_CONFIG = {
  general:          { label: 'Announcement',   bg: 'rgba(12,144,225,0.18)',  text: '#6bc8f5' },
  birthday:         { label: 'Birthday',        bg: 'rgba(224,124,12,0.18)', text: '#f5b06b' },
  resident_spotlight:{ label: 'Spotlight',      bg: 'rgba(213,90,127,0.18)', text: '#f59bb8' },
  event:            { label: 'Event',           bg: 'rgba(128,90,213,0.18)', text: '#c39cf5' },
  weather:          { label: 'Weather',         bg: 'rgba(26,158,92,0.18)',  text: '#5dcaa5' },
  chapel:           { label: 'Chapel',          bg: 'rgba(128,90,213,0.18)', text: '#c39cf5' },
  sunday_service:   { label: 'Sunday Service',  bg: 'rgba(128,90,213,0.18)', text: '#c39cf5' },
  wednesday_prayer: { label: 'Prayer',          bg: 'rgba(128,90,213,0.18)', text: '#c39cf5' },
  bible_study:      { label: 'Bible Study',     bg: 'rgba(128,90,213,0.18)', text: '#c39cf5' },
  special_event:    { label: 'Special Event',   bg: 'rgba(224,124,12,0.18)', text: '#f5b06b' },
  holiday:          { label: 'Holiday',         bg: 'rgba(213,90,47,0.18)',  text: '#f5916b' },
  menu:             { label: 'Menu',            bg: 'rgba(26,158,92,0.18)',  text: '#5dcaa5' },
  alert:            { label: 'Alert',           bg: 'rgba(213,60,60,0.18)',  text: '#f57070' },
  activity:         { label: 'Activity',        bg: 'rgba(26,158,92,0.18)', text: '#5dcaa5' },
  fitness:          { label: 'Fitness',         bg: 'rgba(26,158,92,0.18)', text: '#5dcaa5' },
  arts_crafts:      { label: 'Arts & Crafts',   bg: 'rgba(213,90,127,0.18)', text: '#f59bb8' },
  games:            { label: 'Games',           bg: 'rgba(224,124,12,0.18)', text: '#f5b06b' },
  social:           { label: 'Social',          bg: 'rgba(12,144,225,0.18)', text: '#6bc8f5' },
  music:            { label: 'Music',           bg: 'rgba(128,90,213,0.18)', text: '#c39cf5' },
  spiritual:        { label: 'Spiritual',       bg: 'rgba(128,90,213,0.18)', text: '#c39cf5' },
  entertainment:    { label: 'Entertainment',   bg: 'rgba(12,144,225,0.18)', text: '#6bc8f5' },
}

function getTag(type, category) {
  if (type === 'activity') return TAG_CONFIG[category] || TAG_CONFIG.activity
  if (type === 'chapel') return TAG_CONFIG[category] || TAG_CONFIG.chapel
  return TAG_CONFIG[category] || TAG_CONFIG.general
}

// ── component ───────────────────────────────────────────────────────────────
// slugOverride / screenUrl: set when opened from a screen address (/<facility number>-<name>)
// orientation: signage_screens.orientation (ScreenFrame.jsx)
export default function TV({ orientation, ...rest }) {
  return <ScreenFrame orientation={orientation}><Board {...rest} /></ScreenFrame>
}

function Board({ slugOverride, screenUrl, screenId, menuId }) {
  const portrait = usePortrait()
  const u = useScreenScale()   // TV text: sizes below are for 1080p, times u
  const params = useParams()
  const slug = slugOverride || params.slug
  const shownUrl = screenUrl || `elderloop.xyz/tv/${slug}`
  const [org, setOrg] = useState(null)
  const [slides, setSlides] = useState([])
  const [menu, setMenu] = useState(null)
  const [upcomingActivities, setUpcomingActivities] = useState([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [progress, setProgress] = useState(0)
  const [now, setNow] = useState(new Date())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [weather, setWeather] = useState(null)

  const startRef = useRef(Date.now())
  const rafRef = useRef(null)
  const indexRef = useRef(0)
  const slidesRef = useRef([])
  const baseSlidesRef = useRef([])   // slides before the weather page is added
  const weatherRef = useRef(null)

  // The weather page (signage_settings) goes second in the rotation when it's on
  function applySlides(base) {
    baseSlidesRef.current = base
    const s = [...base]
    if (weatherRef.current) s.splice(Math.min(1, s.length), 0, { type: 'weather', category: 'weather', title: 'Weather' })
    slidesRef.current = s
    setSlides(s)
  }

  // Clock tick
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(id)
  }, [])

  // Load data
  useEffect(() => {
    if (!slug) return
    loadData()
  }, [slug])

  async function loadData() {
    // Only the first load shows the loading screen; refreshes swap content in place
    if (!slidesRef.current.length) setLoading(true)
    setError(null)
    try {
      // Resolve org by slug
      const { data: orgData, error: orgErr } = await supabase
        .from('organizations')
        .select('id, name, slug, primary_color, logo_url, logo_icon_url')
        .eq('slug', slug)
        .eq('is_active', true)
        .single()

      if (orgErr || !orgData) { setError('Community not found.'); setLoading(false); return }
      setOrg(orgData)

      // Weather never holds up the board; it joins the rotation when it arrives
      signageWeather(orgData.slug).then(w => {
        const had = !!weatherRef.current
        weatherRef.current = w?.periods?.length ? w : null
        setWeather(weatherRef.current)
        if (had !== !!weatherRef.current && baseSlidesRef.current.length) applySlides(baseSlidesRef.current)
      }).catch(() => {})

      const today = new Date()
      const todayStr = localDateStr(today)
      const weekFromNow = localDateStr(new Date(today.getTime() + 7 * 86400000))

      // Parallel fetches
      const [annRes, actRes, chapRes, menuData] = await Promise.all([
        supabase.from('announcements')
          .select('id, title, body, category, image_url, pinned, starts_at, expires_at, signage_screen_ids')
          .eq('organization_id', orgData.id)
          .eq('is_active', true)
          // Live only. Public screens already get this from RLS, but a screen opened
          // while signed in reads through the staff policy, which includes expired ones.
          .lte('starts_at', today.toISOString())
          .or(`expires_at.is.null,expires_at.gte.${today.toISOString()}`)
          .order('pinned', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(10),

        activitiesInRange(supabase.from('activities')
          .select('id, title, description, category, start_date, start_time, end_time, location, signage_screen_ids, recur_type, recur_end_date')
          .eq('organization_id', orgData.id)
          .eq('is_active', true)
          .eq('show_on_signage', true), todayStr, weekFromNow),

        supabase.from('chapel_services')
          .select('id, title, service_type, description, officiant, service_date, start_time')
          .eq('organization_id', orgData.id)
          .eq('is_active', true)
          .gte('service_date', todayStr)
          .order('service_date')
          .limit(3),

        fetchTodayMenu(orgData.id, menuId),
      ])

      setMenu(menuData)

      // Next 3 activities for sidebar
      // Items limited to certain screens show only there
      const allActs = activityOccurrences((actRes.data || []).filter(a => onScreen(a, screenId)), todayStr, weekFromNow)
      setUpcomingActivities(allActs.slice(0, 3))

      const built = buildSlides((annRes.data || []).filter(a => onScreen(a, screenId)), allActs, chapRes.data || [], today)
      applySlides(built)
    } catch (e) {
      setError('Unable to load signage data.')
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  // Slide progress animation
  useEffect(() => {
    if (!slides.length) return

    function tick() {
      const elapsed = Date.now() - startRef.current
      const pct = Math.min(100, (elapsed / SLIDE_DURATION) * 100)
      setProgress(pct)
      if (elapsed >= SLIDE_DURATION) {
        const next = (indexRef.current + 1) % slidesRef.current.length
        indexRef.current = next
        setCurrentIndex(next)
        startRef.current = Date.now()
      }
      rafRef.current = requestAnimationFrame(tick)
    }

    startRef.current = Date.now()
    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [slides.length])

  // Live updates, 1-minute fallback refresh, and reload on a new deploy
  useSignageLive(org?.id, loadData)

  const orgColor = org?.primary_color || '#0c90e1'
  const initials = org ? org.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : '??'
  const slide = slides.length ? slides[currentIndex % slides.length] : null

  if (loading) return (
    <div style={styles.fullscreen}>
      <div style={{ textAlign: 'center' }}>
        <img src="/icon-96.png" alt="ElderLoop" style={{ width: 56, height: 56, borderRadius: 12, margin: '0 auto 16px' }} />
        <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14 }}>Loading signage…</p>
      </div>
    </div>
  )

  if (error) return (
    <div style={styles.fullscreen}>
      <div style={{ textAlign: 'center' }}>
        <p style={{ color: '#f57070', fontSize: 18 }}>{error}</p>
        <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13, marginTop: 8 }}>{shownUrl}</p>
      </div>
    </div>
  )

  const tag = slide ? getTag(slide.type, slide.category) : TAG_CONFIG.general

  return (
    <div style={styles.fullscreen}>
      {/* ── Header ── */}
      <div style={styles.header}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {org?.logo_icon_url
            ? <img src={org.logo_icon_url} alt="" style={{ width: 40, height: 40, borderRadius: '50%', objectFit: 'cover' }} />
            : <div style={{ ...styles.logoCircle, background: orgColor }}>{initials}</div>
          }
          <div>
            <div style={styles.orgName}>{org?.name}</div>
            <div style={styles.orgUrl}>{shownUrl}</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
        {weather && (weather.now || weather.periods[0]) && (() => {
          const w = weather.now || weather.periods[0]
          return (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {w.icon && <img src={w.icon} alt="" style={{ width: 40, height: 40, borderRadius: 8 }} />}
              <div>
                <div style={{ fontSize: 22, fontWeight: 600, color: 'rgba(255,255,255,0.92)' }}>{w.temp}°</div>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)' }}>{w.text}</div>
              </div>
            </div>
          )
        })()}
        <div style={{ textAlign: 'right' }}>
          <div style={styles.clock}>{formatTime(now)}</div>
          <div style={styles.dateStr}>{formatDate(now)}</div>
        </div>
        </div>
      </div>

      {/* ── Body ── */}
      <div style={portrait ? { ...styles.body, flexDirection: 'column' } : styles.body}>
        {/* Main slide */}
        <div style={styles.mainSlide}>
          {slide?.image && (
            <div style={{
              position: 'absolute', inset: 0, borderRadius: 12,
              backgroundImage: `url(${slide.image})`,
              backgroundSize: 'cover', backgroundPosition: 'center',
              opacity: 0.18,
            }} />
          )}
          {slide?.type === 'weather' && weather ? <WeatherPanel weather={weather} tag={tag} /> : (
          <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', maxHeight: '100%', minHeight: 0 }}>
            <span style={{ ...styles.tag, background: tag.bg, color: tag.text }}>
              {tag.label}
            </span>
            {slide?.type === 'activity' ? <>
              {/* Activities: big enough to read across the room (Robert, 2026-12-14) */}
              <h1 style={{ ...styles.slideTitle, fontSize: Math.round((portrait ? 84 : 72) * u), lineHeight: 1.15, marginBottom: 16 * u }}>{slide.title}</h1>
              {slide.meta && <p style={{ margin: `0 0 ${18 * u}px`, fontSize: Math.round(34 * u), fontWeight: 600, color: 'rgba(255,255,255,0.9)' }}>{slide.meta}</p>}
              {slide.body && <RichBody key={slide.title} value={slide.body} style={{ ...styles.slideBody, maxWidth: 'none', color: 'rgba(255,255,255,0.82)', lineHeight: 1.45 }} fit fontSize={Math.round(36 * u)} minScale={0.65} />}
            </> : <>
            <h1 style={portrait ? { ...styles.slideTitle, fontSize: 60 } : styles.slideTitle}>{slide?.title}</h1>
            {slide?.body && <RichBody key={slide.title} value={slide.body} style={portrait ? { ...styles.slideBody, maxWidth: 'none' } : styles.slideBody} fit fontSize={portrait ? 30 : 18} />}
            {slide?.meta && <p style={portrait ? { ...styles.slideMeta, fontSize: 22 } : styles.slideMeta}>{slide.meta}</p>}
            </>}
          </div>
          )}
          <div style={styles.slideCounter}>
            {currentIndex + 1} / {slides.length}
          </div>
        </div>

        {/* Side panel */}
        <div style={portrait ? { ...styles.sidePanel, width: 'auto', flexDirection: 'row', flexShrink: 0 } : { ...styles.sidePanel, width: Math.round(320 * u) }}>
          {/* Today's menu */}
          {menu && (
            <div style={portrait ? { ...styles.sideCard, flex: 1, minWidth: 0 } : styles.sideCard}>
              <div style={styles.sideLabel}>{menu.isTomorrow ? "Tomorrow's" : "Today's"} {menu.period}</div>
              {menu.courses.slice(0, 4).map((item, i) => (
                <div key={i} style={{ ...styles.sideItem, borderTop: i > 0 ? '1px solid rgba(255,255,255,0.06)' : 'none' }}>
                  {item}
                </div>
              ))}
            </div>
          )}

          {/* Upcoming activities */}
          {upcomingActivities.length > 0 && (
            <div style={portrait ? { ...styles.sideCard, flex: 1, minWidth: 0 } : styles.sideCard}>
              <div style={{ ...styles.sideLabel, fontSize: Math.round(17 * u), color: 'rgba(255,255,255,0.6)', marginBottom: 8 * u }}>Coming Up</div>
              {upcomingActivities.slice(0, 3).map((a, i) => {
                const time = a.start_time
                  ? new Date(`1970-01-01T${a.start_time}`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
                  : null
                const dateLabel = a.start_date === localDateStr(new Date())
                  ? (time || 'Today')
                  : new Date(a.start_date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
                return (
                  <div key={`${a.id}|${a.start_date}`} style={{ ...styles.sideItem, padding: `${10 * u}px 0`, lineHeight: 1.25, borderTop: i > 0 ? '1px solid rgba(255,255,255,0.1)' : 'none' }}>
                    <div style={{ color: '#fff', fontSize: Math.round(25 * u), fontWeight: 600 }}>{a.title}</div>
                    <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: Math.round(21 * u), marginTop: 3 * u }}>{dateLabel}</div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── Footer ── */}
      <div style={styles.footer}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {slides.map((_, i) => (
            <div key={i} style={{
              width: 6, height: 6, borderRadius: '50%',
              background: i === currentIndex ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.18)',
              transition: 'background 0.3s',
            }} />
          ))}
        </div>
        <div style={styles.progressBar}>
          <div style={{ ...styles.progressFill, width: `${progress}%` }} />
        </div>
        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)', whiteSpace: 'nowrap' }}>
          ElderLoop
        </div>
      </div>
    </div>
  )
}

// ── weather page on the board (lib/weather.js) ──────────────────────────────
function WeatherPanel({ weather, tag }) {
  const days = dailyOutlook(weather.periods, 5)
  const n = weather.now || weather.periods[0]
  return (
    <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', gap: 18, minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ ...styles.tag, marginBottom: 0, background: tag.bg, color: tag.text }}>Weather</span>
        <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.45)' }}>{weather.place}</span>
      </div>
      {weather.alerts.length > 0 && (
        <div style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(220,38,38,0.22)', border: '1px solid rgba(248,113,113,0.55)', color: '#fff', fontSize: 18, fontWeight: 600 }}>
          ⚠ {weather.alerts.map(a => a.event).join(' · ')}
        </div>
      )}
      {n && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          {n.icon && <img src={n.icon} alt="" style={{ width: 96, height: 96, borderRadius: 14 }} />}
          <div>
            <div style={{ fontSize: 64, fontWeight: 300, color: '#fff', lineHeight: 1 }}>{n.temp}°</div>
            <div style={{ fontSize: 20, color: 'rgba(255,255,255,0.75)', marginTop: 6 }}>{n.text}</div>
          </div>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(days.length, 1)}, minmax(0, 1fr))`, gap: 10 }}>
        {days.map((d, i) => (
          <div key={i} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: '10px 8px', textAlign: 'center' }}>
            <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.45)' }}>{d.name}</div>
            {d.icon && <img src={d.icon} alt="" style={{ width: 48, height: 48, borderRadius: 8, margin: '8px auto' }} />}
            <div style={{ fontSize: 18, fontWeight: 600, color: '#fff' }}>
              {d.high != null ? `${d.high}°` : ''}{d.low != null && <span style={{ color: 'rgba(255,255,255,0.45)', fontWeight: 400 }}>{d.high != null ? ' / ' : ''}{d.low}°</span>}
            </div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', marginTop: 4, lineHeight: 1.3 }}>{d.text}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── styles ──────────────────────────────────────────────────────────────────
const styles = {
  fullscreen: {
    position: 'fixed', inset: 0,
    background: '#080c14',
    display: 'flex', flexDirection: 'column',
    fontFamily: "'DM Sans', system-ui, sans-serif",
    overflow: 'hidden',
  },
  header: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '18px 36px 14px',
    background: 'rgba(0,0,0,0.4)',
    borderBottom: '1px solid rgba(255,255,255,0.07)',
    flexShrink: 0,
  },
  logoCircle: {
    width: 40, height: 40, borderRadius: '50%',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontWeight: 600, fontSize: 15, color: '#fff',
  },
  orgName: { fontSize: 18, fontWeight: 600, color: '#fff' },
  orgUrl: { fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 2 },
  clock: { fontSize: 30, fontWeight: 600, color: 'rgba(255,255,255,0.92)', fontVariantNumeric: 'tabular-nums' },
  dateStr: { fontSize: 12, color: 'rgba(255,255,255,0.4)', marginTop: 1 },
  body: {
    flex: 1, display: 'flex', gap: 16,
    padding: '20px 24px 16px',
    overflow: 'hidden',
  },
  mainSlide: {
    flex: 1,
    background: 'rgba(255,255,255,0.04)',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: 12,
    padding: '32px 36px',
    display: 'flex', flexDirection: 'column', justifyContent: 'center',
    position: 'relative', overflow: 'hidden',
  },
  tag: {
    display: 'inline-block',
    fontSize: 11, fontWeight: 600,
    letterSpacing: '0.07em', textTransform: 'uppercase',
    padding: '4px 12px', borderRadius: 20,
    marginBottom: 16,
  },
  slideTitle: {
    fontSize: 32, fontWeight: 600, color: '#fff',
    lineHeight: 1.25, marginBottom: 12,
    textShadow: '0 1px 3px rgba(0,0,0,0.4)',
  },
  slideBody: {
    alignSelf: 'stretch', color: 'rgba(255,255,255,0.65)',
    lineHeight: 1.65, maxWidth: 680,
  },
  slideMeta: {
    marginTop: 18, fontSize: 14,
    color: 'rgba(255,255,255,0.4)',
  },
  slideCounter: {
    position: 'absolute', top: 14, right: 16,
    fontSize: 11, color: 'rgba(255,255,255,0.25)',
    fontVariantNumeric: 'tabular-nums',
  },
  sidePanel: {
    width: 230, display: 'flex', flexDirection: 'column', gap: 12,
    overflow: 'hidden',
  },
  sideCard: {
    background: 'rgba(255,255,255,0.04)',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: 10, padding: '12px 14px',
    flexShrink: 0,
  },
  sideLabel: {
    fontSize: 10, fontWeight: 600,
    letterSpacing: '0.08em', textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.35)',
    marginBottom: 8,
  },
  sideItem: {
    padding: '7px 0',
    fontSize: 13, color: 'rgba(255,255,255,0.75)',
    lineHeight: 1.4,
  },
  footer: {
    display: 'flex', alignItems: 'center', gap: 12,
    padding: '8px 24px',
    background: 'rgba(0,0,0,0.3)',
    borderTop: '1px solid rgba(255,255,255,0.05)',
    flexShrink: 0,
  },
  progressBar: {
    flex: 1, height: 2,
    background: 'rgba(255,255,255,0.08)',
    borderRadius: 1, overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    background: 'rgba(255,255,255,0.3)',
    borderRadius: 1,
    transition: 'width 0.1s linear',
  },
}
