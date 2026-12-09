-- Short-term rentals: Brian Miller's answers (email 2026-12-09) and Robert's decisions.
--
--  1. The resident agrees before a stay goes on their bill. A stay billed to a resident that the
--     resident didn't ask for themselves (family request, or staff entering a phone call) waits
--     for the resident's OK: in the resident portal (str_portal_resident_ok), or staff record it
--     after asking them in person or by phone. It can't be approved and never becomes a Resident
--     Charge until then. ("We don't want a family booking and putting it on grandma's tab.")
--  2. Request questions: reason for the visit, how they heard about the rental, guest email, and
--     "Would you like a tour of our apartments?" A yes creates a Marketing lead.
--  3. Rules and conduct: one community-wide text (str_settings.rules_text) shown on every request,
--     which must be agreed to (str_stays.rules_agreed_at).
--  4. Entry instructions (door codes): str_rentals.arrival_instructions + a per-stay note. Shown
--     in the portal from the day before arrival through check-out, and emailed the day before
--     arrival (pg_cron 'str-arrival-emails') to whoever asked and the guest's email; staff can
--     send them now from the stay.
--  5. Online payment: organizations.online_payment_url (Admin Panel → Org Settings), shown on
--     stays paid outside ElderLoop and in the approval email.
-- Rates are already set by each community on the rental (Property manager).

-- ── Columns ──────────────────────────────────────────────────────────────────────────
alter table public.organizations add column if not exists online_payment_url text;
alter table public.organizations drop constraint if exists organizations_online_payment_url_check;
alter table public.organizations add constraint organizations_online_payment_url_check
  check (online_payment_url is null or (online_payment_url ~* '^https://[^\s]+$' and length(online_payment_url) <= 500));

alter table public.str_rentals add column if not exists arrival_instructions text
  check (arrival_instructions is null or length(arrival_instructions) <= 4000);
alter table public.str_settings add column if not exists rules_text text
  check (rules_text is null or length(rules_text) <= 20000);

alter table public.str_stays
  add column if not exists guest_email          text check (guest_email is null or (guest_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(guest_email) <= 254)),
  add column if not exists visit_reason         text check (visit_reason is null or length(visit_reason) <= 500),
  add column if not exists heard_about          text check (heard_about is null or length(heard_about) <= 200),
  add column if not exists wants_tour           boolean not null default false,
  add column if not exists tour_contact_name    text check (tour_contact_name is null or length(tour_contact_name) <= 200),
  add column if not exists tour_lead_id         uuid references public.leads(id) on delete set null,
  add column if not exists rules_agreed_at      timestamptz,
  add column if not exists arrival_note         text check (arrival_note is null or length(arrival_note) <= 2000),
  add column if not exists resident_ok          text not null default 'not_needed'
                                                check (resident_ok in ('not_needed', 'pending', 'approved', 'declined')),
  add column if not exists resident_ok_at       timestamptz,
  add column if not exists resident_ok_by       uuid references public.profiles(id) on delete set null,
  add column if not exists resident_ok_by_name  text,
  add column if not exists resident_ok_method   text check (resident_ok_method is null or resident_ok_method in ('self', 'portal', 'staff', 'before')),
  add column if not exists resident_ok_note     text check (resident_ok_note is null or length(resident_ok_note) <= 500);

-- Existing stays: what was already approved stays approved; open requests wait for the resident.
update public.str_stays set
  resident_ok = case
    when source = 'resident' then 'approved'
    when status in ('confirmed', 'checked_in', 'checked_out') then 'approved'
    when status = 'requested' then 'pending'
    else 'not_needed' end,
  resident_ok_method = case when source = 'resident' then 'self'
    when status in ('confirmed', 'checked_in', 'checked_out') then 'before' end,
  resident_ok_at = case when source = 'resident' or status in ('confirmed', 'checked_in', 'checked_out') then coalesce(decided_at, requested_at) end
 where kind = 'stay' and billing = 'resident' and resident_id is not null and resident_ok = 'not_needed';

-- ── Resident OK, tour lead (before insert / update) ────────────────────────────────────
create or replace function public.str_stay_ok_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_needs  boolean := new.kind = 'stay' and new.billing = 'resident' and new.resident_id is not null;
  v_portal text := coalesce(current_setting('elderloop.str_resident_ok', true), '');
  v_me     text := str_my_name();
  v_staff  boolean := not is_portal_user();
  v_first  text;
  v_last   text;
  v_lead   uuid;
  v_rental text;
begin
  if billing_sync_on() then return new; end if;

  if not v_needs then
    new.resident_ok := 'not_needed';
    new.resident_ok_at := null; new.resident_ok_by := null; new.resident_ok_by_name := null;
    new.resident_ok_method := null; new.resident_ok_note := null;
  elsif tg_op = 'INSERT' then
    if new.source = 'resident' then
      new.resident_ok := 'approved'; new.resident_ok_method := 'self';
      new.resident_ok_at := now(); new.resident_ok_by := auth.uid(); new.resident_ok_by_name := v_me;
    elsif v_staff and new.resident_ok = 'approved' then
      new.resident_ok_method := 'staff';
      new.resident_ok_at := now(); new.resident_ok_by := auth.uid(); new.resident_ok_by_name := v_me;
    else
      new.resident_ok := 'pending';
      new.resident_ok_at := null; new.resident_ok_by := null; new.resident_ok_by_name := null; new.resident_ok_method := null;
    end if;
  else
    -- a new resident, or newly billed to the resident: ask again (unless staff record the OK now)
    if old.resident_ok = 'not_needed' or new.resident_id is distinct from old.resident_id then
      if not (v_staff and new.resident_ok = 'approved' and new.resident_ok is distinct from old.resident_ok) then
        new.resident_ok := 'pending';
      end if;
    end if;
    if new.resident_ok is distinct from old.resident_ok or new.resident_ok = 'pending' then
      if new.resident_ok in ('approved', 'declined') then
        if v_portal = 'portal' then
          new.resident_ok_method := 'portal';
        elsif v_staff then
          new.resident_ok_method := 'staff';
        else
          raise exception 'Only the resident or the office can answer this.' using errcode = '42501';
        end if;
        new.resident_ok_at := now(); new.resident_ok_by := auth.uid(); new.resident_ok_by_name := v_me;
      else
        new.resident_ok_at := null; new.resident_ok_by := null; new.resident_ok_by_name := null;
        new.resident_ok_method := null; new.resident_ok_note := null;
      end if;
    else
      -- the stamps belong to this trigger
      new.resident_ok_at := old.resident_ok_at; new.resident_ok_by := old.resident_ok_by;
      new.resident_ok_by_name := old.resident_ok_by_name; new.resident_ok_method := old.resident_ok_method;
    end if;
  end if;

  if v_needs and new.resident_ok <> 'approved' and new.status in ('confirmed', 'checked_in', 'checked_out')
     and (tg_op = 'INSERT' or new.status is distinct from old.status or new.resident_ok is distinct from old.resident_ok
          or new.resident_id is distinct from old.resident_id or new.billing is distinct from old.billing) then
    raise exception '% hasn''t agreed to put this stay on their bill yet. Record their OK after asking them, or change Payment to paid to the office or no charge.',
      coalesce((select first_name || ' ' || last_name from residents where id = new.resident_id), 'The resident')
      using errcode = '22023';
  end if;

  -- Tour request -> Marketing lead (once)
  if new.kind = 'stay' and new.wants_tour and new.tour_lead_id is null
     and (tg_op = 'INSERT' or not old.wants_tour) then
    v_first := split_part(trim(coalesce(nullif(trim(new.tour_contact_name), ''), new.guest_names, 'Guest')), ' ', 1);
    v_last  := nullif(trim(substr(trim(coalesce(nullif(trim(new.tour_contact_name), ''), new.guest_names, 'Guest')), length(v_first) + 1)), '');
    select name into v_rental from str_rentals where id = new.rental_id;
    insert into leads (organization_id, first_name, last_name, email, phone, status, source_detail, inquiry_date, notes)
    values (new.organization_id, coalesce(nullif(v_first, ''), 'Guest'), coalesce(v_last, '(guest stay)'), new.guest_email, new.guest_phone,
            'new', 'Guest stay tour request', (now() at time zone 'America/Chicago')::date,
            'Asked for a tour of our apartments while booking a guest stay at ' || coalesce(v_rental, 'a guest apartment')
            || ', ' || str_range_label(new.check_in, new.check_out) || '. Guests: ' || coalesce(new.guest_names, '-') || '.')
    returning id into v_lead;
    insert into lead_activities (organization_id, lead_id, activity_type, subject, body, completed_at)
    values (new.organization_id, v_lead, 'note', 'Wants a tour (guest stay request)',
            'Staying ' || str_range_label(new.check_in, new.check_out) || ' at ' || coalesce(v_rental, 'a guest apartment')
            || coalesce('. Reason for visit: ' || nullif(trim(new.visit_reason), ''), '') || '.', now());
    new.tour_lead_id := v_lead;
  end if;
  return new;
end $$;
revoke execute on function public.str_stay_ok_guard() from public, anon, authenticated;
drop trigger if exists trg_str_stay_ok_guard on public.str_stays;
create trigger trg_str_stay_ok_guard before insert or update on public.str_stays
  for each row execute function str_stay_ok_guard();

-- ── Bells for the resident's OK ────────────────────────────────────────────────────────
create or replace function public.str_stay_ok_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_body text;
  v_res  record;
begin
  if new.kind <> 'stay' then return null; end if;
  v_body := (select name from str_rentals where id = new.rental_id) || U&' \00B7 ' || str_range_label(new.check_in, new.check_out)
    || coalesce(U&' \00B7 ' || nullif(trim(new.guest_names), ''), '');

  -- Ask the resident (their own portal login, if they have one)
  if new.resident_ok = 'pending' and new.status = 'requested'
     and (tg_op = 'INSERT' or old.resident_ok is distinct from 'pending') then
    select r.profile_id, p.is_active into v_res
      from residents r left join profiles p on p.id = r.profile_id where r.id = new.resident_id;
    if v_res.profile_id is not null and coalesce(v_res.is_active, false) and v_res.profile_id is distinct from new.requested_by then
      insert into push_notifications (org_id, recipient_id, title, body, category, link)
      values (new.organization_id, v_res.profile_id, 'A guest stay needs your OK',
              v_body || coalesce(U&' \00B7 asked by ' || new.requested_by_name, '')
              || case when new.total > 0 then U&' \00B7 $' || to_char(new.total, 'FM999990.00') || ' on your bill' else '' end,
              'general', null);
    end if;
  end if;

  -- Tell the office and whoever asked when the resident answers
  if tg_op = 'UPDATE' and new.resident_ok in ('approved', 'declined') and new.resident_ok is distinct from old.resident_ok
     and new.resident_ok_method = 'portal' then
    insert into push_notifications (org_id, recipient_id, title, body, category, link)
    select new.organization_id, x,
           case new.resident_ok when 'approved' then 'Resident OK''d a guest stay' else 'Resident said no to a guest stay charge' end,
           v_body, 'general', '/app/property-management?tab=rentals'
      from str_notify_recipients(new.organization_id) x;
    if new.requested_by is not null and new.requested_by is distinct from new.resident_ok_by then
      insert into push_notifications (org_id, recipient_id, title, body, category, link)
      values (new.organization_id, new.requested_by,
              case new.resident_ok when 'approved' then 'Guest stay: the resident said OK' else 'Guest stay: the resident said no to the charge' end,
              v_body || case when new.resident_ok = 'declined' then U&' \00B7 the office will be in touch' else '' end,
              'general', null);
    end if;
  end if;
  return null;
end $$;
revoke execute on function public.str_stay_ok_notify() from public, anon, authenticated;
drop trigger if exists trg_str_stay_ok_notify on public.str_stays;
create trigger trg_str_stay_ok_notify after insert or update on public.str_stays
  for each row execute function str_stay_ok_notify();

-- ── Charges only after the resident's OK ───────────────────────────────────────────────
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

  if s.kind <> 'stay' or s.billing <> 'resident' or s.status <> 'checked_out' or s.resident_id is null
     or s.resident_ok <> 'approved' then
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

-- ── Emails: arrival instructions (day before, or "send now") and guest addresses ──────
alter table public.str_stay_emails alter column recipient_id drop not null;
alter table public.str_stay_emails add column if not exists recipient_email text;
alter table public.str_stay_emails drop constraint if exists str_stay_emails_status_check;
alter table public.str_stay_emails add constraint str_stay_emails_status_check
  check (status in ('confirmed', 'declined', 'cancelled', 'arrival'));
alter table public.str_stay_emails drop constraint if exists str_stay_emails_recipient_check;
alter table public.str_stay_emails add constraint str_stay_emails_recipient_check
  check (recipient_id is not null or recipient_email is not null);

-- Queue arrival emails for one stay (whoever asked + the guest's email). Returns rows queued.
create or replace function public.str_queue_arrival(p_stay uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  s str_stays;
  n int := 0;
begin
  select * into s from str_stays where id = p_stay;
  if s.id is null or s.kind <> 'stay' or s.status not in ('confirmed', 'checked_in') then return 0; end if;
  if s.requested_by is not null then
    insert into str_stay_emails (organization_id, stay_id, status, recipient_id, changed_by)
    values (s.organization_id, s.id, 'arrival', s.requested_by, auth.uid());
    n := n + 1;
  end if;
  if s.guest_email is not null then
    insert into str_stay_emails (organization_id, stay_id, status, recipient_email, changed_by)
    values (s.organization_id, s.id, 'arrival', lower(s.guest_email), auth.uid());
    n := n + 1;
  end if;
  return n;
end $$;
revoke execute on function public.str_queue_arrival(uuid) from public, anon, authenticated;

create or replace function public.str_call_email_function()
returns void language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://zrijcrzlyndnudflhbls.supabase.co/functions/v1/send-guest-stay-email',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'edge_function_anon_key')),
    body := '{}'::jsonb);
exception when others then
  raise warning 'send-guest-stay-email call: %', sqlerrm;
end $$;
revoke execute on function public.str_call_email_function() from public, anon, authenticated;

-- Staff: "Email entry instructions now"
create or replace function public.str_send_arrival_now(p_stay uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  s str_stays;
  n int;
begin
  select * into s from str_stays where id = p_stay;
  if s.id is null or s.organization_id <> get_my_org_id() or is_portal_user()
     or not ((not my_org_tiered()) or t_member('property_management')) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if s.status not in ('confirmed', 'checked_in') then
    raise exception 'Entry instructions go out only for approved stays.' using errcode = '22023';
  end if;
  if nullif(trim(coalesce((select arrival_instructions from str_rentals where id = s.rental_id), '')), '') is null
     and nullif(trim(coalesce(s.arrival_note, '')), '') is null then
    raise exception 'Add entry instructions to the rental (or a note on this stay) first.' using errcode = '22023';
  end if;
  n := str_queue_arrival(p_stay);
  if n = 0 then raise exception 'Nobody to email: no portal login asked for this stay and there is no guest email.' using errcode = '22023'; end if;
  perform str_call_email_function();
  return n;
end $$;
revoke execute on function public.str_send_arrival_now(uuid) from public, anon;
grant execute on function public.str_send_arrival_now(uuid) to authenticated;

-- Daily: stays arriving tomorrow (Central time) that haven't had arrival emails yet
create or replace function public.str_queue_arrival_emails()
returns int language plpgsql security definer set search_path = public as $$
declare
  v_tomorrow date := (now() at time zone 'America/Chicago')::date + 1;
  s record;
  n int := 0;
begin
  for s in
    select st.id from str_stays st join str_rentals r on r.id = st.rental_id
     where st.kind = 'stay' and st.status = 'confirmed' and st.check_in = v_tomorrow
       and (nullif(trim(coalesce(r.arrival_instructions, '')), '') is not null or nullif(trim(coalesce(st.arrival_note, '')), '') is not null)
       and not exists (select 1 from str_stay_emails e where e.stay_id = st.id and e.status = 'arrival')
  loop
    n := n + str_queue_arrival(s.id);
  end loop;
  if n > 0 then perform str_call_email_function(); end if;
  return n;
end $$;
revoke execute on function public.str_queue_arrival_emails() from public, anon, authenticated;

select cron.unschedule('str-arrival-emails') where exists (select 1 from cron.job where jobname = 'str-arrival-emails');
select cron.schedule('str-arrival-emails', '0 15 * * *', $cron$ select public.str_queue_arrival_emails(); $cron$);

-- ── Portal functions ───────────────────────────────────────────────────────────────────
create or replace function public.str_portal_info()
returns table (rules_text text, payment_url text)
language sql stable security definer set search_path = public as $$
  select (select nullif(trim(rules_text), '') from str_settings where organization_id = o.id), o.online_payment_url
    from organizations o
   where o.id = get_my_org_id() and get_my_role() in ('resident', 'family')
$$;
revoke execute on function public.str_portal_info() from public, anon;
grant execute on function public.str_portal_info() to authenticated;

drop function if exists public.str_portal_my_stays(uuid);
create or replace function public.str_portal_my_stays(p_resident uuid)
returns table (id uuid, rental_name text, check_in date, check_out date, nights int, guest_names text, guest_count int,
               status text, nightly_rate numeric, total numeric, billing text, decline_reason text, cancel_reason text,
               request_notes text, requested_by_name text, requested_at timestamptz, check_in_time time, check_out_time time,
               resident_ok text, can_answer boolean, arrival text, paid boolean, visit_reason text, wants_tour boolean)
language sql stable security definer set search_path = public as $$
  select s.id, r.name, s.check_in, s.check_out, s.nights, s.guest_names, s.guest_count, s.status,
         case when s.billing = 'none' then null else s.nightly_rate end,
         case when s.billing = 'none' then null else s.total end,
         s.billing, s.decline_reason, s.cancel_reason, s.request_notes, s.requested_by_name, s.requested_at,
         r.check_in_time, r.check_out_time,
         s.resident_ok,
         get_my_role() = 'resident' and exists (select 1 from residents x where x.id = s.resident_id and x.profile_id = auth.uid()),
         -- entry instructions: approved stays, from the day before arrival through check-out day
         case when s.status in ('confirmed', 'checked_in')
                   and (now() at time zone 'America/Chicago')::date between s.check_in - 1 and s.check_out
              then nullif(concat_ws(E'\n\n', nullif(trim(r.arrival_instructions), ''), nullif(trim(s.arrival_note), '')), '') end,
         s.paid_at is not null, s.visit_reason, s.wants_tour
    from str_stays s join str_rentals r on r.id = s.rental_id
   where s.resident_id = p_resident and s.kind = 'stay' and str_portal_can(p_resident)
   order by s.check_in desc
$$;
revoke execute on function public.str_portal_my_stays(uuid) from public, anon;
grant execute on function public.str_portal_my_stays(uuid) to authenticated;

-- The resident (only their own portal login) answers whether it goes on their bill
create or replace function public.str_portal_resident_ok(p_id uuid, p_ok boolean, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare s str_stays;
begin
  select * into s from str_stays where id = p_id;
  if s.id is null or get_my_role() <> 'resident'
     or not exists (select 1 from residents x where x.id = s.resident_id and x.profile_id = auth.uid()) then
    raise exception 'Only the resident can answer this.' using errcode = '42501';
  end if;
  if s.resident_ok <> 'pending' or s.status <> 'requested' then
    raise exception 'This stay doesn''t need an answer now.' using errcode = '22023';
  end if;
  perform set_config('elderloop.str_resident_ok', 'portal', true);
  update str_stays set resident_ok = case when p_ok then 'approved' else 'declined' end,
         resident_ok_note = nullif(trim(coalesce(p_note, '')), '')
   where id = p_id;
  perform set_config('elderloop.str_resident_ok', '', true);
end $$;
revoke execute on function public.str_portal_resident_ok(uuid, boolean, text) from public, anon;
grant execute on function public.str_portal_resident_ok(uuid, boolean, text) to authenticated;

-- The old 8-argument str_portal_request stays until this app version is deployed everywhere
-- (the live site calls it); drop it in a later migration.
create or replace function public.str_portal_request(p_rental uuid, p_resident uuid, p_check_in date, p_check_out date,
    p_guest_names text, p_guest_count int, p_guest_phone text, p_notes text,
    p_guest_email text, p_visit_reason text, p_heard_about text, p_wants_tour boolean, p_tour_contact text, p_rules_agreed boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  r     str_rentals;
  v_id  uuid;
  today date := (now() at time zone 'America/Chicago')::date;
  n     int := p_check_out - p_check_in;
  v_role text := get_my_role();
  v_rules text;
  v_email text := lower(nullif(trim(coalesce(p_guest_email, '')), ''));
  v_phone text := nullif(trim(coalesce(p_guest_phone, '')), '');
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
  if v_email is not null and v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Please check the guest''s email address.' using errcode = '22023';
  end if;
  if nullif(trim(coalesce(p_visit_reason, '')), '') is null then
    raise exception 'Please tell us the reason for the visit.' using errcode = '22023';
  end if;
  if coalesce(p_wants_tour, false) and v_email is null and v_phone is null then
    raise exception 'For a tour, please give the guest''s phone or email so we can set it up.' using errcode = '22023';
  end if;
  select nullif(trim(rules_text), '') into v_rules from str_settings where organization_id = r.organization_id;
  if v_rules is not null and not coalesce(p_rules_agreed, false) then
    raise exception 'Please read and agree to the rules and conduct policy.' using errcode = '22023';
  end if;
  if exists (select 1 from str_stays s where s.rental_id = r.id and s.status in ('confirmed', 'checked_in', 'checked_out')
               and daterange(s.check_in, s.check_out) && daterange(p_check_in, p_check_out)) then
    raise exception 'Some of those nights are already booked. Please pick other days.' using errcode = '22023';
  end if;

  insert into str_stays (organization_id, rental_id, kind, status, check_in, check_out, guest_names, guest_count,
      guest_phone, guest_email, request_notes, resident_id, source, requested_by, requested_by_name, nightly_rate, billing,
      visit_reason, heard_about, wants_tour, tour_contact_name, rules_agreed_at)
  values (r.organization_id, r.id, 'stay', 'requested', p_check_in, p_check_out, trim(p_guest_names), coalesce(p_guest_count, 1),
      v_phone, v_email, nullif(trim(coalesce(p_notes, '')), ''), p_resident, v_role, auth.uid(),
      str_my_name() || case v_role when 'family' then ' (Family)' else ' (Resident)' end,
      r.nightly_rate, r.default_billing,
      left(trim(p_visit_reason), 500), left(nullif(trim(coalesce(p_heard_about, '')), ''), 200), coalesce(p_wants_tour, false),
      left(nullif(trim(coalesce(p_tour_contact, '')), ''), 200),
      case when v_rules is not null then now() end)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.str_portal_request(uuid, uuid, date, date, text, int, text, text, text, text, text, boolean, text, boolean) from public, anon;
grant execute on function public.str_portal_request(uuid, uuid, date, date, text, int, text, text, text, text, text, boolean, text, boolean) to authenticated;
