-- IL housekeeping in the resident and family portals (Robert 2026-11-30): residents and their
-- family can request cleaning (already possible), see the visits Housekeeping has booked for
-- them (one-off and recurring) and cancel one. A cancel less than 24 hours before the visit is
-- recorded as late_cancel, so the business office can decide whether to charge for it.
--
-- Portal users still can't read il_cleaning_requests rows beyond their own submissions (the
-- rows carry staff-only fields: completion notes for the office, hours, billing). They get
-- what they need from il_portal_visits() and il_portal_schedules(), and cancel through
-- il_portal_cancel_visit().

alter table public.il_cleaning_requests
  add column if not exists cancelled_at      timestamptz,
  add column if not exists cancelled_by      uuid references public.profiles(id) on delete set null,
  add column if not exists cancelled_by_name text,
  add column if not exists cancel_reason     text,
  add column if not exists late_cancel       boolean not null default false;

-- Visits for a resident the portal user may see: upcoming and pending, plus the last 60 days.
create or replace function public.il_portal_visits(p_resident uuid)
returns table (id uuid, booked_date date, booked_time time, duration_hours numeric, status text,
               request_notes text, recurring boolean, late_cancel boolean, cancelled_by_name text,
               created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select v.id, v.booked_date, v.booked_time, v.duration_hours, v.status::text,
         case when v.schedule_id is null then v.request_notes end,
         v.schedule_id is not null, v.late_cancel, v.cancelled_by_name, v.created_at
    from il_cleaning_requests v
   where is_portal_user() and portal_can_see_resident(p_resident)
     and v.resident_id = p_resident
     and (v.status = 'pending' or v.booked_date is null
          or v.booked_date >= (now() at time zone 'America/Chicago')::date - 60)
   order by v.booked_date nulls first, v.booked_time
$$;
revoke all on function public.il_portal_visits(uuid) from public, anon;
grant execute on function public.il_portal_visits(uuid) to authenticated;

-- The resident's recurring schedules (pattern only; no housekeeper or staff notes).
create or replace function public.il_portal_schedules(p_resident uuid)
returns table (id uuid, frequency text, weekdays smallint[], month_weeks smallint[], year_month smallint,
               visit_time time, duration_hours numeric, start_date date, end_date date)
language sql stable security definer set search_path = public as $$
  select s.id, s.frequency, s.weekdays, s.month_weeks, s.year_month, s.visit_time, s.duration_hours,
         s.start_date, s.end_date
    from il_cleaning_schedules s
   where is_portal_user() and portal_can_see_resident(p_resident)
     and s.resident_id = p_resident and s.is_active
     and (s.end_date is null or s.end_date >= (now() at time zone 'America/Chicago')::date)
   order by s.start_date
$$;
revoke all on function public.il_portal_schedules(uuid) from public, anon;
grant execute on function public.il_portal_schedules(uuid) to authenticated;

-- Cancel one visit from the portal. Returns true when it was a late cancel (under 24 hours).
create or replace function public.il_portal_cancel_visit(p_id uuid, p_reason text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v      il_cleaning_requests;
  starts timestamptz;
  late   boolean := false;
  who    text;
  kind   text;
  r      record;
begin
  if not is_portal_user() then raise exception 'Only the resident or their family can cancel here.' using errcode = '42501'; end if;
  select * into v from il_cleaning_requests where id = p_id for update;
  if v.id is null or not portal_can_see_resident(v.resident_id) then raise exception 'Visit not found.'; end if;
  if v.status not in ('pending', 'booked') then raise exception 'This visit can''t be cancelled now.'; end if;

  if v.booked_date is not null then
    starts := (v.booked_date + coalesce(v.booked_time, time '08:00')) at time zone 'America/Chicago';
    if starts < now() then raise exception 'This visit has already started.'; end if;
    late := v.status = 'booked' and starts - now() < interval '24 hours';
  end if;

  select trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), role::text into who, kind
    from profiles where id = auth.uid();
  who := coalesce(who, '') || case when kind = 'family' then ' (Family)' else ' (Resident)' end;

  update il_cleaning_requests
     set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(), cancelled_by_name = who,
         cancel_reason = nullif(left(trim(coalesce(p_reason, '')), 300), ''), late_cancel = late,
         updated_at = now()
   where id = p_id;

  -- Bell the assigned housekeeper, else Housekeeping supervisors and managers.
  if v.booked_date is not null then
    for r in
      select p.id from profiles p
       where p.organization_id = v.organization_id and p.is_active
         and (p.id = v.assigned_to
              or (v.assigned_to is null and p.role::text not in ('family', 'resident', 'sales_rep', 'corporate', 'super_admin', 'org_admin', 'ceo')
                  and can_user(p.id, 'housekeeping', 'approve')))
    loop
      insert into push_notifications (org_id, recipient_id, title, body, category, link)
      values (v.organization_id, r.id,
              case when late then 'IL cleaning cancelled (late)' else 'IL cleaning cancelled' end,
              v.resident_name || ' cancelled the ' || to_char(v.booked_date, 'Dy Mon DD')
                || coalesce(' ' || to_char(v.booked_time, 'FMHH12:MI AM'), '') || ' cleaning'
                || case when late then ', less than 24 hours ahead.' else '.' end,
              'housekeeping', '/app/housekeeping');
    end loop;
  end if;
  return late;
end $$;
revoke all on function public.il_portal_cancel_visit(uuid, text) from public, anon;
grant execute on function public.il_portal_cancel_visit(uuid, text) to authenticated;
