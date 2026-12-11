-- Vertical screens (Robert, 2026-12-11: "we need a vertical display for TV and sign").
-- signage_screens.orientation: 'landscape' (default), 'portrait' or 'portrait_flip'.
-- A vertical screen whose TV still sends a sideways picture gets the page turned a
-- quarter turn (ScreenFrame.jsx); 'portrait_flip' turns it the other way, for a TV
-- mounted turned the other direction. signage_resolve() now returns it.
alter table public.signage_screens
  add column if not exists orientation text not null default 'landscape'
  check (orientation in ('landscape', 'portrait', 'portrait_flip'));

drop function if exists public.signage_resolve(integer, text);
create function public.signage_resolve(p_number integer, p_url_name text)
 returns table(org_slug text, display text, screen_name text, screen_id uuid, cycle_menu_id uuid, orientation text)
 language sql stable security definer
 set search_path to 'public'
as $function$
  select o.slug,
         coalesce(s.display, 'signage'),
         s.name,
         s.id,
         s.cycle_menu_id,
         coalesce(s.orientation, 'landscape')
    from organizations o
    left join signage_screens s
      on s.organization_id = o.id and s.is_active and s.url_name = lower(btrim(coalesce(p_url_name, '')))
   where o.facility_number = p_number and o.is_active
     and (coalesce(p_url_name, '') = '' or s.id is not null)
$function$;
grant execute on function public.signage_resolve(integer, text) to anon, authenticated;
