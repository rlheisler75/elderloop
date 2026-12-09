-- Emergency Preparedness, step 1 (Robert 2026-12-09). The federal rule for nursing homes,
-- 42 CFR 483.73, applied across every level of care (independent living, assisted living,
-- skilled nursing), with each community's state rules layered on top (state packs come in
-- step 2, keyed off organizations.compliance_state like the other modules' state refs).
--
-- Tables: ep_requirements (per-community on/off, frequency, notes for the built-in list in
-- src/lib/emergencyPrepRefs.js, plus the community's own custom items), ep_attestations
-- ("done on" entries for items proven outside ElderLoop), ep_hazards (all-hazards risk
-- assessment, 483.73(a)(1)), ep_plan_sections (plan, policies, communication plan),
-- ep_reviews (yearly review sign-off with a snapshot of the plan), ep_contacts
-- (communication plan contact lists, 483.73(c)(1)-(2)), ep_exercises (drills and
-- exercises with the after-action review, 483.73(d)(2)).
-- Training (483.73(d)(1)) is counted from Education sessions with the topic
-- "Emergency preparedness".
--
-- Permissions (module emergency_prep): view = read the plan, hazards, exercises (every
-- staff member: staff must know the procedures); create = log exercises and "done on"
-- entries, read contacts; edit = write the plan, hazards, contacts and the requirement
-- list; approve = sign the yearly review; delete = delete; settings = custom requirements.
-- The Administrator writes here (not guarded by nha_write_guard; NHA_WRITABLE_MODULES in
-- the app).

-- ── Module + default permissions ──────────────────────────────────────────────
insert into public.modules (key, label, description, is_active)
values ('emergency_prep', 'Emergency Preparedness', 'Emergency plan, hazards, contacts, drills and training (42 CFR 483.73 + state rules)', true)
on conflict do nothing;

do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.job_role_default_permissions()'::regprocedure);
  n := replace(d,
    $q$('department', 'hr', 'manager',    'hiring', array['view', 'create', 'edit', 'approve', 'delete', 'settings'])$q$,
    $q$('department', 'hr', 'manager',    'hiring', array['view', 'create', 'edit', 'approve', 'delete', 'settings']),
  ('everyone', null, null, 'emergency_prep', array['view']),
  ('administrator', null, null, 'emergency_prep', array['create', 'edit', 'delete', 'settings']),
  ('department', '*', 'manager', 'emergency_prep', array['view', 'create']),
  ('department', 'maintenance', 'supervisor', 'emergency_prep', array['view', 'create']),
  ('department', 'maintenance', 'manager',    'emergency_prep', array['view', 'create', 'edit'])$q$);
  if n = d then raise exception 'job_role_default_permissions() did not match'; end if;
  execute n;
end $$;

insert into public.job_role_permissions (job_role_id, module_key, action)
select r.id, 'emergency_prep', a
  from public.job_roles r
  cross join lateral unnest(case
    when r.source = 'everyone' then array['view']
    when r.source = 'administrator' then array['view', 'create', 'edit', 'approve', 'delete', 'settings', 'costs']
    when r.source = 'department' and r.department = 'maintenance' and r.level = 'manager' then array['view', 'create', 'edit']
    when r.source = 'department' and r.level = 'manager' then array['view', 'create']
    when r.source = 'department' and r.department = 'maintenance' and r.level = 'supervisor' then array['view', 'create']
    else array[]::text[] end) a
on conflict do nothing;

-- On for every community whose plan allows it (every paid plan; Starter stays as it is).
insert into public.organization_modules (organization_id, module_key, is_enabled, enabled_at)
select o.id, 'emergency_prep', true, now()
  from public.organizations o
 where plan_allows_module(o.id, 'emergency_prep')
on conflict (organization_id, module_key) do update set is_enabled = true;

-- ── Tables ────────────────────────────────────────────────────────────────────
create table if not exists public.ep_requirements (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  req_key          text not null,                      -- built-in key, or 'custom-<id>'
  is_custom        boolean not null default false,
  title            text check (title is null or length(title) <= 200),
  citation         text check (citation is null or length(citation) <= 120),
  summary          text check (summary is null or length(summary) <= 2000),
  category         text,
  frequency_months integer check (frequency_months is null or frequency_months between 1 and 60),
  enabled          boolean not null default true,
  note             text check (note is null or length(note) <= 2000),
  updated_by       uuid references public.profiles(id) on delete set null,
  updated_at       timestamptz not null default now(),
  unique (organization_id, req_key),
  check (not is_custom or (title is not null and length(trim(title)) > 0))
);

create table if not exists public.ep_attestations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  req_key          text not null,
  done_on          date not null,
  note             text check (note is null or length(note) <= 2000),
  entered_by       uuid references public.profiles(id) on delete set null default auth.uid(),
  entered_by_name  text,
  created_at       timestamptz not null default now()
);
create index if not exists ep_attestations_org on public.ep_attestations (organization_id, req_key, done_on desc);

create table if not exists public.ep_hazards (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations(id) on delete cascade,
  name              text not null check (length(trim(name)) > 0 and length(name) <= 120),
  category          text not null default 'natural' check (category in ('natural', 'technological', 'human', 'facility')),
  probability       smallint not null default 1 check (probability between 0 and 3),
  human_impact      smallint not null default 1 check (human_impact between 0 and 3),
  property_impact   smallint not null default 1 check (property_impact between 0 and 3),
  business_impact   smallint not null default 1 check (business_impact between 0 and 3),
  preparedness      smallint not null default 1 check (preparedness between 0 and 3),
  internal_response smallint not null default 1 check (internal_response between 0 and 3),
  external_response smallint not null default 1 check (external_response between 0 and 3),
  notes             text check (notes is null or length(notes) <= 2000),
  sort              integer not null default 0,
  updated_by        uuid references public.profiles(id) on delete set null,
  updated_at        timestamptz not null default now(),
  created_at        timestamptz not null default now()
);
create index if not exists ep_hazards_org on public.ep_hazards (organization_id, sort);

create table if not exists public.ep_plan_sections (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  section_key      text,                                -- starter template key; null = the community's own
  part             text not null default 'plan' check (part in ('plan', 'policies', 'communication', 'hazard', 'custom')),
  title            text not null check (length(trim(title)) > 0 and length(title) <= 160),
  citation         text check (citation is null or length(citation) <= 120),
  hazard_id        uuid references public.ep_hazards(id) on delete set null,
  body             text not null default '' check (length(body) <= 40000),
  sort             integer not null default 0,
  updated_by       uuid references public.profiles(id) on delete set null,
  updated_by_name  text,
  updated_at       timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  unique (organization_id, section_key)
);
create index if not exists ep_plan_sections_org on public.ep_plan_sections (organization_id, part, sort);

create table if not exists public.ep_reviews (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  reviewed_on      date not null,
  parts            text[] not null default array['plan', 'policies', 'communication', 'training'],
  significant      boolean not null default false,   -- a significant update means staff need training on it
  summary          text check (summary is null or length(summary) <= 4000),
  signed_name      text not null check (length(trim(signed_name)) > 0 and length(signed_name) <= 120),
  reviewed_by      uuid references public.profiles(id) on delete set null default auth.uid(),
  snapshot         jsonb,                             -- the plan sections as they were when signed
  created_at       timestamptz not null default now()
);
create index if not exists ep_reviews_org on public.ep_reviews (organization_id, reviewed_on desc);

create table if not exists public.ep_contacts (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations(id) on delete cascade,
  category          text not null check (category in ('staff', 'services', 'physicians', 'facilities', 'volunteers', 'agencies', 'licensing', 'ombudsman', 'utilities', 'other')),
  name              text not null check (length(trim(name)) > 0 and length(name) <= 160),
  organization_name text check (organization_name is null or length(organization_name) <= 160),
  role_title        text check (role_title is null or length(role_title) <= 120),
  phone             text check (phone is null or length(phone) <= 40),
  alt_phone         text check (alt_phone is null or length(alt_phone) <= 40),
  email             text check (email is null or length(email) <= 200),
  notes             text check (notes is null or length(notes) <= 1000),
  sort              integer not null default 0,
  updated_by        uuid references public.profiles(id) on delete set null,
  updated_at        timestamptz not null default now(),
  created_at        timestamptz not null default now()
);
create index if not exists ep_contacts_org on public.ep_contacts (organization_id, category, sort);

create table if not exists public.ep_exercises (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  kind             text not null check (kind in ('full_scale', 'functional', 'mock_drill', 'tabletop', 'actual_event')),
  title            text not null check (length(trim(title)) > 0 and length(title) <= 200),
  hazard_id        uuid references public.ep_hazards(id) on delete set null,
  held_on          date not null,
  community_based  boolean not null default false,
  unannounced      boolean not null default false,
  shift            text check (shift is null or length(shift) <= 40),
  participants     integer check (participants is null or participants between 0 and 10000),
  scenario         text check (scenario is null or length(scenario) <= 4000),
  went_well        text check (went_well is null or length(went_well) <= 4000),
  to_improve       text check (to_improve is null or length(to_improve) <= 4000),
  actions          text check (actions is null or length(actions) <= 4000),
  plan_updated     boolean not null default false,
  entered_by       uuid references public.profiles(id) on delete set null default auth.uid(),
  entered_by_name  text,
  updated_at       timestamptz not null default now(),
  created_at       timestamptz not null default now()
);
create index if not exists ep_exercises_org on public.ep_exercises (organization_id, held_on desc);

-- ── RLS ───────────────────────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['ep_requirements', 'ep_attestations', 'ep_hazards', 'ep_plan_sections', 'ep_reviews', 'ep_contacts', 'ep_exercises'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy mfa_gate on public.%I as restrictive for all to authenticated
      using ((select mfa_ok())) with check ((select mfa_ok()))$p$, t);
    execute format($p$create policy staff_only_no_portal on public.%I as restrictive for all to authenticated
      using (not (select is_portal_user())) with check (not (select is_portal_user()))$p$, t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Read: everyone with view; contacts (people's phone numbers) only with create.
create policy ep_requirements_select on public.ep_requirements for select to authenticated
  using (organization_id = get_my_org_id() and (select can('emergency_prep', 'view')));
create policy ep_attestations_select on public.ep_attestations for select to authenticated
  using (organization_id = get_my_org_id() and (select can('emergency_prep', 'view')));
create policy ep_hazards_select on public.ep_hazards for select to authenticated
  using (organization_id = get_my_org_id() and (select can('emergency_prep', 'view')));
create policy ep_plan_sections_select on public.ep_plan_sections for select to authenticated
  using (organization_id = get_my_org_id() and (select can('emergency_prep', 'view')));
create policy ep_reviews_select on public.ep_reviews for select to authenticated
  using (organization_id = get_my_org_id() and (select can('emergency_prep', 'view')));
create policy ep_exercises_select on public.ep_exercises for select to authenticated
  using (organization_id = get_my_org_id() and (select can('emergency_prep', 'view')));
create policy ep_contacts_select on public.ep_contacts for select to authenticated
  using (organization_id = get_my_org_id() and (select can('emergency_prep', 'create')));

-- Write the plan, hazards, contacts and requirement list: edit. Custom requirements: settings.
do $$
declare t text;
begin
  foreach t in array array['ep_hazards', 'ep_plan_sections', 'ep_contacts'] loop
    execute format($p$create policy %I on public.%I for insert to authenticated
      with check (organization_id = get_my_org_id() and (select can('emergency_prep', 'edit')))$p$, t || '_insert', t);
    execute format($p$create policy %I on public.%I for update to authenticated
      using (organization_id = get_my_org_id() and (select can('emergency_prep', 'edit')))
      with check (organization_id = get_my_org_id() and (select can('emergency_prep', 'edit')))$p$, t || '_update', t);
    execute format($p$create policy %I on public.%I for delete to authenticated
      using (organization_id = get_my_org_id() and (select can('emergency_prep', 'delete')))$p$, t || '_delete', t);
  end loop;
end $$;

create policy ep_requirements_insert on public.ep_requirements for insert to authenticated
  with check (organization_id = get_my_org_id() and (select can('emergency_prep', 'edit'))
    and (not is_custom or (select can('emergency_prep', 'settings'))));
create policy ep_requirements_update on public.ep_requirements for update to authenticated
  using (organization_id = get_my_org_id() and (select can('emergency_prep', 'edit')))
  with check (organization_id = get_my_org_id() and (select can('emergency_prep', 'edit'))
    and (not is_custom or (select can('emergency_prep', 'settings'))));
create policy ep_requirements_delete on public.ep_requirements for delete to authenticated
  using (organization_id = get_my_org_id() and (select can('emergency_prep', 'settings')));

-- Exercises and "done on" entries: create; change your own (or edit); delete: delete.
create policy ep_exercises_insert on public.ep_exercises for insert to authenticated
  with check (organization_id = get_my_org_id() and (select can('emergency_prep', 'create')));
create policy ep_exercises_update on public.ep_exercises for update to authenticated
  using (organization_id = get_my_org_id() and (entered_by = auth.uid() or (select can('emergency_prep', 'edit'))))
  with check (organization_id = get_my_org_id() and (select can('emergency_prep', 'create')));
create policy ep_exercises_delete on public.ep_exercises for delete to authenticated
  using (organization_id = get_my_org_id() and (select can('emergency_prep', 'delete')));

create policy ep_attestations_insert on public.ep_attestations for insert to authenticated
  with check (organization_id = get_my_org_id() and (select can('emergency_prep', 'create')));
create policy ep_attestations_delete on public.ep_attestations for delete to authenticated
  using (organization_id = get_my_org_id() and (entered_by = auth.uid() or (select can('emergency_prep', 'delete'))));

-- The yearly review is signed with approve; reviews are a permanent record (no update/delete).
create policy ep_reviews_insert on public.ep_reviews for insert to authenticated
  with check (organization_id = get_my_org_id() and (select can('emergency_prep', 'approve')));

-- ── Stamps ────────────────────────────────────────────────────────────────────
create or replace function public.ep_stamp()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare nm text;
begin
  select nullif(trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), '') into nm from profiles where id = auth.uid();
  if tg_table_name in ('ep_hazards', 'ep_contacts', 'ep_requirements') then
    new.updated_by := auth.uid(); new.updated_at := now();
  elsif tg_table_name = 'ep_plan_sections' then
    new.updated_by := auth.uid(); new.updated_by_name := nm; new.updated_at := now();
  elsif tg_table_name in ('ep_exercises', 'ep_attestations') then
    if tg_op = 'INSERT' then new.entered_by := auth.uid(); new.entered_by_name := nm;
    else new.entered_by := old.entered_by; new.entered_by_name := old.entered_by_name; end if;
    if tg_table_name = 'ep_exercises' then new.updated_at := now(); end if;
  elsif tg_table_name = 'ep_reviews' then
    new.reviewed_by := auth.uid();
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['ep_requirements', 'ep_attestations', 'ep_hazards', 'ep_plan_sections', 'ep_reviews', 'ep_contacts', 'ep_exercises'] loop
    execute format('drop trigger if exists trg_ep_stamp on public.%I', t);
    execute format('create trigger trg_ep_stamp before insert or update on public.%I for each row execute function ep_stamp()', t);
  end loop;
end $$;
