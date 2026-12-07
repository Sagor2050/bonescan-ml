-- The cross-account test from Plan Milestone 4, on the access rules themselves.
-- Every check raises an error if it fails. Run with supabase/tests/run.sh.
\set ON_ERROR_STOP on
create schema testkit;

insert into auth.users values
  ('aaaaaaaa-0000-0000-0000-000000000001', now()),
  ('bbbbbbbb-0000-0000-0000-000000000002', now()),
  ('cccccccc-0000-0000-0000-000000000003', null);

create function testkit.act_as(who text) returns void language plpgsql as $$
begin
  perform set_config('test.uid', who, false);
  perform set_config('test.jwt',
    json_build_object('iat', extract(epoch from now())::bigint)::text, false);
  execute 'set role authenticated';
end $$;

create function testkit.must_fail(statement text, label text) returns void
language plpgsql as $$
begin
  execute statement;
  raise exception 'NOT REFUSED: %', label using errcode = 'P0001';
exception
  when insufficient_privilege or check_violation or foreign_key_violation
    or unique_violation then
    raise notice 'refused: %', label;
end $$;

create function testkit.must_affect(statement text, expected int, label text)
returns void language plpgsql as $$
declare affected int;
begin
  execute statement;
  get diagnostics affected = row_count;
  if affected <> expected then
    raise exception 'WRONG: % affected % rows, expected %', label, affected, expected;
  end if;
  raise notice 'ok: %', label;
end $$;

grant usage on schema testkit to anon, authenticated, service_role;
grant execute on all functions in schema testkit to anon, authenticated, service_role;

-- A adds a report, a finding, and a file.
select testkit.act_as('aaaaaaaa-0000-0000-0000-000000000001');
insert into public.reports (id, source, raw_text, exam_date, exam_date_source, file_path)
values ('11111111-0000-0000-0000-000000000001', 'pdf', 'fictional report', '2026-09-14',
        'report', 'aaaaaaaa-0000-0000-0000-000000000001/11111111-0000-0000-0000-000000000001.pdf');
insert into public.findings (id, report_id, bone, side, certainty, status) values
  ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001',
   'radius', 'left', 'certain', 'placed');
insert into storage.objects (bucket_id, name) values
  ('reports', 'aaaaaaaa-0000-0000-0000-000000000001/11111111-0000-0000-0000-000000000001.pdf');

-- A sees and changes what's allowed.
select testkit.must_affect($$select * from public.reports$$, 1, 'A reads own report');
select testkit.must_affect($$select * from public.findings$$, 1, 'A reads own finding');
select testkit.must_affect($$select * from storage.objects$$, 1, 'A reads own file');
select testkit.must_affect(
  $$update public.reports set exam_date = '2026-09-15', exam_date_source = 'patient'$$,
  1, 'A changes the exam date');
select testkit.must_affect(
  $$update public.findings set side = 'right', entered_by_patient = true$$,
  1, 'A corrects a finding');

-- A report lists each fracture once: the same bone, side, and part (#111).
select testkit.must_fail(
  $$insert into public.findings (report_id, bone, side, certainty, status)
    values ('11111111-0000-0000-0000-000000000001', 'radius', 'right', 'certain', 'placed')$$,
  'A repeats a fracture with no part');
insert into public.findings (id, report_id, bone, side, part, certainty, status) values
  ('22222222-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001',
   'radius', 'right', '{shaft,distal}', 'certain', 'placed');
select testkit.must_fail(
  $$insert into public.findings (report_id, bone, side, part, certainty, status)
    values ('11111111-0000-0000-0000-000000000001', 'radius', 'right', '{distal,shaft}',
            'certain', 'placed')$$,
  'A repeats a fracture with its parts in another order');
select testkit.must_fail(
  $$update public.findings set part = '{}'
    where id = '22222222-0000-0000-0000-000000000002'$$,
  'A changes a finding into a repeat');
select testkit.must_affect(
  $$insert into public.findings (report_id, certainty, status) values
      ('11111111-0000-0000-0000-000000000001', 'certain', 'outside_coverage'),
      ('11111111-0000-0000-0000-000000000001', 'certain', 'outside_coverage')$$,
  2, 'A lists two findings with no bone');
select testkit.must_affect(
  $$delete from public.findings
    where id <> '22222222-0000-0000-0000-000000000001'$$,
  3, 'A removes the extra findings');

-- The report and the wording it came from are never edited (NFR4).
select testkit.must_fail($$update public.reports set raw_text = 'edited'$$, 'A edits report text');
select testkit.must_fail($$update public.reports set user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, 'A gives a report away');
select testkit.must_fail($$update public.findings set wording = '[]'$$, 'A edits report wording');
select testkit.must_fail(
  $$insert into public.reports (source, raw_text, exam_date, exam_date_source)
    values ('pasted', 'x', current_date + 30, 'patient')$$,
  'exam date in the future');

-- B can't read, change, or delete any of it, by any route.
select testkit.act_as('bbbbbbbb-0000-0000-0000-000000000002');
select testkit.must_affect($$select * from public.reports$$, 0, 'B sees none of A''s reports');
select testkit.must_affect($$select * from public.findings$$, 0, 'B sees none of A''s findings');
select testkit.must_affect($$select * from storage.objects$$, 0, 'B sees none of A''s files');
select testkit.must_affect($$update public.reports set exam_date = '2026-01-01'$$, 0, 'B can''t change A''s report');
select testkit.must_affect($$update public.findings set side = 'left'$$, 0, 'B can''t change A''s finding');
select testkit.must_affect($$delete from public.findings$$, 0, 'B can''t delete A''s finding');
select testkit.must_affect($$delete from public.reports$$, 0, 'B can''t delete A''s report');
select testkit.must_affect($$delete from storage.objects$$, 0, 'B can''t delete A''s file');
select testkit.must_fail(
  $$insert into public.reports (user_id, source, raw_text, exam_date, exam_date_source)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'pasted', 'x', '2026-01-01', 'patient')$$,
  'B adds a report to A''s account');
select testkit.must_fail(
  $$insert into public.findings (report_id, certainty, status)
    values ('11111111-0000-0000-0000-000000000001', 'certain', 'placed')$$,
  'B adds a finding to A''s report');
select testkit.must_fail(
  $$insert into storage.objects (bucket_id, name)
    values ('reports', 'aaaaaaaa-0000-0000-0000-000000000001/planted.pdf')$$,
  'B plants a file in A''s folder');

-- A report from pictures keeps them in a folder of their own (S8.1). Only its
-- owner can reach them.
select testkit.act_as('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.reports (id, source, raw_text, exam_date, exam_date_source, file_path)
values ('44444444-0000-0000-0000-000000000004', 'pictures', 'checked text', '2026-09-14',
        'report', 'bbbbbbbb-0000-0000-0000-000000000002/44444444-0000-0000-0000-000000000004');
insert into storage.objects (bucket_id, name) values
  ('reports', 'bbbbbbbb-0000-0000-0000-000000000002/44444444-0000-0000-0000-000000000004/1.png'),
  ('reports', 'bbbbbbbb-0000-0000-0000-000000000002/44444444-0000-0000-0000-000000000004/2.jpg');
select testkit.must_affect($$select * from storage.objects$$, 2, 'B reads own pictures');
select testkit.must_fail(
  $$insert into public.reports (source, raw_text, exam_date, exam_date_source)
    values ('photo', 'x', '2026-01-01', 'patient')$$,
  'unknown report source');
select testkit.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select testkit.must_affect(
  $$select * from storage.objects where name like 'bbbbbbbb%'$$, 0, 'A sees none of B''s pictures');
select testkit.must_affect(
  $$delete from storage.objects where name like 'bbbbbbbb%'$$, 0, 'A can''t delete B''s pictures');
select testkit.act_as('bbbbbbbb-0000-0000-0000-000000000002');
select testkit.must_affect($$delete from storage.objects$$, 2, 'B deletes own pictures');
select testkit.must_affect($$delete from public.reports$$, 1, 'B deletes own picture report');

-- Scan images attached to a report (S7.1): only its owner reaches them, at most
-- 10 per report, and they are never changed.
select testkit.act_as('aaaaaaaa-0000-0000-0000-000000000001');
insert into public.scan_images (report_id, file_path, file_name, content_type)
select '11111111-0000-0000-0000-000000000001',
       'aaaaaaaa-0000-0000-0000-000000000001/scans/11111111-0000-0000-0000-000000000001/' || n || '.png',
       'xray-' || n || '.png', 'image/png'
from generate_series(1, 10) as n;
select testkit.must_affect($$select * from public.scan_images$$, 10, 'A reads own scan images');
select testkit.must_fail(
  $$insert into public.scan_images (report_id, file_path, content_type)
    values ('11111111-0000-0000-0000-000000000001',
            'aaaaaaaa-0000-0000-0000-000000000001/scans/11111111-0000-0000-0000-000000000001/11.png',
            'image/png')$$,
  'an 11th scan image');
select testkit.must_fail(
  $$update public.scan_images set file_name = 'renamed'$$, 'A changes a scan image');
-- The view label is the one thing that can change (S7.2).
select testkit.must_affect(
  $$update public.scan_images set view = 'lateral' where file_name = 'xray-1.png'$$,
  1, 'A labels a scan image''s view');
select testkit.must_affect(
  $$update public.scan_images set view = null where file_name = 'xray-1.png'$$,
  1, 'A clears a scan image''s view');
select testkit.must_fail(
  $$update public.scan_images set view = 'sideways'$$, 'a view that is not in Requirements A.7');
select testkit.must_fail(
  $$update public.scan_images set view = 'front', file_path = 'elsewhere.png'$$,
  'A moves a scan image while labeling it');
select testkit.must_fail(
  $$insert into public.scan_images (report_id, file_path, content_type)
    values ('11111111-0000-0000-0000-000000000001',
            'aaaaaaaa-0000-0000-0000-000000000001/scans/11111111-0000-0000-0000-000000000001/x.gif',
            'image/gif')$$,
  'a scan image that is not JPEG, PNG, or PDF');
select testkit.must_affect(
  $$delete from public.scan_images where file_name = 'xray-10.png'$$, 1, 'A removes a scan image');

select testkit.act_as('bbbbbbbb-0000-0000-0000-000000000002');
select testkit.must_affect($$select * from public.scan_images$$, 0, 'B sees none of A''s scan images');
select testkit.must_affect($$delete from public.scan_images$$, 0, 'B can''t remove A''s scan images');
select testkit.must_affect(
  $$update public.scan_images set view = 'front'$$, 0, 'B can''t label A''s scan images');
select testkit.must_fail(
  $$insert into public.scan_images (report_id, file_path, content_type)
    values ('11111111-0000-0000-0000-000000000001',
            'bbbbbbbb-0000-0000-0000-000000000002/scans/11111111-0000-0000-0000-000000000001/x.png',
            'image/png')$$,
  'B attaches a scan image to A''s report');

-- An account with an unconfirmed email can't store reports (S6.1).
select testkit.act_as('cccccccc-0000-0000-0000-000000000003');
select testkit.must_fail(
  $$insert into public.reports (source, raw_text, exam_date, exam_date_source)
    values ('pasted', 'x', '2026-01-01', 'patient')$$,
  'unconfirmed account adds a report');
select testkit.must_fail(
  $$insert into storage.objects (bucket_id, name)
    values ('reports', 'cccccccc-0000-0000-0000-000000000003/x.pdf')$$,
  'unconfirmed account adds a file');

-- Nobody signed in can reach anything.
reset role;
set role anon;
select testkit.must_fail($$select * from public.reports$$, 'anon reads reports');
select testkit.must_fail($$select public.delete_my_account()$$, 'anon deletes an account');
reset role;

-- Deleting an account needs a fresh sign-in.
select testkit.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select set_config('test.jwt', json_build_object('iat', extract(epoch from now())::bigint - 3600)::text, false);
do $$
begin
  perform public.delete_my_account();
  raise exception 'NOT REFUSED: delete with an old sign-in' using errcode = 'P0001';
exception when raise_exception then
  if sqlerrm like 'NOT REFUSED%' then raise; end if;
  raise notice 'refused: delete with an old sign-in';
end $$;

-- Deleting a report deletes its findings (S1.3).
select testkit.act_as('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.reports (id, source, raw_text, exam_date, exam_date_source) values
  ('33333333-0000-0000-0000-000000000003', 'pasted', 'x', '2026-01-01', 'patient');
insert into public.findings (report_id, certainty, status) values
  ('33333333-0000-0000-0000-000000000003', 'certain', 'placed');
select testkit.must_affect($$delete from public.reports$$, 1, 'B deletes own report');
select testkit.must_affect($$select * from public.findings$$, 0, 'its findings are gone');

-- Deleting an account deletes everything in it (S6.3, NFR10).
select testkit.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.delete_my_account();
reset role;
select testkit.must_affect($$select * from auth.users where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 0, 'A''s account is gone');
select testkit.must_affect($$select * from public.reports where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 0, 'A''s reports are gone');
select testkit.must_affect($$select * from public.findings where report_id = '11111111-0000-0000-0000-000000000001'$$, 0, 'A''s findings are gone');
select testkit.must_affect($$select * from public.scan_images where report_id = '11111111-0000-0000-0000-000000000001'$$, 0, 'A''s scan images are gone');

-- The same email address can sign up again (S6.3). A new id means an empty account.
insert into auth.users values ('aaaaaaaa-0000-0000-0000-00000000000a', now());
select testkit.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select testkit.must_affect($$select * from public.reports$$, 0, 'new account starts empty');
reset role;

-- The quick demo (S11.1) and keeping its report (S11.2). A guest is an
-- anonymous sign-in that can save one report and nothing else.
insert into auth.users (id, email_confirmed_at, is_anonymous, created_at) values
  ('7d7d7d7d-0000-0000-0000-000000000007', null, true, now()),
  ('7e7e7e7e-0000-0000-0000-000000000007', null, true, now() - interval '2 days'),
  ('7f7f7f7f-0000-0000-0000-000000000007', null, true, now() - interval '1 day');

-- Guest D sends a file, then saves one report with a finding.
select testkit.act_as('7d7d7d7d-0000-0000-0000-000000000007');
insert into storage.objects (bucket_id, name) values
  ('reports', '7d7d7d7d-0000-0000-0000-000000000007/55555555-0000-0000-0000-000000000005.pdf');
select testkit.must_fail($$insert into storage.objects (bucket_id, name)
  values ('reports', '7d7d7d7d-0000-0000-0000-000000000007/scans/x/1.png')$$, 'guest adds a scan image file');
select testkit.must_fail($$insert into storage.objects (bucket_id, name)
  values ('reports', '7e7e7e7e-0000-0000-0000-000000000007/x.pdf')$$, 'guest adds a file to another folder');
insert into public.reports (id, source, raw_text, exam_date, exam_date_source, file_path)
values ('55555555-0000-0000-0000-000000000005', 'pdf', 'fictional report', '2026-09-14', 'report',
        '7d7d7d7d-0000-0000-0000-000000000007/55555555-0000-0000-0000-000000000005.pdf');
insert into public.findings (report_id, bone, side, certainty, status) values
  ('55555555-0000-0000-0000-000000000005', 'radius', 'left', 'certain', 'placed');
select testkit.must_affect($$select * from public.reports$$, 1, 'guest reads own report');
select testkit.must_affect($$select * from public.findings$$, 1, 'guest reads own finding');

-- Guest E, who hasn't saved a report, can send at most 10 files: enough for one
-- report's pictures, and no more, so a guest can't fill the project's storage.
select testkit.act_as('7e7e7e7e-0000-0000-0000-000000000007');
insert into storage.objects (bucket_id, name)
  select 'reports', '7e7e7e7e-0000-0000-0000-000000000007/r/' || page || '.png'
  from generate_series(1, 10) as page;
select testkit.must_fail($$insert into storage.objects (bucket_id, name)
  values ('reports', '7e7e7e7e-0000-0000-0000-000000000007/r/11.png')$$, 'guest sends an 11th file');
reset role;
delete from storage.objects where name like '7e7e7e7e-0000-0000-0000-000000000007/%';
select testkit.act_as('7d7d7d7d-0000-0000-0000-000000000007');

-- One report only, and nothing else.
select testkit.must_fail($$insert into public.reports (source, raw_text, exam_date, exam_date_source)
  values ('pasted', 'x', '2026-01-01', 'report')$$, 'guest saves a second report');
select testkit.must_fail($$insert into storage.objects (bucket_id, name)
  values ('reports', '7d7d7d7d-0000-0000-0000-000000000007/more.pdf')$$, 'guest adds a file after the report');
select testkit.must_fail($$insert into public.scan_images (report_id, file_path, content_type)
  values ('55555555-0000-0000-0000-000000000005', 'x', 'image/png')$$, 'guest attaches a scan image');
-- Refused by the guest rule itself, not by some other check.
do $$
declare attempt text;
begin
  foreach attempt in array array[
    'select * from public.create_share_link(array[''55555555-0000-0000-0000-000000000005'']::uuid[], 7)',
    'select public.set_default_share_expiry(7)'
  ] loop
    begin
      execute attempt;
      raise exception 'NOT REFUSED: guest runs %', attempt using errcode = 'P0001';
    exception when insufficient_privilege then
      if sqlerrm not like 'A guest can''t do this%' then raise; end if;
      raise notice 'refused: guest runs %', attempt;
    end;
  end loop;
end $$;
select testkit.must_fail($$select * from public.expired_guests()$$, 'guest lists expired guests');
reset role;

-- An account can't use the guest rules, and doesn't see the guest's report.
select testkit.act_as('cccccccc-0000-0000-0000-000000000003');
select testkit.must_fail($$insert into public.reports (source, raw_text, exam_date, exam_date_source)
  values ('pasted', 'x', '2026-01-01', 'report')$$, 'unconfirmed account saves as a guest');
reset role;
select testkit.act_as('bbbbbbbb-0000-0000-0000-000000000002');
select testkit.must_affect($$select * from public.reports where id = '55555555-0000-0000-0000-000000000005'$$,
  0, 'account reads a guest report');
do $$
begin
  perform public.end_guest_session();
  raise exception 'NOT REFUSED: an account ends itself as a guest' using errcode = 'P0001';
exception when raise_exception then
  if sqlerrm like 'NOT REFUSED%' then raise; end if;
  raise notice 'refused: an account ends itself as a guest';
end $$;
reset role;
select testkit.must_affect($$select * from auth.users where id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, 1, 'the account is still there');

-- The clean-up lists a guest once 23 h 55 min have passed since their report was
-- added, or since they signed in if they saved none. Never an account.
reset role;
insert into public.reports (id, user_id, source, raw_text, exam_date, exam_date_source, added_at)
values ('66666666-0000-0000-0000-000000000006', '7f7f7f7f-0000-0000-0000-000000000007',
        'pasted', 'x', '2026-01-01', 'report', now() - interval '23 hours 56 minutes');
set role anon;
select testkit.must_fail($$select * from public.expired_guests()$$, 'anon lists expired guests');
reset role;
set role service_role;
select testkit.must_affect($$select * from public.expired_guests()$$, 2, 'two guests have expired');
select testkit.must_affect($$select * from public.expired_guests()
  where id in ('7e7e7e7e-0000-0000-0000-000000000007', '7f7f7f7f-0000-0000-0000-000000000007')$$,
  2, 'the old empty guest and the guest with a day-old report');
reset role;
update public.reports set added_at = now() - interval '23 hours'
  where id = '66666666-0000-0000-0000-000000000006';
set role service_role;
select testkit.must_affect($$select * from public.expired_guests()
  where id = '7f7f7f7f-0000-0000-0000-000000000007'$$, 0,
  'a report added less than 23 h 55 min ago stays, however old the sign-in');
reset role;

-- The guest ends the demo: their sign-in, report, and findings are gone.
select testkit.act_as('7d7d7d7d-0000-0000-0000-000000000007');
select public.end_guest_session();
reset role;
select testkit.must_affect($$select * from auth.users where id = '7d7d7d7d-0000-0000-0000-000000000007'$$, 0, 'the guest''s sign-in is gone');
select testkit.must_affect($$select * from public.reports where id = '55555555-0000-0000-0000-000000000005'$$, 0, 'the guest''s report is gone');
select testkit.must_affect($$select * from public.findings where report_id = '55555555-0000-0000-0000-000000000005'$$, 0, 'the guest''s findings are gone');

-- The clean-up's own deletion is web/api/guests, tested in web/server. Here the
-- leftover guests go, so the sharing checks start clean.
delete from auth.users where id in
  ('7e7e7e7e-0000-0000-0000-000000000007', '7f7f7f7f-0000-0000-0000-000000000007');

\echo ALL ACCESS CHECKS PASSED
