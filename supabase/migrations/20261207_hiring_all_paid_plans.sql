-- Hiring is included in every plan except the free Starter plan (Robert 2026-12-07,
-- no extra charge). plan_allows_module() already leaves it out of Starter; the
-- create-org edge function's ALL_MODULES and the Stripe webhook (all active modules
-- for paid plans) turn it on for new and upgraded communities.
insert into public.organization_modules (organization_id, module_key, is_enabled, enabled_at)
select o.id, 'hiring', true, now()
  from public.organizations o
 where plan_allows_module(o.id, 'hiring')
on conflict (organization_id, module_key) do update set is_enabled = true;
