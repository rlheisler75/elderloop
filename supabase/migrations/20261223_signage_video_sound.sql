-- Announcement videos can ask for sound (Robert 2026-12-23).
-- The screen tries to play the clip unmuted and falls back to muted when the
-- TV's browser blocks sound (Training → Digital Signage TVs explains the setup).
alter table public.announcements
  add column if not exists video_sound boolean not null default false;
