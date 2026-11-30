-- Recurring IL housekeeping schedules (Robert 2026-11-30: "the housekeeper does most of the
-- scheduling; she needs to set up recurring schedules, and it needs to pull from the IL residents").
--
-- A schedule belongs to one Independent Living resident and (optionally) one housekeeper. It
-- creates ordinary il_cleaning_requests rows (status booked) about 8 weeks ahead, so completion,
-- hours, billing and receipts work exactly like a one-off visit. Each visit remembers the slot it
-- was made for (schedule_date), so moving or cancelling one visit never brings it back.
-- Editing, pausing or ending a schedule replaces its future visits that are still only booked.
-- A nightly pg_cron job keeps every active schedule filled 8 weeks out.
--
-- Repeats (weekdays only for daily):
--   daily          Monday to Friday
--   weekly         weekdays[1] every week
--   twice_weekly   weekdays[1..2] every week
--   biweekly       weekdays[1] every other week, counted from the start date's week
--   twice_monthly  weekdays[1] in month_weeks[1..2] (1-4, 5 = last), e.g. 1st and 3rd Tuesday
--   monthly        weekdays[1] in month_weeks[1]
--   yearly         weekdays[1] in month_weeks[1] of month year_month (1-12)

-- Who works IL housekeeping: the same people tier_il_update lets edit requests, minus the
-- Administrator (view only, nha_write_guard).
create or replace function public.il_hk_can_manage()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    (select my_access_tier('housekeeping')) in ('supervisor', 'manager', 'org_admin', 'super_admin')
    or (select has_department_access('housekeeping', 'employee')), false)
$$;
revoke all on function public.il_hk_can_manage() from public, anon;
grant execute on function public.il_hk_can_manage() to authenticated;

create table if not exists public.il_cleaning_schedules (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  resident_id     uuid not null references public.residents(id) on delete cascade,
  resident_name   text not null,
  unit            text,
  phone           text,
  assigned_to     uuid references public.profiles(id) on delete set null,
  frequency       text not null check (frequency in ('daily','weekly','twice_weekly','biweekly','twice_monthly','monthly','yearly')),
  weekdays        smallint[] not null default '{}',
  month_weeks     smallint[] not null default '{}',
  year_month      smallint check (year_month between 1 and 12),
  visit_time      time,
  duration_hours  numeric(4,2) check (duration_hours is null or duration_hours > 0),
  notes           text,
  start_date      date not null,
  end_date        date,
  is_active       boolean not null default true,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint il_sched_end_after_start check (end_date is null or end_date >= start_date),
  constraint il_sched_weekdays_ok check (weekdays <@ array[0,1,2,3,4,5,6]::smallint[]),
  constraint il_sched_month_weeks_ok check (month_weeks <@ array[1,2,3,4,5]::smallint[]),
  constraint il_sched_shape check (case frequency
    when 'daily'         then true
    when 'weekly'        then cardinality(weekdays) = 1
    when 'biweekly'      then cardinality(weekdays) = 1
    when 'twice_weekly'  then cardinality(weekdays) = 2
    when 'monthly'       then cardinality(weekdays) = 1 and cardinality(month_weeks) = 1
    when 'twice_monthly' then cardinality(weekdays) = 1 and cardinality(month_weeks) = 2
    when 'yearly'        then cardinality(weekdays) = 1 and cardinality(month_weeks) = 1 and year_month is not null
  end)
);
create index if not exists il_cleaning_schedules_org on public.il_cleaning_schedules (organization_id) where is_active;

alter table public.il_cleaning_requests
  add column if not exists schedule_id   uuid references public.il_cleaning_schedules(id) on delete set null,
  add column if not exists schedule_date date,
  add column if not exists assigned_to   uuid references public.profiles(id) on delete set null;
create unique index if not exists il_cleaning_requests_schedule_slot
  on public.il_cleaning_requests (schedule_id, schedule_date) where schedule_id is not null;
create index if not exists il_cleaning_requests_booked on public.il_cleaning_requests (organization_id, booked_date);

-- RLS: Housekeeping (and the Administrator, read only) see the schedules; housekeeping staff manage them.
alter table public.il_cleaning_schedules enable row level security;

drop policy if exists il_sched_select on public.il_cleaning_schedules;
create policy il_sched_select on public.il_cleaning_schedules for select to authenticated
  using (organization_id = get_my_org_id() and (
    (select il_hk_can_manage())
    or (select my_access_tier('housekeeping')) = 'administrator'));

drop policy if exists il_sched_write on public.il_cleaning_schedules;
create policy il_sched_write on public.il_cleaning_schedules for all to authenticated
  using (organization_id = get_my_org_id() and (select il_hk_can_manage()))
  with check (organization_id = get_my_org_id() and (select il_hk_can_manage()));

drop policy if exists mfa_gate on public.il_cleaning_schedules;
create policy mfa_gate on public.il_cleaning_schedules as restrictive for all to authenticated
  using ((select mfa_ok())) with check ((select mfa_ok()));

drop policy if exists staff_only_no_portal on public.il_cleaning_schedules;
create policy staff_only_no_portal on public.il_cleaning_schedules as restrictive for all to authenticated
  using (not (select is_portal_user())) with check (not (select is_portal_user()));

drop trigger if exists trg_nha_write_guard on public.il_cleaning_schedules;
create trigger trg_nha_write_guard before insert or update or delete on public.il_cleaning_schedules
  for each row execute function nha_write_guard('records');
drop trigger if exists trg_role_view_only on public.il_cleaning_schedules;
create trigger trg_role_view_only before insert or update or delete on public.il_cleaning_schedules
  for each row execute function role_view_only_guard('housekeeping', 'requests');

-- nth weekday of the month a date falls on (1-5) and whether it's the last one.
create or replace function public.il_sched_dates(s public.il_cleaning_schedules, p_from date, p_to date)
returns setof date language sql stable set search_path = public as $$
  select d
    from generate_series(greatest(p_from, s.start_date), least(p_to, coalesce(s.end_date, p_to)), interval '1 day') g
    cross join lateral (select g::date as d) x
   where extract(dow from d) between 1 and 5          -- weekdays only, every repeat
     and case s.frequency
       when 'daily' then true
       when 'weekly' then extract(dow from d)::smallint = any(s.weekdays)
       when 'twice_weekly' then extract(dow from d)::smallint = any(s.weekdays)
       when 'biweekly' then extract(dow from d)::smallint = any(s.weekdays)
         and (((d - (s.start_date - extract(dow from s.start_date)::int)) / 7) % 2) = 0
       else extract(dow from d)::smallint = s.weekdays[1]
         and (s.frequency <> 'yearly' or extract(month from d) = s.year_month)
         and (((extract(day from d)::int - 1) / 7 + 1)::smallint = any(s.month_weeks)
              or (5::smallint = any(s.month_weeks)
                  and extract(month from d + 7) <> extract(month from d)))
     end
$$;

-- Fill a schedule's visits 8 weeks out. p_reset first removes its future visits that are still
-- only booked (not started, completed, billed or cancelled), so edits take effect.
create or replace function public.il_schedule_fill(p_schedule uuid, p_reset boolean default false)
returns integer language plpgsql security definer set search_path = public as $$
declare
  s     il_cleaning_schedules;
  today date := (now() at time zone 'America/Chicago')::date;
  n     integer := 0;
begin
  select * into s from il_cleaning_schedules where id = p_schedule;
  if s.id is null then return 0; end if;
  if auth.uid() is not null and (s.organization_id <> get_my_org_id() or not il_hk_can_manage()) then
    raise exception 'Only Housekeeping staff can change cleaning schedules' using errcode = '42501';
  end if;

  if p_reset then
    delete from il_cleaning_requests
     where schedule_id = s.id and status = 'booked' and schedule_date >= today
       and not coalesce(billed, false) and actual_hours is null;
  end if;
  if not s.is_active then return 0; end if;

  insert into il_cleaning_requests (organization_id, resident_id, resident_name, unit, phone,
      status, booked_date, booked_time, duration_hours, request_notes, source, requested_by,
      requested_by_name, schedule_id, schedule_date, assigned_to)
  select s.organization_id, s.resident_id, s.resident_name, s.unit, s.phone,
         'booked', d, s.visit_time, s.duration_hours, s.notes, 'staff', s.created_by,
         'Recurring schedule', s.id, d, s.assigned_to
    from il_sched_dates(s, today, today + 56) d
  on conflict (schedule_id, schedule_date) where schedule_id is not null do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.il_schedule_fill(uuid, boolean) from public, anon;
grant execute on function public.il_schedule_fill(uuid, boolean) to authenticated;

create or replace function public.il_schedule_after_save()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform il_schedule_fill(new.id, tg_op = 'UPDATE');
  return null;
end $$;
drop trigger if exists trg_il_schedule_after_save on public.il_cleaning_schedules;
create trigger trg_il_schedule_after_save after insert or update on public.il_cleaning_schedules
  for each row execute function il_schedule_after_save();

-- Nightly top-up for every active schedule (service context, no caller).
create or replace function public.il_schedules_fill_all()
returns integer language plpgsql security definer set search_path = public as $$
declare r record; total integer := 0;
begin
  for r in select id from il_cleaning_schedules where is_active loop
    total := total + il_schedule_fill(r.id, false);
  end loop;
  return total;
end $$;
revoke all on function public.il_schedules_fill_all() from public, anon, authenticated;

-- Active IL residents for the picker, with an address from their home's location number + street.
create or replace function public.il_cleaning_residents()
returns table (id uuid, name text, address text, phone text)
language sql stable security definer set search_path = public as $$
  select r.id,
         trim(r.last_name || ', ' || r.first_name),
         nullif(trim(concat_ws(' ', l.name, r.unit)), ''),
         nullif(r.phone, '')
    from residents r
    left join locations l on l.id = r.location_id
   where r.organization_id = get_my_org_id()
     and r.is_active and r.care_level = 'independent'
     and (il_hk_can_manage() or my_access_tier('housekeeping') = 'administrator')
   order by r.last_name, r.first_name
$$;
revoke all on function public.il_cleaning_residents() from public, anon;
grant execute on function public.il_cleaning_residents() to authenticated;

-- People a schedule can be assigned to: active staff who can work Housekeeping.
create or replace function public.il_housekeepers()
returns table (id uuid, first_name text, last_name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.first_name, p.last_name
    from profiles p
   where p.organization_id = get_my_org_id()
     and p.is_active
     and p.role::text not in ('org_admin', 'ceo', 'super_admin', 'corporate', 'family', 'resident', 'sales_rep')
     and (exists (select 1 from staff_department_roles d where d.profile_id = p.id and d.department = 'housekeeping')
          or can_user(p.id, 'housekeeping', 'edit'))
     and (il_hk_can_manage() or my_access_tier('housekeeping') = 'administrator')
   order by p.first_name, p.last_name
$$;
revoke all on function public.il_housekeepers() from public, anon;
grant execute on function public.il_housekeepers() to authenticated;

select cron.schedule('il-cleaning-schedules', '15 10 * * *', $$select public.il_schedules_fill_all()$$);
