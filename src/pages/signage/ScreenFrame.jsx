// Vertical screens (Robert, 2026-12-11). Wraps a signage layout (Signage.jsx or
// TV.jsx) and tells it whether the screen is tall (usePortrait), so each slide can
// stack its pieces instead of sitting side by side.
//  - Any screen taller than it is wide gets the tall layout on its own.
//  - A screen set to Vertical (signage_screens.orientation) on a TV that still sends
//    a sideways picture (most TVs and streaming sticks can't rotate) gets the page
//    turned a quarter turn here. 'portrait_flip' turns it the other way.
//  - ?orientation=portrait|portrait_flip|landscape on the address overrides, e.g. for
//    the bare /<facility number> screen, which has no settings row.
// The slides use position: fixed; inside the turned box, "fixed" is measured from that
// box (a transform makes it the containing block), so they fill it as before.
import { createContext, useContext, useEffect, useState } from 'react'

const PortraitCtx = createContext(false)
export const usePortrait = () => useContext(PortraitCtx)

// Text size for TVs (Robert, 2026-12-14: activities were too small to read across the room).
// 1 on a 1080p screen, bigger on 4K, smaller in a small browser window: multiply a size picked
// for 1080p by it. Uses the short side, so a vertical screen scales the same way.
const ScaleCtx = createContext(1)
export const useScreenScale = () => useContext(ScaleCtx)

const size = () => ({ w: window.innerWidth, h: window.innerHeight })

export default function ScreenFrame({ orientation, children }) {
  const [win, setWin] = useState(size)
  useEffect(() => {
    const on = () => setWin(size())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])

  const q = new URLSearchParams(window.location.search).get('orientation')
  const mode = ['landscape', 'portrait', 'portrait_flip'].includes(q) ? q : (orientation || 'landscape')
  const sideways = mode !== 'landscape' && win.w > win.h   // TV sends a wide picture: turn it
  const portrait = sideways || win.h > win.w
  const scale = Math.min(2.2, Math.max(0.6, Math.min(win.w, win.h) / 1080))

  if (!sideways) return <ScaleCtx.Provider value={scale}><PortraitCtx.Provider value={portrait}>{children}</PortraitCtx.Provider></ScaleCtx.Provider>
  return (
    <ScaleCtx.Provider value={scale}>
    <PortraitCtx.Provider value={portrait}>
      <div style={{
        position: 'fixed', top: '50%', left: '50%',
        width: win.h, height: win.w, overflow: 'hidden',
        transform: `translate(-50%, -50%) rotate(${mode === 'portrait_flip' ? 90 : -90}deg)`,
      }}>
        {children}
      </div>
    </PortraitCtx.Provider>
    </ScaleCtx.Provider>
  )
}
