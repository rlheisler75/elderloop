// Build-time only (scripts/prerender.mjs): renders the public landing page to HTML so answer
// engines and search crawlers that don't run JavaScript can read it. In the browser, main.jsx
// still renders the app fresh, so nothing here runs for visitors.
import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import LandingPage, { LANDING_FAQ } from './pages/landing/LandingPage'

export const PAGES = [
  { path: '/', file: 'index.html', faq: LANDING_FAQ.map(([q, a]) => ({ q, a })),
    html: () => renderToString(<StaticRouter location="/"><LandingPage /></StaticRouter>) },
]
