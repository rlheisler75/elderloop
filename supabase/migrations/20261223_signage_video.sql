-- Video clips on announcements for the digital signage screens.
-- An announcement can carry one short video: an uploaded MP4/WebM/MOV (bucket
-- signage-videos) or a YouTube link. video_layout: full (its own full-screen
-- slide), left or right (beside the announcement text, like a photo).
-- video_every: shown every run of the slideshow (1), every other run (2) or
-- every third run (3). The slide stays up until the clip ends.

alter table public.announcements
  add column if not exists video_url    text,
  add column if not exists video_kind   text,
  add column if not exists video_layout text not null default 'full',
  add column if not exists video_every  smallint not null default 1;

alter table public.announcements drop constraint if exists announcements_video_kind_check;
alter table public.announcements add constraint announcements_video_kind_check
  check (video_kind is null or video_kind in ('upload', 'youtube'));
alter table public.announcements drop constraint if exists announcements_video_layout_check;
alter table public.announcements add constraint announcements_video_layout_check
  check (video_layout in ('full', 'left', 'right'));
alter table public.announcements drop constraint if exists announcements_video_every_check;
alter table public.announcements add constraint announcements_video_every_check
  check (video_every between 1 and 3);
alter table public.announcements drop constraint if exists announcements_video_pair_check;
alter table public.announcements add constraint announcements_video_pair_check
  check ((video_url is null) = (video_kind is null));

-- Public bucket: TV screens play the clips without signing in.
-- 50 MB per file (the project's upload limit); MP4, WebM, MOV.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('signage-videos', 'signage-videos', true, 52428800,
        array['video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Files live at <org id>/<file>. Anyone who can post announcements in that
-- community may upload or remove; everyone may watch.
drop policy if exists signage_videos_read on storage.objects;
create policy signage_videos_read on storage.objects
  for select to public
  using (bucket_id = 'signage-videos');

drop policy if exists signage_videos_insert on storage.objects;
create policy signage_videos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'signage-videos'
    and (storage.foldername(name))[1] = (select get_my_org_id())::text
    and (select can('communication', 'create'))
  );

drop policy if exists signage_videos_delete on storage.objects;
create policy signage_videos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'signage-videos'
    and (storage.foldername(name))[1] = (select get_my_org_id())::text
    and ((select can('communication', 'create')) or (select can('communication', 'edit')))
  );
