-- Work order Completed / Cancelled email also goes to the resident (Robert, 2026-12-08).
-- Front-desk staff file jobs for residents (Barb Tessmer, #77886), so until now only the
-- staff member heard it was done. Now both get it: the submitter, and the resident the job
-- is for (work_orders.resident_id) when that resident has a resident portal login
-- (residents.profile_id, role 'resident'). Residents without a login or email are simply
-- skipped; staff can pass the news on. Family logins are not emailed.
-- Never the person who made the change, never twice to one person, and the 10-minute
-- repeat check is now per recipient. `reason` tells the email which wording to use.

alter table public.wo_status_emails
  add column if not exists reason text not null default 'submitter'
  check (reason in ('submitter', 'resident'));

create or replace function public.wo_status_email_queue()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  st text := new.status::text;   -- work_orders.status is the wo_status enum
  v_res_login uuid;
  v_queued int := 0;
begin
  if st not in ('closed', 'cancelled') or old.status is not distinct from new.status then
    return null;
  end if;

  -- An email problem must never stop the work order from saving
  begin
    -- 1. Whoever submitted it (staff, resident or family)
    if new.submitted_by is not null
       and new.submitted_by is distinct from auth.uid()
       and not exists (select 1 from wo_status_emails
                        where work_order_id = new.id and status = st and recipient_id = new.submitted_by
                          and created_at > now() - interval '10 minutes') then
      insert into wo_status_emails (organization_id, work_order_id, status, recipient_id, changed_by, reason)
      values (new.organization_id, new.id, st, new.submitted_by, auth.uid(), 'submitter');
      v_queued := v_queued + 1;
    end if;

    -- 2. The resident the job is for, if they have a resident portal login
    if new.resident_id is not null then
      select p.id into v_res_login
        from residents r join profiles p on p.id = r.profile_id
       where r.id = new.resident_id and r.organization_id = new.organization_id
         and p.role::text = 'resident' and p.is_active;
      if v_res_login is not null
         and v_res_login is distinct from new.submitted_by
         and v_res_login is distinct from auth.uid()
         and not exists (select 1 from wo_status_emails
                          where work_order_id = new.id and status = st and recipient_id = v_res_login
                            and created_at > now() - interval '10 minutes') then
        insert into wo_status_emails (organization_id, work_order_id, status, recipient_id, changed_by, reason)
        values (new.organization_id, new.id, st, v_res_login, auth.uid(), 'resident');
        v_queued := v_queued + 1;
      end if;
    end if;

    if v_queued > 0 then
      perform net.http_post(
        url := 'https://zrijcrzlyndnudflhbls.supabase.co/functions/v1/send-wo-status-email',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'edge_function_anon_key')),
        body := '{}'::jsonb);
    end if;
  exception when others then
    raise warning 'wo_status_email_queue: %', sqlerrm;
  end;
  return null;
end;
$$;

revoke execute on function public.wo_status_email_queue() from public, anon, authenticated;
