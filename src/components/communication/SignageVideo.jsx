// Video clips on announcements (20261223_signage_video.sql).
// video_kind 'upload' = a file in the public signage-videos bucket,
// 'youtube' = a YouTube link. Shared by the announcement form and the screens.
import { useEffect, useRef } from 'react'

export const VIDEO_LAYOUTS = [
  { key: 'full',  label: 'Full screen' },
  { key: 'left',  label: 'Left of the text' },
  { key: 'right', label: 'Right of the text' },
]
export const VIDEO_EVERY = [
  { key: 1, label: 'Every time through' },
  { key: 2, label: 'Every other time' },
  { key: 3, label: 'Every third time' },
]
export const VIDEO_MAX_MB = 50
// A slide never stays up longer than this, even if the clip never reports its end
export const VIDEO_MAX_MS = 5 * 60 * 1000

// Accepts watch, youtu.be, shorts, embed and live links, or a bare 11-character ID
export function youtubeId(text) {
  const s = String(text || '').trim()
  if (/^[\w-]{11}$/.test(s)) return s
  let u
  try { u = new URL(s.startsWith('http') ? s : 'https://' + s) } catch { return null }
  const host = u.hostname.replace(/^www\.|^m\./, '')
  if (host === 'youtu.be') return /^[\w-]{11}/.exec(u.pathname.slice(1))?.[0] || null
  if (!host.endsWith('youtube.com') && !host.endsWith('youtube-nocookie.com')) return null
  const v = u.searchParams.get('v')
  if (v && /^[\w-]{11}$/.test(v)) return v
  const m = /^\/(?:shorts|embed|live|v)\/([\w-]{11})/.exec(u.pathname)
  return m ? m[1] : null
}

export const hasVideo = (a) => !!(a?.video_url && a?.video_kind)

// Load the YouTube IFrame API once
let ytReady
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (!ytReady) {
    ytReady = new Promise(resolve => {
      const prev = window.onYouTubeIframeAPIReady
      window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT) }
      const s = document.createElement('script')
      s.src = 'https://www.youtube.com/iframe_api'
      document.head.appendChild(s)
    })
  }
  return ytReady
}

// Plays the clip and calls onEnded when it finishes, fails to play, or after
// VIDEO_MAX_MS. Muted unless announcement.video_sound; with sound it tries to
// play unmuted and falls back to muted when the browser blocks it (a screen
// allows sound when Chrome runs with --autoplay-policy=no-user-gesture-required,
// or after someone clicks the page once). preview = the form's preview:
// controls on, no autoplay, no onEnded.
export function VideoPlayer({ announcement, onEnded, preview = false, className = '' }) {
  const endedRef = useRef(false)
  const holder = useRef(null)
  const videoEl = useRef(null)
  const sound = !!announcement?.video_sound
  const onEndedRef = useRef(onEnded)
  onEndedRef.current = onEnded
  const done = () => { if (!preview && !endedRef.current) { endedRef.current = true; onEndedRef.current?.() } }

  useEffect(() => {
    endedRef.current = false
    if (preview) return
    const t = setTimeout(done, VIDEO_MAX_MS)
    return () => clearTimeout(t)
  }, [announcement?.id, announcement?.video_url])

  const ytId = announcement?.video_kind === 'youtube' ? youtubeId(announcement.video_url) : null

  useEffect(() => {
    if (!ytId || preview || !holder.current) return
    let player, cancelled = false, fallback
    loadYouTubeApi().then(YT => {
      if (cancelled || !holder.current) return
      const el = document.createElement('div')
      holder.current.innerHTML = ''
      holder.current.appendChild(el)
      player = new YT.Player(el, {
        videoId: ytId, width: '100%', height: '100%',
        host: 'https://www.youtube-nocookie.com',
        playerVars: { autoplay: 1, mute: sound ? 0 : 1, controls: 0, rel: 0, playsinline: 1, modestbranding: 1, iv_load_policy: 3 },
        events: {
          onReady: e => {
            if (!sound) { e.target.mute(); e.target.playVideo(); return }
            e.target.unMute(); e.target.setVolume(100); e.target.playVideo()
            // Blocked with sound: the player stays unstarted / paused, so play muted
            fallback = setTimeout(() => {
              const st = e.target.getPlayerState?.()
              if (st !== 1 && st !== 0 && st !== 3) { e.target.mute(); e.target.playVideo() }
            }, 2000)
          },
          onStateChange: e => { if (e.data === 0) done() },   // 0 = ended
          onError: () => done(),
        },
      })
    }).catch(() => done())
    return () => { cancelled = true; clearTimeout(fallback); try { player?.destroy() } catch { /* already gone */ } }
  }, [ytId, preview, sound])

  // Uploaded clip with sound: try unmuted, else muted
  useEffect(() => {
    const v = videoEl.current
    if (!v || preview || announcement?.video_kind !== 'upload') return
    v.muted = !sound
    v.play?.()?.catch(() => { v.muted = true; v.play().catch(() => done()) })
  }, [announcement?.video_url, sound, preview])

  if (!hasVideo(announcement)) return null

  if (announcement.video_kind === 'youtube') {
    if (!ytId) return null
    if (preview) {
      return (
        <iframe className={className} title="Video preview"
          src={`https://www.youtube-nocookie.com/embed/${ytId}?rel=0`}
          allow="encrypted-media; picture-in-picture" allowFullScreen />
      )
    }
    return <div ref={holder} className={`${className} [&>iframe]:w-full [&>iframe]:h-full`} />
  }

  return (
    <video ref={videoEl} key={announcement.video_url} src={announcement.video_url} className={className}
      muted={preview || !sound} playsInline preload="auto"
      controls={preview}
      onEnded={done} onError={done} />
  )
}
