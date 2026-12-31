-- AI Add-on: a Hiring section (Write with AI on job postings, ai-assist task job_draft)
alter table public.ai_settings drop constraint ai_settings_section_check;
alter table public.ai_settings add constraint ai_settings_section_check
  check (section in ('maintenance', 'social_services', 'marketing', 'communication', 'hiring'));
