-- PointClickCare Step 2: authors send their own progress notes (approved by PointClickCare
-- 2026-12-01: POST Progress Notes + PATCH Strikeout Progress Notes, per the justification
-- sent 2026-11-19).
--
-- No approval step any more. Only a note's author can send it. Pressing Send opens
-- "Sign in with PointClickCare" (3-legged OAuth, pcc-note-signin Edge Function); the note
-- is posted at once under the author's own PointClickCare account and the access token is
-- revoked straight after. ElderLoop never stores a PointClickCare token.
-- A sent case note later marked entered in error is struck out in PointClickCare the same
-- way, by its author or, if the author is unavailable, the Social Services Director
-- (Social Services manager permission). A corrected note goes as a new note.
--
-- pcc_outbound becomes the send log:
--   ready   = prepared, waiting for the person to finish signing in to PointClickCare
--   sending = signed in, posting now
--   sent | failed | cancelled
-- (pending / approved stay in the check constraint for history only; nothing creates them.)
-- kind 'progress_note_strikeout' rows point at the sent note's row (original_id).

alter table public.pcc_outbound drop constraint if exists pcc_outbound_kind_check;
alter table public.pcc_outbound add constraint pcc_outbound_kind_check
  check (kind in ('progress_note', 'progress_note_strikeout'));
alter table public.pcc_outbound drop constraint if exists pcc_outbound_status_check;
alter table public.pcc_outbound add constraint pcc_outbound_status_check
  check (status in ('ready', 'pending', 'approved', 'sending', 'sent', 'failed', 'cancelled'));
alter table public.pcc_outbound alter column status set default 'ready';

alter table public.pcc_outbound
  add column if not exists original_id        uuid references public.pcc_outbound(id) on delete set null,
  add column if not exists sent_by            uuid references public.profiles(id) on delete set null,
  add column if not exists sent_by_name       text,
  add column if not exists pcc_user           text,   -- who PointClickCare says signed in (from the OpenID token)
  add column if not exists struck_out_at      timestamptz,
  add column if not exists struck_out_by_name text;

drop index if exists public.pcc_outbound_one_note;
create unique index pcc_outbound_one_note on public.pcc_outbound (source_table, source_id)
  where kind = 'progress_note' and status in ('ready', 'pending', 'approved', 'sending', 'sent', 'failed');
create unique index if not exists pcc_outbound_one_strikeout on public.pcc_outbound (original_id)
  where kind = 'progress_note_strikeout' and status in ('ready', 'sending', 'sent', 'failed');

-- One-time sign-in records: which item a PointClickCare sign-in is for, and the PKCE
-- verifier. Single use, 10 minutes. Only the Edge Function (service role) touches them.
create table if not exists public.pcc_oauth_states (
  state           text primary key,
  outbound_id     uuid not null references public.pcc_outbound(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code_verifier   text not null,
  return_origin   text not null,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null default now() + interval '10 minutes'
);
alter table public.pcc_oauth_states enable row level security;
revoke all on public.pcc_oauth_states from anon, authenticated;

-- Social Services Director = Social Services manager permission (or Org Admin).
create or replace function public.pcc_is_ss_director()
returns boolean language plpgsql stable security definer set search_path = public as $$
declare t module_access_thresholds;
begin
  if get_my_role() in ('org_admin', 'super_admin') then return true; end if;
  select * into t from module_access_thresholds where module_key = 'social_services';
  if not found then return false; end if;
  return coalesce(can('social_services', t.manager_action), false);
end $$;
revoke all on function public.pcc_is_ss_director() from public, anon;
grant execute on function public.pcc_is_ss_director() to authenticated;

-- No approvers any more.
create or replace function public.pcc_can_approve(p_kind text)
returns boolean language sql stable as $$ select false $$;

create or replace function public.pcc_can_queue(p_kind text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(p_kind in ('progress_note', 'progress_note_strikeout') and is_social_services_writer(), false)
$$;

create or replace function public.pcc_my_permissions()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'approve', '[]'::jsonb,
    'queue',   case when pcc_can_queue('progress_note') then '["progress_note"]'::jsonb else '[]'::jsonb end,
    'send_own', pcc_can_queue('progress_note'),
    'strikeout_any', pcc_is_ss_director())
$$;

-- ── Prepare a note to send (author only). Returns the pcc_outbound id the sign-in is for.
-- Re-running it for a note that is ready or failed refreshes the text and reuses the row.
create or replace function public.pcc_queue_note(p_table text, p_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_row jsonb; v_org uuid; v_res uuid; v_pid text; v_text text; v_summary text; v_date date;
  v_author text; v_id uuid; v_updated timestamptz; v_needs text; v_payload jsonb; v_existing pcc_outbound;
begin
  if auth.uid() is null or not mfa_ok() then raise exception 'Not allowed' using errcode = '42501'; end if;

  if p_table = 'ss_case_notes' then
    select to_jsonb(n) into v_row from ss_case_notes n where n.id = p_id;
  elsif p_table = 'ss_discharge_plans' then
    select to_jsonb(d) into v_row from ss_discharge_plans d where d.id = p_id;
  else
    raise exception 'Only case notes and discharge plans can be sent as progress notes.';
  end if;
  if v_row is null then raise exception 'Note not found.'; end if;

  v_org := (v_row->>'organization_id')::uuid;
  v_res := (v_row->>'resident_id')::uuid;
  v_updated := coalesce((v_row->>'updated_at')::timestamptz, (v_row->>'created_at')::timestamptz);
  if v_org is distinct from get_my_org_id() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if (v_row->>'created_by')::uuid is distinct from auth.uid() then
    raise exception 'Only the person who wrote this note can send it to PointClickCare.' using errcode = '42501';
  end if;
  if not (is_social_services_writer() and ss_can_write_resident(v_res)) then
    raise exception 'You can''t send notes for this resident.' using errcode = '42501';
  end if;
  if coalesce((v_row->>'entered_in_error')::boolean, false) then
    raise exception 'This note was marked entered in error, so it can''t be sent.';
  end if;
  v_pid := public._pcc_ready(v_org, v_res);
  v_author := public._pcc_my_name();

  if p_table = 'ss_case_notes' then
    v_date := (v_row->>'contact_date')::date;
    v_text := 'Social Services: ' || initcap(replace(coalesce(v_row->>'contact_type', 'contact'), '_', ' '))
      || coalesce(' (' || (v_row->>'duration_minutes') || ' min)', '')
      || E'\n\n' || coalesce(v_row->>'summary', '')
      || case when coalesce((v_row->>'follow_up_needed')::boolean, false)
              then E'\n\nFollow-up planned' || coalesce(' for ' || to_char((v_row->>'follow_up_date')::date, 'FMMonth FMDD, YYYY'), '') || '.'
              else '' end;
    v_summary := 'Case note · ' || coalesce(to_char(v_date, 'Mon FMDD'), '') || ' · '
      || initcap(replace(coalesce(v_row->>'contact_type', 'contact'), '_', ' '));
  else
    v_date := current_date;
    select string_agg(x, ', ') into v_needs from jsonb_array_elements_text(coalesce(v_row->'post_acute_needs', '[]'::jsonb)) x;
    v_text := array_to_string(array_remove(array[
      'Discharge planning. Status: ' || initcap(replace(coalesce(v_row->>'status', 'planning'), '_', ' ')) || '.',
      'Anticipated discharge: ' || to_char((v_row->>'anticipated_discharge_date')::date, 'FMMonth FMDD, YYYY'),
      'Actual discharge: '      || to_char((v_row->>'actual_discharge_date')::date, 'FMMonth FMDD, YYYY'),
      'Destination: '           || initcap(replace(v_row->>'discharge_destination', '_', ' '))
                                || coalesce(' (' || nullif(v_row->>'discharge_destination_details', '') || ')', ''),
      'Post-acute needs: '      || nullif(v_needs, ''),
      'Barriers: '              || nullif(v_row->>'barriers', ''),
      'Family involvement: '    || nullif(v_row->>'family_involvement', ''),
      'Resources arranged: '    || nullif(v_row->>'resources_arranged', ''),
      'Summary: '               || nullif(v_row->>'discharge_summary', '')
    ], null), E'\n');
    v_summary := 'Discharge plan · ' || initcap(replace(coalesce(v_row->>'status', 'planning'), '_', ' '));
  end if;

  v_payload := jsonb_build_object(
    'pcc_patient_id', v_pid,
    'note_type',      case when p_table = 'ss_case_notes' then 'Social Services' else 'Discharge Planning' end,
    'effective_date', v_date,
    'text',           v_text,
    'author_name',    v_author,
    'source',         case when p_table = 'ss_case_notes' then 'ElderLoop case note' else 'ElderLoop discharge plan' end);

  select * into v_existing from pcc_outbound o
   where o.source_table = p_table and o.source_id = p_id and o.kind = 'progress_note'
     and o.status in ('ready', 'pending', 'approved', 'sending', 'sent', 'failed')
   order by o.created_at desc limit 1;
  if v_existing.id is not null then
    if v_existing.status in ('sending', 'sent', 'pending', 'approved') then
      raise exception 'This note is already in PointClickCare or being sent.';
    end if;
    update pcc_outbound set status = 'ready', payload = v_payload, summary = v_summary, error = null,
           source_updated_at = v_updated, updated_at = now()
     where id = v_existing.id;
    return v_existing.id;
  end if;

  insert into pcc_outbound (organization_id, resident_id, kind, source_table, source_id, source_updated_at,
                            summary, payload, status, created_by, created_by_name)
  values (v_org, v_res, 'progress_note', p_table, p_id, v_updated, v_summary, v_payload, 'ready',
          auth.uid(), v_author)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.pcc_queue_note(text, uuid) from public, anon;
grant execute on function public.pcc_queue_note(text, uuid) to authenticated;

-- ── Prepare a strikeout for a sent case note marked entered in error.
-- The author, or the Social Services Director when the author is unavailable.
create or replace function public.pcc_queue_strikeout(p_outbound uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare o pcc_outbound; v_reason text; v_err boolean; v_id uuid; v_existing pcc_outbound;
begin
  if auth.uid() is null or not mfa_ok() then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into o from pcc_outbound where id = p_outbound;
  if o.id is null or o.organization_id is distinct from get_my_org_id() then raise exception 'Not found.'; end if;
  if o.kind <> 'progress_note' or o.status <> 'sent' or o.pcc_ref is null then
    raise exception 'Only a note already in PointClickCare can be struck out.';
  end if;
  if o.struck_out_at is not null then raise exception 'This note is already struck out in PointClickCare.'; end if;
  if o.source_table <> 'ss_case_notes' then raise exception 'Only case notes can be struck out.'; end if;
  select entered_in_error, entered_in_error_reason into v_err, v_reason from ss_case_notes where id = o.source_id;
  if not coalesce(v_err, false) then
    raise exception 'Mark the note entered in error in ElderLoop first.';
  end if;
  if not ((o.created_by = auth.uid() and is_social_services_writer()) or pcc_is_ss_director()) then
    raise exception 'Only the note''s author or the Social Services Director can strike it out.' using errcode = '42501';
  end if;

  select * into v_existing from pcc_outbound where original_id = o.id and kind = 'progress_note_strikeout'
     and status in ('ready', 'sending', 'sent', 'failed') limit 1;
  if v_existing.id is not null then
    if v_existing.status in ('sending', 'sent') then raise exception 'The strikeout is already sent or being sent.'; end if;
    update pcc_outbound set status = 'ready', error = null, created_by = auth.uid(), created_by_name = public._pcc_my_name(),
           payload = payload || jsonb_build_object('reason', coalesce(v_reason, 'Entered in error')), updated_at = now()
     where id = v_existing.id;
    return v_existing.id;
  end if;

  insert into pcc_outbound (organization_id, resident_id, kind, source_table, source_id, original_id,
                            summary, payload, status, created_by, created_by_name)
  values (o.organization_id, o.resident_id, 'progress_note_strikeout', o.source_table, o.source_id, o.id,
          'Strike out: ' || o.summary,
          jsonb_build_object('pcc_patient_id', o.payload->>'pcc_patient_id', 'progress_note_id', o.pcc_ref,
                             'reason', coalesce(v_reason, 'Entered in error')),
          'ready', auth.uid(), public._pcc_my_name())
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.pcc_queue_strikeout(uuid) from public, anon;
grant execute on function public.pcc_queue_strikeout(uuid) to authenticated;

-- Cancel a prepared or failed item (its preparer, or the SS Director). No approve/retry any more:
-- to send again, press Send (or Strike out) again and sign in.
drop function if exists public.pcc_outbound_decide(uuid, text, text);
create function public.pcc_outbound_decide(p_id uuid, p_decision text, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare o pcc_outbound;
begin
  if auth.uid() is null or not mfa_ok() then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into o from pcc_outbound where id = p_id for update;
  if o.id is null or o.organization_id is distinct from get_my_org_id() then raise exception 'Not found.'; end if;
  if p_decision <> 'cancel' then
    raise exception 'Notes are sent by their author with Sign in with PointClickCare; there is no approval step.';
  end if;
  if o.status not in ('ready', 'failed') then raise exception 'This item can''t be cancelled now.'; end if;
  if not (o.created_by = auth.uid() or pcc_is_ss_director()) then raise exception 'Not allowed' using errcode = '42501'; end if;
  update pcc_outbound set status = 'cancelled', decided_by = auth.uid(), decided_by_name = public._pcc_my_name(),
         decided_at = now(), cancel_reason = nullif(trim(p_reason), ''), updated_at = now()
   where id = p_id;
end $;
revoke all on function public.pcc_outbound_decide(uuid, text, text) from public, anon;
grant execute on function public.pcc_outbound_decide(uuid, text, text) to authenticated;

-- Read: your own items, plus everything in your community for the SS Director; still
-- limited to residents you can see in Social Services.
drop policy if exists pcc_outbound_read on public.pcc_outbound;
create policy pcc_outbound_read on public.pcc_outbound for select to authenticated using (
  organization_id = get_my_org_id()
  and (created_by = auth.uid() or sent_by = auth.uid() or pcc_is_ss_director())
  and ss_can_see_resident(resident_id)
);

-- Bells: only failures now (the person who sent it is the one watching it).
create or replace function public.pcc_outbound_notify()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status = 'failed' and old.status is distinct from 'failed' and new.created_by is not null then
    insert into push_notifications (org_id, recipient_id, title, body, category, link)
    values (new.organization_id, new.created_by, 'PointClickCare: not sent',
            case new.kind when 'progress_note_strikeout' then 'A strikeout' else 'A progress note' end
              || ' could not be sent to PointClickCare. Open it in Social Services to see why and try again.',
            'approval', '/app/social');
  end if;
  return new;
end $$;
revoke all on function public.pcc_outbound_notify() from public, anon, authenticated;
