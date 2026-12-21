-- Meter rollover (2026-12-21, Maranatha's December read).
-- A meter's dial shows a fixed number of digits (Maranatha's: 5). Past 99,999 it starts again at 0,
-- and the older readings (from Randy's records) carry the extra 100,000. A typed reading that is
-- lower than the one before used to count as 0 used. Now ElderLoop counts it as a rollover when the
-- usage that gives is believable for that meter; otherwise it stays 0 and the screens flag it.

alter table public.meters
  add column if not exists dial_digits smallint not null default 5
  check (dial_digits between 3 and 9);

comment on column public.meters.dial_digits is
  'Digits on the meter dial. A reading lower than the one before is counted as a rollover past 10^digits when the usage is believable.';

-- Usage between two readings, counting a rollover. Returns 0 for a lower reading that isn't a
-- believable rollover (a misread or a reading on the wrong meter), so nothing is billed by mistake.
create or replace function public.meter_usage_for(p_meter uuid, p_prev numeric, p_reading numeric, p_exclude uuid default null)
returns numeric
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_wrap numeric;
  v_use numeric;
  v_avg numeric;
  v_limit numeric;
begin
  if p_prev is null or p_reading is null then return null; end if;
  if p_reading >= p_prev then return p_reading - p_prev; end if;
  select power(10, coalesce(dial_digits, 5)) into v_wrap from meters where id = p_meter;
  v_wrap := coalesce(v_wrap, 100000);
  v_use := mod(mod(p_reading - p_prev, v_wrap) + v_wrap, v_wrap);
  -- Believable = no more than 5x this meter's recent normal use (last 12 readings that used
  -- something sensible); a meter with no history allows up to a tenth of the dial.
  select avg(u) into v_avg from (
    select usage u from meter_readings
     where meter_id = p_meter and usage > 0 and usage < v_wrap * 0.1
       and id is distinct from p_exclude
     order by reading_date desc, created_at desc limit 12) h;
  v_limit := coalesce(v_avg * 5, v_wrap * 0.1);
  if v_use <= v_limit then return v_use; end if;
  return 0;
end $$;

revoke all on function public.meter_usage_for(uuid, numeric, numeric, uuid) from public, anon;
grant execute on function public.meter_usage_for(uuid, numeric, numeric, uuid) to authenticated;

-- Server-side so every way a reading arrives (app, import) counts the same.
create or replace function public.meter_reading_usage()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.billed_at is not null then return new; end if;
  if tg_op = 'UPDATE' and (new.reading_value, new.previous_value) is not distinct from (old.reading_value, old.previous_value) then
    return new;
  end if;
  -- Always recount when there's a previous reading, so a changed previous_value (after a
  -- removed reading, see meter_reading_remove) fixes the usage too.
  if new.previous_value is not null then
    new.usage := meter_usage_for(new.meter_id, new.previous_value, new.reading_value, new.id);
    new.estimated_cost := case when new.rate_per_unit is not null then new.usage * new.rate_per_unit end;
  end if;
  return new;
end $$;

drop trigger if exists trg_meter_reading_usage on public.meter_readings;
create trigger trg_meter_reading_usage
  before insert or update of reading_value, previous_value on public.meter_readings
  for each row execute function public.meter_reading_usage();

-- Remove a reading saved by mistake (wrong meter, typo, entered twice), before it's billed.
-- Who: the person who took it, Meters supervisor+, or anyone who can bill resident charges.
-- The next reading on that meter is re-linked to the one before, so its usage is recounted.
-- Logged in audit_log as METER_READING_REMOVED with the old values.
create or replace function public.meter_reading_remove(p_reading uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r meter_readings%rowtype;
  v_next uuid;
begin
  select * into r from meter_readings where id = p_reading for update;
  if not found or r.organization_id is distinct from get_my_org_id() then
    raise exception 'Reading not found.' using errcode = 'P0002';
  end if;
  if not (select mfa_ok()) then
    raise exception 'Two-factor sign-in is required.' using errcode = '42501';
  end if;
  if not (r.read_by = auth.uid() and t_member('meters'))
     and not t_at_least('meters', 'supervisor')
     and not can('resident_billing', 'edit') then
    raise exception 'Only the person who took this reading, a Meters supervisor or the business office can remove it.'
      using errcode = '42501', hint = 'meter_remove';
  end if;
  if r.billed_at is not null or exists (
       select 1 from meter_reading_shares s join resident_charges c on c.source = 'meter' and c.source_id = s.id
        where s.reading_id = r.id and c.status = 'billed') then
    raise exception 'This reading has been billed, so it can''t be removed. Ask the business office.'
      using errcode = '42501', hint = 'meter_billed';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Say why the reading is being removed.' using errcode = '22023';
  end if;

  select id into v_next from meter_readings
   where meter_id = r.meter_id and id <> r.id
     and (reading_date, created_at) > (r.reading_date, r.created_at)
   order by reading_date, created_at limit 1;

  perform log_audit_event('METER_READING_REMOVED', 'meter_readings', r.id::text,
    jsonb_build_object('meter_id', r.meter_id, 'reading_date', r.reading_date, 'reading_value', r.reading_value,
                       'previous_value', r.previous_value, 'usage', r.usage, 'read_by', r.read_by, 'photo_url', r.photo_url),
    null, trim(p_reason));

  -- pending charges for its shares go with it (trg_meter_share_deleted)
  delete from meter_readings where id = r.id;

  if v_next is not null then
    update meter_readings set previous_value = r.previous_value
     where id = v_next and billed_at is null and previous_value is not distinct from r.reading_value;
  end if;
end $$;

revoke all on function public.meter_reading_remove(uuid, text) from public, anon;
grant execute on function public.meter_reading_remove(uuid, text) to authenticated;

-- Recount readings already saved as 0 used because they were lower than the one before
-- (not billed ones only). Misreads stay 0; the reshare trigger updates their charges.
update public.meter_readings r
   set usage = meter_usage_for(r.meter_id, r.previous_value, r.reading_value, r.id),
       estimated_cost = case when r.rate_per_unit is not null
                             then meter_usage_for(r.meter_id, r.previous_value, r.reading_value, r.id) * r.rate_per_unit end
 where r.billed_at is null
   and r.previous_value is not null
   and r.reading_value < r.previous_value
   and coalesce(r.usage, 0) = 0;
