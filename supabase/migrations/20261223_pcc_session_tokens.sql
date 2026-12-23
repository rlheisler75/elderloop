-- PointClickCare sign-in kept for the ElderLoop session (Developer Support, case #914456, 2026-12-23).
--
-- PointClickCare's guidance: caching 3-legged tokens server-side for the signed-in user is fine if
--   * refresh_token_expires_in is stored with the refresh token (15 days at most; refreshing does
--     not issue a new refresh token, and a new one needs the user to sign in again),
--   * the refresh token is revoked when the user signs out (and at the idle timeout); refresh
--     tokens of signed-out users must not be kept. Revoking the refresh token clears both tokens.
--
-- pcc_user_sessions holds one person's PointClickCare tokens, encrypted by the pcc-note-signin
-- Edge Function (AES-GCM, key derived from its secret, so a database copy alone can't use them).
-- Each row belongs to one ElderLoop session (auth.sessions.id = the JWT's session_id). Only the
-- service role reads or writes it: RLS on with no policies, and no grants to app roles.
--
-- Revoked and deleted:
--   * at ElderLoop sign-out and the idle sign-out (the app calls pcc-note-signin action 'signout'),
--   * by pg_cron 'pcc-session-sweep' every 5 minutes for sessions that ended without a sign-out
--     (the ElderLoop session is gone, ended, or hasn't refreshed in 75 minutes = the browser was
--     closed) and for refresh tokens past their 15 days (pcc_session_sweep_list()),
--   * when the same person signs in again (the old tokens are revoked first).

create table if not exists public.pcc_user_sessions (
  user_id            uuid primary key references auth.users(id) on delete cascade,
  organization_id    uuid not null references public.organizations(id) on delete cascade,
  auth_session_id    uuid not null,          -- the ElderLoop (Supabase Auth) session these tokens belong to
  pcc_org_uuid       text not null,
  pcc_user_sub       text not null,          -- {orgId}.{userId}: strikeouts must come from the note's author
  pcc_user_label     text,                   -- "Name (sub)" for the send log
  pcc_user_name      text,                   -- providerName for strikeouts
  access_token_enc   text not null,
  access_expires_at  timestamptz not null,
  refresh_token_enc  text not null,
  refresh_expires_at timestamptz not null,   -- from refresh_token_expires_in (15 days at most)
  created_at         timestamptz not null default now(),
  last_used_at       timestamptz not null default now()
);

alter table public.pcc_user_sessions enable row level security;
revoke all on public.pcc_user_sessions from public, anon, authenticated;
comment on table public.pcc_user_sessions is
  'PointClickCare 3-legged tokens kept for one ElderLoop session (encrypted). Service role only. See 20261223_pcc_session_tokens.sql.';

-- The sign-in start remembers which ElderLoop session it belongs to.
alter table public.pcc_oauth_states add column if not exists auth_session_id uuid;

-- Which kept sign-ins must be revoked now. Read by pcc-note-signin (action 'sweep') with the service role.
create or replace function public.pcc_session_sweep_list()
returns table (user_id uuid, reason text)
language sql
stable
security definer
set search_path = public, auth
as $$
  select p.user_id,
         case
           when p.refresh_expires_at <= now()                     then 'expired'
           when s.id is null                                      then 'signed_out'
           when s.not_after is not null and s.not_after <= now()  then 'ended'
           else 'inactive'
         end
    from public.pcc_user_sessions p
    left join auth.sessions s on s.id = p.auth_session_id and s.user_id = p.user_id
   where p.refresh_expires_at <= now()
      or s.id is null
      or (s.not_after is not null and s.not_after <= now())
      or greatest(coalesce(s.refreshed_at at time zone 'UTC', s.created_at), s.updated_at, s.created_at)
           < now() - interval '75 minutes'
$$;

revoke all on function public.pcc_session_sweep_list() from public, anon, authenticated;
grant execute on function public.pcc_session_sweep_list() to service_role;

-- Is the caller signed in to PointClickCare right now? (for the screen; no tokens returned)
create or replace function public.pcc_my_signin()
returns table (signed_in boolean, pcc_user_name text, refresh_expires_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select true, p.pcc_user_name, p.refresh_expires_at
    from public.pcc_user_sessions p
   where p.user_id = auth.uid()
     and p.refresh_expires_at > now()
     and p.auth_session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
$$;

revoke all on function public.pcc_my_signin() from public, anon;
grant execute on function public.pcc_my_signin() to authenticated;

-- Every 5 minutes: revoke kept sign-ins whose ElderLoop session ended without a sign-out.
-- Only calls the function when there is something kept.
select cron.unschedule('pcc-session-sweep') where exists (select 1 from cron.job where jobname = 'pcc-session-sweep');
select cron.schedule(
  'pcc-session-sweep',
  '*/5 * * * *',
  $cron$
  select net.http_post(
    url := 'https://zrijcrzlyndnudflhbls.supabase.co/functions/v1/pcc-note-signin',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'edge_function_anon_key'),
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'edge_function_anon_key')
    ),
    body := '{"action":"sweep"}'::jsonb
  )
  where exists (select 1 from public.pcc_user_sessions)
  $cron$
);
