-- IL housekeeper availability, by the day (Robert 2026-12-06, for Sheila Duncan at Maranatha).
--
-- Each IL housekeeper has usual work days and how many hours of cleaning fit in a day
-- (il_hk_availability) plus days off (il_hk_time_off; profile_id null = everyone, e.g. a
-- holiday). il_day_availability() turns that into a status per day:
--   open  = someone is working and at least an hour is still free
--   full  = working, but booked visits (and day-requests waiting) fill the hours
--   off   = nobody is working (not a work day, or time off)
-- The resident and family portals pick a day from it, and il_request_day_guard refuses a
-- portal request for a day that isn't open. Staff booking is never refused: the screens warn.
-- Communities that haven't set anyone's availability keep working as before (weekdays open).

-- ── Tables ───────────────────────────────────────────────────────────
create table if not exists public.il_hk_availability (
  profile_id      uuid primary key references public.profiles(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  work_days       smallint[] not null default '{1,2,3,4,5}',   -- 0 = Sunday … 6 = Saturday
  hours_per_day   numeric(4,2) not null default 8 check (hours_per_day > 0 and hours_per_day <= 16),
  start_time      time,
  end_time        time,
  updated_by      uuid references public.profiles(id) on delete set null,
  updated_at      timestamptz not null default now(),
  check (work_days <@ '{0,1,2,3,4,5,6}'::smallint[])
);
create index if not exists il_hk_availability_org on public.il_hk_availability (organization_id);

create table if not exists public.il_hk_time_off (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id      uuid references public.profiles(id) on delete cascade,   -- null = every housekeeper
  start_date      date not null,
  end_date        date not null,
  reason          text not null default 'vacation'
                  check (reason in ('vacation', 'sick', 'holiday', 'training', 'other')),
  note            text,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  check (end_date >= start_date)
);
create index if not exists il_hk_time_off_org_dates on public.il_hk_time_off (organization_id, start_date, end_date);

-- A row's person must belong to the row's community.
create or replace function public.il_hk_same_org_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.profile_id is not null and not exists (
       select 1 from profiles p where p.id = new.profile_id and p.organization_id = new.organization_id) then
    raise exception 'That housekeeper is not in this community' using errcode = '42501';
  end if;
  return new;
end $$;

-- Requested day on a cleaning request (portal requests pick one; staff may too).
alter table public.il_cleaning_requests add column if not exists requested_date date;

-- ── RLS (same audience as il_cleaning_schedules) ──────────────────────
do $$
declare t text;
begin
  foreach t in array array['il_hk_availability', 'il_hk_time_off'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists hk_avail_select on public.%I', t);
    execute format($p$create policy hk_avail_select on public.%I for select to authenticated
      using (organization_id = get_my_org_id() and (
        (select il_hk_can_manage()) or (select my_access_tier('housekeeping')) = 'administrator'))$p$, t);
    execute format('drop policy if exists hk_avail_write on public.%I', t);
    execute format($p$create policy hk_avail_write on public.%I for all to authenticated
      using (organization_id = get_my_org_id() and (select il_hk_can_manage()))
      with check (organization_id = get_my_org_id() and (select il_hk_can_manage()))$p$, t);
    execute format('drop policy if exists mfa_gate on public.%I', t);
    execute format($p$create policy mfa_gate on public.%I as restrictive for all to authenticated
      using ((select mfa_ok())) with check ((select mfa_ok()))$p$, t);
    execute format('drop policy if exists staff_only_no_portal on public.%I', t);
    execute format($p$create policy staff_only_no_portal on public.%I as restrictive for all to authenticated
      using (not (select is_portal_user())) with check (not (select is_portal_user()))$p$, t);
    execute format('drop trigger if exists trg_nha_write_guard on public.%I', t);
    execute format($p$create trigger trg_nha_write_guard before insert or update or delete on public.%I
      for each row execute function nha_write_guard('records')$p$, t);
    execute format('drop trigger if exists trg_role_view_only on public.%I', t);
    execute format($p$create trigger trg_role_view_only before insert or update or delete on public.%I
      for each row execute function role_view_only_guard('housekeeping', 'requests')$p$, t);
    execute format('drop trigger if exists trg_il_hk_same_org on public.%I', t);
    execute format($p$create trigger trg_il_hk_same_org before insert or update on public.%I
      for each row execute function il_hk_same_org_guard()$p$, t);
  end loop;
end $$;

-- ── Day availability ─────────────────────────────────────────────────
-- p_resident: a portal user must pass their resident (portal_can_see_resident). When that
-- resident has a regular housekeeper with availability set, only that person counts.
-- p_housekeeper: staff screens can ask about one person (My Day, moving a visit).
-- detail (staff only) explains the day, e.g. "Sheila Duncan: off (vacation)".
create or replace function public.il_day_availability(p_from date, p_to date,
    p_resident uuid default null, p_housekeeper uuid default null)
returns table (day date, status text, open_hours numeric, detail text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_org    uuid;
  v_portal boolean := is_portal_user();
  v_hk     uuid := p_housekeeper;
  v_to     date := least(p_to, p_from + 120);
  v_any    boolean;
begin
  if v_portal then
    if p_resident is null or not portal_can_see_resident(p_resident) then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    select r.organization_id into v_org from residents r where r.id = p_resident;
    v_hk := null;   -- portal callers never choose a housekeeper
  else
    v_org := get_my_org_id();
    if v_org is null or not (il_hk_can_manage() or my_access_tier('housekeeping') = 'administrator') then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
  end if;

  -- The resident's regular housekeeper, if they have one with availability set.
  if v_hk is null and p_resident is not null then
    select s.assigned_to into v_hk
      from il_cleaning_schedules s
      join il_hk_availability a on a.profile_id = s.assigned_to
     where s.resident_id = p_resident and s.is_active and s.organization_id = v_org
     order by s.updated_at desc limit 1;
  end if;

  select exists (select 1 from il_hk_availability a join profiles p on p.id = a.profile_id
                  where a.organization_id = v_org and p.is_active) into v_any;

  if not v_any then
    -- Nobody's availability set yet: weekdays open, weekends off (as before).
    return query
      select g::date,
             case when extract(dow from g) in (0, 6) then 'off' else 'open' end,
             null::numeric,
             case when v_portal then null else 'No housekeeper availability set' end
        from generate_series(p_from, v_to, interval '1 day') g;
    return;
  end if;

  return query
  with days as (
    select g::date as d from generate_series(p_from, v_to, interval '1 day') g
  ), hk as (
    select a.profile_id, a.work_days, a.hours_per_day,
           trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')) as name
      from il_hk_availability a join profiles p on p.id = a.profile_id
     where a.organization_id = v_org and p.is_active
       and (v_hk is null or a.profile_id = v_hk)
  ), per as (
    select d.d, h.profile_id, h.name, h.hours_per_day,
           extract(dow from d.d)::smallint = any(h.work_days) as works,
           (select t.reason from il_hk_time_off t
             where t.organization_id = v_org and (t.profile_id = h.profile_id or t.profile_id is null)
               and d.d between t.start_date and t.end_date
             order by t.profile_id nulls last limit 1) as off_reason,
           coalesce((select sum(coalesce(v.actual_hours, v.duration_hours, 1))
              from il_cleaning_requests v
             where v.organization_id = v_org and v.assigned_to = h.profile_id
               and v.booked_date = d.d and v.status in ('booked', 'in_progress', 'completed')), 0) as booked
      from days d cross join hk h
  ), unassigned as (
    -- Visits with no housekeeper, and day-requests still waiting, use up the pool's hours.
    select d.d,
           coalesce((select sum(coalesce(v.duration_hours, 1)) from il_cleaning_requests v
              where v.organization_id = v_org and v.assigned_to is null
                and v.booked_date = d.d and v.status in ('booked', 'in_progress', 'completed')), 0)
         + coalesce((select sum(coalesce(v.duration_hours, 1)) from il_cleaning_requests v
              where v.organization_id = v_org and v.status = 'pending' and v.booked_date is null
                and v.requested_date = d.d
                and (v_hk is null or v.assigned_to is null or v.assigned_to = v_hk)), 0) as hrs
      from days d
  )
  select p.d,
         case
           when not bool_or(p.works and p.off_reason is null) then 'off'
           when greatest(sum(case when p.works and p.off_reason is null
                                  then greatest(p.hours_per_day - p.booked, 0) else 0 end)
                         - (case when v_hk is null then u.hrs else 0 end), 0) < 1 then 'full'
           else 'open'
         end,
         greatest(sum(case when p.works and p.off_reason is null
                           then greatest(p.hours_per_day - p.booked, 0) else 0 end)
                  - (case when v_hk is null then u.hrs else 0 end), 0),
         case when v_portal then null else
           string_agg(p.name || ': ' ||
             case when not p.works then 'not a work day'
                  when p.off_reason is not null then 'off (' || p.off_reason || ')'
                  else trim(to_char(p.booked, 'FM990.##')) || ' of ' || trim(to_char(p.hours_per_day, 'FM990.##')) || 'h booked'
             end, '; ' order by p.name)
         end
    from per p join unassigned u on u.d = p.d
   group by p.d, u.hrs
   order by p.d;
end $$;
revoke all on function public.il_day_availability(date, date, uuid, uuid) from public, anon;
grant execute on function public.il_day_availability(date, date, uuid, uuid) to authenticated;

-- ── Portal requests must pick an open day ──────────────────────────────
create or replace function public.il_request_day_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'America/Chicago')::date;
  st    text;
begin
  if not is_portal_user() then return new; end if;
  if tg_op = 'UPDATE' and new.requested_date is not distinct from old.requested_date then return new; end if;
  if new.requested_date is null then return new; end if;
  if new.requested_date <= today then
    raise exception 'Please pick a day from tomorrow on.' using errcode = '22023';
  end if;
  select a.status into st from il_day_availability(new.requested_date, new.requested_date, new.resident_id) a;
  if coalesce(st, 'off') <> 'open' then
    raise exception 'That day is not available. Please pick another day.' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists trg_il_request_day_guard on public.il_cleaning_requests;
create trigger trg_il_request_day_guard before insert or update of requested_date on public.il_cleaning_requests
  for each row execute function il_request_day_guard();

-- Portal visit list also returns the requested day, so "Waiting to be scheduled" can show it.
drop function if exists public.il_portal_visits(uuid);
create or replace function public.il_portal_visits(p_resident uuid)
returns table (id uuid, booked_date date, booked_time time, duration_hours numeric, status text,
               request_notes text, recurring boolean, late_cancel boolean, cancelled_by_name text,
               created_at timestamptz, requested_date date)
language sql stable security definer set search_path = public as $$
  select v.id, v.booked_date, v.booked_time, v.duration_hours, v.status::text,
         case when v.schedule_id is null then v.request_notes end,
         v.schedule_id is not null, v.late_cancel, v.cancelled_by_name, v.created_at, v.requested_date
    from il_cleaning_requests v
   where is_portal_user() and portal_can_see_resident(p_resident)
     and v.resident_id = p_resident
     and (v.status = 'pending' or v.booked_date is null
          or v.booked_date >= (now() at time zone 'America/Chicago')::date - 60)
   order by v.booked_date nulls first, v.booked_time
$$;
revoke all on function public.il_portal_visits(uuid) from public, anon;
grant execute on function public.il_portal_visits(uuid) to authenticated;
