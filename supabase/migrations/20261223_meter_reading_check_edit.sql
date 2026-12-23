-- 2026-12-23: Meter reading check before billing + edit a reading in place (Robert, after the first
-- PointClickCare export with Randy).
--
-- meter_reading_edit(): fix a reading's number (and date) instead of removing it and taking a new one.
--   Same people as meter_reading_remove(): the person who took it, a Meters supervisor+, or the business
--   office (resident_billing edit); only while it isn't billed; a reason is required and logged
--   (audit METER_READING_EDITED with the old and new values). meter_reading_usage recounts usage and
--   trg_meter_reading_reshare re-prorates the charges; the next reading's previous_value follows the new
--   number when it was copied from the old one.
--
-- meter_reading_check(): every problem in the readings that are waiting to be billed (billed_at null) on
--   active resident-billed meters, for the Check readings screen and its AI review. Kinds:
--     fix:   duplicate, not_counted, same_number, not_linked, no_billing_id, missing, shared_meter_number
--     check: zero, high, low, nobody, moved_out
--     info:  rollover, no_photo
--   Meters view, Meters department, or Resident Charges view; mfa_ok().

create or replace function public.meter_reading_edit(p_reading uuid, p_value numeric, p_date date, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  r meter_readings%rowtype;
  v_prev_date date;
  v_next meter_readings%rowtype;
  v_date date := coalesce(p_date, (select reading_date from meter_readings where id = p_reading));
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
    raise exception 'Only the person who took this reading, a Meters supervisor or the business office can change it.'
      using errcode = '42501', hint = 'meter_edit';
  end if;
  if r.billed_at is not null or exists (
       select 1 from meter_reading_shares s join resident_charges c on c.source = 'meter' and c.source_id = s.id
        where s.reading_id = r.id and c.status = 'billed') then
    raise exception 'This reading has been billed, so it can''t be changed. Ask the business office.'
      using errcode = '42501', hint = 'meter_billed';
  end if;
  if p_value is null or p_value < 0 then
    raise exception 'Enter the number on the dial.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Say why the reading is being changed.' using errcode = '22023';
  end if;
  if v_date > current_date then
    raise exception 'The reading date can''t be in the future.' using errcode = '22023';
  end if;

  select reading_date into v_prev_date from meter_readings
   where meter_id = r.meter_id and id <> r.id and (reading_date, created_at) < (r.reading_date, r.created_at)
   order by reading_date desc, created_at desc limit 1;
  select * into v_next from meter_readings
   where meter_id = r.meter_id and id <> r.id and (reading_date, created_at) > (r.reading_date, r.created_at)
   order by reading_date, created_at limit 1;
  if v_prev_date is not null and v_date < v_prev_date then
    raise exception 'The date can''t be before the reading before it (%).', to_char(v_prev_date, 'Mon DD, YYYY') using errcode = '22023';
  end if;
  if v_next.id is not null and v_date > v_next.reading_date then
    raise exception 'The date can''t be after the reading after it (%).', to_char(v_next.reading_date, 'Mon DD, YYYY') using errcode = '22023';
  end if;
  if p_value = r.reading_value and v_date = r.reading_date then return; end if;

  perform log_audit_event('METER_READING_EDITED', 'meter_readings', r.id::text,
    jsonb_build_object('reading_value', r.reading_value, 'reading_date', r.reading_date, 'usage', r.usage),
    jsonb_build_object('reading_value', p_value, 'reading_date', v_date, 'meter_id', r.meter_id),
    trim(p_reason));

  update meter_readings set reading_value = p_value, reading_date = v_date where id = r.id;

  if v_next.id is not null and v_next.billed_at is null and v_next.previous_value is not distinct from r.reading_value then
    update meter_readings set previous_value = p_value where id = v_next.id;
  end if;
end $$;

revoke all on function public.meter_reading_edit(uuid, numeric, date, text) from public, anon;
grant execute on function public.meter_reading_edit(uuid, numeric, date, text) to authenticated;


create or replace function public.meter_reading_check()
returns table (kind text, severity text, meter_id uuid, reading_id uuid, home text, meter_number text,
               who text, detail text, reading_date date, reading_value numeric, previous_value numeric,
               usage numeric, avg_usage numeric, photo_url text, read_by_name text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_org uuid := get_my_org_id();
begin
  if auth.uid() is null or v_org is null or not (select mfa_ok()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not (t_member('meters') or can('meters', 'view') or can('resident_billing', 'view')) then
    raise exception 'You don''t have access to meter readings.' using errcode = '42501';
  end if;

  return query
  with mt as (
    select m.id, m.building || ' ' || m.unit as home_, m.meter_number as mno, coalesce(m.dial_digits, 5) as dial
      from meters m where m.organization_id = v_org and m.is_active and m.billing_type = 'revenue'),
  rd as (
    select r.id, r.meter_id, r.reading_date, r.reading_value, r.previous_value, r.usage, r.photo_url, r.read_by,
           mt.home_, mt.mno, mt.dial,
           (select x.reading_date from meter_readings x
             where x.meter_id = r.meter_id and x.id <> r.id and (x.reading_date, x.created_at) < (r.reading_date, r.created_at)
             order by x.reading_date desc, x.created_at desc limit 1) as prev_date,
           (select avg(h.u) from (select x.usage as u from meter_readings x
             where x.meter_id = r.meter_id and x.id <> r.id and x.usage > 0 and x.reading_date < r.reading_date
             order by x.reading_date desc limit 6) h) as av,
           (select count(*) from meter_readings x
             where x.meter_id = r.meter_id and x.id <> r.id and x.usage > 0 and x.reading_date < r.reading_date) as hist
      from meter_readings r join mt on mt.id = r.meter_id
     where r.billed_at is null),
  occ as (
    select rd.id as rid, o.resident_id, coalesce(o.resident_name, '?') as rname, res.resident_number, res.is_active as res_active, o.move_out
      from rd join meter_occupancies o on o.meter_id = rd.meter_id
       and (o.move_in is null or o.move_in <= rd.reading_date)
       and (o.move_out is null or rd.prev_date is null or o.move_out > rd.prev_date)
      left join residents res on res.id = o.resident_id),
  num as (select v, trim(to_char(v, 'FM9999999990.##')) as t from (select distinct reading_value as v from rd union select distinct previous_value from rd) z where v is not null),
  iss as (
    select 'duplicate'::text as k, 'fix'::text as s, rd.meter_id as mid, rd.id as rid,
           'This meter has ' || n.c || ' readings waiting to be billed. Keep the right one and remove the others.' as d
      from rd join (select meter_id, count(*) c from rd group by 1 having count(*) > 1) n on n.meter_id = rd.meter_id
    union all
    select 'not_counted', 'fix', rd.meter_id, rd.id,
           'Lower than the last reading (' || p.t || ') and too far off to be the meter rolling over, so nothing was counted. Check the photo and fix the number.'
      from rd join num p on p.v = rd.previous_value
     where rd.reading_value < rd.previous_value and coalesce(rd.usage, 0) = 0
    union all
    select 'same_number', 'fix', rd.meter_id, rd.id,
           'Almost the same number as ' || o2.home_ || ' (' || n2.t || '). One of them may be the wrong meter.'
      from rd join rd o2 on o2.meter_id <> rd.meter_id and abs(o2.reading_value - rd.reading_value) <= 5
      join num n2 on n2.v = o2.reading_value
    union all
    select 'zero', 'check', rd.meter_id, rd.id, 'Same number as the last reading, so no use was counted. Make sure it''s the right meter.'
      from rd where rd.previous_value is not null and rd.reading_value = rd.previous_value
    union all
    select 'high', 'check', rd.meter_id, rd.id,
           'Used ' || round(rd.usage) || ', about ' || round(rd.usage / rd.av, 1) || ' times the usual ' || round(rd.av) || '.'
      from rd where rd.hist >= 2 and rd.av > 0 and rd.usage > rd.av * 2
    union all
    select 'low', 'check', rd.meter_id, rd.id,
           'Used ' || round(rd.usage) || ', well under the usual ' || round(rd.av) || '.'
           || case when not exists (select 1 from occ where occ.rid = rd.id) then ' Nobody is on this meter, so that may be right.' else '' end
      from rd where rd.hist >= 2 and rd.av > 0 and rd.usage > 0 and rd.usage < rd.av * 0.3
    union all
    select 'rollover', 'info', rd.meter_id, rd.id,
           'Lower than the last reading (' || p.t || '), so it was counted as the meter rolling over. Check that every digit on the dial was read.'
      from rd join num p on p.v = rd.previous_value
     where rd.reading_value < rd.previous_value and rd.usage > 0
    union all
    select 'no_photo', 'info', rd.meter_id, rd.id, 'No photo of the dial.' from rd where rd.photo_url is null
    union all
    select 'nobody', 'check', rd.meter_id, rd.id,
           'Nobody is on this meter for this reading, so ' || round(rd.usage) || ' won''t be billed. Add the move-in on Meter Moves if someone lives here.'
      from rd where coalesce(rd.usage, 0) > 0 and not exists (select 1 from occ where occ.rid = rd.id)
    union all
    select 'not_linked', 'fix', rd.meter_id, rd.id,
           '"' || occ.rname || '" on this meter isn''t linked to a resident, so the charge has no billing ID. Pick the resident on Meter Moves.'
      from rd join occ on occ.rid = rd.id where occ.resident_id is null
    union all
    select 'no_billing_id', 'fix', rd.meter_id, rd.id,
           occ.rname || ' has no PointClickCare number. Add it on the Resident Numbers tab.'
      from rd join occ on occ.rid = rd.id where occ.resident_id is not null and coalesce(trim(occ.resident_number), '') = ''
    union all
    select 'moved_out', 'check', rd.meter_id, rd.id,
           occ.rname || ' is no longer an active resident but has no move-out date on this meter.'
      from rd join occ on occ.rid = rd.id where occ.resident_id is not null and occ.res_active is false and occ.move_out is null
    union all
    select 'missing', 'fix', mt.id, null::uuid, 'No reading yet this cycle.'
      from mt where exists (select 1 from rd) and not exists (select 1 from rd where rd.meter_id = mt.id)
    union all
    select 'shared_meter_number', 'fix', mt.id, null::uuid,
           'Meter number ' || mt.mno || ' is also on ' || (select string_agg(m2.home_, ', ') from mt m2 where m2.mno = mt.mno and m2.id <> mt.id) || '. Each meter should have its own number.'
      from mt where mt.mno is not null and trim(mt.mno) <> '' and exists (select 1 from mt m2 where m2.mno = mt.mno and m2.id <> mt.id)
  )
  select iss.k, iss.s, iss.mid, iss.rid, mt.home_, mt.mno,
         coalesce((select string_agg(distinct occ.rname, ' & ') from occ where occ.rid = iss.rid),
                  (select string_agg(coalesce(o.resident_name, '?'), ' & ') from meter_occupancies o where o.meter_id = iss.mid and o.move_out is null)),
         iss.d, rd.reading_date, rd.reading_value, rd.previous_value, rd.usage, round(rd.av, 1), rd.photo_url,
         (select trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')) from profiles p where p.id = rd.read_by)
    from iss join mt on mt.id = iss.mid left join rd on rd.id = iss.rid
   order by case iss.s when 'fix' then 1 when 'check' then 2 else 3 end, mt.home_, iss.k;
end $$;

revoke all on function public.meter_reading_check() from public, anon;
grant execute on function public.meter_reading_check() to authenticated;
