// When a recurring work order is closed, the database makes the next one right away
// with its future due date (trigger wo_recur_make_next). Those wait here: they stay
// off the lists and counts until their day, so closing this week's job doesn't look
// like it came straight back. The Maintenance Calendar still shows them ahead of time.
// Jobs someone has already started (any status but Open) are never hidden.

const todayStr = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const isUpcomingRecurring = (wo) =>
  !!wo?.recur_from_id && wo.status === 'open' && !!wo.due_date && wo.due_date > todayStr()

// The same rule for a work_orders query that only counts or lists open jobs
export const withoutUpcomingRecurring = (query) =>
  query.or(`recur_from_id.is.null,status.neq.open,due_date.is.null,due_date.lte.${todayStr()}`)
