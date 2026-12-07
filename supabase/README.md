# Supabase setup

Accounts, the database, and file storage (Plan B.1). The tables and access rules
are in [`migrations/`](migrations/). Run these steps once per Supabase project.

## Set up a project

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run each file in `migrations/`, in order.
3. Under **Authentication > Sign In / Providers > Email**, keep email and password
   on, and turn on **Confirm email**. Turn off every other provider, because the
   app asks for nothing but an email address and password (NFR8). On the same
   page, turn on **Allow anonymous sign-ins** for the quick demo (S11.1). A
   guest gives nothing at all, and can keep one report for at most 24 hours
   (see step 8 and below).
4. Under **Authentication > Emails > SMTP Settings**, add a free SMTP sender such
   as Resend. Supabase's built-in email only reaches our team, so sign-up fails
   for everyone else without this.
5. Under **Authentication > URL Configuration**, set the Site URL to the deployed
   web app. Add these to the redirect URLs, for the deployed app and for
   `http://localhost:5173`: `/reports` (after confirming an email) and
   `/reset-password` (after asking for a new password). Any other address falls
   back to the Site URL, so match these exactly.
6. Copy `web/.env.example` to `web/.env.live` and `reader/.env.example` to
   `reader/.env`, and fill in the project URL and anon key. Never commit the real
   values, and never put the service role key in either file.

   Don't name the web file `web/.env`. Vite loads that file in every mode, so
   `npm test` and `npm run test:e2e` would run against the real project.

7. In the Vercel project, under **Settings > Environment Variables**, add
   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for Production and Preview.
   Only the shared-link routes in `web/api/` use them (S10.3). They read a link's
   reports for someone without an account, after the database checks that the
   link is still active. The service-role key passes row-level security, so it
   lives only there: never in a local env file, never with a `VITE_` prefix.
8. Delete the quick demo's guests within 24 hours (S11.1). A database job calls
   `web/api/guests/clear-expired` every 5 minutes. It deletes each guest whose
   report was added 23 hours 55 minutes ago or more, with the report's files
   and findings. Files can only be deleted through Storage, so the job can't do
   it in SQL alone.
   1. Make a long random secret, for example with `openssl rand -hex 32`. In
      the Vercel project, add it as `GUEST_CLEANUP_SECRET` for Production.
   2. Under **Database > Extensions**, turn on `pg_cron` and `pg_net`.
   3. In **SQL Editor**, keep the address and the secret in Vault, and start the
      job. Put the same secret in place of `the-secret`:

      ```sql
      select vault.create_secret(
        'https://bonescan-ml.vercel.app/api/guests/clear-expired',
        'guest_cleanup_url');
      select vault.create_secret('the-secret', 'guest_cleanup_secret');
      select cron.schedule('clear-expired-guests', '*/5 * * * *', $$
        select net.http_post(
          url := (select decrypted_secret from vault.decrypted_secrets
                  where name = 'guest_cleanup_url'),
          headers := jsonb_build_object('Authorization', 'Bearer ' ||
            (select decrypted_secret from vault.decrypted_secrets
             where name = 'guest_cleanup_secret')),
          timeout_milliseconds := 30000);
      $$);
      ```

   4. After 5 minutes, check that it answers 200:
      `select status_code, content from net._http_response order by created desc limit 3;`

## Run the app against the project

From `web/`, then from `reader/`:

```sh
npm run dev -- --mode live
.venv/bin/uvicorn app.main:app --reload --env-file .env
```

The reader doesn't load `.env` by itself. Without `--env-file` it has no project
to check tokens against, so it refuses every report. Its startup log warns about
this and names the missing settings. On a host, the settings are `SUPABASE_URL` and
`SUPABASE_ANON_KEY`, without the web app's `VITE_` prefix.

Only use fictional reports here, like the ones in `tests/fixtures/`.

`npm run dev` doesn't run the `web/api/` routes, so a share link (`/s/...`)
can't load there. Their tests run with `npm test`, and `e2e/shared.spec.ts`
answers for them in the browser.

## Test the access rules

```sh
supabase/tests/run.sh
```

This needs Postgres installed. It runs the migration on a throwaway local database
with stand-ins for Supabase's auth and storage, then tries everything account B
must not be able to do to account A's reports, findings, and files. It doesn't
touch a real project.

Run the same cross-account test on the real project too (Plan, Milestone 4),
because the stand-ins can't prove how Supabase's own API behaves.

## Run the Milestone 4 proofs on the live site

A person runs this by hand, because it needs real accounts. It tries everything
account B must not be able to do to account A, through the app and directly through
Supabase's API. It also tries the files that must be turned away, deletes an
account, and times NFR1 and NFR2.

1. On the live site, make three accounts used only for this, and confirm each one
   from its email. Account C gets deleted.
2. From `web/`, run the script. It asks for the accounts, and hides the passwords:

   ```sh
   node live-proofs/run.mjs
   ```

3. Do the last steps it prints for the deleted account.

It adds fictional reports only and removes them afterward. It needs no env file,
because it gets the project address and publishable key from the deployed page, as
any visitor's browser does. `web/live-proofs/results.json` holds only pass or fail,
status codes, and timings, so it's safe to share.

`node live-proofs/run.mjs --no-login` runs only the checks that need no account.

These still need a person, because they need an inbox:

- Sign up with an address outside the team, and check the email arrives.
- Ask for a new password, and use the link to set one.

## Rules to keep

- A report's text, source, and file are never edited (NFR4). Patients can only
  change its exam date.
- A finding's `wording` is never edited. Patients can correct everything else, and
  a corrected finding is marked `entered_by_patient`.
- A report lists each fracture once: one finding per bone, side, and part.
- A share link keeps only a hash of its token, so its address is shown once and
  can't be rebuilt. Patients only read `share_links`; making, changing, and
  turning off a link go through the functions in `0006_share_links.sql`, which
  check the patient owns the link and every report on it (S10.1).
- The quick demo (S11.1) signs a guest in anonymously. That sign-in stays only
  in the browser it was made in, so only that browser reaches the guest's
  report. A guest can save one report, with its findings and its file, and
  nothing else: no scan images, share links, or settings (`0007_guest_demo.sql`).
- Within 24 hours of being added, a guest's report is moved into an account or
  deleted. If the guest creates an account or signs in, in the same browser,
  the web app saves the report into the account and deletes the guest's copy
  (S11.2). Otherwise the job in step 8 deletes it, or the guest ends the demo.
- Every new table turns on row-level security and gets a test in `tests/`
  (`access.sql`, or `sharing.sql` for share links).
