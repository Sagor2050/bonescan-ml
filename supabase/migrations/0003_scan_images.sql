-- Scan images the patient attaches to a report (S7.1, #118): up to 10 per
-- report, each a JPEG, PNG, or PDF of up to 20 MB. They are shown beside the
-- model exactly as added (NFR4) and never place, move, or remove a marker
-- (Requirements 3.2), so nothing here touches findings.
--
-- Files are kept at {user_id}/scans/{report_id}/{scan_image_id}.{ext}. The
-- owner-only rules on storage.objects already cover them, because they check
-- only the first folder, the user id. A row is never changed, only added or
-- deleted, and deleting a report deletes its rows.

create table public.scan_images (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports (id) on delete cascade,
  file_path text not null unique,
  -- The name the file had on the patient's computer, shown beside it.
  file_name text not null default '',
  content_type text not null check (
    content_type in ('image/jpeg', 'image/png', 'application/pdf')
  ),
  added_at timestamptz not null default now()
);
create index scan_images_report on public.scan_images (report_id, added_at);

alter table public.scan_images enable row level security;

-- How many scan images a report has. The insert rule uses it to stop at 10.
create function public.scan_image_count(target uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.scan_images where report_id = target;
$$;

create policy "owners read their scan images" on public.scan_images
  for select to authenticated using (public.owns_report(report_id));
create policy "confirmed owners attach scan images" on public.scan_images
  for insert to authenticated
  with check (
    public.owns_report(report_id)
    and public.email_is_confirmed()
    and public.scan_image_count(report_id) < 10
    and file_path like auth.uid()::text || '/scans/' || report_id::text || '/%'
  );
create policy "owners remove their scan images" on public.scan_images
  for delete to authenticated using (public.owns_report(report_id));

revoke all on public.scan_images from anon, authenticated;
grant select, insert, delete on public.scan_images to authenticated;

-- Scan images can be up to 20 MB. The reader still refuses report files over
-- 10 MB before they get here.
update storage.buckets set file_size_limit = 20971520 where id = 'reports';

revoke all on function public.scan_image_count(uuid) from public, anon;
grant execute on function public.scan_image_count(uuid) to authenticated;
