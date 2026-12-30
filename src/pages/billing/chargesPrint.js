// Printable list of resident charges: what's on the Charges tab, or one past export.
// openSheet() must run straight from the click (before any await) or the browser blocks the window.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const money = n => n == null ? '' : Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const usDate = d => { if (!d) return ''; const [y, m, day] = d.slice(0, 10).split('-'); return `${m}/${day}/${y}` }

export function openSheet() {
  const win = window.open('', '_blank')
  if (!win) alert('Your browser blocked the print window. Allow pop-ups for ElderLoop and try again.')
  return win
}

// rows: charges in the order to print. numbers: resident id -> billing ID.
// sourceLabel / statusLabel turn a charge's keys into words.
export function printCharges(win, { orgName, title, subtitle, rows, numbers, sourceLabel, statusLabel }) {
  const byKind = new Map()
  for (const c of rows) {
    const k = sourceLabel(c.source)
    const t = byKind.get(k) || { count: 0, total: 0 }
    byKind.set(k, { count: t.count + 1, total: t.total + Number(c.amount || 0) })
  }
  const total = rows.reduce((t, c) => t + Number(c.amount || 0), 0)
  const unpriced = rows.filter(c => c.amount == null).length
  const count = n => `${n} charge${n === 1 ? '' : 's'}`
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page { margin: 0.5in; }
    body { font-family: Arial, sans-serif; color: #111; font-size: 11px; padding: 20px; }
    h1 { margin: 0; font-size: 18px; } .sub { color: #444; margin: 4px 0 12px; }
    table { border-collapse: collapse; width: 100%; } th, td { border-bottom: 1px solid #ccc; padding: 4px 6px; text-align: left; vertical-align: top; }
    th { border-bottom: 2px solid #333; font-size: 10px; } .r { text-align: right; white-space: nowrap; } .n { white-space: nowrap; }
    thead { display: table-header-group; } tr { break-inside: avoid; }
    .tot td { font-weight: bold; border-top: 2px solid #333; border-bottom: 0; }
    .kinds { width: auto; margin-top: 16px; break-inside: avoid; }
    @media print { body { padding: 0; } }
  </style></head><body>
    <h1>${esc(title)}</h1>
    <div class="sub">${esc(orgName)}<br>${esc(subtitle)}<br>Printed ${esc(new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }))}</div>
    <table><thead><tr><th>Date</th><th>Billing ID</th><th>Resident</th><th>Charge</th><th>Department</th><th>Code</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Amount</th><th>Status</th></tr></thead>
    <tbody>${rows.map(c => `<tr><td class="n">${usDate(c.service_date)}</td><td>${esc(numbers[c.resident_id] || 'None')}</td><td>${esc(c.resident_name)}</td><td>${esc(c.description)}</td><td>${esc(sourceLabel(c.source))}</td><td>${esc(c.charge_code)}</td><td class="r">${Number(c.quantity)}</td><td class="r">${c.unit_price == null ? 'Needs price' : money(c.unit_price)}</td><td class="r">${money(c.amount)}</td><td class="n">${esc(statusLabel(c.status))}</td></tr>`).join('')}
    <tr class="tot"><td colspan="8">Total: ${count(rows.length)}${unpriced ? ` (${unpriced} without a price)` : ''}</td><td class="r">${money(total)}</td><td></td></tr></tbody></table>
    ${byKind.size > 1 ? `<table class="kinds"><thead><tr><th>Department</th><th class="r">Charges</th><th class="r">Total</th></tr></thead><tbody>${[...byKind].map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${v.count}</td><td class="r">${money(v.total)}</td></tr>`).join('')}</tbody></table>` : ''}
  </body></html>`)
  win.document.close()
  setTimeout(() => { win.focus(); win.print() }, 300)
}
