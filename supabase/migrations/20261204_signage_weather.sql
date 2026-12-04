-- Weather page on the digital signage (Robert, 2026-12-04: "an option whether page on the
-- digital signage ... using zip of the community and an override place to enter a zip code").
--
-- One row per community (no row = weather off). Applies to every screen, the bare facility
-- number included (that one has no signage_screens row). weather_zip blank = the community's
-- own organizations.zip. The screens look the ZIP up (api.zippopotam.us) and read the National
-- Weather Service (api.weather.gov) straight from the TV's browser: both are free, need no key
-- and allow commercial use. Nothing about residents is sent, only the ZIP's coordinates.
create table if not exists public.signage_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  weather_enabled boolean not null default false,
  weather_zip     text check (weather_zip is null or weather_zip ~ '^\d{5}$'),
  updated_by      uuid references public.profiles(id),
  updated_at      timestamptz not null default now()
);

alter table public.signage_settings enable row level security;

create policy signage_settings_read on public.signage_settings for select to authenticated
  using (organization_id = get_my_org_id() or get_my_role() = 'super_admin');
create policy signage_settings_write on public.signage_settings for all to authenticated
  using ((select signage_can_manage(organization_id)))
  with check ((select signage_can_manage(organization_id)));
create policy mfa_gate on public.signage_settings as restrictive for all to authenticated
  using ((select mfa_ok())) with check ((select mfa_ok()));
create policy staff_only_no_portal on public.signage_settings as restrictive for all to authenticated
  using (not (select is_portal_user())) with check (not (select is_portal_user()));

create or replace function public.signage_settings_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  new.weather_zip := nullif(btrim(coalesce(new.weather_zip, '')), '');
  return new;
end $$;
create trigger trg_signage_settings_stamp before insert or update on public.signage_settings
  for each row execute function public.signage_settings_stamp();

-- Screens refresh when the setting changes (signage_ping learns the new table)
create or replace function public.signage_ping()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r record := coalesce(new, old);
  v_org uuid;
  v_key text;
begin
  if tg_table_name in ('announcements', 'activities', 'chapel_services', 'cycle_menus', 'menu_items', 'signage_screens', 'signage_settings') then
    v_org := r.organization_id;
  elsif tg_table_name = 'cycle_menu_days' then
    select organization_id into v_org from cycle_menus where id = r.cycle_menu_id;
  elsif tg_table_name = 'cycle_menu_meals' then
    select m.organization_id into v_org
      from cycle_menu_days d join cycle_menus m on m.id = d.cycle_menu_id
     where d.id = r.cycle_menu_day_id;
  elsif tg_table_name = 'meal_courses' then
    select m.organization_id into v_org
      from cycle_menu_meals ml
      join cycle_menu_days d on d.id = ml.cycle_menu_day_id
      join cycle_menus m on m.id = d.cycle_menu_id
     where ml.id = r.meal_id;
  end if;
  if v_org is null then return null; end if;

  v_key := 'signage.sent_' || replace(v_org::text, '-', '_');
  if coalesce(current_setting(v_key, true), '') = '1' then return null; end if;
  perform set_config(v_key, '1', true);

  begin
    perform realtime.send(jsonb_build_object('table', tg_table_name), 'refresh', 'signage-' || v_org, false);
  exception when others then
    null;
  end;
  return null;
end;
$function$;

create trigger signage_ping after insert or update or delete on public.signage_settings
  for each row execute function public.signage_ping();

-- What a public screen needs: is the weather page on, and which ZIP (override, else the
-- community's). Anon-callable like signage_resolve(); returns nothing for an unknown slug.
create or replace function public.signage_weather(p_slug text)
returns table(enabled boolean, zip text)
language sql stable security definer set search_path = public as $$
  select coalesce(s.weather_enabled, false),
         coalesce(s.weather_zip, nullif(substring(btrim(coalesce(o.zip, '')) from '^\d{5}'), ''))
    from organizations o
    left join signage_settings s on s.organization_id = o.id
   where o.slug = p_slug and o.is_active
$$;
revoke all on function public.signage_weather(text) from public;
grant execute on function public.signage_weather(text) to anon, authenticated;
