-- Resident Charges: a minimum charge (floor) per meter type, and a Price List for every community.
--
-- 1. Minimum charge (Robert, 2026-12-03). Some communities bill a utility with a floor: if a resident's
--    usage costs less than the minimum, they pay the minimum instead. Maranatha doesn't for electric (its
--    gas minimum is billed from the utility company's invoice, outside ElderLoop), so its minimum stays 0.
--    charge_items.minimum_amount (0 = none) and minimum_code (blank = the meter's own code) on the meter's
--    Price List row. The minimum is prorated by the same days as the usage, so a resident who lived there
--    10 of 28 days owes at least 10/28 of it. When the floor applies, the charge becomes 1 x the minimum
--    under the minimum code, and the description says what the usage came to.
--    Meter prices and codes are now applied by meter_reshare (the floor depends on the price), so
--    rc_apply_price skips meter rows and trg_meter_item_change re-prorates on any meter row change.
--
-- 2. Price List for every community. The starting rows were inserted once by the 2026-11-30 and
--    2026-12-01 migrations, so a community that turns Resident Charges on later, or starts billing a new
--    utility, had no row to set its charge codes on (and its meter readings never became charges).
--    Charge codes are each community's own (PointClickCare facilities define their own codes).
--    billing_price_list_ensure(org) adds whatever is missing; it runs when Resident Charges is turned on
--    and when a meter is set to bill residents.

-- ── 1. Minimum charge ────────────────────────────────────────────────────────────
alter table public.charge_items
  add column if not exists minimum_amount numeric(10,2) not null default 0 check (minimum_amount >= 0),
  add column if not exists minimum_code   text;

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
  v_price numeric;
  v_min  numeric;
  v_floor boolean;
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

  v_price := coalesce(it.price, r.rate_per_unit);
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

    -- Minimum charge, prorated by the same days as the usage.
    v_min := case when v_days is not null and v_days < v_cycle then round(it.minimum_amount * v_days / v_cycle, 2)
                  else it.minimum_amount end;
    v_floor := it.minimum_amount > 0 and v_price is not null and round(v_share * v_price, 2) < v_min;

    v_desc := coalesce(it.label, ut.name, 'Utility') || ' ' || coalesce(nullif(trim(m.unit), ''), m.meter_number, '')
           || ', ' || coalesce(to_char(v_prev, 'FMMM/FMDD') || '–', '') || to_char(r.reading_date, 'FMMM/FMDD/YYYY')
           || case when v_days is not null and v_days < v_cycle
                   then ' (' || v_days || ' of ' || v_cycle || ' days of ' || trim(to_char(r.usage, 'FM999999990.##')) || ' ' || coalesce(ut.unit, '') || ')'
                   else '' end
           || case when v_floor
                   then ' – minimum charge (used ' || trim(to_char(v_share, 'FM999999990.##')) || ' ' || coalesce(ut.unit, '')
                        || ' = $' || trim(to_char(round(v_share * v_price, 2), 'FM999999990.00')) || ')'
                   else '' end;

    insert into resident_charges (organization_id, resident_id, resident_name, source, source_id, charge_item_id,
        service_date, description, charge_code, unit, quantity, unit_price)
    values (r.organization_id, o.resident_id, o.resident_name, 'meter', v_sid, it.id,
        r.reading_date, v_desc,
        case when v_floor then coalesce(nullif(trim(it.minimum_code), ''), it.charge_code) else it.charge_code end,
        case when v_floor then 'each' else coalesce(nullif(ut.unit, ''), 'usage') end,
        case when v_floor then 1 else v_share end,
        case when v_floor then v_min else v_price end)
    on conflict (source, source_id) where source_id is not null do update
      set resident_id = excluded.resident_id, resident_name = excluded.resident_name,
          service_date = excluded.service_date, description = excluded.description,
          charge_item_id = excluded.charge_item_id,
          charge_code = coalesce(excluded.charge_code, resident_charges.charge_code),
          unit = case when resident_charges.manual_override then resident_charges.unit else excluded.unit end,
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

-- Any change to a meter's Price List row re-prorates (price, code and minimum feed the floor).
create or replace function public.trg_meter_item_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare x record;
begin
  if new.source <> 'meter' then return null; end if;
  if tg_op = 'UPDATE' and (new.bill_from, new.is_active, new.utility_type_id, new.label, new.price, new.charge_code,
                           new.minimum_amount, new.minimum_code)
       is not distinct from (old.bill_from, old.is_active, old.utility_type_id, old.label, old.price, old.charge_code,
                             old.minimum_amount, old.minimum_code) then
    return null;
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

-- Meter rows are priced by meter_reshare now; everything else as before.
create or replace function public.rc_apply_price()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_prev_sync text := current_setting('elderloop.billing_sync', true);
begin
  if not new.is_active or new.source = 'meter' then return null; end if;
  perform set_config('elderloop.billing_sync', 'on', true);
  update resident_charges c
     set charge_code = coalesce(new.charge_code, c.charge_code),
         unit_price  = case when new.source = 'supply' or new.price is null then c.unit_price else new.price end,
         unit        = case when new.source in ('il_cleaning', 'transportation') then new.unit else c.unit end,
         quantity    = case
                         when new.source = 'il_cleaning'
                           then coalesce((select rc_il_quantity(v, new) from il_cleaning_requests v where v.id = c.source_id), c.quantity)
                         when new.source = 'transportation'
                           then coalesce((select rc_trip_quantity(t, new) from trips t where t.id = c.source_id), c.quantity)
                         else c.quantity end,
         description = case when new.source = 'transportation'
                           then coalesce((select rc_trip_description(t, new) from trips t where t.id = c.source_id), c.description)
                           else c.description end,
         charge_item_id = new.id
   where c.organization_id = new.organization_id and c.source = new.source and c.status = 'pending'
     and not c.manual_override and (c.charge_item_id is null or c.charge_item_id = new.id);
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
  return null;
end $$;

-- ── 2. A Price List for every community ──────────────────────────────────────────
create or replace function public.billing_price_list_ensure(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_org is null or not exists (select 1 from organization_modules
                                   where organization_id = p_org and module_key = 'resident_billing' and is_enabled) then
    return;
  end if;
  insert into charge_items (organization_id, source, label, unit, sort_order)
  select p_org, s.source, s.label, s.unit, s.sort
    from (values ('il_cleaning', 'IL housekeeping', 'hour', 0), ('il_late_cancel', 'IL housekeeping late cancellation', 'each', 1),
                 ('supply', 'Central Supply items', 'each', 2), ('transportation', 'Transportation', 'trip', 3)) s(source, label, unit, sort)
   where not exists (select 1 from charge_items c where c.organization_id = p_org and c.source = s.source);
  -- One row per utility billed to residents. Starts with today's readings, so history billed another way
  -- never becomes charges.
  insert into charge_items (organization_id, source, label, unit, utility_type_id, bill_from, sort_order)
  select distinct p_org, 'meter', u.name, 'usage', u.id, current_date, 4
    from meters m join utility_types u on u.id = m.utility_type_id
   where m.organization_id = p_org and m.billing_type = 'revenue'
     and not exists (select 1 from charge_items c where c.organization_id = p_org and c.source = 'meter' and c.utility_type_id = u.id);
end $$;
revoke all on function public.billing_price_list_ensure(uuid) from public, anon, authenticated;

create or replace function public.trg_price_list_on_module()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.module_key = 'resident_billing' and new.is_enabled then
    perform billing_price_list_ensure(new.organization_id);
  end if;
  return null;
end $$;
drop trigger if exists trg_price_list_on_module on public.organization_modules;
create trigger trg_price_list_on_module after insert or update of is_enabled on public.organization_modules
  for each row execute function trg_price_list_on_module();

create or replace function public.trg_price_list_on_meter()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.billing_type = 'revenue' and new.utility_type_id is not null
     and (tg_op = 'INSERT' or (old.billing_type, old.utility_type_id) is distinct from (new.billing_type, new.utility_type_id)) then
    perform billing_price_list_ensure(new.organization_id);
  end if;
  return null;
end $$;
drop trigger if exists trg_price_list_on_meter on public.meters;
create trigger trg_price_list_on_meter after insert or update of billing_type, utility_type_id on public.meters
  for each row execute function trg_price_list_on_meter();

-- Fill in any community missing rows today.
select public.billing_price_list_ensure(organization_id)
  from public.organization_modules where module_key = 'resident_billing' and is_enabled;

-- ── 3. Removing a move left its pending charge behind ────────────────────────────
-- Deleting a meter_occupancies row cascades to its meter_reading_shares, but the pending charge
-- (source_id = share id) stayed, so the resident would be billed twice. Applied as migration
-- meter_share_delete_cleans_charge; also removed the one orphan (demo, from 2026-12-01 testing).
create or replace function public.trg_meter_share_deleted()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_prev_sync text := current_setting('elderloop.billing_sync', true);
begin
  perform set_config('elderloop.billing_sync', 'on', true);
  delete from resident_charges where source = 'meter' and source_id = old.id and status = 'pending';
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
  return null;
end $$;
drop trigger if exists trg_meter_share_deleted on public.meter_reading_shares;
create trigger trg_meter_share_deleted after delete on public.meter_reading_shares
  for each row execute function trg_meter_share_deleted();

do $$ begin
  perform set_config('elderloop.billing_sync', 'on', true);
  delete from public.resident_charges c
   where c.source = 'meter' and c.status = 'pending'
     and not exists (select 1 from public.meter_reading_shares s where s.id = c.source_id);
end $$;
