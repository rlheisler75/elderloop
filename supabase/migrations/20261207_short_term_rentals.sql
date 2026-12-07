-- Short-term rentals (guest stays) in Property Management (Robert, 2026-12-07, for Brian at
-- Maranatha: "short-term rentals he wants to track and have resident and family be able to
-- request a stay with a calendar").
--
-- Robert's answers: the rentals are apartments (Maranatha: in Northwoods), so a rental can be
-- tied to an il_units row; billing must offer BOTH "bill the resident" (Resident Charges, PCC
-- export) and "paid outside ElderLoop"; staff approve every request (Nicky at Maranatha); and a
-- Housekeeping job is created for the planned check-out.
--
--   str_rentals   the guest apartments: rate per night, min/max nights, check-in/out times,
--                 whether the portals may request it, default billing.
--   str_stays     stays and blocked dates. A stay starts 'requested' (portal or staff) and staff
--                 confirm or decline it. check_out is the departure day: nights = check_out - check_in,
--                 so one guest may leave the day the next arrives. Confirmed / checked-in /
--                 checked-out stays and blocks can never overlap on one rental (exclusion constraint).
--   str_settings  who gets the "new request" bell (empty = Property managers, then Org Admins).
--
-- Turnover clean: while a stay is confirmed (or in progress) it owns one il_cleaning_requests row
-- (source 'guest_stay', booked for the check-out day at the rental's check-out time, no resident so
-- it is never charged). It follows date / rental changes and is cancelled if the stay is.
--
-- Billing: a stay billed to the resident becomes a Resident Charges row (source 'guest_stay',
-- nights x the stay's rate) once it is Checked out, like a completed trip. "Paid outside" stays
-- record paid_at instead. str_stays.billed_at is stamped only by the billing sync.
--
-- Portal: residents and family never read str_stays directly. They use str_portal_* functions:
-- the rentals open to them, the booked nights (no names), their resident's own stays, request, and
-- cancel a request that's still waiting. Decisions bell the requester and email them
-- (str_stay_emails -> send-guest-stay-email Edge Function, like work order status emails).

create extension if not exists btree_gist;

-- ── Tables ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.str_rentals (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  unit_id         uuid references public.il_units(id) on delete set null,
  name            text not null check (length(trim(name)) > 0),
  sleeps          int  not null default 2 check (sleeps between 1 and 20),
  nightly_rate    numeric(10,2) check (nightly_rate >= 0),
  min_nights      int  not null default 1 check (min_nights >= 1),
  max_nights      int  check (max_nights is null or max_nights >= min_nights),
  check_in_time   time not null default '15:00',
  check_out_time  time not null default '11:00',
  description     text,
  house_rules     text,
  portal_requests boolean not null default true,
  default_billing text not null default 'resident' check (default_billing in ('resident', 'outside', 'none')),
  is_active       boolean not null default true,
  sort_order      int not null default 0,
  created_by      uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists str_rentals_org_idx on public.str_rentals(organization_id);

create table if not exists public.str_stays (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations(id) on delete cascade,
  rental_id           uuid not null references public.str_rentals(id) on delete cascade,
  kind                text not null default 'stay' check (kind in ('stay', 'block')),
  status              text not null default 'requested'
                      check (status in ('requested', 'confirmed', 'checked_in', 'checked_out', 'declined', 'cancelled')),
  check_in            date not null,
  check_out           date not null,
  guest_names         text,
  guest_count         int check (guest_count between 1 and 20),
  guest_phone         text,
  request_notes       text,          -- from whoever asked (shown to them)
  staff_notes         text,          -- staff only, never in the portal or emails
  block_reason        text,
  resident_id         uuid references public.residents(id) on delete set null,
  resident_name       text,
  source              text not null default 'staff' check (source in ('staff', 'resident', 'family')),
  requested_by        uuid default auth.uid() references public.profiles(id) on delete set null,
  requested_by_name   text,
  requested_at        timestamptz not null default now(),
  nightly_rate        numeric(10,2) check (nightly_rate >= 0),
  nights              int generated always as (check_out - check_in) stored,
  total               numeric(10,2) generated always as (round(coalesce(nightly_rate, 0) * (check_out - check_in), 2)) stored,
  billing             text not null default 'resident' check (billing in ('resident', 'outside', 'none')),
  paid_at             timestamptz,   -- "paid outside ElderLoop" received
  paid_note           text,
  billed_at           timestamptz,   -- Resident Charges exported (billing sync only)
  decided_by          uuid references public.profiles(id) on delete set null,
  decided_by_name     text,
  decided_at          timestamptz,
  decline_reason      text,
  cancelled_at        timestamptz,
  cancelled_by        uuid references public.profiles(id) on delete set null,
  cancelled_by_name   text,
  cancel_reason       text,
  checked_in_at       timestamptz,
  checked_out_at      timestamptz,
  cleaning_request_id uuid references public.il_cleaning_requests(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint str_stays_dates check (check_out > check_in),
  constraint str_stays_no_overlap exclude using gist (rental_id with =, daterange(check_in, check_out) with &&)
    where (status in ('confirmed', 'checked_in', 'checked_out')) deferrable initially immediate
);
create index if not exists str_stays_org_dates_idx on public.str_stays(organization_id, check_in);
create index if not exists str_stays_resident_idx on public.str_stays(resident_id);
create index if not exists str_stays_status_idx on public.str_stays(organization_id, status);

create table if not exists public.str_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  notify_ids      uuid[] not null default '{}',
  updated_by      uuid references public.profiles(id) on delete set null,
  updated_at      timestamptz not null default now()
);

-- ── RLS (staff only; portals go through the functions below) ───────────────────────────
alter table public.str_rentals  enable row level security;
alter table public.str_stays    enable row level security;
alter table public.str_settings enable row level security;

do $$
declare t text;
begin
  foreach t in array array['str_rentals', 'str_stays', 'str_settings'] loop
    execute format('drop policy if exists %1$s_org on public.%1$s', t);
    execute format($p$create policy %1$s_org on public.%1$s for all to authenticated
      using (organization_id = (select get_my_org_id()) or (select get_my_role()) = 'super_admin')
      with check (organization_id = (select get_my_org_id()) or (select get_my_role()) = 'super_admin')$p$, t);
    execute format('drop policy if exists mfa_gate on public.%1$s', t);
    execute format($p$create policy mfa_gate on public.%1$s as restrictive for all to authenticated
      using ((select mfa_ok())) with check ((select mfa_ok()))$p$, t);
    execute format('drop policy if exists staff_only_no_portal on public.%1$s', t);
    execute format($p$create policy staff_only_no_portal on public.%1$s as restrictive for all to authenticated
      using (not (select is_portal_user())) with check (not (select is_portal_user()))$p$, t);
    execute format('drop policy if exists tier_sel on public.%1$s', t);
    execute format($p$create policy tier_sel on public.%1$s as restrictive for select to authenticated
      using ((not (select my_org_tiered())) or (select t_member('property_management')))$p$, t);
  end loop;
end $$;

-- Rentals and the notice list: Property managers. Stays: anyone in Property.
drop policy if exists tier_ins on public.str_rentals;
create policy tier_ins on public.str_rentals as restrictive for insert to authenticated
  with check ((not (select my_org_tiered())) or (select t_at_least('property_management', 'manager')));
drop policy if exists tier_upd on public.str_rentals;
create policy tier_upd on public.str_rentals as restrictive for update to authenticated
  using ((not (select my_org_tiered())) or (select t_at_least('property_management', 'manager')));
drop policy if exists tier_del on public.str_rentals;
create policy tier_del on public.str_rentals as restrictive for delete to authenticated
  using ((not (select my_org_tiered())) or (select t_at_least('property_management', 'manager')));

drop policy if exists tier_ins on public.str_settings;
create policy tier_ins on public.str_settings as restrictive for insert to authenticated
  with check ((not (select my_org_tiered())) or (select t_at_least('property_management', 'manager')));
drop policy if exists tier_upd on public.str_settings;
create policy tier_upd on public.str_settings as restrictive for update to authenticated
  using ((not (select my_org_tiered())) or (select t_at_least('property_management', 'manager')));

drop policy if exists tier_ins on public.str_stays;
create policy tier_ins on public.str_stays as restrictive for insert to authenticated
  with check ((not (select my_org_tiered())) or (select t_member('property_management')));
drop policy if exists tier_upd on public.str_stays;
create policy tier_upd on public.str_stays as restrictive for update to authenticated
  using ((not (select my_org_tiered())) or (select t_member('property_management')));
drop policy if exists tier_del on public.str_stays;
create policy tier_del on public.str_stays as restrictive for delete to authenticated
  using ((not (select my_org_tiered())) or (select t_at_least('property_management', 'manager')));

grant select, insert, update, delete on public.str_rentals, public.str_stays to authenticated;
grant select, insert, update on public.str_settings to authenticated;

-- ── Helpers ────────────────────────────────────────────────────────────────────────────
create or replace function public.str_unit_label(p_unit uuid)
returns text language sql stable security definer set search_path = public as $$
  select nullif(trim(coalesce(building || ' ', '') || coalesce(unit_number, '')), '') from il_units where id = p_unit
$$;

create or replace function public.str_my_name()
returns text language sql stable security definer set search_path = public as $$
  select nullif(trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), '') from profiles where id = auth.uid()
$$;

-- "Mon DD–Mon DD" (same month: "Mar 4–6")
create or replace function public.str_range_label(p_in date, p_out date)
returns text language sql immutable as $$
  select case when date_trunc('month', p_in) = date_trunc('month', p_out)
              then to_char(p_in, 'Mon FMDD') || U&'\2013' || to_char(p_out, 'FMDD')
              else to_char(p_in, 'Mon FMDD') || U&' \2013 ' || to_char(p_out, 'Mon FMDD') end
$$;

-- Who hears about new requests: the community's list, else Property managers, else Org Admins
create or replace function public.str_notify_recipients(p_org uuid)
returns setof uuid language plpgsql stable security definer set search_path = public as $$
declare ids uuid[];
begin
  select notify_ids into ids from str_settings where organization_id = p_org;
  if coalesce(array_length(ids, 1), 0) > 0 then
    return query select p.id from profiles p where p.id = any(ids) and p.organization_id = p_org and p.is_active;
    return;
  end if;
  return query select distinct s.profile_id from staff_department_roles s join profiles p on p.id = s.profile_id
    where s.department = 'property' and s.level::text in ('manager', 'administrator') and p.organization_id = p_org and p.is_active;
  if found then return; end if;
  return query select p.id from profiles p where p.organization_id = p_org and p.role = 'org_admin' and p.is_active;
end $$;
revoke all on function public.str_notify_recipients(uuid) from public, anon, authenticated;

-- ── Stay rules, stamps and the turnover clean (before) ─────────────────────────────────
create or replace function public.str_stay_before()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r       str_rentals;
  v_me    text := str_my_name();
  v_live  boolean;
  v_label text;
  v_hk    il_cleaning_requests;
begin
  select * into r from str_rentals where id = new.rental_id;
  if r.id is null or r.organization_id <> new.organization_id then
    raise exception 'That rental is not in this community.' using errcode = '22023';
  end if;
  new.updated_at := now();

  if tg_op = 'INSERT' then
    if new.kind = 'block' then
      new.status := 'confirmed'; new.billing := 'none'; new.nightly_rate := null;
      new.resident_id := null; new.resident_name := null;
    else
      if new.nightly_rate is null then new.nightly_rate := r.nightly_rate; end if;
    end if;
    if new.resident_id is not null and new.resident_name is null then
      select last_name || ', ' || first_name into new.resident_name from residents where id = new.resident_id;
    end if;
    if new.requested_by_name is null then new.requested_by_name := v_me; end if;
    if new.status in ('confirmed', 'checked_in', 'checked_out') and new.kind = 'stay' then
      new.decided_by := auth.uid(); new.decided_by_name := v_me; new.decided_at := now();
    end if;
  else
    -- billed_at belongs to the billing sync
    if not billing_sync_on() and coalesce(auth.role(), '') = 'authenticated' then
      new.billed_at := old.billed_at;
    end if;
    if old.billed_at is not null and not billing_sync_on() and coalesce(auth.role(), '') = 'authenticated'
       and (new.check_in, new.check_out, new.nightly_rate, new.billing, new.resident_id, new.status)
           is distinct from (old.check_in, old.check_out, old.nightly_rate, old.billing, old.resident_id, old.status) then
      raise exception 'This stay is already billed (exported from Resident Charges), so its dates, rate and billing can''t change.'
        using errcode = '42501';
    end if;
    new.kind := old.kind;
    if new.resident_id is distinct from old.resident_id then
      new.resident_name := (select last_name || ', ' || first_name from residents where id = new.resident_id);
    end if;
    if new.status is distinct from old.status then
      if new.status in ('confirmed', 'declined') and old.status = 'requested' then
        new.decided_by := auth.uid(); new.decided_by_name := v_me; new.decided_at := now();
      elsif new.status = 'cancelled' then
        new.cancelled_at := now(); new.cancelled_by := auth.uid(); new.cancelled_by_name := v_me;
      elsif new.status = 'checked_in' then
        new.checked_in_at := coalesce(new.checked_in_at, now());
      elsif new.status = 'checked_out' then
        new.checked_in_at := coalesce(new.checked_in_at, now());
        new.checked_out_at := now();
      end if;
      if new.status = 'confirmed' and old.status = 'checked_in' then new.checked_in_at := null; end if;
      if new.status in ('confirmed', 'checked_in') and old.status = 'checked_out' then new.checked_out_at := null; end if;
    end if;
  end if;
  if new.kind = 'stay' and new.billing <> 'outside' then new.paid_at := null; end if;

  -- Turnover clean for the planned check-out
  v_live := new.kind = 'stay' and new.status in ('confirmed', 'checked_in', 'checked_out');
  if new.cleaning_request_id is not null then
    select * into v_hk from il_cleaning_requests where id = new.cleaning_request_id;
  end if;
  v_label := 'Guest stay: ' || r.name;

  perform set_config('elderloop.str_sync', 'on', true);
  if v_live then
    if v_hk.id is null or v_hk.status = 'cancelled' then
      insert into il_cleaning_requests (organization_id, resident_id, resident_name, unit, requested_by, request_notes,
          status, booked_date, booked_time, source, requested_by_name, requested_date)
      values (new.organization_id, null, v_label, str_unit_label(r.unit_id), auth.uid(),
          'Turnover clean after guest check-out' || coalesce(' (' || nullif(trim(new.guest_names), '') || ')', ''),
          'booked', new.check_out, r.check_out_time, 'guest_stay', 'Short-Term Rentals', new.check_out)
      returning * into v_hk;
      new.cleaning_request_id := v_hk.id;
    elsif v_hk.status in ('pending', 'booked')
          and (v_hk.booked_date is distinct from new.check_out or v_hk.resident_name is distinct from v_label) then
      update il_cleaning_requests
         set booked_date = new.check_out, requested_date = new.check_out,
             booked_time = case when v_hk.booked_date is distinct from new.check_out then r.check_out_time else booked_time end,
             resident_name = v_label, unit = str_unit_label(r.unit_id), updated_at = now()
       where id = v_hk.id;
    end if;
  elsif v_hk.id is not null and v_hk.status in ('pending', 'booked') then
    update il_cleaning_requests
       set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(),
           cancelled_by_name = coalesce(v_me, 'Short-Term Rentals'),
           cancel_reason = 'Guest stay ' || case new.status when 'declined' then 'declined' else 'cancelled' end,
           late_cancel = false, updated_at = now()
     where id = v_hk.id;
  end if;
  perform set_config('elderloop.str_sync', '', true);
  return new;
end $$;
drop trigger if exists trg_str_stay_before on public.str_stays;
create trigger trg_str_stay_before before insert or update on public.str_stays
  for each row execute function str_stay_before();

-- A guest-stay turnover clean is never charged to anyone
create or replace function public.rc_feed_il_cleaning()
returns trigger language plpgsql security definer set search_path = public as $function$
declare
  v_prev_sync text := current_setting('elderloop.billing_sync', true);
  it charge_items;
  q  numeric;
  c  resident_charges;
begin
  if new.source = 'guest_stay' then return null; end if;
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
end $function$;

-- ── Resident Charges ───────────────────────────────────────────────────────────────────
alter table public.charge_items drop constraint if exists charge_items_source_check;
alter table public.charge_items add constraint charge_items_source_check
  check (source in ('il_cleaning', 'il_late_cancel', 'supply', 'transportation', 'meter', 'guest_stay', 'manual'));
alter table public.charge_items drop constraint if exists charge_items_unit_check;
alter table public.charge_items add constraint charge_items_unit_check
  check (unit in ('hour', 'visit', 'each', 'trip', 'mile', 'usage', 'night'));
alter table public.resident_charges drop constraint if exists resident_charges_source_check;
alter table public.resident_charges add constraint resident_charges_source_check
  check (source in ('il_cleaning', 'il_late_cancel', 'supply', 'transportation', 'meter', 'guest_stay', 'manual'));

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
  -- Guest stays, once the community has a short-term rental (price comes from the stay)
  insert into charge_items (organization_id, source, label, unit, sort_order)
  select p_org, 'guest_stay', 'Guest stay', 'night', 5
   where exists (select 1 from str_rentals where organization_id = p_org)
     and not exists (select 1 from charge_items c where c.organization_id = p_org and c.source = 'guest_stay');
end $$;
revoke all on function public.billing_price_list_ensure(uuid) from public, anon, authenticated;

create or replace function public.trg_price_list_on_rental()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform billing_price_list_ensure(new.organization_id);
  return null;
end $$;
drop trigger if exists trg_price_list_on_rental on public.str_rentals;
create trigger trg_price_list_on_rental after insert on public.str_rentals
  for each row execute function trg_price_list_on_rental();

create or replace function public.rc_guest_stay_description(s public.str_stays, it public.charge_items)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(it.label, 'Guest stay') || ': ' || coalesce((select name from str_rentals where id = s.rental_id), 'Guest rental')
      || ', ' || str_range_label(s.check_in, s.check_out)
      || coalesce(' (' || nullif(trim(s.guest_names), '') || ')', '')
$$;

create or replace function public.rc_feed_guest_stay()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_prev_sync text := current_setting('elderloop.billing_sync', true);
  it charge_items;
  c  resident_charges;
  s  public.str_stays;
begin
  perform set_config('elderloop.billing_sync', 'on', true);
  if tg_op = 'DELETE' then
    delete from resident_charges where source = 'guest_stay' and source_id = old.id and status = 'pending';
    perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
    return null;
  end if;
  s := new;
  select * into c from resident_charges where source = 'guest_stay' and source_id = s.id;

  if s.kind <> 'stay' or s.billing <> 'resident' or s.status <> 'checked_out' or s.resident_id is null then
    if c.id is not null and c.status = 'pending' then delete from resident_charges where id = c.id; end if;
    perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
    return null;
  end if;

  select * into it from charge_items
   where organization_id = s.organization_id and source = 'guest_stay' and is_active
   order by sort_order, created_at limit 1;

  if c.id is null then
    insert into resident_charges (organization_id, resident_id, resident_name, source, source_id, charge_item_id,
        service_date, description, charge_code, unit, quantity, unit_price)
    values (s.organization_id, s.resident_id, coalesce(s.resident_name, 'Resident'), 'guest_stay', s.id, it.id,
        s.check_out, rc_guest_stay_description(s, it), it.charge_code, 'night', s.nights, s.nightly_rate);
  elsif c.status = 'pending' then
    update resident_charges set
        resident_id = s.resident_id, resident_name = coalesce(s.resident_name, resident_name),
        service_date = s.check_out, description = rc_guest_stay_description(s, it),
        quantity = case when manual_override then quantity else s.nights end,
        unit_price = case when manual_override then unit_price else s.nightly_rate end
     where id = c.id;
  end if;
  perform set_config('elderloop.billing_sync', coalesce(v_prev_sync, ''), true);
  return null;
end $$;
drop trigger if exists trg_rc_feed_guest_stay on public.str_stays;
create trigger trg_rc_feed_guest_stay after insert or update or delete on public.str_stays
  for each row execute function rc_feed_guest_stay();

-- The billing sync also stamps guest stays
create or replace function public.rc_sync_sources()
returns trigger language plpgsql security definer set search_path = public as $function$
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
  elsif new.source = 'guest_stay' then
    update str_stays set billed_at = case when new.status = 'billed' then coalesce(new.billed_at, now()) end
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
end $function$;

-- ── Bells and emails ───────────────────────────────────────────────────────────────────
create table if not exists public.str_stay_emails (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  stay_id          uuid not null references public.str_stays(id) on delete cascade,
  status           text not null check (status in ('confirmed', 'declined', 'cancelled')),
  recipient_id     uuid not null references public.profiles(id) on delete cascade,
  changed_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  email_claimed_at timestamptz,
  emailed_at       timestamptz,
  email_error      text
);
create index if not exists str_stay_emails_pending on public.str_stay_emails (created_at) where email_claimed_at is null;
alter table public.str_stay_emails enable row level security;
revoke all on public.str_stay_emails from anon, authenticated;

create or replace function public.str_stay_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_rental text;
  v_body   text;
  v_link   text := '/app/property-management?tab=rentals';
  v_portal boolean;
begin
  if new.kind <> 'stay' then return null; end if;
  select name into v_rental from str_rentals where id = new.rental_id;
  v_body := v_rental || U&' \00B7 ' || str_range_label(new.check_in, new.check_out)
    || coalesce(U&' \00B7 ' || nullif(trim(new.guest_names), ''), '');

  if tg_op = 'INSERT' then
    if new.status = 'requested' then
      insert into push_notifications (org_id, recipient_id, title, body, category, link)
      select new.organization_id, x, 'Guest stay request',
             v_body || coalesce(U&' \00B7 from ' || new.requested_by_name, ''), 'general', v_link
        from str_notify_recipients(new.organization_id) x
       where x is distinct from new.requested_by;
    end if;
    return null;
  end if;

  if new.status is not distinct from old.status or new.requested_by is null
     or new.requested_by is not distinct from auth.uid() then
    return null;
  end if;
  if not ((old.status = 'requested' and new.status in ('confirmed', 'declined'))
          or (old.status in ('requested', 'confirmed') and new.status = 'cancelled')) then
    return null;
  end if;

  v_portal := new.source in ('resident', 'family');
  insert into push_notifications (org_id, recipient_id, title, body, category, link)
  values (new.organization_id, new.requested_by,
    case new.status when 'confirmed' then 'Guest stay approved' when 'declined' then 'Guest stay declined' else 'Guest stay cancelled' end,
    v_body || case when new.status = 'declined' then coalesce(U&' \00B7 ' || nullif(trim(new.decline_reason), ''), '')
                   when new.status = 'cancelled' then coalesce(U&' \00B7 ' || nullif(trim(new.cancel_reason), ''), '') else '' end,
    'general', case when v_portal then null else v_link end);

  -- Email whoever asked (the function checks their email setting); a problem never blocks the save
  begin
    insert into str_stay_emails (organization_id, stay_id, status, recipient_id, changed_by)
    values (new.organization_id, new.id, new.status, new.requested_by, auth.uid());
    perform net.http_post(
      url := 'https://zrijcrzlyndnudflhbls.supabase.co/functions/v1/send-guest-stay-email',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'edge_function_anon_key')),
      body := '{}'::jsonb);
  exception when others then
    raise warning 'str_stay_notify email: %', sqlerrm;
  end;
  return null;
end $$;
revoke execute on function public.str_stay_notify() from public, anon, authenticated;
drop trigger if exists trg_str_stay_notify on public.str_stays;
create trigger trg_str_stay_notify after insert or update on public.str_stays
  for each row execute function str_stay_notify();

-- ── Portal functions ───────────────────────────────────────────────────────────────────
-- May the caller (resident or family login) act for this resident?
create or replace function public.str_portal_can(p_resident uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case get_my_role()
    when 'resident' then exists (select 1 from residents where id = p_resident and profile_id = auth.uid())
    when 'family'   then exists (select 1 from family_resident_links where resident_id = p_resident and family_user_id = auth.uid())
    else false end
$$;

create or replace function public.str_portal_rentals()
returns table (id uuid, name text, unit_label text, sleeps int, nightly_rate numeric, min_nights int, max_nights int,
               check_in_time time, check_out_time time, description text, house_rules text)
language sql stable security definer set search_path = public as $$
  select r.id, r.name, str_unit_label(r.unit_id), r.sleeps,
         case when r.default_billing = 'none' then null else r.nightly_rate end,
         r.min_nights, r.max_nights, r.check_in_time, r.check_out_time, r.description, r.house_rules
    from str_rentals r
   where r.organization_id = get_my_org_id() and r.is_active and r.portal_requests
     and get_my_role() in ('resident', 'family')
   order by r.sort_order, r.name
$$;

-- Booked nights (no names): confirmed / in-progress stays and blocked dates
create or replace function public.str_portal_busy(p_from date, p_to date)
returns table (rental_id uuid, check_in date, check_out date)
language sql stable security definer set search_path = public as $$
  select s.rental_id, s.check_in, s.check_out
    from str_stays s join str_rentals r on r.id = s.rental_id
   where s.organization_id = get_my_org_id() and get_my_role() in ('resident', 'family')
     and r.is_active and r.portal_requests
     and s.status in ('confirmed', 'checked_in', 'checked_out')
     and daterange(s.check_in, s.check_out) && daterange(p_from, p_to)
$$;

create or replace function public.str_portal_my_stays(p_resident uuid)
returns table (id uuid, rental_name text, check_in date, check_out date, nights int, guest_names text, guest_count int,
               status text, nightly_rate numeric, total numeric, billing text, decline_reason text, cancel_reason text,
               request_notes text, requested_by_name text, requested_at timestamptz, check_in_time time, check_out_time time)
language sql stable security definer set search_path = public as $$
  select s.id, r.name, s.check_in, s.check_out, s.nights, s.guest_names, s.guest_count, s.status,
         case when s.billing = 'none' then null else s.nightly_rate end,
         case when s.billing = 'none' then null else s.total end,
         s.billing, s.decline_reason, s.cancel_reason, s.request_notes, s.requested_by_name, s.requested_at,
         r.check_in_time, r.check_out_time
    from str_stays s join str_rentals r on r.id = s.rental_id
   where s.resident_id = p_resident and s.kind = 'stay' and str_portal_can(p_resident)
   order by s.check_in desc
$$;

create or replace function public.str_portal_request(p_rental uuid, p_resident uuid, p_check_in date, p_check_out date,
    p_guest_names text, p_guest_count int, p_guest_phone text, p_notes text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  r     str_rentals;
  v_id  uuid;
  today date := (now() at time zone 'America/Chicago')::date;
  n     int := p_check_out - p_check_in;
  v_role text := get_my_role();
begin
  if v_role not in ('resident', 'family') or not str_portal_can(p_resident) then
    raise exception 'You can only request a stay for your own resident.' using errcode = '42501';
  end if;
  select * into r from str_rentals where id = p_rental and organization_id = get_my_org_id() and is_active and portal_requests;
  if r.id is null then raise exception 'That rental is not available to request.' using errcode = '22023'; end if;
  if p_check_in is null or p_check_out is null or n < 1 then
    raise exception 'Please pick an arrival day and a departure day after it.' using errcode = '22023';
  end if;
  if p_check_in <= today then raise exception 'Please pick an arrival day from tomorrow on.' using errcode = '22023'; end if;
  if p_check_in > today + 365 then raise exception 'Stays can be requested up to a year ahead.' using errcode = '22023'; end if;
  if n < r.min_nights then
    raise exception 'This rental needs at least % night%.', r.min_nights, case when r.min_nights = 1 then '' else 's' end using errcode = '22023';
  end if;
  if r.max_nights is not null and n > r.max_nights then
    raise exception 'This rental can be booked for up to % night%.', r.max_nights, case when r.max_nights = 1 then '' else 's' end using errcode = '22023';
  end if;
  if coalesce(p_guest_count, 1) < 1 or coalesce(p_guest_count, 1) > r.sleeps then
    raise exception 'This rental sleeps up to %.', r.sleeps using errcode = '22023';
  end if;
  if nullif(trim(coalesce(p_guest_names, '')), '') is null then
    raise exception 'Please enter the guests'' names.' using errcode = '22023';
  end if;
  if exists (select 1 from str_stays s where s.rental_id = r.id and s.status in ('confirmed', 'checked_in', 'checked_out')
               and daterange(s.check_in, s.check_out) && daterange(p_check_in, p_check_out)) then
    raise exception 'Some of those nights are already booked. Please pick other days.' using errcode = '22023';
  end if;

  insert into str_stays (organization_id, rental_id, kind, status, check_in, check_out, guest_names, guest_count,
      guest_phone, request_notes, resident_id, source, requested_by, requested_by_name, nightly_rate, billing)
  values (r.organization_id, r.id, 'stay', 'requested', p_check_in, p_check_out, trim(p_guest_names), coalesce(p_guest_count, 1),
      nullif(trim(coalesce(p_guest_phone, '')), ''), nullif(trim(coalesce(p_notes, '')), ''), p_resident, v_role, auth.uid(),
      str_my_name() || case v_role when 'family' then ' (Family)' else ' (Resident)' end,
      r.nightly_rate, r.default_billing)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.str_portal_cancel(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare s str_stays;
begin
  select * into s from str_stays where id = p_id;
  if s.id is null or s.kind <> 'stay' or not str_portal_can(s.resident_id) then
    raise exception 'Stay not found.' using errcode = '42501';
  end if;
  if s.status <> 'requested' then
    raise exception 'This stay is already approved. Please call the office to change or cancel it.' using errcode = '22023';
  end if;
  update str_stays set status = 'cancelled', cancel_reason = nullif(trim(coalesce(p_reason, '')), '') where id = p_id;
end $$;

revoke all on function public.str_portal_can(uuid), public.str_portal_rentals(), public.str_portal_busy(date, date),
  public.str_portal_my_stays(uuid), public.str_portal_request(uuid, uuid, date, date, text, int, text, text),
  public.str_portal_cancel(uuid, text), public.str_unit_label(uuid), public.str_my_name() from public, anon;
grant execute on function public.str_portal_can(uuid), public.str_portal_rentals(), public.str_portal_busy(date, date),
  public.str_portal_my_stays(uuid), public.str_portal_request(uuid, uuid, date, date, text, int, text, text),
  public.str_portal_cancel(uuid, text), public.str_unit_label(uuid), public.str_my_name() to authenticated;

-- ── Guards on the new tables ───────────────────────────────────────────────────────────
-- The Administrator (NHA) reads but doesn't write; view-only Property job roles can't write.
do $$
declare t text;
begin
  foreach t in array array['str_rentals', 'str_stays', 'str_settings'] loop
    execute format('drop trigger if exists trg_nha_write_guard on public.%1$s', t);
    execute format($p$create trigger trg_nha_write_guard before insert or update or delete on public.%1$s
      for each row when (not billing_sync_on()) execute function nha_write_guard('records')$p$, t);
    execute format('drop trigger if exists trg_role_view_only on public.%1$s', t);
    execute format($p$create trigger trg_role_view_only before insert or update or delete on public.%1$s
      for each row execute function role_view_only_guard('property_management')$p$, t);
  end loop;
end $$;

-- Two server-side syncs write rows outside the caller's own module, so the view-only guard lets
-- them through: the Resident Charges billing sync (it stamps billed_at on trips, guest stays...;
-- the business office needn't have those modules), and a guest stay moving or cancelling its own
-- turnover clean (elderloop.str_sync, set only inside str_stay_before).
create or replace function public.role_view_only_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare m text := tg_argv[0];
begin
  if coalesce(auth.role(), '') <> 'authenticated' then return coalesce(new, old); end if;
  if is_portal_user() then return coalesce(new, old); end if;
  if billing_sync_on() then return coalesce(new, old); end if;
  if m = 'housekeeping' and current_setting('elderloop.str_sync', true) = 'on' then return coalesce(new, old); end if;
  if m = 'central_supply' and current_setting('elderloop.supply_issue', true) = 'on' then return coalesce(new, old); end if;
  if m = 'meters' and tg_op = 'UPDATE' and (current_setting('elderloop.meter_occ_sync', true) = 'on'
                                            or current_setting('elderloop.meter_link', true) = 'on') then
    return new;
  end if;
  if tg_nargs > 1 and tg_argv[1] = 'requests' and tg_op = 'INSERT' then return new; end if;
  if tg_nargs > 1 and tg_argv[1] = 'maintenance' and il_maintenance_access() then return coalesce(new, old); end if;
  if not (can(m, 'create') or can(m, 'edit') or can(m, 'approve') or can(m, 'delete') or can(m, 'settings') or can(m, 'costs')) then
    raise exception 'You have view-only access to this module. Ask your Org Admin if you need to make changes.'
      using errcode = '42501', hint = 'role_view_only';
  end if;
  return coalesce(new, old);
end;
$function$;

-- ── Demo reset shifts guest stays (all together, so the no-overlap rule holds) ─────────
do $$
declare d text := pg_get_functiondef('public.reset_demo_dates'::regproc);
begin
  if position('str_stays' in d) = 0 then
    d := replace(d, E'  UPDATE organizations\n  SET demo_last_reset = CURRENT_DATE',
      E'  SET CONSTRAINTS str_stays_no_overlap DEFERRED;\n  UPDATE str_stays SET\n    check_in  = check_in  + v_drift,\n    check_out = check_out + v_drift,\n    requested_at   = requested_at + (v_drift || '' days'')::interval,\n    decided_at     = CASE WHEN decided_at     IS NOT NULL THEN decided_at     + (v_drift || '' days'')::interval END,\n    checked_in_at  = CASE WHEN checked_in_at  IS NOT NULL THEN checked_in_at  + (v_drift || '' days'')::interval END,\n    checked_out_at = CASE WHEN checked_out_at IS NOT NULL THEN checked_out_at + (v_drift || '' days'')::interval END\n  WHERE organization_id = p_org_id;\n\n  UPDATE organizations\n  SET demo_last_reset = CURRENT_DATE');
    if position('str_stays' in d) = 0 then raise exception 'reset_demo_dates: anchor not found'; end if;
    execute d;
  end if;
end $$;

-- ── Price List changes never overwrite a stay's nightly rate ───────────────────────
do $$
declare d text := pg_get_functiondef('public.rc_apply_price'::regproc);
begin
  if position('guest_stay' in d) = 0 then
    execute replace(d, $a$case when new.source = 'supply' or new.price is null$a$,
                       $a$case when new.source in ('supply', 'guest_stay') or new.price is null$a$);
  end if;
end $$;

-- Maranatha: Nicky approves requests (applied by hand 2026-12-07)
-- insert into str_settings (organization_id, notify_ids) values ('3fbc9080-8a4f-481d-afac-744ad0d40f59', array['6728f93b-59b5-41fc-b917-e5f818652e7c'::uuid]);
