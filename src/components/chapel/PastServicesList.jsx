// "Watch Past Services" for the Resident Portal: past services with a recording, newest
// first, 8 at a time, with search. Pages are read from the database a page at a time so a
// chapel with years of recordings (Maranatha: ~780) stays quick on a resident's tablet.
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { Play, ChevronLeft, ChevronRight, Search } from 'lucide-react'

const PAGE = 8

export default function PastServicesList({ orgId }) {
  const [rows, setRows]     = useState([])
  const [count, setCount]   = useState(0)
  const [page, setPage]     = useState(0)
  const [query, setQuery]   = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)

  // Search after a short pause in typing
  useEffect(() => { const t = setTimeout(() => { setSearch(query.trim()); setPage(0) }, 350); return () => clearTimeout(t) }, [query])

  useEffect(() => {
    if (!orgId) return
    let cancelled = false
    const now = new Date()
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    setLoading(true)
    let q = supabase.from('chapel_services')
      .select('id, title, service_date, recording_youtube_id', { count: 'exact' })
      .eq('organization_id', orgId).eq('is_active', true)
      .lt('service_date', today).not('recording_youtube_id', 'is', null)
    if (search) q = q.ilike('title', `%${search.replace(/[%_,()]/g, ' ')}%`)
    q.order('service_date', { ascending: false }).order('start_time', { ascending: false })
      .range(page * PAGE, page * PAGE + PAGE - 1)
      .then(({ data, count: c }) => { if (cancelled) return; setRows(data || []); setCount(c || 0); setLoading(false) })
    return () => { cancelled = true }
  }, [orgId, page, search])

  const pages = Math.max(1, Math.ceil(count / PAGE))
  if (!loading && count === 0 && !search) return null

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm">
      <div className="px-5 py-3 border-b border-slate-50 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center gap-2">
        <h4 className="font-semibold text-slate-700 dark:text-slate-300 text-sm sm:mr-auto">Watch Past Services</h4>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search services"
            className="pl-8 pr-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg text-sm w-full sm:w-56 dark:bg-slate-800 dark:text-slate-100" />
        </div>
      </div>
      <div className="divide-y divide-slate-50 dark:divide-slate-800">
        {rows.length === 0 && !loading && <div className="px-5 py-6 text-sm text-slate-400 text-center">No services match.</div>}
        {rows.map(s => (
          <a key={s.id}
            href={`https://youtube.com/watch?v=${s.recording_youtube_id}`}
            target="_blank" rel="noopener noreferrer"
            className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors group">
            <div className="min-w-0">
              <div className="text-sm text-slate-700 dark:text-slate-300 group-hover:text-brand-600 dark:group-hover:text-brand-400 font-medium transition-colors">{s.title}</div>
              <div className="text-xs text-slate-400">
                {new Date(s.service_date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
              </div>
            </div>
            <Play size={14} className="text-slate-300 dark:text-slate-600 group-hover:text-brand-500 transition-colors flex-shrink-0" />
          </a>
        ))}
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-50 dark:border-slate-800 text-sm text-slate-500">
          <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}
            className="flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"><ChevronLeft size={16} /> Newer</button>
          <span>Page {page + 1} of {pages}</span>
          <button onClick={() => setPage(p => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1}
            className="flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40">Older <ChevronRight size={16} /></button>
        </div>
      )}
    </div>
  )
}
