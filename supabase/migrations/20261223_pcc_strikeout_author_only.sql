-- 2026-12-23: PointClickCare strikeout spec (support case, Almas, 2026-12-23):
--   PATCH /api/public/preview1/orgs/{orgUuid}/progress-encounter-notes/{progressNoteId}
--   body { "providerName": "..." } (required); 204 = done; 403 = note in a status that can't be struck out.
--   "Only the user who created the note can strike out the note."
-- So the Social Services Director can no longer strike out someone else's note: only the
-- person who sent it (pcc_outbound.sent_by), signing in with the same PointClickCare login.
-- pcc_user_sub keeps the PointClickCare user id ({orgId}.{userId}) that posted the note, so the
-- sign-in function can refuse a strikeout signed in as anyone else.

-- pcc_my_permissions().strikeout_any is left as it was: the send log uses it to show the SS Director
-- everyone's notes; the Strike out button no longer reads it.

alter table public.pcc_outbound add column if not exists pcc_user_sub text;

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
  if o.sent_by is distinct from auth.uid() or not is_social_services_writer() then
    raise exception 'PointClickCare only lets the person who sent a note strike it out. Ask % to do it with their PointClickCare login.',
      coalesce(o.sent_by_name, 'the person who sent it') using errcode = '42501';
  end if;

  select * into v_existing from pcc_outbound where original_id = o.id and kind = 'progress_note_strikeout'
     and status in ('ready', 'sending', 'sent', 'failed') limit 1;
  if v_existing.id is not null then
    if v_existing.status in ('sending', 'sent') then raise exception 'The strikeout is already sent or being sent.'; end if;
    update pcc_outbound set status = 'ready', error = null, created_by = auth.uid(), created_by_name = public._pcc_my_name(),
           payload = payload || jsonb_build_object('reason', coalesce(v_reason, 'Entered in error'),
                                                   'pcc_user_sub', o.pcc_user_sub), updated_at = now()
     where id = v_existing.id;
    return v_existing.id;
  end if;

  insert into pcc_outbound (organization_id, resident_id, kind, source_table, source_id, original_id,
                            summary, payload, status, created_by, created_by_name)
  values (o.organization_id, o.resident_id, 'progress_note_strikeout', o.source_table, o.source_id, o.id,
          'Strike out: ' || o.summary,
          jsonb_build_object('pcc_patient_id', o.payload->>'pcc_patient_id', 'progress_note_id', o.pcc_ref,
                             'reason', coalesce(v_reason, 'Entered in error'), 'pcc_user_sub', o.pcc_user_sub),
          'ready', auth.uid(), public._pcc_my_name())
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.pcc_queue_strikeout(uuid) from public, anon;
grant execute on function public.pcc_queue_strikeout(uuid) to authenticated;
