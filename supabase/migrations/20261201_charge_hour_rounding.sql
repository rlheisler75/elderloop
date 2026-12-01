-- Hour rounding for per-hour charges (Robert 2026-11-30: "they don't bill for part of an hour; if the
-- housekeeper is there 1.5 it is billed at 2. Can we have a setting to round up or down or exact?").
-- charge_items.rounding: exact | up | down | nearest (to a whole hour). Applies when the item is
-- priced per hour. Maranatha rounds up.

alter table public.charge_items
  add column if not exists rounding text not null default 'exact'
  check (rounding in ('exact', 'up', 'down', 'nearest'));

create or replace function public.charge_hours(p_hours numeric, p_rounding text)
returns numeric language sql immutable as $$
  select case coalesce(p_rounding, 'exact')
    when 'up'      then ceil(p_hours)
    when 'down'    then greatest(floor(p_hours), case when p_hours > 0 then 1 else 0 end)
    when 'nearest' then greatest(round(p_hours), case when p_hours > 0 then 1 else 0 end)
    else p_hours
  end
$$;

-- IL visit quantity for a price-list item: hours (rounded) when priced per hour, else 1.
create or replace function public.rc_il_quantity(v public.il_cleaning_requests, it public.charge_items)
returns numeric language sql stable as $$
  select case when coalesce(it.unit, 'hour') = 'hour'
              then charge_hours(coalesce(v.actual_hours, v.duration_hours, 1), it.rounding)
              else 1 end
$$;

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

  if new.status = 'cancelled' and new.late_cancel then
    select * into it from charge_items
     where organization_id = new.organization_id and source = 'il_late_cancel' and is_active
     order by sort_order, created_at limit 1;
    insert into resident_charges (organization_id, resident_id, resident_name, source, source_id, charge_item_id,
        service_date, description, charge_code, unit, quantity, unit_price)
    values (new.organization_id, new.resident_id, coalesce(new.resident_name, 'Resident'), 'il_late_cancel', new.id, it.id,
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
  q := rc_il_quantity(new, it);

  if c.id is null then
    insert into resident_charges (organization_id, resident_id, resident_name, source, source_id, charge_item_id,
        service_date, description, charge_code, unit, quantity, unit_price, status, billed_at)
    values (new.organization_id, new.resident_id, coalesce(new.resident_name, 'Resident'), 'il_cleaning', new.id, it.id,
        coalesce(new.booked_date, (new.completed_at at time zone 'America/Chicago')::date, current_date),
        coalesce(it.label, 'IL housekeeping') || coalesce(': ' || nullif(trim(new.services_performed), ''), ''),
        it.charge_code, coalesce(it.unit, 'hour'), q, it.price,
        case when new.billed then 'billed' else 'pending' end,
        case when new.billed then coalesce(new.billed_at, now()) end);
  elsif c.status = 'pending' then
    update resident_charges set
        resident_id = new.resident_id, resident_name = coalesce(new.resident_name, resident_name),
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

-- A price-list change also recomputes IL quantities (unit or rounding) on pending charges.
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
         unit        = case when new.source = 'il_cleaning' then new.unit else c.unit end,
         quantity    = case when new.source = 'il_cleaning'
                            then coalesce((select rc_il_quantity(v, new) from il_cleaning_requests v where v.id = c.source_id), c.quantity)
                            else c.quantity end,
         charge_item_id = new.id
   where c.organization_id = new.organization_id and c.source = new.source and c.status = 'pending'
     and not c.manual_override and (c.charge_item_id is null or c.charge_item_id = new.id);
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
  return null;
end $$;

update public.charge_items set rounding = 'up'
 where source = 'il_cleaning'
   and organization_id = (select id from public.organizations where name = 'Maranatha Village');
