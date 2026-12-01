-- "Also documented in EMR" once a community is connected to PointClickCare (Robert, 2026-12-01).
-- documented_in_emr on ss_case_notes / ss_discharge_plans now means:
--   * pcc_document_id set  -> sent from ElderLoop; the flag is locked on (can't be switched off).
--   * flag on, no pcc_document_id -> the author charted it straight in PointClickCare, so ElderLoop
--     must not send it (it would be charted twice): pcc_queue_note refuses it and it is left off
--     "Send unsent to PointClickCare".
-- Communities that aren't connected keep using the flag as a plain "also charted in our EHR" mark.

-- Lock: a note sent from ElderLoop stays marked as in PointClickCare.
create or replace function public.ss_emr_flag_lock()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.pcc_document_id is not null then
    new.pcc_document_id := old.pcc_document_id;
    new.documented_in_emr := true;
  end if;
  return new;
end $$;
drop trigger if exists trg_ss_emr_flag_lock on public.ss_case_notes;
create trigger trg_ss_emr_flag_lock before update on public.ss_case_notes
  for each row execute function ss_emr_flag_lock();
drop trigger if exists trg_ss_emr_flag_lock on public.ss_discharge_plans;
create trigger trg_ss_emr_flag_lock before update on public.ss_discharge_plans
  for each row execute function ss_emr_flag_lock();

-- Refuse to prepare a send for a note already charted by hand in PointClickCare.
create or replace function public.pcc_outbound_charted_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_charted boolean;
begin
  if new.kind <> 'progress_note' or new.status <> 'ready' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'ready' then return new; end if;
  if new.source_table = 'ss_case_notes' then
    select coalesce(documented_in_emr, false) and pcc_document_id is null into v_charted from ss_case_notes where id = new.source_id;
  elsif new.source_table = 'ss_discharge_plans' then
    select coalesce(documented_in_emr, false) and pcc_document_id is null into v_charted from ss_discharge_plans where id = new.source_id;
  end if;
  if coalesce(v_charted, false) then
    raise exception 'This note is marked as already charted in PointClickCare, so it isn''t sent again. Untick "I already charted this in PointClickCare" if that was a mistake.';
  end if;
  return new;
end $$;
drop trigger if exists trg_pcc_outbound_charted_guard on public.pcc_outbound;
create trigger trg_pcc_outbound_charted_guard before insert or update on public.pcc_outbound
  for each row execute function pcc_outbound_charted_guard();

-- Leave hand-charted notes off the "Send unsent" list.
create or replace function public.pcc_my_unsent_notes()
returns table (source_table text, source_id uuid, resident_id uuid, resident_name text,
               note_date date, label text, failed boolean)
language sql stable security definer set search_path = public as $$
  with ok as (
    select mfa_ok() and is_social_services_writer()
       and exists (select 1 from organizations o where o.id = get_my_org_id() and nullif(trim(o.pcc_facility_id), '') is not null) as yes
  )
  select x.* from (
    select 'ss_case_notes'::text, n.id, n.resident_id, r.last_name || ', ' || r.first_name, n.contact_date,
           'Case note · ' || initcap(replace(coalesce(n.contact_type, 'contact'), '_', ' ')),
           exists (select 1 from pcc_outbound o where o.source_table = 'ss_case_notes' and o.source_id = n.id and o.status = 'failed')
      from ss_case_notes n join residents r on r.id = n.resident_id
     where n.created_by = auth.uid() and n.organization_id = get_my_org_id()
       and not coalesce(n.entered_in_error, false)
       and not coalesce(n.documented_in_emr, false)
       and nullif(trim(r.pcc_patient_id), '') is not null
       and ss_can_write_resident(n.resident_id)
       and not exists (select 1 from pcc_outbound o where o.source_table = 'ss_case_notes' and o.source_id = n.id
                         and o.kind = 'progress_note' and o.status in ('sending', 'sent', 'pending', 'approved'))
    union all
    select 'ss_discharge_plans'::text, d.id, d.resident_id, r.last_name || ', ' || r.first_name,
           coalesce(d.updated_at, d.created_at)::date,
           'Discharge plan · ' || initcap(replace(coalesce(d.status, 'planning'), '_', ' ')),
           exists (select 1 from pcc_outbound o where o.source_table = 'ss_discharge_plans' and o.source_id = d.id and o.status = 'failed')
      from ss_discharge_plans d join residents r on r.id = d.resident_id
     where d.created_by = auth.uid() and d.organization_id = get_my_org_id()
       and not coalesce(d.documented_in_emr, false)
       and nullif(trim(r.pcc_patient_id), '') is not null
       and ss_can_write_resident(d.resident_id)
       and not exists (select 1 from pcc_outbound o where o.source_table = 'ss_discharge_plans' and o.source_id = d.id
                         and o.kind = 'progress_note' and o.status in ('sending', 'sent', 'pending', 'approved'))
  ) x(source_table, source_id, resident_id, resident_name, note_date, label, failed), ok
  where ok.yes
  order by x.note_date desc, x.resident_name
$$;
