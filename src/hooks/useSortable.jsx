import { useMemo, useState } from 'react'
import { ChevronUp, ChevronDown, ChevronsUpDown } from 'lucide-react'

// Sortable table columns (Robert, 2026-12-08: "sortable column headers on all tables").
//
//   const sort = useSortable(rows, {
//     name: r => `${r.last_name} ${r.first_name}`,   // value to sort on for each column key
//     due:  r => r.due_date,
//   })
//   <SortTh sort={sort} col="name" className="...">Name</SortTh>
//   {sort.rows.map(...)}
//
// A click sorts ascending, a second click descending, a third returns to the list's own
// order (whatever order `rows` came in). Blank values (null, undefined, '') always go last.
// Text compares naturally ("Unit 2" before "Unit 10"), ignoring case; numbers and booleans
// compare as numbers; ISO dates compare as text, which is the same as by date.

const isBlank = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v))
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

export function compareValues(a, b) {
  const ab = isBlank(a), bb = isBlank(b)
  if (ab || bb) return ab === bb ? 0 : ab ? 1 : -1
  if (typeof a === 'boolean') a = a ? 1 : 0
  if (typeof b === 'boolean') b = b ? 1 : 0
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (a instanceof Date && b instanceof Date) return a - b
  return collator.compare(String(a), String(b))
}

export function useSortable(rows, columns, initial = null) {
  const [state, setState] = useState(initial) // { col, dir: 'asc' | 'desc' } or null

  const sorted = useMemo(() => {
    const list = rows || []
    const get = state && columns[state.col]
    if (!get) return list
    const sign = state.dir === 'desc' ? -1 : 1
    // Blanks stay last in both directions; ties keep the list's own order
    return list
      .map((row, i) => ({ row, i, v: get(row) }))
      .sort((x, y) => {
        const xb = isBlank(x.v), yb = isBlank(y.v)
        if (xb || yb) return xb === yb ? x.i - y.i : xb ? 1 : -1
        return sign * compareValues(x.v, y.v) || x.i - y.i
      })
      .map(x => x.row)
    // columns is usually an inline object; sorting depends only on rows + chosen column
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, state])

  const toggle = col => setState(s =>
    !s || s.col !== col ? { col, dir: 'asc' } : s.dir === 'asc' ? { col, dir: 'desc' } : null)

  return { rows: sorted, col: state?.col ?? null, dir: state?.dir ?? null, toggle, active: !!state, can: c => !!columns[c] }
}

// A <th> whose label sorts the column. Pass the same className as the table's other headers.
export function SortTh({ sort, col, className = '', align = 'left', children, title }) {
  // A column with no sort value (Notes, Actions) stays a plain header
  if (sort.can && !sort.can(col)) return <th className={className}>{children}</th>
  const on = sort.col === col
  const Icon = !on ? ChevronsUpDown : sort.dir === 'asc' ? ChevronUp : ChevronDown
  return (
    <th className={className} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      {/* Tailwind's base resets text-transform on buttons; keep the header's own look */}
      <button type="button" onClick={() => sort.toggle(col)} title={title || 'Sort by this column'}
        style={{ textTransform: 'inherit', letterSpacing: 'inherit', fontWeight: 'inherit' }}
        className={`inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded ${align === 'right' ? 'flex-row-reverse' : ''} ${on ? 'text-slate-800 dark:text-slate-100' : ''}`}>
        <span>{children}</span>
        <Icon className={`w-3.5 h-3.5 shrink-0 ${on ? '' : 'opacity-40'}`} aria-hidden="true" />
      </button>
    </th>
  )
}
