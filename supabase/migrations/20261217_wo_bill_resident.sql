-- Bill the resident from a work order (Danielle Geisz, Maranatha business office, 2026-12-17:
-- "When maintenance does work orders and they need to charge for labor, or parts. Is there a way
-- to create a bill within ElderLoop?").
--
-- The work order's close-out gets "Bill the resident": labor hours to bill and a parts amount to
-- bill (both default to the close-out numbers on screen, and either can be left blank). When the
-- job is Completed (status closed) with a resident on it, each becomes a Resident Charges row:
--   wo_labor  hours x the price-list rate (rounded like IL housekeeping, charge_hours())
--   wo_parts  1 x the parts amount entered on the work order
-- While a charge is pending it follows the work order (hours, amount, resident, unticked, reopened,
-- deleted). Once the business office exports a charge, the work order's billing fields are frozen.
-- Maintenance never needs Resident Charges access: wo_billing_status() tells the work order screen
-- whether its charges are waiting or billed. Nothing here writes to work_orders from billing.

alter table public.work_orders
  add column if not exists bill_resident     boolean not null default false,
  add column if not exists bill_hours        numeric check (bill_hours is null or bill_hours >= 0),
  add column if not exists bill_parts_amount numeric check (bill_parts_amount is null or bill_parts_amount >= 0),
  add column if not exists bill_note         text;

-- New sources.
alter table public.charge_items drop constraint if exists charge_items_source_check;
alter table public.charge_items add constraint charge_items_source_check
  check (source in ('il_cleaning', 'il_late_cancel', 'supply', 'transportation', 'meter', 'guest_stay', 'wo_labor', 'wo_parts', 'manual'));
alter table public.resident_charges drop constraint if exists resident_charges_source_check;
alter table public.resident_charges add constraint resident_charges_source_check
  check (source in ('il_cleaning', 'il_late_cancel', 'supply', 'transportation', 'meter', 'guest_stay', 'wo_labor', 'wo_parts', 'manual'));

-- Hours billed for a work order under a price-list item.
create or replace function public.rc_wo_hours(w public.work_orders, it public.charge_items)
returns numeric language sql stable as $$
  select charge_hours(coalesce(w.bill_hours, w.actual_hours, 0), it.rounding)
$$;

create or replace function public.rc_wo_description(w public.work_orders, p_label text)
returns text language sql stable as $$
  select p_label || ': work order #' || coalesce(w.wo_number::text, '') || ' ' || coalesce(w.title, '')
      || coalesce(' (' || nullif(trim(coalesce(w.bill_note, '')), '') || ')', '')
$$;

-- One charge row for one source: create, follow while pending, or remove when it no longer applies.
create or replace function public.rc_wo_upsert(w public.work_orders, p_source text, p_wanted boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  it charge_items;
  c  resident_charges;
  v_name text;
  v_qty numeric;
  v_price numeric;
begin
  select * into c from resident_charges where source = p_source and source_id = w.id;
  if not p_wanted then
    if c.id is not null and c.status = 'pending' then delete from resident_charges where id = c.id; end if;
    return;
  end if;

  select * into it from charge_items
   where organization_id = w.organization_id and source = p_source and is_active
   order by sort_order, created_at limit 1;
  select nullif(trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), '') into v_name
    from residents where id = w.resident_id;

  if p_source = 'wo_labor' then
    v_qty := rc_wo_hours(w, it); v_price := it.price;
  else
    v_qty := 1; v_price := w.bill_parts_amount;
  end if;

  if c.id is null then
    insert into resident_charges (organization_id, resident_id, resident_name, source, source_id, charge_item_id,
        service_date, description, charge_code, unit, quantity, unit_price)
    values (w.organization_id, w.resident_id, coalesce(v_name, 'Resident'), p_source, w.id, it.id,
        coalesce((w.completed_at at time zone 'America/Chicago')::date, current_date),
        rc_wo_description(w, coalesce(it.label, case when p_source = 'wo_labor' then 'Maintenance labor' else 'Maintenance supplies' end)),
        it.charge_code, case when p_source = 'wo_labor' then 'hour' else 'each' end, v_qty, v_price);
  elsif c.status = 'pending' then
    update resident_charges set
        resident_id = w.resident_id, resident_name = coalesce(v_name, resident_name),
        service_date = coalesce((w.completed_at at time zone 'America/Chicago')::date, service_date),
        description = rc_wo_description(w, coalesce(it.label, case when p_source = 'wo_labor' then 'Maintenance labor' else 'Maintenance supplies' end)),
        quantity = case when manual_override then quantity else v_qty end,
        unit_price = case when manual_override or p_source = 'wo_labor' then unit_price else v_price end
     where id = c.id;
  end if;
end $$;
revoke all on function public.rc_wo_upsert(public.work_orders, text, boolean) from public, anon, authenticated;

create or replace function public.rc_feed_work_order()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_prev_sync text := current_setting('elderloop.billing_sync', true);
  w public.work_orders;
  v_on boolean;
begin
  perform set_config('elderloop.billing_sync', 'on', true);
  if tg_op = 'DELETE' then
    delete from resident_charges where source in ('wo_labor', 'wo_parts') and source_id = old.id and status = 'pending';
    perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
    return null;
  end if;
  w := new;
  v_on := w.bill_resident and w.status::text = 'closed' and w.resident_id is not null;
  perform rc_wo_upsert(w, 'wo_labor', v_on and coalesce(w.bill_hours, w.actual_hours, 0) > 0);
  perform rc_wo_upsert(w, 'wo_parts', v_on and coalesce(w.bill_parts_amount, 0) > 0);
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
  return null;
end $$;
drop trigger if exists trg_rc_feed_work_order on public.work_orders;
create trigger trg_rc_feed_work_order after insert or update or delete on public.work_orders
  for each row execute function rc_feed_work_order();

-- Once a charge from this work order is billed, its billing fields (and resident) can't change,
-- and it can't be deleted.
create or replace function public.wo_bill_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if billing_sync_on() or coalesce(auth.role(), '') <> 'authenticated' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if exists (select 1 from resident_charges where source in ('wo_labor', 'wo_parts')
              and source_id = old.id and status = 'billed') then
    if tg_op = 'DELETE' then
      raise exception 'This work order has charges the business office already billed, so it can''t be deleted.'
        using errcode = '42501', hint = 'wo_billed';
    end if;
    if (new.bill_resident, new.bill_hours, new.bill_parts_amount, new.resident_id)
       is distinct from (old.bill_resident, old.bill_hours, old.bill_parts_amount, old.resident_id) then
      raise exception 'The business office already billed this work order''s charges. Ask them to change it in Resident Charges.'
        using errcode = '42501', hint = 'wo_billed';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists trg_wo_bill_guard on public.work_orders;
create trigger trg_wo_bill_guard before update or delete on public.work_orders
  for each row execute function wo_bill_guard();

-- What the work order screen shows: each charge's status, without opening Resident Charges.
create or replace function public.wo_billing_status(p_wo uuid)
returns table (source text, status text, quantity numeric, unit_price numeric, amount numeric)
language sql stable security definer set search_path = public as $$
  select c.source, c.status, c.quantity, c.unit_price, c.amount
    from resident_charges c join work_orders w on w.id = c.source_id
   where c.source in ('wo_labor', 'wo_parts') and c.source_id = p_wo
     and w.organization_id = get_my_org_id()
   order by c.source
$$;
revoke all on function public.wo_billing_status(uuid) from public, anon;
grant execute on function public.wo_billing_status(uuid) to authenticated;

-- Price-list changes recompute pending labor hours (rounding) and the rate; parts keep their amount.
create or replace function public.rc_apply_price()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_prev_sync text := current_setting('elderloop.billing_sync', true);
begin
  if not new.is_active or new.source = 'meter' then return null; end if;
  perform set_config('elderloop.billing_sync', 'on', true);
  update resident_charges c
     set charge_code = coalesce(new.charge_code, c.charge_code),
         unit_price  = case when new.source in ('supply', 'guest_stay', 'wo_parts') or new.price is null then c.unit_price else new.price end,
         unit        = case when new.source in ('il_cleaning', 'transportation') then new.unit else c.unit end,
         quantity    = case
                         when new.source = 'il_cleaning'
                           then coalesce((select rc_il_quantity(v, new) from il_cleaning_requests v where v.id = c.source_id), c.quantity)
                         when new.source = 'transportation'
                           then coalesce((select rc_trip_quantity(t, new) from trips t where t.id = c.source_id), c.quantity)
                         when new.source = 'wo_labor'
                           then coalesce((select rc_wo_hours(w, new) from work_orders w where w.id = c.source_id), c.quantity)
                         else c.quantity end,
         description = case when new.source = 'transportation'
                           then coalesce((select rc_trip_description(t, new) from trips t where t.id = c.source_id), c.description)
                           when new.source in ('wo_labor', 'wo_parts')
                           then coalesce((select rc_wo_description(w, new.label) from work_orders w where w.id = c.source_id), c.description)
                           else c.description end,
         charge_item_id = new.id
   where c.organization_id = new.organization_id and c.source = new.source and c.status = 'pending'
     and not c.manual_override and (c.charge_item_id is null or c.charge_item_id = new.id);
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
  return null;
end $$;

-- Price List rows for new communities too.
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
                 ('supply', 'Central Supply items', 'each', 2), ('transportation', 'Transportation', 'trip', 3),
                 ('wo_labor', 'Maintenance labor', 'hour', 6), ('wo_parts', 'Maintenance supplies', 'each', 7)) s(source, label, unit, sort)
   where not exists (select 1 from charge_items c where c.organization_id = p_org and c.source = s.source);
  insert into charge_items (organization_id, source, label, unit, utility_type_id, bill_from, sort_order)
  select distinct p_org, 'meter', u.name, 'usage', u.id, current_date, 4
    from meters m join utility_types u on u.id = m.utility_type_id
   where m.organization_id = p_org and m.billing_type = 'revenue'
     and not exists (select 1 from charge_items c where c.organization_id = p_org and c.source = 'meter' and c.utility_type_id = u.id);
  insert into charge_items (organization_id, source, label, unit, sort_order)
  select p_org, 'guest_stay', 'Guest stay', 'night', 5
   where exists (select 1 from str_rentals where organization_id = p_org)
     and not exists (select 1 from charge_items c where c.organization_id = p_org and c.source = 'guest_stay');
end $$;

-- Existing communities: the two rows, taking the code and rate from a matching hand-entry preset
-- (Maranatha: "Maintenance labor" LABOR $36/hr, "Maintenance supplies" Maint Supp).
insert into public.charge_items (organization_id, source, label, unit, charge_code, price, rounding, sort_order)
select m.organization_id, 'wo_labor', 'Maintenance labor', 'hour', p.charge_code, p.price, coalesce(p.rounding, 'exact'), 6
  from public.organization_modules m
  left join lateral (select charge_code, price, rounding from public.charge_items x
                      where x.organization_id = m.organization_id and x.source = 'manual' and x.is_active
                        and (x.label ilike 'maintenance labor%' or x.charge_code = 'LABOR')
                      order by x.sort_order limit 1) p on true
 where m.module_key = 'resident_billing' and m.is_enabled
   and not exists (select 1 from public.charge_items c where c.organization_id = m.organization_id and c.source = 'wo_labor');
insert into public.charge_items (organization_id, source, label, unit, charge_code, sort_order)
select m.organization_id, 'wo_parts', 'Maintenance supplies', 'each', p.charge_code, 7
  from public.organization_modules m
  left join lateral (select charge_code from public.charge_items x
                      where x.organization_id = m.organization_id and x.source = 'manual' and x.is_active
                        and (x.label ilike 'maintenance suppl%' or x.charge_code ilike 'maint supp%')
                      order by x.sort_order limit 1) p on true
 where m.module_key = 'resident_billing' and m.is_enabled
   and not exists (select 1 from public.charge_items c where c.organization_id = m.organization_id and c.source = 'wo_parts');
