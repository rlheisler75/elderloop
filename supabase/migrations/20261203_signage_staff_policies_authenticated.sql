-- Signage screens lost activities, chapel services and the dining menu (Robert, 2026-12-03:
-- "the signage screens should be outside of a sign-in").
--
-- 20261111_profile_private_fields_lock removed anon's SELECT on profiles. These seven staff
-- policies were written TO public (every role, anon included) and look up profiles, so for a
-- public signage screen Postgres evaluated them, hit "permission denied for table profiles"
-- and refused the whole request (401), even though the tv_public_read_* policies allow it.
-- Announcements kept working because their staff policies don't read profiles.
--
-- They only ever matched signed-in staff (auth.uid()), so they become TO authenticated. Staff
-- access is unchanged; anon is left with the tv_public_read_* / public_view_* policies the
-- screens were built on. Checked 2026-12-03: these are the only public-role SELECT/ALL
-- policies reading profiles on a table anon reads.
alter policy org_staff_manage_activities on public.activities       to authenticated;
alter policy org_staff_manage_chapel     on public.chapel_services  to authenticated;
alter policy org_access_cycle_menus      on public.cycle_menus      to authenticated;
alter policy org_write_cycle_menu_days   on public.cycle_menu_days  to authenticated;
alter policy org_write_cycle_menu_meals  on public.cycle_menu_meals to authenticated;
alter policy org_write_meal_courses      on public.meal_courses     to authenticated;
alter policy org_access_menu_items       on public.menu_items       to authenticated;
