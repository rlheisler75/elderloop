-- Resident Charges (Robert 2026-11-30): "keep the inputs in the departments that use them
-- (Central Supply, Dietary etc.), just put all the billing in one place".
--
-- Departments keep recording what they do in their own screens. Each billable event becomes one
-- row in resident_charges (source + source_id, unique), which the business office prices, exports
-- and marks billed in batches. PointClickCare's API has no endpoint for posting charges, so the
-- export is a file in the layout their billing imports (plain CSV until Maranatha's layout is known).
--
-- Feeds so far: completed IL housekeeping visits (il_cleaning_requests) and Central Supply items
-- issued to a resident (supply_transactions issue_resident). Billed status stays in step both
-- ways: billing a charge stamps the source (the department screens show it billed), and the
-- older "billed" marks on those screens mark the charge billed.
--
-- residents.resident_number holds the resident's number in PointClickCare (the facility's own
-- resident number, as on the business office's meter sheet; never the API patientId).

-- ── Resident number ────────────────────────────────────────────────────────────
alter table public.residents add column if not exists resident_number text;
create unique index if not exists residents_org_resident_number
  on public.residents (organization_id, resident_number) where resident_number is not null;
grant select (resident_number) on public.residents to authenticated;

-- ── Module + permission ────────────────────────────────────────────────────────
insert into public.modules (key, label, description, is_active)
values ('resident_billing', 'Resident Charges', 'Charges to residents from every department, reviewed and exported for billing', true)
on conflict do nothing;

insert into public.organization_modules (organization_id, module_key, is_enabled, enabled_at)
select o.id, 'resident_billing', true, now()
  from public.organizations o
 where plan_allows_module(o.id, 'resident_billing')
   and not exists (select 1 from public.organization_modules m where m.organization_id = o.id and m.module_key = 'resident_billing');

-- view = see charges, create = add a charge by hand, edit = change quantity / price / void,
-- approve = export and mark billed (or reopen an export), settings = price list.
create or replace function public.billing_can(p_action text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(can('resident_billing', p_action), false)
$$;
revoke all on function public.billing_can(text) from public, anon;
grant execute on function public.billing_can(text) to authenticated;

-- ── Price list ─────────────────────────────────────────────────────────────────
create table if not exists public.charge_items (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  source          text not null check (source in ('il_cleaning', 'il_late_cancel', 'supply', 'manual')),
  label           text not null,
  charge_code     text,
  unit            text not null default 'each' check (unit in ('hour', 'visit', 'each')),
  price           numeric(10,2) check (price is null or price >= 0),
  is_active       boolean not null default true,
  sort_order      integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists charge_items_org on public.charge_items (organization_id, source);

-- ── Charges and export batches ─────────────────────────────────────────────────
create table if not exists public.charge_batches (
  id              uuid primary key default gen_random_uuid(),
  batch_no        bigint generated always as identity,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by      uuid references public.profiles(id) on delete set null,
  created_by_name text,
  created_at      timestamptz not null default now(),
  date_from       date,
  date_to         date,
  charge_count    integer not null default 0,
  total           numeric(12,2) not null default 0,
  note            text,
  reopened_at     timestamptz,
  reopened_by     uuid references public.profiles(id) on delete set null
);
create index if not exists charge_batches_org on public.charge_batches (organization_id, created_at desc);

create table if not exists public.resident_charges (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  resident_id     uuid references public.residents(id) on delete set null,
  resident_name   text not null,
  source          text not null check (source in ('il_cleaning', 'il_late_cancel', 'supply', 'manual')),
  source_id       uuid,
  charge_item_id  uuid references public.charge_items(id) on delete set null,
  service_date    date not null,
  description     text not null,
  charge_code     text,
  unit            text not null default 'each',
  quantity        numeric(10,2) not null default 1 check (quantity >= 0),
  unit_price      numeric(10,2) check (unit_price is null or unit_price >= 0),
  amount          numeric(12,2) generated always as (round(quantity * unit_price, 2)) stored,
  status          text not null default 'pending' check (status in ('pending', 'billed', 'void')),
  manual_override boolean not null default false,
  void_reason     text,
  notes           text,
  batch_id        uuid references public.charge_batches(id) on delete set null,
  billed_at       timestamptz,
  billed_by       uuid references public.profiles(id) on delete set null,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index if not exists resident_charges_source
  on public.resident_charges (source, source_id) where source_id is not null;
create index if not exists resident_charges_org on public.resident_charges (organization_id, status, service_date);

-- ── RLS ────────────────────────────────────────────────────────────────────────
alter table public.charge_items     enable row level security;
alter table public.charge_batches   enable row level security;
alter table public.resident_charges enable row level security;

drop policy if exists charge_items_select on public.charge_items;
create policy charge_items_select on public.charge_items for select to authenticated
  using (organization_id = get_my_org_id() and (select billing_can('view')));
drop policy if exists charge_items_write on public.charge_items;
create policy charge_items_write on public.charge_items for all to authenticated
  using (organization_id = get_my_org_id() and (select billing_can('settings')))
  with check (organization_id = get_my_org_id() and (select billing_can('settings')));

drop policy if exists charge_batches_select on public.charge_batches;
create policy charge_batches_select on public.charge_batches for select to authenticated
  using (organization_id = get_my_org_id() and (select billing_can('view')));
-- batches are written only by billing_export() / billing_reopen_batch()

drop policy if exists resident_charges_select on public.resident_charges;
create policy resident_charges_select on public.resident_charges for select to authenticated
  using (organization_id = get_my_org_id() and (select billing_can('view')));
drop policy if exists resident_charges_insert on public.resident_charges;
create policy resident_charges_insert on public.resident_charges for insert to authenticated
  with check (organization_id = get_my_org_id() and source = 'manual' and status = 'pending'
              and (select billing_can('create')));
drop policy if exists resident_charges_update on public.resident_charges;
create policy resident_charges_update on public.resident_charges for update to authenticated
  using (organization_id = get_my_org_id() and (select billing_can('edit')))
  with check (organization_id = get_my_org_id() and (select billing_can('edit')));
-- never deleted by the app: void instead

do $$
declare t text;
begin
  foreach t in array array['charge_items', 'charge_batches', 'resident_charges'] loop
    execute format('drop policy if exists mfa_gate on public.%I', t);
    execute format('create policy mfa_gate on public.%I as restrictive for all to authenticated using ((select mfa_ok())) with check ((select mfa_ok()))', t);
    execute format('drop policy if exists staff_only_no_portal on public.%I', t);
    execute format('create policy staff_only_no_portal on public.%I as restrictive for all to authenticated using (not (select is_portal_user())) with check (not (select is_portal_user()))', t);
    execute format('drop trigger if exists trg_nha_write_guard on public.%I', t);
    execute format('create trigger trg_nha_write_guard before insert or update or delete on public.%I for each row execute function nha_write_guard(%L)', t, 'records');
  end loop;
end $$;

-- ── Guard: billed charges change only through the billing functions ─────────────
-- billing_sync is set (transaction-local) by the billing functions and the source sync triggers.
create or replace function public.billing_sync_on()
returns boolean language sql stable as $$
  select coalesce(current_setting('elderloop.billing_sync', true), '') = 'on'
$$;

create or replace function public.resident_charges_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if billing_sync_on() or coalesce(auth.role(), '') <> 'authenticated' then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'pending'; new.batch_id := null; new.billed_at := null; new.billed_by := null;
    new.created_by := auth.uid();
    return new;
  end if;
  if old.status = 'billed' then
    raise exception 'This charge was already billed. Reopen its export to change it.' using errcode = '42501';
  end if;
  if new.status = 'billed' then
    raise exception 'Charges are marked billed only by exporting them.' using errcode = '42501';
  end if;
  if (new.source, new.source_id, new.organization_id, new.batch_id, new.billed_at, new.billed_by)
     is distinct from (old.source, old.source_id, old.organization_id, old.batch_id, old.billed_at, old.billed_by) then
    raise exception 'Those charge fields can''t be changed.' using errcode = '42501';
  end if;
  if new.status = 'void' and old.status <> 'void' and coalesce(trim(new.void_reason), '') = '' then
    raise exception 'Give a reason for voiding the charge.' using errcode = '22023';
  end if;
  if (new.quantity, new.unit_price) is distinct from (old.quantity, old.unit_price) and old.source <> 'manual' then
    new.manual_override := true;   -- department changes no longer overwrite a hand-set amount
  end if;
  return new;
end $$;
drop trigger if exists trg_resident_charges_guard on public.resident_charges;
create trigger trg_resident_charges_guard before insert or update on public.resident_charges
  for each row execute function resident_charges_guard();

-- ── Source billed marks honour the billing sync ─────────────────────────────────
create or replace function public.il_cleaning_billing_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if billing_sync_on() then return new; end if;
  if coalesce(auth.role(), '') <> 'authenticated' or not my_org_tiered()
     or my_access_tier('housekeeping') in ('supervisor', 'manager', 'administrator', 'org_admin', 'super_admin') then
    return new;
  end if;
  if (new.billed, new.billed_at) is distinct from (old.billed, old.billed_at) then
    raise exception 'Only a Housekeeping Supervisor or Manager can mark a cleaning visit as billed.'
      using errcode = '42501', hint = 'tier_billing';
  end if;
  return new;
end;
$$;

create or replace function public.supply_billing_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if billing_sync_on() then return new; end if;
  if coalesce(auth.role(), '') <> 'authenticated' then return new; end if;
  if (tg_op = 'INSERT' and (new.billed_at, new.billed_by, new.billing_reference) is not distinct from (null::timestamptz, null::uuid, null::text))
     or (tg_op = 'UPDATE' and (new.billed_at, new.billed_by, new.billing_reference)
                               is not distinct from (old.billed_at, old.billed_by, old.billing_reference)) then
    return new;
  end if;
  if new.transaction_type <> 'issue_resident' then
    raise exception 'Only resident charges can be marked billed' using errcode = '22023';
  end if;
  if not supply_can_bill() then
    raise exception 'Only the Central Supply Manager or an Org Admin can mark resident charges billed.'
      using errcode = '42501', hint = 'supply_billing';
  end if;
  return new;
end;
$$;

-- ── Feeds ──────────────────────────────────────────────────────────────────────
-- A completed IL visit becomes a charge. Price and unit come from the community's IL housekeeping
-- price (per hour = actual hours, else the estimate, else 1; per visit = 1). A visit that's no
-- longer completed loses its charge while it's still pending.
create or replace function public.rc_feed_il_cleaning()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_prev_sync text := current_setting('elderloop.billing_sync', true);
  it charge_items;
  q  numeric;
  c  resident_charges;
begin
  perform set_config('elderloop.billing_sync', 'on', true);
  select * into c from resident_charges where source = 'il_cleaning' and source_id = new.id;

  -- A booked visit the resident or family cancelled less than 24 hours ahead (il_portal_cancel_visit)
  -- becomes a late-cancel charge; it goes away while pending if the visit is reinstated.
  if new.status = 'cancelled' and new.late_cancel then
    select * into it from charge_items
     where organization_id = new.organization_id and source = 'il_late_cancel' and is_active
     order by sort_order, created_at limit 1;
    insert into resident_charges (organization_id, resident_id, resident_name, source, source_id, charge_item_id,
        service_date, description, charge_code, unit, quantity, unit_price)
    values (new.organization_id, new.resident_id, new.resident_name, 'il_late_cancel', new.id, it.id,
        coalesce(new.booked_date, current_date), coalesce(it.label, 'IL housekeeping late cancellation'),
        it.charge_code, 'each', 1, it.price)
    on conflict (source, source_id) where source_id is not null do nothing;
  else
    delete from resident_charges where source = 'il_late_cancel' and source_id = new.id and status = 'pending';
  end if;

  if new.status <> 'completed' then
    if c.id is not null and c.status = 'pending' then delete from resident_charges where id = c.id; end if;
    perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
    return null;
  end if;

  select * into it from charge_items
   where organization_id = new.organization_id and source = 'il_cleaning' and is_active
   order by sort_order, created_at limit 1;
  q := case when coalesce(it.unit, 'hour') = 'hour' then coalesce(new.actual_hours, new.duration_hours, 1) else 1 end;

  if c.id is null then
    insert into resident_charges (organization_id, resident_id, resident_name, source, source_id, charge_item_id,
        service_date, description, charge_code, unit, quantity, unit_price, status, billed_at)
    values (new.organization_id, new.resident_id, new.resident_name, 'il_cleaning', new.id, it.id,
        coalesce(new.booked_date, (new.completed_at at time zone 'America/Chicago')::date, current_date),
        coalesce(it.label, 'IL housekeeping') || coalesce(': ' || nullif(trim(new.services_performed), ''), ''),
        it.charge_code, coalesce(it.unit, 'hour'), q, it.price,
        case when new.billed then 'billed' else 'pending' end,
        case when new.billed then coalesce(new.billed_at, now()) end);
  elsif c.status = 'pending' then
    update resident_charges set
        resident_id = new.resident_id, resident_name = new.resident_name,
        service_date = coalesce(new.booked_date, c.service_date),
        description = coalesce(it.label, 'IL housekeeping') || coalesce(': ' || nullif(trim(new.services_performed), ''), ''),
        quantity = case when manual_override then quantity else q end,
        status = case when new.billed then 'billed' else 'pending' end,
        billed_at = case when new.billed then coalesce(new.billed_at, now()) end
     where id = c.id;
  elsif c.status = 'billed' and not new.billed and c.batch_id is null then
    update resident_charges set status = 'pending', billed_at = null, billed_by = null where id = c.id;
  end if;
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
  return null;
end $$;
drop trigger if exists trg_rc_feed_il_cleaning on public.il_cleaning_requests;
create trigger trg_rc_feed_il_cleaning after insert or update on public.il_cleaning_requests
  for each row execute function rc_feed_il_cleaning();

-- Central Supply items issued to a resident, at the sale price recorded on the issue.
create or replace function public.rc_feed_supply()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_prev_sync text := current_setting('elderloop.billing_sync', true);
  it   charge_items;
  item supply_items;
  r    residents;
  c    resident_charges;
begin
  if new.transaction_type::text <> 'issue_resident' or new.resident_id is null then return null; end if;
  perform set_config('elderloop.billing_sync', 'on', true);
  select * into c from resident_charges where source = 'supply' and source_id = new.id;
  select * into item from supply_items where id = new.supply_item_id;
  select * into r from residents where id = new.resident_id;
  select * into it from charge_items
   where organization_id = new.organization_id and source = 'supply' and is_active
   order by sort_order, created_at limit 1;

  if c.id is null then
    insert into resident_charges (organization_id, resident_id, resident_name, source, source_id, charge_item_id,
        service_date, description, charge_code, unit, quantity, unit_price, status, billed_at, billed_by)
    values (new.organization_id, new.resident_id, trim(coalesce(r.last_name, '') || ', ' || coalesce(r.first_name, '')),
        'supply', new.id, it.id, (new.created_at at time zone 'America/Chicago')::date,
        coalesce(item.name, 'Supply item'), it.charge_code, 'each', abs(coalesce(new.quantity, 1)),
        coalesce(new.sale_price, item.sale_price),
        case when new.billed_at is not null then 'billed' else 'pending' end, new.billed_at, new.billed_by);
  elsif c.status = 'pending' and new.billed_at is not null then
    update resident_charges set status = 'billed', billed_at = new.billed_at, billed_by = new.billed_by where id = c.id;
  elsif c.status = 'billed' and new.billed_at is null and c.batch_id is null then
    update resident_charges set status = 'pending', billed_at = null, billed_by = null where id = c.id;
  end if;
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
  return null;
end $$;
drop trigger if exists trg_rc_feed_supply on public.supply_transactions;
create trigger trg_rc_feed_supply after insert or update on public.supply_transactions
  for each row execute function rc_feed_supply();

-- Billing a charge (or reopening it) stamps the department's own billed marks.
create or replace function public.rc_sync_sources()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  ref text;
  v_prev_sync text := current_setting('elderloop.billing_sync', true);
begin
  if new.status = old.status then return null; end if;
  perform set_config('elderloop.billing_sync', 'on', true);
  select 'Resident Charges export #' || batch_no into ref from charge_batches where id = new.batch_id;
  if new.source = 'il_cleaning' then
    update il_cleaning_requests
       set billed = (new.status = 'billed'), billed_at = case when new.status = 'billed' then coalesce(new.billed_at, now()) end
     where id = new.source_id and billed is distinct from (new.status = 'billed');
  elsif new.source = 'supply' then
    update supply_transactions
       set billed_at = case when new.status = 'billed' then coalesce(new.billed_at, now()) end,
           billed_by = case when new.status = 'billed' then new.billed_by end,
           billing_reference = case when new.status = 'billed' then ref end
     where id = new.source_id and (billed_at is null) = (new.status = 'billed');
  end if;
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
  return null;
end $$;
drop trigger if exists trg_rc_sync_sources on public.resident_charges;
create trigger trg_rc_sync_sources after update of status on public.resident_charges
  for each row execute function rc_sync_sources();

-- A new or changed price fills pending charges of that kind that have no hand-set price.
create or replace function public.rc_apply_price()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_prev_sync text := current_setting('elderloop.billing_sync', true);
begin
  if not new.is_active then return null; end if;
  perform set_config('elderloop.billing_sync', 'on', true);
  update resident_charges c
     set charge_code = coalesce(new.charge_code, c.charge_code),
         unit_price  = case when new.source = 'supply' or new.price is null then c.unit_price else new.price end,
         charge_item_id = new.id
   where c.organization_id = new.organization_id and c.source = new.source and c.status = 'pending'
     and not c.manual_override and (c.charge_item_id is null or c.charge_item_id = new.id);
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
  return null;
end $$;
drop trigger if exists trg_rc_apply_price on public.charge_items;
create trigger trg_rc_apply_price after insert or update on public.charge_items
  for each row execute function rc_apply_price();

-- ── Export / reopen ────────────────────────────────────────────────────────────
create or replace function public.billing_export(p_ids uuid[], p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_org   uuid := get_my_org_id();
  v_batch uuid;
  v_n     integer;
  v_bad   integer;
  v_prev_sync text := current_setting('elderloop.billing_sync', true);
begin
  if not billing_can('approve') then
    raise exception 'You don''t have permission to export resident charges.' using errcode = '42501';
  end if;
  select count(*) into v_n from resident_charges where id = any(p_ids) and organization_id = v_org;
  if v_n = 0 or v_n <> cardinality(p_ids) then raise exception 'Some of those charges weren''t found.'; end if;
  select count(*) into v_bad from resident_charges
   where id = any(p_ids) and (status <> 'pending' or amount is null);
  if v_bad > 0 then
    raise exception '% of the selected charges are already billed, voided, or have no price.', v_bad using errcode = '22023';
  end if;

  insert into charge_batches (organization_id, created_by, created_by_name, date_from, date_to, charge_count, total, note)
  select v_org, auth.uid(),
         (select trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')) from profiles where id = auth.uid()),
         min(service_date), max(service_date), count(*), coalesce(sum(amount), 0), nullif(trim(p_note), '')
    from resident_charges where id = any(p_ids)
  returning id into v_batch;

  perform set_config('elderloop.billing_sync', 'on', true);
  update resident_charges set status = 'billed', batch_id = v_batch, billed_at = now(), billed_by = auth.uid()
   where id = any(p_ids);
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);

  perform log_audit_event('RESIDENT_CHARGES_EXPORTED', 'charge_batches', v_batch::text, null,
    jsonb_build_object('count', v_n), null);
  return v_batch;
end $$;
revoke all on function public.billing_export(uuid[], text) from public, anon;
grant execute on function public.billing_export(uuid[], text) to authenticated;

-- Undo an export (e.g. the upload failed): its charges go back to pending.
create or replace function public.billing_reopen_batch(p_batch uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  n integer;
  v_prev_sync text := current_setting('elderloop.billing_sync', true);
begin
  if not billing_can('approve') then
    raise exception 'You don''t have permission to reopen an export.' using errcode = '42501';
  end if;
  if not exists (select 1 from charge_batches where id = p_batch and organization_id = get_my_org_id() and reopened_at is null) then
    raise exception 'Export not found or already reopened.';
  end if;
  perform set_config('elderloop.billing_sync', 'on', true);
  update charge_batches set reopened_at = now(), reopened_by = auth.uid() where id = p_batch;
  update resident_charges set status = 'pending', batch_id = null, billed_at = null, billed_by = null
   where batch_id = p_batch and status = 'billed';
  get diagnostics n = row_count;
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
  perform log_audit_event('RESIDENT_CHARGES_REOPENED', 'charge_batches', p_batch::text, null, jsonb_build_object('count', n), null);
  return n;
end $$;
revoke all on function public.billing_reopen_batch(uuid) from public, anon;
grant execute on function public.billing_reopen_batch(uuid) to authenticated;

-- Resident numbers from a PointClickCare export: [{id, number}], Org Admins / billing settings.
create or replace function public.billing_set_resident_numbers(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not (billing_can('settings') or get_my_role() in ('org_admin', 'super_admin')) then
    raise exception 'You don''t have permission to set resident numbers.' using errcode = '42501';
  end if;
  update residents r set resident_number = nullif(trim(x.number), '')
    from jsonb_to_recordset(p_rows) as x(id uuid, number text)
   where r.id = x.id and r.organization_id = get_my_org_id()
     and r.resident_number is distinct from nullif(trim(x.number), '');
  get diagnostics n = row_count;
  perform log_audit_event('RESIDENT_NUMBERS_SET', 'residents', null, null, jsonb_build_object('count', n), null);
  return n;
end $$;
revoke all on function public.billing_set_resident_numbers(jsonb) from public, anon;
grant execute on function public.billing_set_resident_numbers(jsonb) to authenticated;

-- ── Starting price list + backfill ─────────────────────────────────────────────
insert into public.charge_items (organization_id, source, label, unit, sort_order)
select o.id, s.source, s.label, s.unit, s.sort
  from public.organizations o
 cross join (values ('il_cleaning', 'IL housekeeping', 'hour', 0), ('il_late_cancel', 'IL housekeeping late cancellation', 'each', 1), ('supply', 'Central Supply items', 'each', 2)) s(source, label, unit, sort)
 where exists (select 1 from public.organization_modules m where m.organization_id = o.id and m.module_key = 'resident_billing')
   and not exists (select 1 from public.charge_items c where c.organization_id = o.id and c.source = s.source);

update public.il_cleaning_requests set updated_at = updated_at where status = 'completed' or late_cancel;
update public.supply_transactions set notes = notes where transaction_type = 'issue_resident' and resident_id is not null;
