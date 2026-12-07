-- Hiring + community website feed (Robert 2026-12-07, for the mvlife.org rebuild).
--
-- 1. Hiring module: job postings, applications sent from the community's website
--    (with an optional resume file), interview notes, and a Hired / Not hired decision
--    with the reason. Never collects Social Security numbers or dates of birth.
--    view = see applications, create = post jobs, edit = work applications and notes,
--    approve = mark Hired / Not hired, delete = delete, settings = website settings.
-- 2. website_settings: a public site key per community. The website calls
--    website_feed(key) for chapel services, events marked "Show on website" and open
--    jobs, and website_waitlist_signup(...) to put someone on the waiting list
--    (a Marketing lead with status 'waitlisted'). Applications go through the
--    job-apply edge function (it stores the resume with the service role).
-- 3. activities.show_on_website: events are private unless Activities ticks the box.

-- ── Module + default permissions ──────────────────────────────────────────────
insert into public.modules (key, label, description, is_active)
values ('hiring', 'Hiring', 'Job postings and applications from your website', true)
on conflict do nothing;

do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.job_role_default_permissions()'::regprocedure);
  n := replace(d,
    $q$('department', 'payroll', 'employee', 'timeclock', array['view', 'edit'])$q$,
    $q$('department', 'payroll', 'employee', 'timeclock', array['view', 'edit']),
  ('department', 'hr', 'employee',   'hiring', array['view', 'create', 'edit']),
  ('department', 'hr', 'supervisor', 'hiring', array['view', 'create', 'edit', 'approve']),
  ('department', 'hr', 'manager',    'hiring', array['view', 'create', 'edit', 'approve', 'delete', 'settings'])$q$);
  if n = d then raise exception 'job_role_default_permissions() did not match'; end if;
  execute n;
end $$;

insert into public.job_role_permissions (job_role_id, module_key, action)
select r.id, 'hiring', a
  from public.job_roles r
  cross join lateral unnest(case
    when r.source = 'administrator' then array['view', 'approve', 'costs']
    when r.source = 'department' and r.department = 'hr' and r.level = 'employee' then array['view', 'create', 'edit']
    when r.source = 'department' and r.department = 'hr' and r.level = 'supervisor' then array['view', 'create', 'edit', 'approve']
    when r.source = 'department' and r.department = 'hr' and r.level = 'manager' then array['view', 'create', 'edit', 'approve', 'delete', 'settings']
    else array[]::text[] end) a
on conflict do nothing;

-- Turned on for the demo community only; a community gets it when it buys the website.
insert into public.organization_modules (organization_id, module_key, is_enabled, enabled_at)
values ('a5555c06-f99d-4ec0-ad2f-e3c818466bb2', 'hiring', true, now())
on conflict do nothing;

-- ── Website settings ──────────────────────────────────────────────────────────
create table if not exists public.website_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  site_key        text not null unique default replace(gen_random_uuid()::text, '-', ''),
  show_chapel     boolean not null default true,
  show_events     boolean not null default true,
  show_jobs       boolean not null default true,
  show_waitlist   boolean not null default true,
  hiring_email    text,
  updated_at      timestamptz not null default now()
);
alter table public.website_settings enable row level security;
create policy website_settings_select on public.website_settings for select to authenticated
  using (organization_id = get_my_org_id() and (select can('hiring', 'view')));
create policy website_settings_write on public.website_settings for all to authenticated
  using (organization_id = get_my_org_id() and (select can('hiring', 'settings')))
  with check (organization_id = get_my_org_id() and (select can('hiring', 'settings')));
create policy mfa_gate on public.website_settings as restrictive for all to authenticated
  using ((select mfa_ok())) with check ((select mfa_ok()));
create policy staff_only_no_portal on public.website_settings as restrictive for all to authenticated
  using (not (select is_portal_user())) with check (not (select is_portal_user()));
create trigger trg_nha_write_guard before insert or update or delete on public.website_settings
  for each row execute function nha_write_guard('records');
revoke all on public.website_settings from anon;

alter table public.activities add column if not exists show_on_website boolean not null default false;

-- ── Job postings ──────────────────────────────────────────────────────────────
create table if not exists public.job_postings (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title           text not null check (length(trim(title)) between 1 and 120),
  department      text,
  employment_type text not null default 'full_time' check (employment_type in ('full_time', 'part_time', 'prn', 'temporary')),
  shift           text,
  pay             text,
  description     text,
  requirements    text,
  is_open         boolean not null default true,
  closes_on       date,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists job_postings_org on public.job_postings (organization_id, is_open);

-- ── Applications ──────────────────────────────────────────────────────────────
create table if not exists public.job_applications (
  id              uuid primary key default gen_random_uuid(),
  app_no          bigint generated always as identity,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  posting_id      uuid references public.job_postings(id) on delete set null,
  position_title  text not null,
  first_name      text not null,
  last_name       text not null,
  email           text not null,
  phone           text not null,
  address         text,
  city            text,
  state           text,
  zip             text,
  available_start date,
  availability    text,           -- days / shifts they can work
  desired_pay     text,
  licenses        text,           -- licenses and certifications
  experience      text,           -- work history in their words
  education       text,
  references_text text,
  why_here        text,
  over_18         boolean not null default false,
  authorized_to_work boolean not null default false,
  resume_path     text,
  resume_name     text,
  status          text not null default 'new' check (status in ('new', 'reviewing', 'interview', 'offered', 'hired', 'not_hired', 'withdrawn')),
  decision_reason text,
  decided_at      timestamptz,
  decided_by      uuid references public.profiles(id) on delete set null,
  source          text not null default 'website',
  submitted_at    timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (status not in ('hired', 'not_hired') or length(trim(coalesce(decision_reason, ''))) > 0)
);
create index if not exists job_applications_org on public.job_applications (organization_id, status, submitted_at desc);

create table if not exists public.job_application_notes (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  application_id  uuid not null references public.job_applications(id) on delete cascade,
  kind            text not null default 'note' check (kind in ('note', 'interview', 'reference', 'status')),
  interview_at    timestamptz,
  rating          integer check (rating between 1 and 5),
  body            text not null check (length(trim(body)) > 0),
  author_id       uuid references public.profiles(id) on delete set null,
  author_name     text,
  created_at      timestamptz not null default now()
);
create index if not exists job_application_notes_app on public.job_application_notes (application_id, created_at);

-- ── RLS for the three hiring tables ───────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['job_postings', 'job_applications', 'job_application_notes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy %I on public.%I for select to authenticated
      using (organization_id = get_my_org_id() and (select can('hiring', 'view')))$p$, t || '_select', t);
    execute format($p$create policy mfa_gate on public.%I as restrictive for all to authenticated
      using ((select mfa_ok())) with check ((select mfa_ok()))$p$, t);
    execute format($p$create policy staff_only_no_portal on public.%I as restrictive for all to authenticated
      using (not (select is_portal_user())) with check (not (select is_portal_user()))$p$, t);
    execute format('create trigger trg_nha_write_guard before insert or update or delete on public.%I for each row execute function nha_write_guard(''records'')', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

create policy job_postings_insert on public.job_postings for insert to authenticated
  with check (organization_id = get_my_org_id() and (select can('hiring', 'create')));
create policy job_postings_update on public.job_postings for update to authenticated
  using (organization_id = get_my_org_id() and (select can('hiring', 'create')))
  with check (organization_id = get_my_org_id() and (select can('hiring', 'create')));
create policy job_postings_delete on public.job_postings for delete to authenticated
  using (organization_id = get_my_org_id() and (select can('hiring', 'delete')));

-- Applications arrive only through job-apply (service role); staff update and delete.
create policy job_applications_update on public.job_applications for update to authenticated
  using (organization_id = get_my_org_id() and (select can('hiring', 'edit')))
  with check (organization_id = get_my_org_id() and (select can('hiring', 'edit')));
create policy job_applications_delete on public.job_applications for delete to authenticated
  using (organization_id = get_my_org_id() and (select can('hiring', 'delete')));

create policy job_application_notes_insert on public.job_application_notes for insert to authenticated
  with check (organization_id = get_my_org_id() and (select can('hiring', 'edit')) and author_id = auth.uid());
create policy job_application_notes_delete on public.job_application_notes for delete to authenticated
  using (organization_id = get_my_org_id() and (author_id = auth.uid() or (select can('hiring', 'delete'))));

-- Guards: the applicant's answers are what they sent (staff change only the workflow
-- fields), only 'approve' may mark Hired / Not hired, and each status change is noted.
create or replace function public.job_applications_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    new.updated_at := now();
    return new;
  end if;
  if (new.first_name, new.last_name, new.email, new.phone, new.address, new.city, new.state, new.zip,
      new.available_start, new.availability, new.desired_pay, new.licenses, new.experience, new.education,
      new.references_text, new.why_here, new.over_18, new.authorized_to_work, new.resume_path, new.resume_name,
      new.submitted_at, new.organization_id, new.source)
     is distinct from
     (old.first_name, old.last_name, old.email, old.phone, old.address, old.city, old.state, old.zip,
      old.available_start, old.availability, old.desired_pay, old.licenses, old.experience, old.education,
      old.references_text, old.why_here, old.over_18, old.authorized_to_work, old.resume_path, old.resume_name,
      old.submitted_at, old.organization_id, old.source) then
    raise exception 'The applicant''s answers can''t be changed.' using errcode = '42501';
  end if;
  if new.posting_id is distinct from old.posting_id
     and new.posting_id is not null
     and not exists (select 1 from job_postings p where p.id = new.posting_id and p.organization_id = new.organization_id) then
    raise exception 'That job is not in this community.' using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    if (new.status in ('hired', 'not_hired') or old.status in ('hired', 'not_hired')) and not can('hiring', 'approve') then
      raise exception 'Only a supervisor or manager can mark someone Hired or Not hired.' using errcode = '42501';
    end if;
    if new.status in ('hired', 'not_hired') then
      new.decided_at := now();
      new.decided_by := auth.uid();
    else
      new.decided_at := null; new.decided_by := null; new.decision_reason := null;
    end if;
    select trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')) into v_name from profiles where id = auth.uid();
    insert into job_application_notes (organization_id, application_id, kind, body, author_id, author_name)
    values (new.organization_id, new.id, 'status',
            'Status: ' || replace(initcap(replace(new.status, '_', ' ')), 'Not Hired', 'Not hired')
              || coalesce(' (' || nullif(trim(new.decision_reason), '') || ')', ''),
            auth.uid(), v_name);
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger trg_job_applications_guard before update on public.job_applications
  for each row execute function job_applications_guard();

create or replace function public.job_application_notes_fill()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from job_applications a where a.id = new.application_id and a.organization_id = new.organization_id) then
    raise exception 'Application not found' using errcode = '42501';
  end if;
  if new.author_name is null and new.author_id is not null then
    select trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')) into new.author_name from profiles where id = new.author_id;
  end if;
  return new;
end $$;
create trigger trg_job_application_notes_fill before insert on public.job_application_notes
  for each row execute function job_application_notes_fill();

create or replace function public.job_postings_touch()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then new.created_by := coalesce(new.created_by, auth.uid()); end if;
  return new;
end $$;
create trigger trg_job_postings_touch before insert or update on public.job_postings
  for each row execute function job_postings_touch();

grant select, insert, update, delete on public.job_postings, public.job_application_notes, public.website_settings to authenticated;
grant select, update, delete on public.job_applications to authenticated;

-- ── Resume files ──────────────────────────────────────────────────────────────
-- <org id>/<application id>/<file name>; written by job-apply, read by Hiring staff.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-resumes', 'job-resumes', false, 5242880,
        array['application/pdf', 'application/msword',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              'application/rtf', 'text/plain', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy "job-resumes: read" on storage.objects for select to authenticated
  using (bucket_id = 'job-resumes'
         and split_part(name, '/', 1) = get_my_org_id()::text
         and coalesce((select mfa_ok()), false) and not coalesce((select is_portal_user()), false)
         and coalesce((select can('hiring', 'view')), false));
create policy "job-resumes: delete" on storage.objects for delete to authenticated
  using (bucket_id = 'job-resumes'
         and split_part(name, '/', 1) = get_my_org_id()::text
         and coalesce((select mfa_ok()), false)
         and coalesce((select can('hiring', 'delete')), false));

-- ── Public website feed ───────────────────────────────────────────────────────
-- Everything here is meant for the public website: chapel service times and recordings
-- (already public on YouTube), events Activities marked "Show on website", open jobs.
create or replace function public.website_feed(p_key text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  s website_settings;
  o organizations;
  v_today date := (now() at time zone 'America/Chicago')::date;
  v_hiring boolean;
  r jsonb := '{}'::jsonb;
begin
  select * into s from website_settings where site_key = p_key;
  if not found then raise exception 'Unknown site' using errcode = '42501'; end if;
  select * into o from organizations where id = s.organization_id;
  if not coalesce(o.is_active, true) then raise exception 'Unknown site' using errcode = '42501'; end if;
  v_hiring := exists (select 1 from organization_modules m where m.organization_id = o.id and m.module_key = 'hiring' and m.is_enabled);

  r := jsonb_build_object('community', o.name, 'jobs_enabled', s.show_jobs and v_hiring, 'waitlist_enabled', s.show_waitlist);

  if s.show_chapel then
    r := r || jsonb_build_object('chapel', jsonb_build_object(
      'live', (select jsonb_build_object('title', c.title, 'youtube_id', c.stream_youtube_id)
                 from chapel_services c
                where c.organization_id = o.id and c.is_active and c.is_live and c.stream_youtube_id is not null
                order by c.stream_started_at desc nulls last limit 1),
      'upcoming', coalesce((select jsonb_agg(x order by x->>'date', x->>'start') from (
          select jsonb_build_object('title', c.title, 'type', c.service_type, 'officiant', c.officiant,
                                    'date', d::date, 'start', c.start_time, 'end', c.end_time) x
            from chapel_services c
            cross join lateral (
              select c.service_date::timestamp d where not c.is_recurring and c.service_date between v_today and v_today + 13
              union all
              select g from generate_series(v_today::timestamp, (v_today + 13)::timestamp, interval '1 day') g
               where c.is_recurring and extract(dow from g) = c.recur_day_of_week and g::date >= c.service_date) dd(d)
           where c.organization_id = o.id and c.is_active
           limit 20) q), '[]'::jsonb),
      'recent', coalesce((select jsonb_agg(jsonb_build_object('title', c.title, 'date', c.service_date,
                                                              'officiant', c.officiant, 'youtube_id', c.recording_youtube_id)
                                           order by c.service_date desc)
                            from (select * from chapel_services c
                                   where c.organization_id = o.id and c.is_active and c.recording_youtube_id is not null
                                   order by c.service_date desc limit 6) c), '[]'::jsonb)));
  end if;

  if s.show_events then
    r := r || jsonb_build_object('events', coalesce((select jsonb_agg(x order by x->>'date', x->>'start') from (
        select jsonb_build_object('title', a.title, 'description', a.description, 'location', a.location,
                                  'date', d::date, 'start', a.start_time, 'end', a.end_time, 'all_day', a.all_day,
                                  'category', a.category) x
          from activities a
          cross join lateral (
            select g from generate_series(greatest(a.start_date, v_today)::timestamp,
                                          least(coalesce(a.recur_end_date, v_today + 30), v_today + 30)::timestamp,
                                          interval '1 day') g
             where case a.recur_type
                     when 'none' then g::date = a.start_date
                     when 'daily' then true
                     when 'weekly' then extract(dow from g) = extract(dow from a.start_date)
                     when 'biweekly' then (g::date - a.start_date) % 14 = 0
                     when 'monthly' then extract(day from g) = extract(day from a.start_date)
                   end) dd(d)
         where a.organization_id = o.id and a.is_active and a.show_on_website
         limit 40) q), '[]'::jsonb));
  end if;

  if s.show_jobs and v_hiring then
    r := r || jsonb_build_object('jobs', coalesce((select jsonb_agg(jsonb_build_object(
          'id', p.id, 'title', p.title, 'department', p.department, 'type', p.employment_type, 'shift', p.shift,
          'pay', p.pay, 'description', p.description, 'requirements', p.requirements, 'posted', p.created_at::date)
          order by p.created_at desc)
        from job_postings p
       where p.organization_id = o.id and p.is_open and (p.closes_on is null or p.closes_on >= v_today)), '[]'::jsonb));
  end if;
  return r;
end $$;
revoke all on function public.website_feed(text) from public;
grant execute on function public.website_feed(text) to anon, authenticated;

-- ── Waiting list sign-up → Marketing lead ─────────────────────────────────────
create or replace function public.website_waitlist_signup(
  p_key text, p_first text, p_last text, p_email text, p_phone text,
  p_for text default 'self', p_prospect_first text default null, p_prospect_last text default null,
  p_care text[] default null, p_home_type text default null, p_timeframe text default null,
  p_heard text default null, p_message text default null, p_website text default null)
returns boolean language plpgsql volatile security definer set search_path = public as $$
declare
  s website_settings;
  v_email text := lower(nullif(trim(p_email), ''));
  v_phone text := nullif(trim(p_phone), '');
  v_id uuid;
  v_notes text;
begin
  if nullif(trim(p_website), '') is not null then return true; end if;   -- spam trap field, filled only by bots
  select * into s from website_settings where site_key = p_key and show_waitlist;
  if not found then raise exception 'Unknown site' using errcode = '42501'; end if;
  if length(trim(coalesce(p_first, ''))) not between 1 and 60 or length(trim(coalesce(p_last, ''))) not between 1 and 60 then
    raise exception 'Please enter your first and last name.' using errcode = '22023';
  end if;
  if v_email is null and v_phone is null then
    raise exception 'Please enter an email or phone number so we can reach you.' using errcode = '22023';
  end if;
  if v_email is not null and (length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Please check the email address.' using errcode = '22023';
  end if;
  if length(coalesce(v_phone, '')) > 30 or length(coalesce(p_message, '')) > 2000
     or length(coalesce(p_timeframe, '')) > 60 or length(coalesce(p_heard, '')) > 100 then
    raise exception 'Some answers are too long.' using errcode = '22023';
  end if;
  if p_for not in ('self', 'spouse', 'parent', 'sibling', 'other_family', 'friend', 'professional_referral') then p_for := 'other_family'; end if;
  -- At most 3 sign-ups an hour per email or phone, 60 an hour per community.
  if (select count(*) from leads l where l.organization_id = s.organization_id and l.created_at > now() - interval '1 hour'
        and l.source_detail = 'Website waiting list'
        and ((v_email is not null and lower(l.email) = v_email) or (v_phone is not null and l.phone = v_phone))) >= 3
     or (select count(*) from leads l where l.organization_id = s.organization_id and l.created_at > now() - interval '1 hour'
        and l.source_detail = 'Website waiting list') >= 60 then
    raise exception 'Thank you, we already have your request. We''ll be in touch soon.' using errcode = '22023';
  end if;

  v_notes := concat_ws(E'\n',
    'Signed up on the website waiting list.',
    'Timeframe: ' || nullif(trim(p_timeframe), ''),
    'Heard about us: ' || nullif(trim(p_heard), ''),
    nullif(trim(p_message), ''));

  insert into leads (organization_id, first_name, last_name, email, phone, inquiry_type,
                     prospect_first_name, prospect_last_name, care_level_interest, interested_unit_type,
                     status, source_detail, inquiry_date, notes)
  values (s.organization_id, trim(p_first), trim(p_last), v_email, v_phone, p_for,
          nullif(trim(p_prospect_first), ''), nullif(trim(p_prospect_last), ''),
          (select array_agg(c) from unnest(coalesce(p_care, '{}')) c where c in ('independent', 'assisted', 'skilled_nursing', 'memory_care', 'rehab')),
          case when p_home_type in ('house', 'duplex', 'apartment', 'any') then p_home_type end,
          'waitlisted', 'Website waiting list', (now() at time zone 'America/Chicago')::date, v_notes)
  returning id into v_id;

  insert into lead_activities (organization_id, lead_id, activity_type, subject, body, completed_at)
  values (s.organization_id, v_id, 'note', 'Joined the waiting list on the website', v_notes, now());
  return true;
end $$;
revoke all on function public.website_waitlist_signup(text, text, text, text, text, text, text, text, text[], text, text, text, text, text) from public;
grant execute on function public.website_waitlist_signup(text, text, text, text, text, text, text, text, text[], text, text, text, text, text) to anon, authenticated;
