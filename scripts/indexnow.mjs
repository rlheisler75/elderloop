// Tell Bing (and the other IndexNow search engines) that the public pages changed, instead of
// waiting for them to crawl. Run after a deploy that changes public pages: `npm run indexnow`.
// The key file public/<KEY>.txt proves we own the site; keep it deployed.
const HOST = 'www.elderloop.xyz'
const KEY = 'd0271fc93d74a5a592afc426ca394288'
const PATHS = ['/', '/early-access', '/training', '/terms', '/privacy', '/sms', '/llms.txt']

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: PATHS.map(p => `https://${HOST}${p}`) }),
})
console.log(`IndexNow: ${res.status} ${res.statusText}${res.status === 200 || res.status === 202 ? ' (accepted)' : ''}`)
if (res.status >= 300) console.log(await res.text())
