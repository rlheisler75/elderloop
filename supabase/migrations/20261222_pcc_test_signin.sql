-- PointClickCare sandbox: "test sign-in only" for ElderLoop support.
-- Lets pcc-note-signin run the Sign In With PointClickCare handshake without a prepared
-- note: sign in, check the identity token and who signed in, revoke the tokens, post nothing.
-- A test state row has no outbound note, and carries the PointClickCare org to sign in to.

alter table public.pcc_oauth_states
  alter column outbound_id drop not null;

alter table public.pcc_oauth_states
  add column if not exists test_org_uuid text;

-- Every row is either a real send (has a note) or a test (has an org), never neither.
alter table public.pcc_oauth_states
  drop constraint if exists pcc_oauth_states_note_or_test;
alter table public.pcc_oauth_states
  add constraint pcc_oauth_states_note_or_test
  check (outbound_id is not null or test_org_uuid is not null);
