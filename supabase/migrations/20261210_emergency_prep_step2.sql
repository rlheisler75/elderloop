-- Emergency Preparedness, step 2 (Robert 2026-12-09): state packs, fire drills,
-- life-safety test log from Maintenance PMs, and evacuation / shelter-in-place tracking.
--
-- 1. Fire drills are a kind of ep_exercises row, with the fields Missouri requires on the
--    drill record (19 CSR 30-85.022(33)(F) / 30-86.022(5)(E)): time, people taking part,
--    minutes to complete, narrative; plus whether residents were evacuated.
-- 2. ep_settings: the community's shift names (drills are due once per shift per quarter).
-- 3. ep_requirements.pm_schedule_ids: any requirement can be proven by Maintenance PMs
--    (generator, alarm, sprinkler, emergency lights). ep_pm_log() returns each PM with its
--    completed work orders (matched by the '[PM] ' || title that generate_pm_work_order
--    gives them), so people without Maintenance access see the test history.
-- 4. ep_events + ep_event_people: an actual evacuation or shelter in place. Starting one
--    (ep_start_event) loads the active residents and the staff on duty; anyone with
--    Emergency Prep view updates where each person is (42 CFR 483.73(b)(2)).
--    Locations and transport only: no health information is kept here.

-- ── Fire drills ───────────────────────────────────────────────────────────────
alter table public.ep_exercises drop constraint if exists ep_exercises_kind_check;
alter table public.ep_exercises add constraint ep_exercises_kind_check
  check (kind in ('full_scale', 'functional', 'mock_drill', 'tabletop', 'actual_event', 'fire_drill'));
alter table public.ep_exercises
  add column if not exists held_at time,
  add column if not exists duration_minutes integer check (duration_minutes is null or duration_minutes between 0 and 1440),
  add column if not exists participant_names text check (participant_names is null or length(participant_names) <= 4000),
  add column if not exists resident_evacuation boolean not null default false;

-- State plan sections (e.g. Missouri's ten written-plan items) are their own part.
alter table public.ep_plan_sections drop constraint if exists ep_plan_sections_part_check;
alter table public.ep_plan_sections add constraint ep_plan_sections_part_check
  check (part in ('plan', 'policies', 'communication', 'hazard', 'state', 'custom'));

-- ── Settings ──────────────────────────────────────────────────────────────────
create table if not exists public.ep_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  shifts          text[] not null default array['Day', 'Evening', 'Night'],
  updated_at      timestamptz not null default now()
);
alter table public.ep_settings enable row level security;
create policy mfa_gate on public.ep_settings as restrictive for all to authenticated
  using ((select mfa_ok())) with check ((select mfa_ok()));
create policy staff_only_no_portal on public.ep_settings as restrictive for all to authenticated
  using (not (select is_portal_user())) with check (not (select is_portal_user()));
revoke all on public.ep_settings from anon;
create policy ep_settings_select on public.ep_settings for select to authenticated
  using (organization_id = get_my_org_id() and (select can('emergency_prep', 'view')));
create policy ep_settings_insert on public.ep_settings for insert to authenticated
  with check (organization_id = get_my_org_id() and (select can('emergency_prep', 'settings')));
create policy ep_settings_update on public.ep_settings for update to authenticated
  using (organization_id = get_my_org_id() and (select can('emergency_prep', 'settings')))
  with check (organization_id = get_my_org_id() and (select can('emergency_prep', 'settings')));

-- ── PM links ──────────────────────────────────────────────────────────────────
alter table public.ep_requirements add column if not exists pm_schedule_ids uuid[] not null default '{}';

create or replace function public.ep_pm_log()
returns table (id uuid, title text, frequency_type text, frequency_days integer, is_active boolean, completions date[])
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not coalesce(can('emergency_prep', 'view'), false) then return; end if;
  return query
  select s.id, s.title, s.frequency_type::text, s.frequency_days, s.is_active,
         coalesce((select array_agg(d order by d desc) from (
           select w.completed_at::date d from work_orders w
            where w.organization_id = s.organization_id and w.title = '[PM] ' || s.title
              and w.status::text = 'closed' and w.completed_at is not null
            order by w.completed_at desc limit 15) x), '{}')
    from pm_schedules s
   where s.organization_id = get_my_org_id()
   order by s.title;
end $$;
revoke all on function public.ep_pm_log() from public, anon;
grant execute on function public.ep_pm_log() to authenticated;

-- ── Evacuation / shelter-in-place tracking ────────────────────────────────────
create table if not exists public.ep_events (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  kind             text not null default 'evacuation' check (kind in ('evacuation', 'shelter_in_place', 'relocation', 'drill')),
  title            text not null check (length(trim(title)) > 0 and length(title) <= 200),
  hazard_id        uuid references public.ep_hazards(id) on delete set null,
  status           text not null default 'active' check (status in ('active', 'closed')),
  started_at       timestamptz not null default now(),
  ended_at         timestamptz,
  notes            text check (notes is null or length(notes) <= 4000),
  exercise_id      uuid references public.ep_exercises(id) on delete set null,
  created_by       uuid references public.profiles(id) on delete set null default auth.uid(),
  created_by_name  text,
  created_at       timestamptz not null default now()
);
create index if not exists ep_events_org on public.ep_events (organization_id, started_at desc);

create table if not exists public.ep_event_people (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations(id) on delete cascade,
  event_id           uuid not null references public.ep_events(id) on delete cascade,
  person_kind        text not null check (person_kind in ('resident', 'staff', 'visitor')),
  resident_id        uuid references public.residents(id) on delete set null,
  profile_id         uuid references public.profiles(id) on delete set null,
  name               text not null check (length(trim(name)) > 0 and length(name) <= 160),
  home_location      text check (home_location is null or length(home_location) <= 200),
  group_label        text check (group_label is null or length(group_label) <= 120),
  status             text not null default 'unaccounted' check (status in (
                       'unaccounted', 'safe_in_place', 'relocated', 'evacuated', 'hospital', 'with_family', 'missing', 'returned', 'accounted', 'off_site')),
  location           text check (location is null or length(location) <= 200),
  receiving_facility text check (receiving_facility is null or length(receiving_facility) <= 200),
  transport          text check (transport is null or length(transport) <= 200),
  meds_sent          boolean not null default false,
  records_sent       boolean not null default false,
  family_notified    boolean not null default false,
  notes              text check (notes is null or length(notes) <= 1000),
  updated_by_name    text,
  updated_at         timestamptz not null default now(),
  unique (event_id, resident_id),
  unique (event_id, profile_id)
);
create index if not exists ep_event_people_event on public.ep_event_people (event_id, person_kind, name);

do $$
declare t text;
begin
  foreach t in array array['ep_events', 'ep_event_people'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy mfa_gate on public.%I as restrictive for all to authenticated
      using ((select mfa_ok())) with check ((select mfa_ok()))$p$, t);
    execute format($p$create policy staff_only_no_portal on public.%I as restrictive for all to authenticated
      using (not (select is_portal_user())) with check (not (select is_portal_user()))$p$, t);
    execute format('revoke all on public.%I from anon', t);
    execute format($p$create policy %I on public.%I for select to authenticated
      using (organization_id = get_my_org_id() and (select can('emergency_prep', 'view')))$p$, t || '_select', t);
    execute format($p$create policy %I on public.%I for delete to authenticated
      using (organization_id = get_my_org_id() and (select can('emergency_prep', 'delete')))$p$, t || '_delete', t);
  end loop;
end $$;

-- Starting and closing an event: create. Accounting for people: every staff member who
-- can see Emergency Prep, because during an emergency everyone helps account for people.
create policy ep_events_insert on public.ep_events for insert to authenticated
  with check (organization_id = get_my_org_id() and (select can('emergency_prep', 'create')));
create policy ep_events_update on public.ep_events for update to authenticated
  using (organization_id = get_my_org_id() and (select can('emergency_prep', 'create')))
  with check (organization_id = get_my_org_id() and (select can('emergency_prep', 'create')));
create policy ep_event_people_insert on public.ep_event_people for insert to authenticated
  with check (organization_id = get_my_org_id() and (select can('emergency_prep', 'view'))
    and exists (select 1 from ep_events e where e.id = event_id and e.organization_id = get_my_org_id() and e.status = 'active'));
create policy ep_event_people_update on public.ep_event_people for update to authenticated
  using (organization_id = get_my_org_id() and (select can('emergency_prep', 'view')))
  with check (organization_id = get_my_org_id() and (select can('emergency_prep', 'view'))
    and exists (select 1 from ep_events e where e.id = event_id and e.organization_id = get_my_org_id() and e.status = 'active'));

create or replace function public.ep_event_stamp()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare nm text;
begin
  select nullif(trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), '') into nm from profiles where id = auth.uid();
  if tg_table_name = 'ep_events' then
    if tg_op = 'INSERT' then new.created_by := auth.uid(); new.created_by_name := nm;
    else new.created_by := old.created_by; new.created_by_name := old.created_by_name; new.organization_id := old.organization_id; end if;
    if new.status = 'closed' and new.ended_at is null then new.ended_at := now(); end if;
  else
    if tg_op = 'UPDATE' then
      new.event_id := old.event_id; new.organization_id := old.organization_id;
      new.resident_id := old.resident_id; new.profile_id := old.profile_id; new.person_kind := old.person_kind;
    end if;
    new.updated_by_name := nm; new.updated_at := now();
  end if;
  return new;
end $$;
create trigger trg_ep_event_stamp before insert or update on public.ep_events for each row execute function ep_event_stamp();
create trigger trg_ep_event_stamp before insert or update on public.ep_event_people for each row execute function ep_event_stamp();

-- Who is on duty now: clocked in (last punch in the past 16 hours is 'in') or on today's
-- schedule (not called off). Used to load staff into an event.
create or replace function public.ep_on_duty_staff()
returns table (profile_id uuid, name text, department text, source text)
language sql stable security definer set search_path to 'public' as $$
  with me as (select get_my_org_id() org where coalesce(can('emergency_prep', 'view'), false)),
  punched as (
    select distinct on (t.user_id) t.user_id, t.punch_type
      from time_punches t, me where t.organization_id = me.org and t.punched_at > now() - interval '16 hours'
     order by t.user_id, t.punched_at desc),
  scheduled as (
    select distinct s.staff_id, s.department from scheduled_shifts s, me
     where s.organization_id = me.org and s.shift_date = (now() at time zone 'America/Chicago')::date
       and coalesce(s.status, '') not in ('called_off', 'cancelled'))
  select p.id, trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')),
         coalesce((select s.department from scheduled s where s.staff_id = p.id limit 1), p.department),
         case when exists (select 1 from punched x where x.user_id = p.id and x.punch_type = 'in') then 'clocked in' else 'scheduled' end
    from profiles p, me
   where p.organization_id = me.org and p.is_active
     and (exists (select 1 from punched x where x.user_id = p.id and x.punch_type = 'in')
          or exists (select 1 from scheduled s where s.staff_id = p.id))
   order by 2;
$$;
revoke all on function public.ep_on_duty_staff() from public, anon;
grant execute on function public.ep_on_duty_staff() to authenticated;

-- Start an event: creates it and loads active residents (optionally only some care levels)
-- and, if asked, the staff on duty.
create or replace function public.ep_start_event(p_kind text, p_title text, p_hazard uuid, p_care_levels text[], p_staff boolean)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v_org uuid := get_my_org_id(); v_id uuid;
begin
  if v_org is null or not coalesce(can('emergency_prep', 'create'), false) then
    raise exception 'Not allowed to start an event' using errcode = '42501';
  end if;
  insert into ep_events (organization_id, kind, title, hazard_id) values (v_org, p_kind, p_title, p_hazard) returning id into v_id;
  insert into ep_event_people (organization_id, event_id, person_kind, resident_id, name, home_location, group_label)
  select v_org, v_id, 'resident', r.id, r.last_name || ', ' || r.first_name,
         nullif(concat_ws(' ', nullif(r.building, ''), nullif(r.unit, ''), nullif(r.room, '')), ''),
         replace(initcap(replace(coalesce(r.care_level::text, ''), '_', ' ')), 'Snf', 'SNF')
    from residents r
   where r.organization_id = v_org and r.is_active
     and (p_care_levels is null or cardinality(p_care_levels) = 0 or r.care_level::text = any(p_care_levels));
  if p_staff then
    insert into ep_event_people (organization_id, event_id, person_kind, profile_id, name, group_label)
    select v_org, v_id, 'staff', s.profile_id, s.name, initcap(replace(coalesce(s.department, ''), '_', ' '))
      from ep_on_duty_staff() s
    on conflict do nothing;
  end if;
  return v_id;
end $$;
revoke all on function public.ep_start_event(text, text, uuid, text[], boolean) from public, anon;
grant execute on function public.ep_start_event(text, text, uuid, text[], boolean) to authenticated;
