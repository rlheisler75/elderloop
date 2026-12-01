-- Utility meter charges with move-in / move-out proration (Randy, Maranatha, 2026-12-01:
-- "number of days they are in, divided by number of days in the billing cycle").
--
-- meter_occupancies: who lived behind a meter and when (move_in / move_out, blank = before or
-- after anything that matters). The business office records moves from Resident Charges.
-- meter_reading_shares: for each reading of a resident-billed meter (billing_type 'revenue'), one
-- row per occupant in that cycle: days in / days in the cycle, and that share of the usage,
-- rounded to whole units like Randy's sheet. Each share is a Resident Charges row (source 'meter').
-- The rest of the reading (vacant days) is not billed.
--
-- Days, as Randy counts them: the cycle is the days between the two readings, not counting either
-- reading day (9/21 to 10/20 = 28). Moved in on D: D through the day before the reading. Moved out
-- on D: the day after the previous reading through the day before D. A move-out and a move-in on the
-- same day add up to the whole cycle. (October sheet: Chapman in 9/25, 507 kWh x 25/28 = 453;
-- Hayden out 9/30, 251 x 8/28 = 72.)
-- The meter's charge-item row (Price List) gives the charge code (Maranatha electric: UTE), an
-- optional price (blank = the reading's own rate), and "bill readings taken on or after", so the
-- history already billed from the spreadsheet never turns into charges.
-- When a share is exported, its reading is stamped billed and frozen (meter_billing_guard).

-- ── Sources, units, price-list columns ───────────────────────────────────────────
alter table public.charge_items drop constraint if exists charge_items_source_check;
alter table public.charge_items add constraint charge_items_source_check
  check (source in ('il_cleaning', 'il_late_cancel', 'supply', 'transportation', 'meter', 'manual'));
alter table public.charge_items drop constraint if exists charge_items_unit_check;
alter table public.charge_items add constraint charge_items_unit_check
  check (unit in ('hour', 'visit', 'each', 'trip', 'mile', 'usage'));
alter table public.resident_charges drop constraint if exists resident_charges_source_check;
alter table public.resident_charges add constraint resident_charges_source_check
  check (source in ('il_cleaning', 'il_late_cancel', 'supply', 'transportation', 'meter', 'manual'));

alter table public.charge_items
  add column if not exists utility_type_id uuid references public.utility_types(id) on delete cascade,
  add column if not exists bill_from date;

-- ── Tables ──────────────────────────────────────────────────────────────────────
create table if not exists public.meter_occupancies (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  meter_id        uuid not null references public.meters(id) on delete cascade,
  resident_id     uuid references public.residents(id) on delete set null,
  resident_name   text not null,
  move_in         date,
  move_out        date,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (move_in is null or move_out is null or move_out >= move_in)
);
create index if not exists meter_occupancies_meter on public.meter_occupancies (meter_id);

create table if not exists public.meter_reading_shares (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  reading_id      uuid not null references public.meter_readings(id) on delete cascade,
  occupancy_id    uuid not null references public.meter_occupancies(id) on delete cascade,
  days            integer,          -- null = whole cycle (no earlier reading to measure from)
  cycle_days      integer,
  usage_share     numeric(12,2) not null,
  created_at      timestamptz not null default now(),
  unique (reading_id, occupancy_id)
);

-- Who may record moves: billing settings/edit, Meters managers, Org Admins.
create or replace function public.meter_moves_can_edit()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(get_my_role() in ('org_admin', 'super_admin') or billing_can('settings') or billing_can('edit')
                  or (my_org_tiered() and t_at_least('meters', 'manager')), false)
$$;
revoke all on function public.meter_moves_can_edit() from public, anon;
grant execute on function public.meter_moves_can_edit() to authenticated;

alter table public.meter_occupancies    enable row level security;
alter table public.meter_reading_shares enable row level security;

drop policy if exists meter_occupancies_select on public.meter_occupancies;
create policy meter_occupancies_select on public.meter_occupancies for select to authenticated
  using (organization_id = get_my_org_id());
drop policy if exists meter_occupancies_write on public.meter_occupancies;
create policy meter_occupancies_write on public.meter_occupancies for all to authenticated
  using (organization_id = get_my_org_id() and (select meter_moves_can_edit()))
  with check (organization_id = get_my_org_id() and (select meter_moves_can_edit()));

drop policy if exists meter_reading_shares_select on public.meter_reading_shares;
create policy meter_reading_shares_select on public.meter_reading_shares for select to authenticated
  using (organization_id = get_my_org_id());
-- shares are written only by meter_reshare()

do $$
declare t text;
begin
  foreach t in array array['meter_occupancies', 'meter_reading_shares'] loop
    execute format('drop policy if exists mfa_gate on public.%I', t);
    execute format('create policy mfa_gate on public.%I as restrictive for all to authenticated using ((select mfa_ok())) with check ((select mfa_ok()))', t);
    execute format('drop policy if exists staff_only_no_portal on public.%I', t);
    execute format('create policy staff_only_no_portal on public.%I as restrictive for all to authenticated using (not (select is_portal_user())) with check (not (select is_portal_user()))', t);
  end loop;
end $$;
drop trigger if exists trg_nha_write_guard on public.meter_occupancies;
create trigger trg_nha_write_guard before insert or update or delete on public.meter_occupancies
  for each row execute function nha_write_guard('records');

-- ── Proration ────────────────────────────────────────────────────────────────────
create or replace function public.meter_reshare(p_reading uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_prev_sync text := current_setting('elderloop.billing_sync', true);
  r      meter_readings;
  m      meters;
  ut     utility_types;
  it     charge_items;
  o      meter_occupancies;
  v_prev date;
  v_cycle integer;
  v_days integer;
  v_share numeric;
  v_sid  uuid;
  v_keep uuid[] := '{}';
  v_desc text;
begin
  select * into r from meter_readings where id = p_reading;
  if not found then return; end if;
  -- Frozen once any share of this reading is billed.
  if exists (select 1 from meter_reading_shares s join resident_charges c on c.source = 'meter' and c.source_id = s.id
              where s.reading_id = r.id and c.status = 'billed') then
    return;
  end if;
  perform set_config('elderloop.billing_sync', 'on', true);
  select * into m from meters where id = r.meter_id;
  select * into ut from utility_types where id = m.utility_type_id;
  select * into it from charge_items
   where organization_id = r.organization_id and source = 'meter' and is_active and utility_type_id = m.utility_type_id
   order by sort_order, created_at limit 1;

  if m.id is null or m.billing_type is distinct from 'revenue' or it.id is null or r.billed_at is not null
     or r.usage is null or r.reading_date < coalesce(it.bill_from, '-infinity'::date) then
    delete from resident_charges c using meter_reading_shares s
     where s.reading_id = r.id and c.source = 'meter' and c.source_id = s.id and c.status = 'pending';
    delete from meter_reading_shares where reading_id = r.id;
    perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
    return;
  end if;

  select max(reading_date) into v_prev from meter_readings where meter_id = r.meter_id and reading_date < r.reading_date;
  v_cycle := r.reading_date - v_prev - 1;

  for o in select * from meter_occupancies
            where meter_id = r.meter_id
              and (move_in is null or move_in < r.reading_date)
              and (move_out is null or v_prev is null or move_out > v_prev)
            order by move_in nulls first, created_at loop
    if v_cycle is null or v_cycle <= 0 then
      v_days := null; v_share := r.usage;
    else
      v_days := least(r.reading_date, coalesce(o.move_out, r.reading_date)) - greatest(v_prev + 1, coalesce(o.move_in, v_prev + 1));
      if v_days <= 0 then continue; end if;
      v_share := case when v_days >= v_cycle then r.usage else round(r.usage * v_days / v_cycle) end;
    end if;

    insert into meter_reading_shares (organization_id, reading_id, occupancy_id, days, cycle_days, usage_share)
    values (r.organization_id, r.id, o.id, v_days, v_cycle, v_share)
    on conflict (reading_id, occupancy_id) do update
      set days = excluded.days, cycle_days = excluded.cycle_days, usage_share = excluded.usage_share
    returning id into v_sid;
    v_keep := v_keep || v_sid;

    v_desc := coalesce(it.label, ut.name, 'Utility') || ' ' || coalesce(nullif(trim(m.unit), ''), m.meter_number, '')
           || ', ' || coalesce(to_char(v_prev, 'FMMM/FMDD') || '–', '') || to_char(r.reading_date, 'FMMM/FMDD/YYYY')
           || case when v_days is not null and v_days < v_cycle
                   then ' (' || v_days || ' of ' || v_cycle || ' days of ' || trim(to_char(r.usage, 'FM999999990.##')) || ' ' || coalesce(ut.unit, '') || ')'
                   else '' end;

    insert into resident_charges (organization_id, resident_id, resident_name, source, source_id, charge_item_id,
        service_date, description, charge_code, unit, quantity, unit_price)
    values (r.organization_id, o.resident_id, o.resident_name, 'meter', v_sid, it.id,
        r.reading_date, v_desc, it.charge_code, coalesce(nullif(ut.unit, ''), 'usage'), v_share, coalesce(it.price, r.rate_per_unit))
    on conflict (source, source_id) where source_id is not null do update
      set resident_id = excluded.resident_id, resident_name = excluded.resident_name,
          service_date = excluded.service_date, description = excluded.description,
          quantity = case when resident_charges.manual_override then resident_charges.quantity else excluded.quantity end,
          unit_price = case when resident_charges.manual_override then resident_charges.unit_price else excluded.unit_price end
      where resident_charges.status = 'pending';
  end loop;

  delete from resident_charges c using meter_reading_shares s
   where s.reading_id = r.id and not (s.id = any(v_keep)) and c.source = 'meter' and c.source_id = s.id and c.status = 'pending';
  delete from meter_reading_shares where reading_id = r.id and not (id = any(v_keep));
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
end $$;
revoke all on function public.meter_reshare(uuid) from public, anon, authenticated;

create or replace function public.meter_reshare_meter(p_meter uuid)
returns void language plpgsql security definer set search_path = public as $$
declare x record;
begin
  for x in select id from meter_readings where meter_id = p_meter order by reading_date loop
    perform meter_reshare(x.id);
  end loop;
end $$;
revoke all on function public.meter_reshare_meter(uuid) from public, anon, authenticated;

-- Readings: this reading, and the next one (its cycle starts here).
create or replace function public.trg_meter_reading_reshare()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_next uuid; v_meter uuid; v_date date;
begin
  if tg_op = 'UPDATE' and (new.reading_date, new.usage, new.rate_per_unit, new.billed_at, new.meter_id)
       is not distinct from (old.reading_date, old.usage, old.rate_per_unit, old.billed_at, old.meter_id) then
    return null;
  end if;
  if tg_op <> 'DELETE' then perform meter_reshare(new.id); end if;
  v_meter := case when tg_op = 'DELETE' then old.meter_id else new.meter_id end;
  v_date  := case when tg_op = 'DELETE' then old.reading_date else least(new.reading_date, coalesce(old.reading_date, new.reading_date)) end;
  select id into v_next from meter_readings where meter_id = v_meter and reading_date > v_date
   and id is distinct from (case when tg_op = 'DELETE' then null else new.id end)
   order by reading_date limit 1;
  if v_next is not null then perform meter_reshare(v_next); end if;
  if tg_op = 'UPDATE' and old.meter_id <> new.meter_id then perform meter_reshare_meter(old.meter_id); end if;
  return null;
end $$;
drop trigger if exists trg_meter_reading_reshare on public.meter_readings;
create trigger trg_meter_reading_reshare after insert or update or delete on public.meter_readings
  for each row execute function trg_meter_reading_reshare();

-- Moves: re-prorate that meter, and keep the meter's resident = whoever lives there now.
create or replace function public.trg_meter_occupancy_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_meter uuid := coalesce(new.meter_id, old.meter_id); cur meter_occupancies;
begin
  perform set_config('elderloop.meter_occ_sync', 'on', true);
  select * into cur from meter_occupancies
   where meter_id = v_meter and (move_out is null or move_out > current_date) and (move_in is null or move_in <= current_date)
   order by move_in desc nulls last, created_at desc limit 1;
  update meters set resident_id = cur.resident_id, resident_name = cur.resident_name
   where id = v_meter and (resident_id, resident_name) is distinct from (cur.resident_id, cur.resident_name);
  perform set_config('elderloop.meter_occ_sync', '', true);
  perform meter_reshare_meter(v_meter);
  if tg_op = 'UPDATE' and old.meter_id <> new.meter_id then perform meter_reshare_meter(old.meter_id); end if;
  return null;
end $$;
drop trigger if exists trg_meter_occupancy_change on public.meter_occupancies;
create trigger trg_meter_occupancy_change after insert or update or delete on public.meter_occupancies
  for each row execute function trg_meter_occupancy_change();

create or replace function public.meter_occupancy_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then new.created_by := coalesce(new.created_by, auth.uid()); end if;
  if new.resident_id is not null then
    new.resident_name := coalesce((select nullif(trim(coalesce(last_name, '') || ', ' || coalesce(first_name, '')), ',') from residents where id = new.resident_id), new.resident_name);
  end if;
  return new;
end $$;
drop trigger if exists trg_meter_occupancy_stamp on public.meter_occupancies;
create trigger trg_meter_occupancy_stamp before insert or update on public.meter_occupancies
  for each row execute function meter_occupancy_stamp();

-- The Meters screen still sets a meter's resident. That's a correction of who lives there, not a
-- move: it renames the current occupant (or adds one if the meter had nobody).
create or replace function public.trg_meter_resident_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare cur uuid;
begin
  if coalesce(current_setting('elderloop.meter_occ_sync', true), '') = 'on' then return null; end if;
  if (new.billing_type, new.utility_type_id) is distinct from (old.billing_type, old.utility_type_id) then
    perform meter_reshare_meter(new.id);
  end if;
  if (new.resident_id, new.resident_name) is not distinct from (old.resident_id, old.resident_name) then return null; end if;
  select id into cur from meter_occupancies
   where meter_id = new.id and (move_out is null or move_out > current_date)
   order by move_in desc nulls last, created_at desc limit 1;
  if new.resident_id is null and coalesce(trim(new.resident_name), '') ~* '^(|vacant.*|torn down.*)$' then
    return null;   -- cleared on the Meters screen: record the move-out from Resident Charges
  elsif cur is null then
    insert into meter_occupancies (organization_id, meter_id, resident_id, resident_name)
    values (new.organization_id, new.id, new.resident_id, coalesce(nullif(trim(new.resident_name), ''), 'Resident'));
  else
    update meter_occupancies set resident_id = new.resident_id, resident_name = coalesce(nullif(trim(new.resident_name), ''), resident_name)
     where id = cur;
  end if;
  return null;
end $$;
drop trigger if exists trg_meter_resident_change on public.meters;
create trigger trg_meter_resident_change after update on public.meters
  for each row execute function trg_meter_resident_change();

-- Price-list row for meters changed (code, price, start date, on/off): re-prorate that utility.
create or replace function public.trg_meter_item_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare x record;
begin
  if new.source <> 'meter' then return null; end if;
  if tg_op = 'UPDATE' and (new.bill_from, new.is_active, new.utility_type_id, new.label)
       is not distinct from (old.bill_from, old.is_active, old.utility_type_id, old.label) then
    return null;   -- code/price changes are applied by rc_apply_price
  end if;
  for x in select r.id from meter_readings r join meters m on m.id = r.meter_id
            where m.organization_id = new.organization_id and m.utility_type_id = new.utility_type_id
              and m.billing_type = 'revenue'
              and (r.reading_date >= coalesce(least(new.bill_from, case when tg_op = 'UPDATE' then old.bill_from end), new.bill_from, '-infinity'::date)
                   or exists (select 1 from meter_reading_shares s where s.reading_id = r.id))
            order by r.reading_date loop
    perform meter_reshare(x.id);
  end loop;
  return null;
end $$;
drop trigger if exists trg_meter_item_change on public.charge_items;
create trigger trg_meter_item_change after insert or update on public.charge_items
  for each row execute function trg_meter_item_change();

-- The billing sync may stamp a reading billed (meter_billing_guard otherwise needs Meters cost access).
create or replace function public.meter_billing_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if coalesce(auth.role(), '') <> 'authenticated' then return new; end if;
  if tg_op = 'UPDATE' and old.billed_at is not null and new.billed_at is not null
     and (new.reading_value, new.previous_value, new.usage, new.rate_per_unit, new.estimated_cost, new.reading_date, new.meter_id)
         is distinct from (old.reading_value, old.previous_value, old.usage, old.rate_per_unit, old.estimated_cost, old.reading_date, old.meter_id) then
    raise exception 'This reading has been billed. Mark it unbilled before changing it.' using errcode = '42501', hint = 'meter_billed';
  end if;
  if billing_sync_on() then return new; end if;
  if (tg_op = 'INSERT' and (new.billed_at, new.billed_by, new.billing_reference) is not distinct from (null::timestamptz, null::uuid, null::text))
     or (tg_op = 'UPDATE' and (new.billed_at, new.billed_by, new.billing_reference)
                               is not distinct from (old.billed_at, old.billed_by, old.billing_reference)) then
    return new;
  end if;
  if not meter_can_bill() then
    raise exception 'Only an Org Admin or someone with Meters cost access can mark readings billed.'
      using errcode = '42501', hint = 'meter_billing';
  end if;
  return new;
end; $$;

-- Billing sync: stamp the reading billed when its share is exported, clear it on reopen.
create or replace function public.rc_sync_sources()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  ref text;
  v_prev_sync text := current_setting('elderloop.billing_sync', true);
  v_reading uuid;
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
  elsif new.source = 'transportation' then
    update trips set billed_at = case when new.status = 'billed' then coalesce(new.billed_at, now()) end
     where id = new.source_id and (billed_at is null) = (new.status = 'billed');
  elsif new.source = 'meter' then
    select reading_id into v_reading from meter_reading_shares where id = new.source_id;
    if new.status = 'billed' then
      update meter_readings set billed_at = coalesce(new.billed_at, now()), billed_by = new.billed_by, billing_reference = ref
       where id = v_reading and billed_at is null;
    elsif not exists (select 1 from meter_reading_shares s join resident_charges c on c.source = 'meter' and c.source_id = s.id
                       where s.reading_id = v_reading and c.status = 'billed') then
      update meter_readings set billed_at = null, billed_by = null, billing_reference = null
       where id = v_reading and billed_at is not null;
    end if;
  end if;
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
  return null;
end $$;

-- ── Seed ──────────────────────────────────────────────────────────────────────────
-- Everyone behind a resident-billed meter today is its occupant (no dates: lived there all along).
insert into public.meter_occupancies (organization_id, meter_id, resident_id, resident_name)
select m.organization_id, m.id, m.resident_id, coalesce(nullif(trim(m.resident_name), ''), 'Resident')
  from public.meters m
 where (m.resident_id is not null or coalesce(trim(m.resident_name), '') <> '')
   and coalesce(trim(m.resident_name), '') !~* '^(vacant|torn down)'
   and not exists (select 1 from public.meter_occupancies o where o.meter_id = m.id);

-- A Price List row per utility billed to residents. Starts with readings taken from today on, so
-- history billed elsewhere never becomes charges. Maranatha: electric is UTE, and the November
-- readings (11/20) were billed from the spreadsheet, so December's are the first.
insert into public.charge_items (organization_id, source, label, unit, utility_type_id, bill_from, charge_code, sort_order)
select distinct m.organization_id, 'meter', u.name, 'usage', u.id,
       case when o.name ilike 'Maranatha%' then date '2026-11-21' else current_date end,
       case when o.name ilike 'Maranatha%' and u.name ilike 'electric%' then 'UTE' end,
       4
  from public.meters m
  join public.utility_types u on u.id = m.utility_type_id
  join public.organizations o on o.id = m.organization_id
  join public.organization_modules om on om.organization_id = m.organization_id and om.module_key = 'resident_billing'
 where m.billing_type = 'revenue'
   and not exists (select 1 from public.charge_items c where c.source = 'meter' and c.utility_type_id = u.id);

-- A move that's already been billed can't be removed (its billed share would lose its resident).
create or replace function public.meter_occupancy_delete_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from meter_reading_shares s join resident_charges c on c.source = 'meter' and c.source_id = s.id
              where s.occupancy_id = old.id and c.status = 'billed') then
    raise exception 'This resident has already been billed for this meter. Change the dates instead of removing them.' using errcode = '42501';
  end if;
  return old;
end $$;
drop trigger if exists trg_meter_occupancy_delete_guard on public.meter_occupancies;
create trigger trg_meter_occupancy_delete_guard before delete on public.meter_occupancies
  for each row execute function meter_occupancy_delete_guard();
