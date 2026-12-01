-- Send several notes with one Sign in with PointClickCare (Robert, 2026-12-01, from staff feedback:
-- a sign-in for every note is cumbersome). The author picks their unsent notes, signs in once, and
-- pcc-note-signin posts them one after another under that sign-in, then revokes the tokens as before.

-- One sign-in can now cover several prepared items (outbound_id stays the first one).
alter table public.pcc_oauth_states add column if not exists outbound_ids uuid[];

-- The caller's own notes that could go to PointClickCare and haven't: case notes and discharge plans
-- they wrote, not entered in error, for residents linked to PointClickCare. failed = a send was tried.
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
       and nullif(trim(r.pcc_patient_id), '') is not null
       and ss_can_write_resident(d.resident_id)
       and not exists (select 1 from pcc_outbound o where o.source_table = 'ss_discharge_plans' and o.source_id = d.id
                         and o.kind = 'progress_note' and o.status in ('sending', 'sent', 'pending', 'approved'))
  ) x(source_table, source_id, resident_id, resident_name, note_date, label, failed), ok
  where ok.yes
  order by x.note_date desc, x.resident_name
$$;
revoke all on function public.pcc_my_unsent_notes() from public, anon;
grant execute on function public.pcc_my_unsent_notes() to authenticated;
