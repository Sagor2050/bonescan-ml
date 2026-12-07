-- The quick demo (S11.1, #116). A guest tries the app without an account. The
-- web app signs the guest in anonymously, only so the reader will read their
-- report, and keeps the report in the browser tab's memory. Nothing of the
-- report reaches the database: every rule that adds a report or a file needs a
-- confirmed email, and a guest has no email, so a guest also owns no report to
-- add findings, scan images, or shares to.
--
-- What's left is the guest's empty sign-in. These remove it, and the database
-- removes anything else tied to it, such as a settings row. Supabase's
-- "Allow anonymous sign-ins" setting must be on for the demo to work.

-- Ends the signed-in guest's demo by removing their sign-in. It refuses a real
-- account, which only delete_my_account removes, after a fresh sign-in (S6.3).
create function public.end_guest_session()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
     or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) is not true then
    raise exception 'Only a demo sign-in can end this way';
  end if;
  delete from auth.users where id = auth.uid() and is_anonymous;
end;
$$;

-- A guest who closes the tab can't end their own demo, so each new demo removes
-- the guest sign-ins older than a day (S11.1). Real accounts are never touched.
create function public.clear_old_guest_sessions()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users
  where is_anonymous and created_at < now() - interval '24 hours';
$$;

revoke all on function public.end_guest_session() from public, anon;
grant execute on function public.end_guest_session() to authenticated;
revoke all on function public.clear_old_guest_sessions() from public, anon;
grant execute on function public.clear_old_guest_sessions() to authenticated;
