-- Resident contact email (Robert, 2026-12-30). Optional, typed on the resident form like the
-- phone number. It is not a login: portal access still comes only from enable-resident-portal
-- (profiles.email). residents has column-level SELECT, so the new column needs its own grant.
alter table public.residents add column if not exists email text;
grant select (email) on public.residents to authenticated;
