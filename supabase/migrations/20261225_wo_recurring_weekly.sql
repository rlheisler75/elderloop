-- Recurring work orders: a Weekly option (pick the days) and the next job is
-- actually made. Paul Randolph (Maranatha Maintenance) asked 2026-12-24.
--
-- Before this, the Recurring Task box on a work order only saved its settings;
-- nothing ever created the next one (PM Schedules were the only thing that
-- repeated). Now, when a recurring work order is Completed or Cancelled, a copy
-- is opened on its next date. Untick Recurring Task to end the series.
-- [PM] work orders are skipped: their PM Schedule already makes the next one.

alter table public.work_orders
  add column if not exists recur_weekdays int[],          -- weekly: 0 = Sun … 6 = Sat
  add column if not exists recur_from_id  uuid references public.work_orders(id) on delete set null;

-- One follow-up per work order, so closing, reopening and closing again never doubles it.
create unique index if not exists work_orders_recur_from_once
  on public.work_orders (recur_from_id) where recur_from_id is not null;

alter table public.work_orders drop constraint if exists work_orders_recur_weekdays_ok;
alter table public.work_orders add constraint work_orders_recur_weekdays_ok
  check (recur_weekdays is null or recur_weekdays <@ array[0,1,2,3,4,5,6]);

-- The first date after p_from that fits the rule (null = rule incomplete).
create or replace function public.wo_recur_next_date(
  p_from date, p_type text, p_interval int, p_day int, p_month int, p_weekdays int[])
returns date
language plpgsql immutable
set search_path to 'public'
as $$
declare
  d   date;
  m   date;
  i   int;
begin
  if p_from is null then return null; end if;

  if p_type = 'interval' then
    if coalesce(p_interval, 0) < 1 then return null; end if;
    return p_from + p_interval;

  elsif p_type = 'weekly' then
    if coalesce(array_length(p_weekdays, 1), 0) = 0 then return null; end if;
    for i in 1..7 loop
      d := p_from + i;
      if extract(dow from d)::int = any (p_weekdays) then return d; end if;
    end loop;
    return null;

  elsif p_type = 'scheduled' then
    if p_day is null or p_day < 1 or p_day > 31 then return null; end if;
    -- this month, or the next month(s), or (with p_month) that month each year
    m := date_trunc('month', p_from)::date;
    for i in 0..24 loop
      if p_month is null or extract(month from m)::int = p_month then
        d := least(m + (p_day - 1), (m + interval '1 month' - interval '1 day')::date);
        if d > p_from then return d; end if;
      end if;
      m := (m + interval '1 month')::date;
    end loop;
    return null;
  end if;

  return null;
end;
$$;

create or replace function public.wo_recur_make_next()
returns trigger
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_today date := (now() at time zone 'America/Chicago')::date;
  v_next  date;
  v_new   uuid;
  v_chk   uuid;
  v_name  text;
begin
  if not new.is_recurring
     or new.status::text not in ('closed', 'cancelled')
     or old.status::text in ('closed', 'cancelled')
     or new.title like '[PM] %'
     or exists (select 1 from work_orders w where w.recur_from_id = new.id) then
    return new;
  end if;

  begin
    v_next := wo_recur_next_date(coalesce(new.due_date, v_today), new.recur_type,
                                 new.recur_interval_days, new.recur_day, new.recur_month, new.recur_weekdays);
    -- Closed late: skip ahead to the next date that isn't already past.
    while v_next is not null and v_next < v_today loop
      v_next := wo_recur_next_date(v_next, new.recur_type,
                                   new.recur_interval_days, new.recur_day, new.recur_month, new.recur_weekdays);
    end loop;
    if v_next is null then return new; end if;

    insert into work_orders (
      organization_id, title, description, category, subcategory, priority, status,
      unit, building, location_detail, location_id, location_path, resident_id,
      submitted_by, submitted_by_name, source, assigned_to, additional_assignees,
      due_date, scheduled_time, estimated_hours, asset_id, permission_to_enter,
      is_recurring, recur_type, recur_interval_days, recur_day, recur_month, recur_weekdays,
      recur_from_id
    ) values (
      new.organization_id, new.title, new.description, new.category, new.subcategory, new.priority, 'open',
      new.unit, new.building, new.location_detail, new.location_id, new.location_path, new.resident_id,
      new.submitted_by, new.submitted_by_name, new.source, new.assigned_to, new.additional_assignees,
      v_next, new.scheduled_time, new.estimated_hours, new.asset_id, new.permission_to_enter,
      true, new.recur_type, new.recur_interval_days, new.recur_day, new.recur_month, new.recur_weekdays,
      new.id
    ) returning id into v_new;

    insert into wo_activity (work_order_id, user_id, action, action_type)
    values (v_new, auth.uid(), 'Recurring work order: created from #' || new.wo_number, 'created');
    insert into wo_activity (work_order_id, user_id, action, action_type)
    values (new.id, auth.uid(),
            'Next recurring work order created for ' || to_char(v_next, 'FMMon FMDD, YYYY'), 'created');

    -- Same checklist, fresh copy of its current steps.
    select checklist_id, checklist_name into v_chk, v_name
      from work_order_checklist_items where work_order_id = new.id and checklist_id is not null limit 1;
    if v_chk is not null and exists (select 1 from wo_checklists c where c.id = v_chk and c.is_active) then
      select name into v_name from wo_checklists where id = v_chk;
      insert into work_order_checklist_items
        (work_order_id, organization_id, checklist_id, checklist_name, source_item_id, sort_order, label, item_type, unit)
      select v_new, new.organization_id, v_chk, v_name, i.id,
             row_number() over (order by i.sort_order, i.created_at, i.id),
             i.label, i.item_type, nullif(btrim(i.unit), '')
        from wo_checklist_items i where i.checklist_id = v_chk;
    end if;
  exception when others then
    -- never stop the close itself
    raise warning 'Recurring work order % not created: %', new.id, sqlerrm;
  end;

  return new;
end;
$$;

drop trigger if exists trg_wo_recur_make_next on public.work_orders;
create trigger trg_wo_recur_make_next
  after update of status on public.work_orders
  for each row execute function public.wo_recur_make_next();

revoke execute on function public.wo_recur_make_next() from public, anon, authenticated;
