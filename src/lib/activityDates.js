// Repeating activities are saved once, on their first date. Every screen that lists
// activities by day uses these, so a weekly activity shows every week and not only
// the first one (staff calendar, resident and family portals, both signage layouts).

export const toDateStr = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`

// Expand recurring activities into individual occurrences for a date range.
// Each occurrence carries its own day in _date; start_date stays the series' first day.
export function expandActivities(activities, startDate, endDate) {
  const result = []
  const start = new Date(startDate + 'T00:00:00')
  const end   = new Date(endDate   + 'T23:59:59')

  for (const act of activities) {
    const actStart = new Date(act.start_date + 'T00:00:00')
    const actEnd   = act.recur_end_date ? new Date(act.recur_end_date + 'T23:59:59') : end

    // Guard: treat null/undefined recur_type as 'none' — prevents infinite loop
    if (!act.recur_type || act.recur_type === 'none') {
      if (actStart >= start && actStart <= end) result.push({ ...act, _date: act.start_date })
      continue
    }

    let cursor = new Date(actStart)
    const step = { daily: 1, weekly: 7, biweekly: 14, monthly: null }[act.recur_type]
    if (step === undefined) continue // Unknown recur_type — skip safely

    while (cursor <= end && cursor <= actEnd) {
      if (cursor >= start) result.push({ ...act, _date: toDateStr(cursor) })
      if (act.recur_type === 'monthly') {
        cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, cursor.getDate())
      } else {
        cursor.setDate(cursor.getDate() + step)
      }
    }
  }

  return result.sort((a, b) => {
    if (a._date !== b._date) return a._date.localeCompare(b._date)
    return (a.start_time || '').localeCompare(b.start_time || '')
  })
}

// Read-only lists (portals, signage): the same occurrences with start_date set to that
// day. One activity can appear several times, so key rows by id + start_date. Never
// save one of these back to the activities table.
export const activityOccurrences = (activities, startDate, endDate) =>
  expandActivities(activities, startDate, endDate).map(a => ({ ...a, start_date: a._date }))

// Narrows an activities query to rows that can fall in the range: single dates inside
// it, plus every series that has already started.
export const activitiesInRange = (query, startDate, endDate) =>
  query.lte('start_date', endDate).or(`start_date.gte.${startDate},recur_type.neq.none`)
