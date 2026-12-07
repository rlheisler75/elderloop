-- Maintenance calendar (Robert 2026-12-06, modeled on WorxHub's calendar for Maranatha).
--
-- 1. work_orders.scheduled_time: an optional time of day on the due date, so a job can sit
--    at 9:00-10:00 in the Week and Worker views (length = estimated_hours, else 1 hour).
--    Jobs with no time show in the day's "Anytime" row. Like the due date, an Employee
--    can't change it (wo_employee_field_guard); Supervisor+ drags jobs on the calendar.
-- 2. maint_events: team events that aren't work orders (the weekly staff meeting,
--    vehicle wash days): several workers, optional time, repeat weekly / every 2 weeks /
--    monthly (same day of month) until an optional end date. The calendar expands the
--    repeats on screen. Read by the Maintenance department, written by Supervisor+.

alter table public.work_orders add column if not exists scheduled_time time;

create or replace function public.wo_employee_field_guard()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if coalesce(auth.role(), '') <> 'authenticated' or not my_org_tiered()
     or my_access_tier('work_orders') <> 'employee' then
    return new;
  end if;
  if (new.priority, new.due_date, new.scheduled_time, new.category, new.subcategory, new.vendor_name, new.sla_completion_due)
     is distinct from
     (old.priority, old.due_date, old.scheduled_time, old.category, old.subcategory, old.vendor_name, old.sla_completion_due) then
    raise exception 'Priority, due date and time, category, and vendor are set by a Maintenance Supervisor or Manager.'
      using errcode = '42501', hint = 'tier_employee_fields';
  end if;
  if new.additional_assignees is distinct from old.additional_assignees then
    raise exception 'Additional techs are added by a Maintenance Supervisor or Manager.'
      using errcode = '42501', hint = 'tier_employee_fields';
  end if;
  return new;
end;
$function$;

create table if not exists public.maint_events (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title           text not null check (length(trim(title)) > 0),
  notes           text,
  location_text   text,
  event_date      date not null,
  start_time      time,
  end_time        time,
  attendees       uuid[] not null default '{}',
  repeat          text not null default 'none' check (repeat in ('none', 'weekly', 'biweekly', 'monthly')),
  repeat_until    date,
  skip_dates      date[] not null default '{}',
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (end_time is null or start_time is null or end_time > start_time),
  check (repeat_until is null or repeat_until >= event_date)
);
create index if not exists maint_events_org on public.maint_events (organization_id, event_date);

alter table public.maint_events enable row level security;
drop policy if exists maint_events_select on public.maint_events;
create policy maint_events_select on public.maint_events for select to authenticated
  using (organization_id = get_my_org_id() and (
    (select has_department_access('maintenance', 'employee'))
    or (select my_access_tier('work_orders')) = 'administrator'));
drop policy if exists maint_events_write on public.maint_events;
create policy maint_events_write on public.maint_events for all to authenticated
  using (organization_id = get_my_org_id() and (select has_department_access('maintenance', 'supervisor')))
  with check (organization_id = get_my_org_id() and (select has_department_access('maintenance', 'supervisor')));
drop policy if exists mfa_gate on public.maint_events;
create policy mfa_gate on public.maint_events as restrictive for all to authenticated
  using ((select mfa_ok())) with check ((select mfa_ok()));
drop policy if exists staff_only_no_portal on public.maint_events;
create policy staff_only_no_portal on public.maint_events as restrictive for all to authenticated
  using (not (select is_portal_user())) with check (not (select is_portal_user()));
drop trigger if exists trg_nha_write_guard on public.maint_events;
create trigger trg_nha_write_guard before insert or update or delete on public.maint_events
  for each row execute function nha_write_guard('records');
drop trigger if exists trg_role_view_only on public.maint_events;
create trigger trg_role_view_only before insert or update or delete on public.maint_events
  for each row execute function role_view_only_guard('work_orders');

-- Attendees must be in the event's community.
create or replace function public.maint_events_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from unnest(new.attendees) a(id)
              where not exists (select 1 from profiles p where p.id = a.id and p.organization_id = new.organization_id)) then
    raise exception 'Everyone on the event must be in this community' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_maint_events_guard on public.maint_events;
create trigger trg_maint_events_guard before insert or update on public.maint_events
  for each row execute function maint_events_guard();
