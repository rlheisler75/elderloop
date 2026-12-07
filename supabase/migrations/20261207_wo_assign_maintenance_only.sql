-- Work order "Assign To" and "Hand Off" lists: Maintenance department only (Robert, 2026-12-07).
-- Org Admins hold every permission, so the old Work Orders edit check listed all of them
-- (Jeff, Randy, Liz, Danielle...). Now someone must be in the Maintenance department (any
-- level) as well as able to edit work orders. An Org Admin who is also in Maintenance still shows.
create or replace function public.wo_assign_targets()
returns table(id uuid, first_name text, last_name text)
language sql stable security definer set search_path to 'public' as $function$
  select p.id, p.first_name, p.last_name
    from profiles p
   where p.organization_id = get_my_org_id()
     and p.is_active
     and p.role::text not in ('ceo', 'super_admin', 'corporate', 'family', 'resident', 'sales_rep')
     and exists (select 1 from staff_department_roles s where s.profile_id = p.id and s.department = 'maintenance')
     and can_user(p.id, 'work_orders', 'edit')
   order by p.first_name, p.last_name
$function$;

create or replace function public.wo_handoff_targets()
returns table(id uuid, first_name text, last_name text, is_supervisor boolean)
language sql stable security definer set search_path to 'public' as $function$
  select p.id, p.first_name, p.last_name, can_user(p.id, 'work_orders', 'approve')
    from profiles p
   where p.organization_id = get_my_org_id()
     and p.is_active
     and p.id <> auth.uid()
     and p.role::text not in ('ceo', 'super_admin', 'corporate', 'family', 'resident', 'sales_rep')
     and exists (select 1 from staff_department_roles s where s.profile_id = p.id and s.department = 'maintenance')
     and can_user(p.id, 'work_orders', 'edit')
   order by p.first_name, p.last_name
$function$;
