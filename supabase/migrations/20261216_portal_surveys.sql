-- Surveys in the resident and family portals (2026-12-16).
--
-- surveys.show_in_portal existed but nothing read it. Now a published, active
-- survey with show_in_portal appears in the portal for portal_audience
-- (residents / families / both), inside its start/end dates.
--
-- Anonymous surveys (allow_anonymous) must really be anonymous when the screen
-- says so:
--   * the response row never gets respondent_id, a name or an email from the
--     portal login (the person may still type a name on the public link);
--   * submitted_at is cut to the day, so a time can't be matched to a login;
--   * "already answered" is kept in survey_portal_completions, which holds only
--     survey + person + round, no date and no link to the response.
-- Portal users never read survey_responses / survey_answers; staff never read
-- survey_portal_completions (only a count through portal_survey_participation).

alter table public.surveys
  add column if not exists portal_audience text not null default 'both';
do $$ begin
  alter table public.surveys add constraint surveys_portal_audience_check
    check (portal_audience in ('residents', 'families', 'both'));
exception when duplicate_object then null; end $$;

-- First day of the survey's current round: periodic surveys start a new round
-- every recur_days from their start date (else the day they were created).
create or replace function public.survey_round_start(p_survey uuid)
returns date language sql stable security definer set search_path to 'public' as $$
  select case
    when s.survey_type = 'periodic' and coalesce(s.recur_days, 0) > 0 then
      coalesce(s.start_date, s.created_at::date)
        + (greatest(current_date - coalesce(s.start_date, s.created_at::date), 0) / s.recur_days) * s.recur_days
    else coalesce(s.start_date, s.created_at::date)
  end
  from surveys s where s.id = p_survey
$$;

create table if not exists public.survey_portal_completions (
  survey_id   uuid not null references public.surveys(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  round_start date not null,
  primary key (survey_id, user_id, round_start)
);
alter table public.survey_portal_completions enable row level security;
revoke all on public.survey_portal_completions from anon, authenticated;
grant select on public.survey_portal_completions to authenticated;
drop policy if exists survey_completions_own on public.survey_portal_completions;
create policy survey_completions_own on public.survey_portal_completions
  for select to authenticated using (user_id = auth.uid());
drop policy if exists mfa_gate on public.survey_portal_completions;
create policy mfa_gate on public.survey_portal_completions as restrictive
  for all to authenticated using ((select mfa_ok())) with check ((select mfa_ok()));

-- Is this portal login in the survey's audience?
create or replace function public._portal_survey_open(p_survey uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from surveys s join profiles p on p.id = auth.uid()
    where s.id = p_survey
      and s.organization_id = p.organization_id
      and p.role::text in ('resident', 'family')
      and s.is_active and s.is_published and s.show_in_portal
      and (s.start_date is null or s.start_date <= current_date)
      and (s.end_date is null or s.end_date >= current_date)
      and (s.portal_audience = 'both'
           or (s.portal_audience = 'residents' and p.role::text = 'resident')
           or (s.portal_audience = 'families'  and p.role::text = 'family'))
  )
$$;

-- The caller's portal surveys, with whether they've answered this round.
create or replace function public.portal_surveys()
returns table (id uuid, title text, description text, allow_anonymous boolean, done boolean)
language sql stable security definer set search_path to 'public' as $$
  select s.id, s.title, s.description, s.allow_anonymous,
         exists (select 1 from survey_portal_completions c
                 where c.survey_id = s.id and c.user_id = auth.uid()
                   and c.round_start = survey_round_start(s.id))
  from surveys s
  where _portal_survey_open(s.id)
  order by s.created_at
$$;

-- Submit from the portal. p_answers: { "<question id>": value } where value is
-- a number (rating / opinion_scale), boolean (binary), text, or an array of
-- option texts (radio / checkbox).
create or replace function public.portal_survey_submit(p_survey uuid, p_answers jsonb)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  s surveys;
  me profiles;
  v_round date;
  v_resp uuid;
  q survey_questions;
  v jsonb;
  v_scores numeric[] := '{}';
begin
  if not _portal_survey_open(p_survey) then
    raise exception 'This survey is not open to you.' using errcode = '42501';
  end if;
  select * into s from surveys where id = p_survey;
  select * into me from profiles where id = auth.uid();
  v_round := survey_round_start(p_survey);

  -- Claim the round first; a second submit fails here.
  begin
    insert into survey_portal_completions (survey_id, user_id, round_start)
    values (p_survey, auth.uid(), v_round);
  exception when unique_violation then
    raise exception 'You have already answered this survey.' using errcode = '23505';
  end;

  for q in select * from survey_questions where survey_id = p_survey loop
    v := p_answers -> q.id::text;
    if q.is_required and (v is null or v = 'null'::jsonb or v = '""'::jsonb or v = '[]'::jsonb) then
      raise exception 'Please answer every required question.' using errcode = '22023';
    end if;
    if v is not null and v <> 'null'::jsonb and q.type in ('rating', 'opinion_scale') then
      v_scores := v_scores || ((v #>> '{}')::numeric / (case when q.type = 'opinion_scale' then 10 else coalesce(q.max_rating, 5) end) * 100);
    end if;
  end loop;

  insert into survey_responses (survey_id, organization_id, respondent_id, respondent_name, respondent_email,
                                respondent_type, status, submitted_at, overall_score)
  values (p_survey, s.organization_id,
          case when s.allow_anonymous then null else me.id end,
          case when s.allow_anonymous then null else coalesce(nullif(trim(coalesce(me.first_name, '') || ' ' || coalesce(me.last_name, '')), ''), me.email) end,
          null,
          me.role::text,
          'completed',
          case when s.allow_anonymous then date_trunc('day', now()) else now() end,
          (select avg(x) from unnest(v_scores) x))
  returning id into v_resp;

  insert into survey_answers (response_id, question_id, rating_value, boolean_value, text_value, selected_options)
  select v_resp, q2.id,
         case when q2.type in ('rating', 'opinion_scale') then (a.v #>> '{}')::int end,
         case when q2.type = 'binary' then (a.v #>> '{}')::boolean end,
         case when q2.type in ('text', 'textarea') then nullif(trim(a.v #>> '{}'), '') end,
         case when q2.type in ('radio', 'checkbox') then
           case when jsonb_typeof(a.v) = 'array' then a.v else jsonb_build_array(a.v #>> '{}') end end
  from survey_questions q2
  join lateral (select p_answers -> q2.id::text as v) a on true
  where q2.survey_id = p_survey and a.v is not null and a.v <> 'null'::jsonb
    and not (q2.type in ('text', 'textarea') and nullif(trim(a.v #>> '{}'), '') is null);
end $$;

-- How many portal logins answered this round (a count, never names).
create or replace function public.portal_survey_participation(p_survey uuid)
returns integer language sql stable security definer set search_path to 'public' as $$
  select count(*)::int from survey_portal_completions c join surveys s on s.id = c.survey_id
  where c.survey_id = p_survey and c.round_start = survey_round_start(p_survey)
    and s.organization_id = get_my_org_id() and not is_portal_user()
$$;

-- Maranatha's new drafts: Resident survey to residents, Family survey to families.
-- (Still unpublished, so nobody sees them until staff publish.)
update public.surveys set show_in_portal = true, portal_audience = 'residents'
 where organization_id = '3fbc9080-8a4f-481d-afac-744ad0d40f59' and title = 'Resident Experience Survey';
update public.surveys set show_in_portal = true, portal_audience = 'families'
 where organization_id = '3fbc9080-8a4f-481d-afac-744ad0d40f59' and title = 'Family Satisfaction Survey';

revoke all on function public.survey_round_start(uuid), public._portal_survey_open(uuid),
  public.portal_surveys(), public.portal_survey_submit(uuid, jsonb), public.portal_survey_participation(uuid) from public, anon;
grant execute on function public.portal_surveys(), public.portal_survey_submit(uuid, jsonb),
  public.portal_survey_participation(uuid) to authenticated;
