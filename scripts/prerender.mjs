// After `vite build`: write the public landing page as real HTML so answer engines (ChatGPT,
// Perplexity, Gemini, Google AI Overviews) and crawlers that don't run JavaScript can read it.
//   dist/index.html  → / with the landing page filled in, plus Organization, SoftwareApplication
//                      and FAQPage data
//   dist/app.html    → the plain app shell; vercel.json sends every other path here
//   dist/sitemap.xml
// The browser still renders the app fresh over the top (main.jsx uses createRoot), so this only
// changes what a crawler sees before JavaScript runs.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const SITE = 'https://www.elderloop.xyz'   // elderloop.xyz redirects here
const root = resolve(import.meta.dirname, '..')
const dist = join(root, 'dist')
const ssr = join(root, 'dist-ssr')

const { PAGES } = await import(pathToFileURL(join(ssr, 'prerender.js')).href)
const template = readFileSync(join(dist, 'index.html'), 'utf8')
if (!template.includes('<div id="root"></div>')) throw new Error('prerender: <div id="root"></div> not found in dist/index.html')

writeFileSync(join(dist, 'app.html'), template)

const ld = obj => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`

const org = {
  '@type': 'Organization', '@id': `${SITE}/#org`, name: 'Loopware Solutions LLC', url: 'https://loopwaresolutions.com',
  email: 'info@loopwaresolutions.com', logo: `${SITE}/icon-512.png`,
  address: { '@type': 'PostalAddress', addressLocality: 'Springfield', addressRegion: 'MO', addressCountry: 'US' },
}
const app = {
  '@type': 'SoftwareApplication', '@id': `${SITE}/#app`, name: 'ElderLoop', url: `${SITE}/`,
  applicationCategory: 'BusinessApplication', operatingSystem: 'Web browser (computers, tablets and phones)',
  description: 'Senior living management software: one platform for every department in independent living, assisted living and nursing home communities, including maintenance work orders and PM schedules, dietary menus and IDDSI textures, activities, chapel, housekeeping, central supply, security rounds, transportation, digital signage, staff, education and in-services, and family and resident portals.',
  publisher: { '@id': `${SITE}/#org` },
  offers: [
    { '@type': 'Offer', name: 'Starter (up to 50 residents)', price: '0', priceCurrency: 'USD' },
    { '@type': 'Offer', name: 'Essential (up to 100 residents)', price: '299', priceCurrency: 'USD' },
    { '@type': 'Offer', name: 'Plus (up to 200 residents)', price: '599', priceCurrency: 'USD' },
    { '@type': 'Offer', name: 'Professional (unlimited)', price: '999', priceCurrency: 'USD' },
  ],
}

for (const p of PAGES) {
  const url = SITE + p.path
  let html = template
  const graph = p.path === '/' ? [org, app] : []
  if (p.faq) graph.push({ '@type': 'FAQPage', '@id': `${url}#faq`, url,
    mainEntity: p.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) })
  const head = [`<link rel="canonical" href="${url}" />`]
  if (graph.length) head.push(ld({ '@context': 'https://schema.org', '@graph': graph }))
  html = html.replace('</head>', `    ${head.join('\n    ')}\n  </head>`)

  // Signed-in visitors on / go to their dashboard or portal: clear the landing page before it paints.
  const signedIn = p.path === '/'
    ? `<script>try{if(Object.keys(localStorage).some(function(k){return /^sb-.*-auth-token$/.test(k)}))document.getElementById('root').innerHTML=''}catch(e){}</script>`
    : ''
  html = html.replace('<div id="root"></div>', `<div id="root">${p.html()}</div>${signedIn}`)

  const out = join(dist, p.file)
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, html)
  console.log(`prerender: ${p.path} → dist/${p.file} (${Math.round(html.length / 1024)} KB)`)
}

const today = new Date().toISOString().slice(0, 10)
const urls = ['/', '/early-access', '/training', '/terms', '/privacy', '/sms']
writeFileSync(join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls.map(u => `  <url><loc>${SITE}${u}</loc><lastmod>${today}</lastmod></url>`).join('\n') +
  `\n</urlset>\n`)
console.log('prerender: dist/sitemap.xml')

rmSync(ssr, { recursive: true, force: true })
