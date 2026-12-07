-- Email the person who submitted a work order when it is closed (completed) or cancelled.
-- Everyone who submits gets it: staff, residents and family (Robert, 2026-12-06).
--
-- trg_wo_status_email (after update of status) queues one wo_status_emails row when the
-- status changes INTO closed or cancelled, then pokes the send-wo-status-email Edge
-- Function through pg_net (sent after commit; a rolled-back update sends nothing).
-- Skipped: no submitter (PM jobs, imported history), the submitter changed it themselves,
-- and repeats of the same work order + status within 10 minutes. Inserts never queue, so
-- imports of old closed work orders never email. Whether the person has email
-- notifications on (profiles.notify_email), is active and has an address is checked by
-- the function at send time. Rows are claimed before sending (email_claimed_at), like
-- budget_alerts, so a retry never sends twice. The email never includes staff notes.

create table if not exists public.wo_status_emails (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  work_order_id    uuid not null references public.work_orders(id) on delete cascade,
  status           text not null check (status in ('closed', 'cancelled')),
  recipient_id     uuid not null references public.profiles(id) on delete cascade,
  changed_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  email_claimed_at timestamptz,
  emailed_at       timestamptz,
  email_error      text
);
create index if not exists wo_status_emails_pending on public.wo_status_emails (created_at) where email_claimed_at is null;
create index if not exists wo_status_emails_wo on public.wo_status_emails (work_order_id);

-- Server-side only: RLS on with no policies for app roles
alter table public.wo_status_emails enable row level security;
revoke all on public.wo_status_emails from anon, authenticated;

create or replace function public.wo_status_email_queue()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  st text := new.status::text;   -- work_orders.status is the wo_status enum
begin
  if st not in ('closed', 'cancelled')
     or old.status is not distinct from new.status
     or new.submitted_by is null
     or new.submitted_by is not distinct from auth.uid() then
    return null;
  end if;

  -- An email problem must never stop the work order from saving
  begin
    if exists (select 1 from wo_status_emails
               where work_order_id = new.id and status = st
                 and created_at > now() - interval '10 minutes') then
      return null;
    end if;

    insert into wo_status_emails (organization_id, work_order_id, status, recipient_id, changed_by)
    values (new.organization_id, new.id, st, new.submitted_by, auth.uid());

    perform net.http_post(
      url := 'https://zrijcrzlyndnudflhbls.supabase.co/functions/v1/send-wo-status-email',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'edge_function_anon_key')),
      body := '{}'::jsonb);
  exception when others then
    raise warning 'wo_status_email_queue: %', sqlerrm;
  end;
  return null;
end;
$$;

revoke execute on function public.wo_status_email_queue() from public, anon, authenticated;

drop trigger if exists trg_wo_status_email on public.work_orders;
create trigger trg_wo_status_email after update of status on public.work_orders
  for each row execute function public.wo_status_email_queue();
