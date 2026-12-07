# Week 6 checks

This guide is for teammates running the last checks in #41: the demo, the
first-use test (NFR11), and a final pass in all four browsers. Scoring the
reader's test set (NFR7) has its own guide, [test-set.md](test-set.md).

Use only the two fictional reports in Requirements Appendix B. They're in
`tests/fixtures/` as `report-b1.pdf` and `report-b2.pdf`. Never use a real
report, a test-set report, or a real scan, even to rehearse (Plan section 4,
risk 8).

## Before any of these

Check these on the live site first. Each one breaks part of the demo or the
test if it's missing.

- [ ] The reader on Render runs the Docker image from #152. Without it,
      adding a report as pictures fails (#150).
- [ ] The live Supabase project has every migration in `supabase/migrations/`,
      up to `0007_guest_demo.sql`.
- [ ] For the quick demo: anonymous sign-ins are on, the cleanup job from
      step 8 of `supabase/README.md` is set up, and the anonymous sign-in rate
      limit is lowered or CAPTCHA is on.
- [ ] A teammate has checked all new wording (NFR6): the term explanations,
      the buttons that hide and show the report, and the quick demo text.

**Wake the reader before every run.** It sleeps on Render's free tier, and
the first request can take about a minute. Open
<https://bonescan-ml.onrender.com/health> and wait for an answer. Otherwise
the wait counts against NFR1 in the demo and against the 3 minutes in the
first-use test.

## 1. The demo

### Get ready

- A demo account with no reports in it, signed out.
- On the presenting laptop: `report-b1.pdf`, `report-b2.pdf`, and a
  screenshot of `report-b1.pdf` saved as a PNG for the pictures step.
- The browser at 100% zoom on a 13-inch screen or larger, plus a private
  window for opening the share link.
- A screen recording of one full rehearsal, in case the Wi-Fi fails.

### What to say

The app explains what a report says and where it points. It never judges
recovery. Say "the report says" and read its words. Never say a fracture is
healing well, is better or worse, or needs anything done. Those questions go
to the patient's care team, and the demo should say so.

### Steps

About 10 minutes. The steps marked *optional* can be cut if time is short.

| # | Do | Point out | Story |
| --- | --- | --- | --- |
| 1 | Open <https://bonescan-ml.vercel.app> | What the app does and doesn't do. The skeleton is a standard adult model, not the patient's own bones | NFR5 |
| 2 | Sign in to the demo account | Only an email address and a password | S6.2, NFR8 |
| 3 | **Add a report**, **Upload a PDF**, choose `report-b1.pdf`, **Read my report** | Findings arrive within 10 seconds | S1.1, NFR1 |
| 4 | On **Check the findings**, read the exam date and the one finding | The date, September 14, 2026, comes from the Exam line. One finding: left radius, distal metaphysis, certain. The fracture is in both Findings and Impression but is listed once. The side comes from the Exam line. "No fracture of the ulna" and the soft tissue swelling make no finding. Nothing is saved until you confirm | S1.2, S2.1, S2.2 |
| 5 | Click **Confirm and see the skeleton** | The model and the marker appear within 5 seconds. The marker is on the left radius, which is on the viewer's right in a front view. The label reads "radius (forearm bone, thumb side)". The notice says it's a standard adult skeleton | S2.3, S3.1, NFR2 |
| 6 | Turn and zoom the model, then click **Starting view** | The marker's shape and label say the finding is certain. An uncertain one gets a different shape and label, never only a different color | S3.2, NFR12 |
| 7 | In the **Findings** tab, click the finding. Then open **Your original report** | The model goes to the fracture, and the report highlights the exact words it came from. The PDF is shown exactly as added, with zoom from 50% to 300% | S3.3, S4.2, NFR4 |
| 8 | Click **Show the skeleton only**, then **Show the report again** | The model takes the whole width, then the report comes back | S4.1 |
| 9 | Click **angulation: what it means** | A short explanation written in advance and checked by a teammate. Nothing is written by software while the app runs | S9.1, NFR6 |
| 10 | Add `report-b2.pdf` the same way and confirm it | The exam date is October 12, 2026, not the Comparison date. The finding shows the report's own healing words: **Healing: "interval callus formation", "healing"** | S1.2, S5.3 |
| 11 | In **My reports**, step with **Older** and **Newer** | Reports are in exam-date order, oldest first | S5.1 |
| 12 | Click **Compare reports** | The left radius fracture is **In both reports**, with each report's own healing words. The app never says whether it's going well | S5.2, S5.3 |
| 13 | *Optional.* Switch to **By bone** and choose the left radius | Every report about that bone | S5.1 |
| 14 | *Optional.* **Add a report**, **Upload pictures**, choose the B.1 screenshot, check the text, and go on to the findings, then leave without confirming | The same finding as the PDF. The patient checks the read text before the findings | S8.1 |
| 15 | *Optional.* **Share reports**, choose both, make a link, and open it in the private window | A viewer can look but can't change anything. Then turn the link off under **Shared links** and reload the private window: the link no longer works | S10.1, S10.2, S10.3, NFR9 |
| 16 | *Optional.* Sign out, then **Try a quick demo** on the sign-in page | A guest is told first that the report is deleted within 24 hours, can add one report, and can't use the timeline, scan images, or sharing | S11.1 |
| 17 | Close on the scope | The app shows where the report points. Questions about recovery go to the care team | Scope |

Scan images (F7) aren't in the demo, because there's no fictional scan
image we can show. Add a step only if the team picks an example image whose
license allows it, and record its source and license next to it.

### After the demo

Open each report and click **Delete this report** (S1.3), so the account is
empty for the next run.

## 2. The first-use test (NFR11)

**It passes when** at least 4 of at least 5 people who have never used the
app add a sample report and find its fracture on the model within 3 minutes,
without help. Fewer than 5 testers means it hasn't been tested.

#56 lined up the testers. Check that they're still free, and line up a backup
or two.

### Get ready, once

- Make one account per tester before the day (Plan, week 6), using email
  addresses the team controls, and confirm each one. Number the accounts T1,
  T2, and so on.
- Use one laptop with a 13-inch screen or larger, in one of the four browsers,
  at 100% zoom.
- Print one copy of the results sheet below.

### Before each tester

- [ ] Wake the reader (see above).
- [ ] Sign out, so the homepage shows, and close every other tab.
- [ ] Put `report-b1.pdf` on the desktop, named as it is.
- [ ] Have that tester's email address and password on a card.

### Read this aloud

Read it word for word, so every tester hears the same thing.

> Thanks for helping. We're testing the app, not you. If something is
> confusing, that's a problem with the app, and it helps us to know.
>
> On the desktop is a radiology report called report-b1. It's made up. It
> isn't anyone's real report, and you won't use any of your own information.
> This card has the email and password for an account we made for you.
>
> Your task is to add that report to this app and show me where its fracture
> is on the 3D model. When you've found it, point to it and say "done."
>
> I can't help or answer questions until you're done, so do whatever you'd do
> on your own. You can stop at any time.

### While they work

- Start the timer when they first touch the laptop, and stop it when they
  say "done" and point to the fracture.
- **Found** means they point to or click the marker on the left radius, near
  the wrist. Any other place, including the right wrist, is not found.
- **Without help** means you said nothing that helped them. If they ask a
  question, say only "What would you try if I weren't here?" Any other answer
  is help, and that tester counts as a fail.
- At 3 minutes, note the time. Let them finish if they want to, because where
  they get stuck is useful, but it counts as a fail.
- Don't record their screen, face, or voice.

### Results sheet

Never write a tester's name, or anything else about them, here or on #41. The
repository is public.

| Tester | Browser and screen | Time (m:ss) | Found within 3:00 without help? | Where they slowed down, or what they asked |
| --- | --- | --- | --- | --- |
| T1 | | | | |
| T2 | | | | |
| T3 | | | | |
| T4 | | | | |
| T5 | | | | |

### After each tester

Delete their account (**Account**, **Delete my account**). It only ever held
the fictional report.

## 3. The final browser pass

The browser check on #41 was ticked before PDF zoom, the report-only view,
pictures, term explanations, sharing, and the quick demo landed. Playwright
only runs Chromium, so check these by hand in current Chrome, Safari, Firefox,
and Edge.

| Check | Chrome | Safari | Firefox | Edge |
| --- | --- | --- | --- | --- |
| The homepage skeleton turns, and stops when asked | | | | |
| Add `report-b1.pdf`, confirm, and the marker is on the left radius | | | | |
| The original PDF shows with its highlight, and zooms from 50% to 300% | | | | |
| **Show the skeleton only** and **Show the report again** work | | | | |
| A term explanation opens, and closes with Escape | | | | |
| **Upload pictures** of B.1 gives the same finding | | | | |
| Add `report-b2.pdf`: **Older**, **Newer**, **Compare reports**, and **By bone** work | | | | |
| A share link opens in a private window, and stops after it's turned off | | | | |
| **Try a quick demo** adds one report and refuses a second | | | | |
| Labels, findings, and report text are readable at 100% zoom on a 13-inch screen (NFR12) | | | | |

Write "pass" or the problem, with the browser version and operating system.
Report each failure as it happened, and open an issue for it.

## 4. Posting the results on #41

Post one comment on #41 when each part is done. Use this outline, and post
only counts and the notes above.

```text
First-use test (NFR11): N of M testers found the fracture within 3:00
without help. Times: ... Where people slowed down: ...

Browser pass: Chrome X, Safari X, Firefox X, Edge X on <OS>. Failures: ...
(issues #...)

Demo: rehearsed on <date> on the live site. NFR1 took Xs for B.1. NFR2 took
Xs from confirming to the marker.

NFR7: see the scoring script's output, per test-set.md.
```
