import { supabase } from './supabase'

// Global starter categories have organization_id = null and are visible/usable by
// every org but can never be edited or deactivated by them (see wo_categories RLS).
export async function fetchWOCategories(orgId, { activeOnly = true } = {}) {
  let query = supabase
    .from('wo_categories')
    .select('*')
    .or(`organization_id.is.null,organization_id.eq.${orgId}`)
  if (activeOnly) query = query.eq('is_active', true)
  const { data } = await query
  return sortCategories(data || [])
}

// A to Z by name, with "Other" (and "Other ...") last in each list
export function sortCategories(cats) {
  const isOther = c => /^other/i.test((c.label || '').trim())
  return [...cats].sort((a, b) =>
    (isOther(a) - isOther(b)) || (a.label || '').localeCompare(b.label || '', undefined, { sensitivity: 'base', numeric: true }))
}

export const topLevelCategories = (cats) => cats.filter(c => !c.parent_id)
export const subcategoriesOf = (cats, parentId) => cats.filter(c => c.parent_id === parentId)
export const categoryLabel = (cats, key) => cats.find(c => c.key === key)?.label ?? key
