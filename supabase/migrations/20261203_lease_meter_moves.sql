-- Leases drive meter moves (Robert, 2026-12-03): a move is entered once, in Property Management.
--
-- Before this, a lease (il_leases) and a meter move (meter_occupancies) were separate records, so a
-- move-in had to be typed in both places. Now:
--   * meters.il_unit_id links a resident-billed meter to its Property Management home. Matched
--     automatically (the meter resident's home location, else unit number + street, else unit number
--     within a street whose name starts the same, else "3134 Apt 25" style = apartment 25 on that
--     street); the rest are picked on Resident Charges -> Meter Moves (meter_link_unit()).
--   * Saving a lease writes the move on every resident-billed meter of that home
--     (lease_sync_meters()): the primary tenant moves in on the start date and out on the move-out
--     date (il_leases.termination_date, set when the lease is Terminated; else the end date of a
--     terminated lease). Drafts don't count. A utility the lease says the tenant doesn't pay
--     (tenant_pays_electric / gas / water) gets no move, so it isn't billed to them.
--   * A tenant already recorded on the meter (current residents, before leases were entered) is
--     linked to the lease, keeping their move-in, so entering leases for people who already live
--     there never changes their bills. A new tenant closes the previous occupant's stay on the
--     lease start date (the same-day changeover Meter Moves offers), unless that person is a
--     co-tenant on the lease.
--   * meter_occupancies.lease_id / lease_created / hand_edited: a move changed by hand on Meter Moves
--     is marked hand_edited and later lease edits leave it alone. Removing a lease, or turning it
--     back to Draft, removes the moves it created (unless billed or edited by hand) and unlinks
--     the ones it adopted.
--   * Meter Moves still works on its own for meters with no lease.
-- Billing reads only meter_occupancies, so there is one source either way.

-- ── Columns ──────────────────────────────────────────────────────────────────────
alter table public.meters
  add column if not exists il_unit_id uuid references public.il_units(id) on delete set null;
create index if not exists meters_il_unit on public.meters (il_unit_id);

alter table public.il_leases
  add column if not exists termination_date date;   -- already there in some environments

alter table public.meter_occupancies
  add column if not exists lease_id      uuid references public.il_leases(id) on delete set null,
  add column if not exists lease_created boolean not null default false,
  add column if not exists hand_edited   boolean not null default false;
create unique index if not exists meter_occupancies_meter_lease on public.meter_occupancies (meter_id, lease_id) where lease_id is not null;

-- A hand change on Meter Moves to a lease-linked move: later lease edits leave it alone.
create or replace function public.meter_occupancy_hand_edit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.lease_id is not null and coalesce(current_setting('elderloop.lease_sync', true), '') <> 'on'
     and (new.move_in, new.move_out, new.resident_id, new.meter_id) is distinct from (old.move_in, old.move_out, old.resident_id, old.meter_id) then
    new.hand_edited := true;
  end if;
  return new;
end $$;
drop trigger if exists trg_meter_occupancy_hand_edit on public.meter_occupancies;
create trigger trg_meter_occupancy_hand_edit before update on public.meter_occupancies
  for each row execute function meter_occupancy_hand_edit();

-- ── Does this lease's tenant pay this utility? ───────────────────────────────────
create or replace function public.lease_pays_utility(l public.il_leases, p_utility uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
           when u.name ~* 'electric' then coalesce(l.tenant_pays_electric, true)
           when u.name ~* 'gas'      then coalesce(l.tenant_pays_gas, true)
           when u.name ~* 'water|sewer' then coalesce(l.tenant_pays_water, true)
           else true end
    from utility_types u where u.id = p_utility
$$;

-- Take a lease's move off a meter: delete what it created (if not billed or hand edited), unlink what it adopted.
create or replace function public.lease_release_occupancy(p_occ uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o meter_occupancies;
begin
  select * into o from meter_occupancies where id = p_occ;
  if not found then return; end if;
  if o.lease_created and not o.hand_edited then
    begin
      delete from meter_occupancies where id = o.id;
      return;
    exception when others then null;   -- billed: keep it, just unlink
    end;
  end if;
  update meter_occupancies set lease_id = null, lease_created = false where id = o.id;
end $$;
revoke all on function public.lease_release_occupancy(uuid) from public, anon, authenticated;

-- ── Lease -> meter moves ─────────────────────────────────────────────────────────
create or replace function public.lease_sync_meters(p_lease uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_prev text := current_setting('elderloop.lease_sync', true);
  l     il_leases;
  t     il_tenants;
  v_res uuid;
  v_name text;
  v_out date;
  v_co  uuid[];
  m     record;
  o     meter_occupancies;
  x     record;
  v_keep uuid[] := '{}';
begin
  select * into l from il_leases where id = p_lease;
  if not found then return; end if;
  perform set_config('elderloop.lease_sync', 'on', true);

  select * into t from il_tenants where id = l.primary_tenant_id;
  v_res := t.resident_id;
  v_name := coalesce((select nullif(trim(coalesce(r.last_name, '') || ', ' || coalesce(r.first_name, '')), ',') from residents r where r.id = v_res),
                     nullif(trim(coalesce(t.last_name, '') || ', ' || coalesce(t.first_name, '')), ','), 'Tenant');
  v_out := case when l.termination_date is not null then l.termination_date
                when l.status = 'terminated' then l.end_date end;
  select coalesce(array_agg(tt.resident_id) filter (where tt.resident_id is not null), '{}') into v_co
    from il_lease_tenants lt join il_tenants tt on tt.id = lt.tenant_id where lt.lease_id = l.id;
  if v_res is not null then v_co := array_append(v_co, v_res); end if;

  for m in select me.id, me.utility_type_id from meters me
            where me.organization_id = l.organization_id and me.il_unit_id = l.unit_id
              and me.billing_type = 'revenue' and me.is_active loop
    if l.status = 'draft' or l.start_date is null or not lease_pays_utility(l, m.utility_type_id) then
      -- A move the lease created is released below. One it adopted (someone already living there) stays
      -- linked and untouched, so making the lease active again picks it back up with the right dates.
      select * into o from meter_occupancies where meter_id = m.id and lease_id = l.id and not lease_created;
      if found then v_keep := v_keep || o.id; end if;
      continue;
    end if;

    select * into o from meter_occupancies where meter_id = m.id and lease_id = l.id;
    if found then
      v_keep := v_keep || o.id;
      if o.hand_edited then continue; end if;
      if o.lease_created then
        -- The start date moved: whoever this lease moved out on the old start date moves out on the new
        -- one instead, and anyone still recorded there from before the new start date moves out then.
        if o.move_in is distinct from l.start_date then
          update meter_occupancies
             set move_out = l.start_date
           where meter_id = m.id and id <> o.id and lease_id is distinct from l.id and not hand_edited
             and move_out = o.move_in
             and (move_in is null or move_in < l.start_date);
        end if;
        update meter_occupancies
           set move_out = l.start_date
         where meter_id = m.id and id <> o.id and move_out is null
           and (move_in is null or move_in < l.start_date)
           and not (resident_id is not null and resident_id = any(v_co));
      end if;
      update meter_occupancies
         set resident_id = v_res, resident_name = v_name,
             move_in = case when o.lease_created then l.start_date else o.move_in end,
             move_out = v_out
       where id = o.id;
      continue;
    end if;

    -- Already recorded on the meter (e.g. a current resident whose lease is entered later): link it.
    select * into o from meter_occupancies
     where meter_id = m.id and lease_id is null
       and ((v_res is not null and resident_id = v_res) or lower(trim(resident_name)) = lower(v_name))
       and (move_out is null or move_out >= l.start_date)
     order by move_in desc nulls last, created_at desc limit 1;
    if found then
      update meter_occupancies set lease_id = l.id, lease_created = false, move_out = coalesce(v_out, move_out) where id = o.id;
      v_keep := v_keep || o.id;
      continue;
    end if;

    -- A new tenant: whoever is still recorded as living there moved out the day this lease starts.
    update meter_occupancies
       set move_out = l.start_date
     where meter_id = m.id and move_out is null
       and (move_in is null or move_in < l.start_date)
       and not (resident_id is not null and resident_id = any(v_co));

    insert into meter_occupancies (organization_id, meter_id, resident_id, resident_name, move_in, move_out, lease_id, lease_created)
    values (l.organization_id, m.id, v_res, v_name, l.start_date, v_out, l.id, true)
    returning * into o;
    v_keep := v_keep || o.id;
  end loop;

  -- This lease's moves on meters it no longer covers (draft, other home, utility not paid).
  for x in select id from meter_occupancies where lease_id = l.id and not (id = any(v_keep)) loop
    perform lease_release_occupancy(x.id);
  end loop;
  perform set_config('elderloop.lease_sync', coalesce(v_prev, ''), true);
end $$;
revoke all on function public.lease_sync_meters(uuid) from public, anon, authenticated;

create or replace function public.trg_lease_meter_sync()
returns trigger language plpgsql security definer set search_path = public as $$
declare x record; v_prev text := current_setting('elderloop.lease_sync', true);
begin
  if tg_op = 'DELETE' then
    perform set_config('elderloop.lease_sync', 'on', true);
    for x in select id from meter_occupancies where lease_id = old.id loop
      perform lease_release_occupancy(x.id);
    end loop;
    perform set_config('elderloop.lease_sync', coalesce(v_prev, ''), true);
    return old;
  end if;
  if tg_op = 'UPDATE' and (new.unit_id, new.primary_tenant_id, new.status, new.start_date, new.end_date, new.termination_date,
                           new.tenant_pays_electric, new.tenant_pays_gas, new.tenant_pays_water)
       is not distinct from (old.unit_id, old.primary_tenant_id, old.status, old.start_date, old.end_date, old.termination_date,
                             old.tenant_pays_electric, old.tenant_pays_gas, old.tenant_pays_water) then
    return null;
  end if;
  perform lease_sync_meters(new.id);
  return null;
end $$;
drop trigger if exists trg_lease_meter_sync on public.il_leases;
create trigger trg_lease_meter_sync after insert or update on public.il_leases
  for each row execute function trg_lease_meter_sync();
drop trigger if exists trg_lease_meter_release on public.il_leases;
create trigger trg_lease_meter_release before delete on public.il_leases
  for each row execute function trg_lease_meter_sync();

-- A meter linked to (or moved to) a home picks up that home's leases.
create or replace function public.trg_meter_unit_link()
returns trigger language plpgsql security definer set search_path = public as $$
declare x record;
begin
  if tg_op = 'UPDATE' and (new.il_unit_id, new.billing_type, new.is_active) is not distinct from (old.il_unit_id, old.billing_type, old.is_active) then
    return null;
  end if;
  for x in select id from il_leases
            where organization_id = new.organization_id
              and (unit_id = new.il_unit_id or (tg_op = 'UPDATE' and unit_id = old.il_unit_id) or id in (select lease_id from meter_occupancies where meter_id = new.id))
            order by start_date nulls first, created_at loop
    perform lease_sync_meters(x.id);
  end loop;
  return null;
end $$;
drop trigger if exists trg_meter_unit_link on public.meters;
create trigger trg_meter_unit_link after insert or update of il_unit_id, billing_type, is_active on public.meters
  for each row execute function trg_meter_unit_link();

-- ── Matching meters to homes ─────────────────────────────────────────────────────
create or replace function public.meters_match_units(p_org uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare m record; v_unit uuid; n integer := 0;
begin
  for m in select me.* from meters me where me.organization_id = p_org and me.il_unit_id is null and me.billing_type = 'revenue' loop
    v_unit := null;
    -- 1. the meter resident's home
    select case when count(*) = 1 then min(u.id::text)::uuid end into v_unit
      from il_units u join residents r on r.location_id = u.location_id
     where r.id = m.resident_id and u.organization_id = p_org and u.is_active;
    -- 2. unit number + street
    if v_unit is null then
      select case when count(*) = 1 then min(u.id::text)::uuid end into v_unit from il_units u
       where u.organization_id = p_org and u.is_active and lower(trim(u.unit_number)) = lower(trim(m.unit))
         and lower(trim(coalesce(u.building, ''))) = lower(trim(coalesce(m.building, '')));
    end if;
    -- 3. unit number in a building whose name starts with the meter's ("Northwoods" -> "Northwoods C-Building")
    if v_unit is null and coalesce(trim(m.building), '') <> '' then
      select case when count(*) = 1 then min(u.id::text)::uuid end into v_unit from il_units u
       where u.organization_id = p_org and u.is_active and lower(trim(u.unit_number)) = lower(trim(m.unit))
         and lower(u.building) like lower(trim(m.building)) || '%';
    end if;
    -- 4. "3134 Apt 25" = apartment 25 on that street
    if v_unit is null and m.unit ~* 'apt\.?\s*\S+$' then
      select case when count(*) = 1 then min(u.id::text)::uuid end into v_unit from il_units u
       where u.organization_id = p_org and u.is_active
         and lower(trim(u.unit_number)) = lower(substring(m.unit from '(?i)apt\.?\s*(\S+)$'))
         and lower(trim(coalesce(u.building, ''))) like lower(trim(coalesce(m.building, ''))) || '%';
    end if;
    if v_unit is not null then
      update meters set il_unit_id = v_unit where id = m.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.meters_match_units(uuid) from public, anon, authenticated;

-- Meter Moves: the homes to pick from, and linking a meter to one (same people who record moves).
create or replace function public.meter_unit_options()
returns table(id uuid, unit_number text, building text)
language sql stable security definer set search_path = public as $$
  select u.id, u.unit_number, u.building from il_units u
   where u.organization_id = get_my_org_id() and u.is_active and meter_moves_can_edit()
   order by u.building, u.unit_number
$$;
revoke all on function public.meter_unit_options() from public, anon;
grant execute on function public.meter_unit_options() to authenticated;

create or replace function public.meter_link_unit(p_meter uuid, p_unit uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not meter_moves_can_edit() then raise exception 'Not allowed to link meters to homes'; end if;
  if not exists (select 1 from meters where id = p_meter and organization_id = get_my_org_id()) then raise exception 'Meter not found'; end if;
  if p_unit is not null and not exists (select 1 from il_units where id = p_unit and organization_id = get_my_org_id()) then raise exception 'Home not found'; end if;
  perform set_config('elderloop.meter_link', 'on', true);
  update meters set il_unit_id = p_unit where id = p_meter;
  perform set_config('elderloop.meter_link', '', true);
  perform log_audit_event('METER_UNIT_LINKED', 'meters', p_meter::text, null, jsonb_build_object('il_unit_id', p_unit), null);
end $$;
revoke all on function public.meter_link_unit(uuid, uuid) from public, anon;
grant execute on function public.meter_link_unit(uuid, uuid) to authenticated;

-- The automatic meter updates (current resident kept in step with moves, a meter linked to a home) run
-- for whoever saved the move or lease: the business office or Property staff, who may have no Meters
-- write permission. role_view_only_guard lets just those through (flags set only inside those functions).
create or replace function public.role_view_only_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $fn$
declare m text := tg_argv[0];
begin
  if coalesce(auth.role(), '') <> 'authenticated' then return coalesce(new, old); end if;
  if is_portal_user() then return coalesce(new, old); end if;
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
$fn$;

-- Match every real community's meters now. The demo is left unlinked: its demo leases name tenants
-- who aren't the residents on its demo meters, so linking would move the demo's meter billing.
select public.meters_match_units(id) from public.organizations where not coalesce(is_demo, false);
