-- Billable transportation (Robert 2026-12-01: "some IL transportation is billed; we need a checkbox
-- when scheduling it, and a setting to bill a flat rate or per mile").
--
-- trips.billable is ticked on the trip form. When a billable trip is Completed it becomes a
-- Resident Charges row (source 'transportation'): quantity 1 at the flat rate, or the trip's miles
-- (mileage_end - mileage_start) at the per-mile rate, per the community's price-list item. While the
-- charge is pending it follows the trip (miles, date, unticked, no longer completed, deleted).
-- trips.billed_at is stamped when the business office exports the charge (Transportation shows it
-- billed); only the billing sync may set it.

alter table public.trips
  add column if not exists billable  boolean not null default false,
  add column if not exists billed_at timestamptz;

-- New source and units.
alter table public.charge_items drop constraint if exists charge_items_source_check;
alter table public.charge_items add constraint charge_items_source_check
  check (source in ('il_cleaning', 'il_late_cancel', 'supply', 'transportation', 'manual'));
alter table public.charge_items drop constraint if exists charge_items_unit_check;
alter table public.charge_items add constraint charge_items_unit_check
  check (unit in ('hour', 'visit', 'each', 'trip', 'mile'));
alter table public.resident_charges drop constraint if exists resident_charges_source_check;
alter table public.resident_charges add constraint resident_charges_source_check
  check (source in ('il_cleaning', 'il_late_cancel', 'supply', 'transportation', 'manual'));

-- Quantity for a trip under a price-list item: miles when per mile, else 1.
create or replace function public.rc_trip_quantity(t public.trips, it public.charge_items)
returns numeric language sql stable as $$
  select case when it.unit = 'mile'
              then greatest(coalesce(t.mileage_end - t.mileage_start, 0), 0)
              else 1 end
$$;

create or replace function public.rc_trip_description(t public.trips, it public.charge_items)
returns text language sql stable as $$
  select coalesce(it.label, 'Transportation')
      || coalesce(': ' || nullif(trim(coalesce(t.provider_name, '')), ''), '')
      || case when it.unit = 'mile' and (t.mileage_start is null or t.mileage_end is null)
              then ' (enter the odometer readings on the trip)' else '' end
$$;

create or replace function public.rc_feed_trip()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_prev_sync text := current_setting('elderloop.billing_sync', true);
  it charge_items;
  c  resident_charges;
  r  public.trips;
begin
  perform set_config('elderloop.billing_sync', 'on', true);
  if tg_op = 'DELETE' then
    delete from resident_charges where source = 'transportation' and source_id = old.id and status = 'pending';
    perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
    return null;
  end if;
  r := new;
  select * into c from resident_charges where source = 'transportation' and source_id = r.id;

  if not r.billable or r.status::text <> 'completed' or r.resident_id is null then
    if c.id is not null and c.status = 'pending' then delete from resident_charges where id = c.id; end if;
    perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
    return null;
  end if;

  select * into it from charge_items
   where organization_id = r.organization_id and source = 'transportation' and is_active
   order by sort_order, created_at limit 1;

  if c.id is null then
    insert into resident_charges (organization_id, resident_id, resident_name, source, source_id, charge_item_id,
        service_date, description, charge_code, unit, quantity, unit_price)
    values (r.organization_id, r.resident_id, coalesce(r.resident_name, 'Resident'), 'transportation', r.id, it.id,
        r.trip_date, rc_trip_description(r, it), it.charge_code, coalesce(it.unit, 'trip'),
        rc_trip_quantity(r, it), it.price);
  elsif c.status = 'pending' then
    update resident_charges set
        resident_id = r.resident_id, resident_name = coalesce(r.resident_name, resident_name),
        service_date = r.trip_date, description = rc_trip_description(r, it),
        quantity = case when manual_override then quantity else rc_trip_quantity(r, it) end
     where id = c.id;
  end if;
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
  return null;
end $$;
drop trigger if exists trg_rc_feed_trip on public.trips;
create trigger trg_rc_feed_trip after insert or update or delete on public.trips
  for each row execute function rc_feed_trip();

-- trips.billed_at is set only by the billing sync.
create or replace function public.trip_billed_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if billing_sync_on() or coalesce(auth.role(), '') <> 'authenticated' then return new; end if;
  if tg_op = 'INSERT' then new.billed_at := null;
  else new.billed_at := old.billed_at;
  end if;
  return new;
end $$;
drop trigger if exists trg_trip_billed_guard on public.trips;
create trigger trg_trip_billed_guard before insert or update on public.trips
  for each row execute function trip_billed_guard();

-- Billing sync also stamps trips.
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
  elsif new.source = 'transportation' then
    update trips set billed_at = case when new.status = 'billed' then coalesce(new.billed_at, now()) end
     where id = new.source_id and (billed_at is null) = (new.status = 'billed');
  end if;
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
  return null;
end $$;

-- Price-list changes recompute pending trip quantities too.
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

-- Price-list row for every community with Resident Charges (flat per trip until set).
insert into public.charge_items (organization_id, source, label, unit, sort_order)
select m.organization_id, 'transportation', 'Transportation', 'trip', 3
  from public.organization_modules m
 where m.module_key = 'resident_billing'
   and not exists (select 1 from public.charge_items c where c.organization_id = m.organization_id and c.source = 'transportation');
