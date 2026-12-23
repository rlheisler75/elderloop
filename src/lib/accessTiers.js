// Access tiers (approved 2026-09-30). The full design, with the reasoning behind
// every cell, is at https://claude.ai/artifact/L8E4t6v4EB6BksyrEfkjD2 and
// accessMatrix.json is generated from it.
//
// Tiers, narrowest to widest: employee → supervisor → manager (the per-department
// levels in staff_department_roles) → administrator (the Nursing Home
// Administrator — role key `ceo`, NOT a system admin) → corporate (planned).
// org_admin is the platform/system admin and sits outside the tiers.
//
// Every community follows these rules (the old 'legacy' model was retired 2026-11-23):
// canManagePlatform in AuthContext and nha_write_guard('platform') in the database
// (settings / users / modules), and can() / Job Roles for everything else. Since
// 2026-12-23 the Administrator changes records in every department
// (20261223_nha_full_edit.sql).
import ACCESS_MATRIX from './accessMatrix.json'
import { LEVEL_RANK } from './departments'

export { ACCESS_MATRIX }

// Keep in sync with module_department() in the database.
// null = cross-department module: tier comes from the highest level held anywhere.
export const MODULE_DEPARTMENTS = {
  work_orders:         'maintenance',
  meters:              'maintenance',
  dietary:             'dietary',
  housekeeping:        'housekeeping',
  central_supply:      'central_supply',
  social_services:     'social_services',
  nursing:             'nursing',
  activities:          'activities',
  chapel:              'activities',
  transportation:      'transportation',
  security:            'security',
  it:                  'it',
  property_management: 'property',
  marketing:           'marketing',
}

// Mirrors my_access_tier() in the database. Returns super_admin | org_admin |
// administrator | corporate | manager | supervisor | employee | none.
export function tierFor({ role, isSuperAdmin, departmentRoles = [] }, moduleKey) {
  if (isSuperAdmin || role === 'super_admin') return 'super_admin'
  if (!role || ['family', 'resident', 'sales_rep'].includes(role)) return 'none'
  if (role === 'org_admin') return 'org_admin'
  if (role === 'ceo') return 'administrator'
  if (role === 'corporate') return 'corporate'

  const dept = MODULE_DEPARTMENTS[moduleKey] ?? null
  const levels = departmentRoles
    .filter(d => dept === null || d.department === dept)
    .map(d => LEVEL_RANK[d.level] ?? 0)
  if (levels.length) return ['employee', 'supervisor', 'manager'][Math.max(...levels)]

  return 'employee'
}

// The matrix cell for a tier in a module: { read, write, delete, approves } scopes.
// org_admin / super_admin aren't tiers and have full access.
export function permissionsFor(tier, moduleKey) {
  return ACCESS_MATRIX.modules[moduleKey]?.permissions?.[tier] ?? null
}
