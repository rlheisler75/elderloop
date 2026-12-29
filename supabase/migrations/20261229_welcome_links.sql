-- Welcome emails get their own 7-day setup link (Robert, 2026-12-29).
-- Supabase's one-time codes last 24 hours and share one setting with password resets, so
-- a welcome email carries our own code instead. Opening the link never uses it up (email
-- scanners open every link); it stops working when the person sets a password, a newer
-- welcome is sent, their email changes, their account is turned off, or 7 days pass.
-- The welcome-link Edge Function trades a good code for a fresh Supabase recovery code.

create table if not exists public.welcome_links (
  user_id    uuid primary key references auth.users(id) on delete cascade,  -- one per person: a new one replaces the old
  token_hash text not null unique,                                          -- sha256; the code itself is never stored
  email      text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);

-- Server only: no policies, no app grants
alter table public.welcome_links enable row level security;
revoke all on public.welcome_links from public, anon, authenticated;
grant select, insert, update, delete on public.welcome_links to service_role;

create or replace function public.create_welcome_link(p_user uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_email text;
begin
  select lower(u.email) into v_email from auth.users u where u.id = p_user;
  if v_email is null then return null; end if;
  insert into public.welcome_links (user_id, token_hash, email)
  values (p_user, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_email)
  on conflict (user_id) do update
    set token_hash = excluded.token_hash, email = excluded.email,
        created_at = now(), expires_at = now() + interval '7 days';
  return v_token;
end $$;

-- The sign-in email a code belongs to, or null when the code is no good
create or replace function public.check_welcome_link(p_token text)
returns text language sql stable security definer set search_path = '' as $$
  select u.email::text
    from public.welcome_links w
    join auth.users u on u.id = w.user_id
    join public.profiles p on p.id = w.user_id
   where w.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
     and w.expires_at > now()
     and lower(u.email) = w.email
     and p.is_active is not false
$$;

revoke all on function public.create_welcome_link(uuid) from public, anon, authenticated;
revoke all on function public.check_welcome_link(text) from public, anon, authenticated;
grant execute on function public.create_welcome_link(uuid) to service_role;
grant execute on function public.check_welcome_link(text) to service_role;

-- Setting a password any way (welcome link or Forgot password) ends the welcome link
create or replace function public.end_welcome_link()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    delete from public.welcome_links where user_id = new.id;
  exception when others then
    raise warning 'end_welcome_link: %', sqlerrm;  -- never block a password change
  end;
  return new;
end $$;
revoke all on function public.end_welcome_link() from public, anon, authenticated;

drop trigger if exists trg_end_welcome_link on auth.users;
create trigger trg_end_welcome_link
  after update of encrypted_password on auth.users
  for each row when (old.encrypted_password is distinct from new.encrypted_password)
  execute function public.end_welcome_link();
