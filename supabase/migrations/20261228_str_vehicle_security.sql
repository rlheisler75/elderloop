-- Guest stays: optional vehicle details, and what Security sees (Robert, 2026-12-28).
-- Security staff have no Property access, so they never read str_stays. security_guest_stays()
-- gives them only the rental, guest names, dates and vehicle for guests who are here now.
-- A stay leaves the list as soon as it is checked out.

alter table public.str_stays
  add column if not exists vehicle_year        integer,
  add column if not exists vehicle_make        text,
  add column if not exists vehicle_model       text,
  add column if not exists vehicle_plate_state text,
  add column if not exists vehicle_plate       text;

create or replace function public.security_guest_stays()
returns table (
  id uuid, rental_name text, guest_names text, guest_count integer,
  check_in date, check_out date, check_out_time time, status text,
  vehicle_year integer, vehicle_make text, vehicle_model text,
  vehicle_plate_state text, vehicle_plate text
)
language sql stable security definer set search_path to 'public'
as $function$
  select s.id, r.name, s.guest_names, s.guest_count,
         s.check_in, s.check_out, r.check_out_time, s.status,
         s.vehicle_year, s.vehicle_make, s.vehicle_model, s.vehicle_plate_state, s.vehicle_plate
    from str_stays s
    join str_rentals r on r.id = s.rental_id
   where s.organization_id = get_my_org_id()
     and not is_portal_user()
     and mfa_ok()
     and can('security', 'view')
     and s.kind = 'stay'
     and (s.status = 'checked_in'
          -- booked for today but nobody has pressed Check In yet
          or (s.status = 'confirmed'
              and (now() at time zone 'America/Chicago')::date between s.check_in and s.check_out))
   order by r.sort_order, r.name, s.check_in
$function$;

revoke all on function public.security_guest_stays() from public, anon;
grant execute on function public.security_guest_stays() to authenticated;
