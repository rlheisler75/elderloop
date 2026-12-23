-- The Administrator (NHA, role ceo) changes anything in every department.
-- Robert 2026-12-23: the Administrator is the boss of every department director,
-- so Emergency Edit (24 hours, reason required) is retired.
--
-- What changes:
--   can_user()              ceo = every permission in every module (like Org Admins)
--   has_department_access() ceo = in every department at every level
--   has_emergency_edit()    true for the Administrator, so every gate written as
--                           "ceo and not has_emergency_edit()" opens:
--                           nha_write_guard('records' / 'records_ud'),
--                           cycle_menu_nha_approval_only, trip_request_guard,
--                           supply_po_guard (create and edit orders)
--   supply_can_bill / supply_can_order / can_write_manual_spend /
--   set_linen_in_circulation  include the Administrator
--   start_emergency_edit()  refuses (no longer needed); open overrides are ended
--
-- Unchanged on purpose: nha_write_guard('platform') (settings, users, modules)
-- still needs the Platform Admin switch, the same as before.

create or replace function public.can_user(p_profile uuid, p_module text, p_action text)
 returns boolean
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_role  text;
  v_allow boolean;
begin
  select role::text into v_role from profiles where id = p_profile and is_active;
  if v_role is null or v_role in ('family', 'resident', 'sales_rep', 'corporate') then return false; end if;
  if v_role in ('org_admin', 'super_admin', 'ceo') then return true; end if;
  select allow into v_allow from user_access_overrides
   where profile_id = p_profile and module_key = p_module and action = p_action;
  if found then return v_allow; end if;
  return exists (
    select 1 from user_job_roles u join job_role_permissions p on p.job_role_id = u.job_role_id
     where u.profile_id = p_profile and p.module_key = p_module and p.action = p_action);
end;
$function$;

create or replace function public.has_emergency_edit()
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  -- Kept for the guards that call it: the Administrator always may change records.
  select coalesce((select role::text = 'ceo' from profiles where id = auth.uid()), false)
$function$;

create or replace function public.has_department_access(dept text, min_level text default 'employee'::text)
 returns boolean
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_role text;
  t module_access_thresholds;
  v_any boolean := false;
begin
  select role::text into v_role from profiles where id = auth.uid();
  -- The Administrator is in every department at every level
  if v_role = 'ceo' then return true; end if;
  -- Special account types, and departments with no module of their own (HR, Payroll, ...):
  -- department & level as assigned
  if v_role is null or v_role in ('org_admin', 'super_admin', 'family', 'resident', 'sales_rep', 'corporate')
     or not exists (select 1 from module_access_thresholds where module_department(module_key) = dept) then
    return exists (
      select 1 from staff_department_roles
       where profile_id = auth.uid() and department = dept
         and case level when 'manager' then 2 when 'supervisor' then 1 else 0 end
             >= case min_level when 'manager' then 2 when 'supervisor' then 1 else 0 end);
  end if;
  for t in select * from module_access_thresholds where module_department(module_key) = dept loop
    v_any := v_any or case coalesce(min_level, 'employee')
      when 'manager'    then can(t.module_key, t.manager_action)
      when 'supervisor' then can(t.module_key, t.supervisor_action) or can(t.module_key, t.manager_action)
      else can(t.module_key, t.member_action) or can(t.module_key, t.supervisor_action) or can(t.module_key, t.manager_action)
    end;
  end loop;
  return v_any;
end;
$function$;

create or replace function public.supply_can_bill()
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select coalesce(get_my_role() in ('org_admin', 'super_admin', 'ceo') or can('central_supply', 'costs'), false)
$function$;

create or replace function public.supply_can_order()
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select coalesce(
    get_my_role() in ('org_admin', 'super_admin', 'ceo')
    or supply_is_manager() or (not my_org_tiered() and supply_is_staff()),
    false)
$function$;

create or replace function public.can_write_manual_spend(p_org uuid, p_department text)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select coalesce(p_org = get_my_org_id() and (
      get_my_role() in ('org_admin', 'super_admin', 'ceo')
      or can(budget_department_module(p_department), 'costs')), false)
$function$;

create or replace function public.set_linen_in_circulation(p_count integer)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_org uuid := get_my_org_id();
begin
  if v_org is null or not coalesce(get_my_role() in ('org_admin', 'ceo') or can('housekeeping', 'settings'), false) then
    raise exception 'Only the Housekeeping Manager, the Administrator or an Org Admin sets linen in circulation' using errcode = '42501';
  end if;
  if p_count is not null and p_count < 0 then raise exception 'Count cannot be negative' using errcode = '22023'; end if;
  insert into housekeeping_settings (organization_id, linen_in_circulation, updated_by, updated_at)
  values (v_org, p_count, auth.uid(), now())
  on conflict (organization_id) do update set linen_in_circulation = excluded.linen_in_circulation,
    updated_by = excluded.updated_by, updated_at = excluded.updated_at;
end;
$function$;

create or replace function public.start_emergency_edit(p_reason text)
 returns timestamp with time zone
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  raise exception 'Emergency Edit is no longer needed: the Administrator can change records in every department.'
    using errcode = '42501';
end;
$function$;

-- Close any Emergency Edit still open (kept as history)
update public.access_overrides set ended_at = now() where ended_at is null;
