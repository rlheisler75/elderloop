-- "Coming soon" preview of Send to PointClickCare (Robert, 2026-12-01: let Maranatha's staff see
-- progress before the PointClickCare connection is approved). While a community has no
-- PointClickCare Facility ID, pcc_preview shows a greyed-out note on Social Services notes instead
-- of hiding the feature. It only changes that label: nothing is sent, no other PointClickCare
-- behaviour turns on (the facility ID still gates the portals, Sync Now and the send log).
alter table public.organizations add column if not exists pcc_preview boolean not null default false;

update public.organizations set pcc_preview = true where name ilike 'Maranatha%';
