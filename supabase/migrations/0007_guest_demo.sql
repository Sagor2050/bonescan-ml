-- The quick demo (S11.1, #116) and keeping its report (S11.2, #127).
--
-- A guest tries the app without an account. The web app signs the guest in
-- anonymously, and that sign-in is kept only in the browser it was made in, so
-- only that browser can reach the guest's report (S11.1). A guest can save one
-- report, with its findings and its original file, and nothing else: no scan
-- images, no share links, no settings.
--
-- Within 24 hours of being added, the report is either moved into an account
-- (S11.2: the guest creates one or signs in, in the same browser) or deleted
-- with everything made from it (S11.1). The web app moves it. The deletion is
-- the scheduled clean-up in supabase/README.md, which calls web/api/guests.
--
-- Supabase's "Allow anonymous sign-ins" setting must be on for the demo.

-- Whether the signed-in user is a guest: an anonymous sign-in.
create function public.is_guest()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.users where id = auth.uid() and is_anonymous
  );
$$;

-- Whether the signed-in guest has saved their one report.
create function public.guest_has_report()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.reports where user_id = auth.uid());
$$;

-- How many files the signed-in guest holds. A report has at most 10: one PDF,
-- or up to 10 pictures (MAX_PICTURES in web/src/add-report/AddReportScreen.tsx).
create function public.guest_file_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from storage.objects
  where bucket_id = 'reports'
    and (storage.foldername(name))[1] = auth.uid()::text;
$$;

-- One report per guest (S11.1). Its findings are added under the existing
-- "owners add findings" rule, since the guest owns the report.
create policy "guests add one report" on public.reports
  for insert to authenticated
  with check (
    user_id = auth.uid() and public.is_guest() and not public.guest_has_report()
  );

-- The report's original file or pictures, sent before the report itself, so
-- only until the report is saved, and no more than one report needs, so a guest
-- can't fill the project's storage. Never into the scan images folder (S11.1).
create policy "guests add their report's files" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'reports'
    and (storage.foldername(name))[1] = auth.uid()::text
    and (storage.foldername(name))[2] is distinct from 'scans'
    and public.is_guest()
    and not public.guest_has_report()
    and public.guest_file_count() < 10
  );

-- A guest can't share (S11.1), and has no settings to keep. The share and
-- settings functions write these rows themselves, so the rows are checked here.
create function public.refuse_guest_rows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from auth.users
    where id = (to_jsonb(new) ->> tg_argv[0])::uuid and is_anonymous
  ) then
    raise exception 'A guest can''t do this. Create an account first.'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger share_links_refuse_guests
  before insert on public.share_links
  for each row execute function public.refuse_guest_rows('owner_user_id');
create trigger user_settings_refuse_guests
  before insert on public.user_settings
  for each row execute function public.refuse_guest_rows('user_id');

-- Ends the signed-in guest's demo: removes their sign-in, and through the
-- cascades their report and its findings. The web app removes the guest's files
-- first. It refuses a real account, which only delete_my_account removes (S6.3).
create function public.end_guest_session()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_guest() then
    raise exception 'Only a demo sign-in can end this way';
  end if;
  delete from auth.users where id = auth.uid() and is_anonymous;
end;
$$;

-- The guests the clean-up deletes: those whose report was added 23 hours and
-- 55 minutes ago or more, and those who saved no report and signed in that long
-- ago. The clean-up runs every 5 minutes, so each is deleted within 24 hours
-- (S11.1). A guest who became an account is no longer anonymous, so is never
-- listed. Only the clean-up, with the service-role key, can call this.
create function public.expired_guests()
returns table (id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
  from auth.users u
  where u.is_anonymous
    and coalesce(
      (select min(r.added_at) from public.reports r where r.user_id = u.id),
      u.created_at
    ) <= now() - interval '23 hours 55 minutes';
$$;

revoke all on function public.is_guest() from public, anon;
grant execute on function public.is_guest() to authenticated;
revoke all on function public.guest_file_count() from public, anon;
grant execute on function public.guest_file_count() to authenticated;
revoke all on function public.guest_has_report() from public, anon;
grant execute on function public.guest_has_report() to authenticated;
revoke all on function public.refuse_guest_rows() from public, anon, authenticated;
revoke all on function public.end_guest_session() from public, anon;
grant execute on function public.end_guest_session() to authenticated;
revoke all on function public.expired_guests() from public, anon, authenticated;
grant execute on function public.expired_guests() to service_role;
