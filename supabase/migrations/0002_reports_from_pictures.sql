-- Reports added from pictures (S8.1, #121). The pictures, or the one scanned
-- PDF, are kept as the original report at {user_id}/{report_id}/1.png,
-- 2.jpg, and so on, in the patient's page order. file_path is that folder,
-- {user_id}/{report_id}. raw_text is the text the patient checked and
-- corrected, since a picture has no text of its own. The owner-only rules on
-- storage.objects already cover the folder, because they check only its first
-- part, the user id.

alter table public.reports drop constraint reports_source_check;
alter table public.reports
  add constraint reports_source_check check (source in ('pdf', 'pasted', 'pictures'));

update storage.buckets
set allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg']
where id = 'reports';
