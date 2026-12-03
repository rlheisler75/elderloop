-- Idle sign-out time per community (Robert, 2026-12-03: "make the time out for elderloop
-- selectable for the facility in the settings, maybe HIPAA = 30 min, non-HIPAA
-- departments 8 hours").
--
-- session_phi_departments: department keys whose staff work with resident health
-- information; they get session_timeout_phi_min. Everyone else on staff gets
-- session_timeout_other_min. Org Admins, Administrators, super admins and portal users
-- always get the HIPAA time. Both default to 30 minutes, so nothing changes until a
-- community sets them (Admin Panel → Settings → Idle Sign-out).
alter table organizations
  add column if not exists session_timeout_phi_min   integer not null default 30,
  add column if not exists session_timeout_other_min integer not null default 30,
  add column if not exists session_phi_departments   jsonb   not null default
    '["nursing","dietary","administration","activities","social_services","hr","payroll","marketing","transportation"]'::jsonb;

alter table organizations drop constraint if exists organizations_session_timeout_phi_chk;
alter table organizations add constraint organizations_session_timeout_phi_chk
  check (session_timeout_phi_min between 5 and 60);
alter table organizations drop constraint if exists organizations_session_timeout_other_chk;
alter table organizations add constraint organizations_session_timeout_other_chk
  check (session_timeout_other_min between 5 and 720);
