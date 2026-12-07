# Building and scoring the reader's test set

This guide is for teammates building the test set in #37 and scoring it for
#41. Read it before you collect the first report.

NFR7 says that, before any correction by the patient, the reader finds at least
90% of the fractures a report states with the right bone and side, and that no
more than 5% of its findings name a bone or side the report doesn't. We can only
measure that on real reports, so the instructor allowed de-identified ones
(Requirements OQ1). Follow-up reports in the set are also the evidence OQ3 is
waiting on.

The scoring script and the key checker are already in `reader/scoring/`. What's
left is work only people can do: collecting reports, removing personal
details, writing answer keys, and running the scripts.

## Rules that never bend

These come from `AGENTS.md` and Plan section 4, risk 8.

- **Real reports never go in this repository,** in an issue or pull request,
  in chat or email, in the live app, or in any AI tool. That includes Claude,
  Copilot, and ChatGPT, and it includes pasting one sentence to ask how to
  key it.
- **Keep the set in one private folder outside the repository,** on a
  teammate's computer. If someone else needs it, agree as a team how to pass
  it over first.
- **Don't add test-set reports to the live site.** The live Supabase project
  holds fictional reports only. Run the scripts on your own computer.
- **Only use a report its owner agreed to give,** and remove their details
  before anyone else sees it.
- **Share only what the scripts print.** They print file names and counts,
  never report text or what a key says.

## 1. Collect at least 30 fracture reports

Collect at least 30 imaging reports that describe a fracture, from team
members and volunteers. Include follow-up reports of the same injury where you
can, since OQ3 needs them.

If you can't reach 30, write the rest from Radiopaedia examples (Plan,
Milestone 2). Start those file names with `rp-` so everyone can tell them
apart.

## 2. Remove personal details

Work on a copy. Remove these and put a placeholder such as `[NAME]` in their
place (Plan, Milestone 2):

- the patient's name, and any other names
- birth dates
- medical record and accession numbers
- the names of doctors, technologists, and facilities
- anything else that identifies the person, such as an address or phone number

**Save each report as a plain `.txt` file.** A black box drawn over a PDF
leaves the text underneath, and the reader still reads it. Copy the report's
text into a plain text editor, remove the details there, and save it. Keep a
PDF only if you removed the text with a real redaction tool, then checked by
selecting all the text and pasting it somewhere private.

For a scanned report or a photo, type out the text or check it by hand, and
save it as `.txt`. NFR7 measures how the reader picks out findings, not how
well text is read from pictures. That is OQ2's photo test.

## 3. Shift the dates

Pick one number of days for each person, and move every date in all of that
person's reports **earlier** by that number. The gaps between their visits stay
the same, and no date lands in the future, which the app refuses (S1.2). Don't
write the number down anywhere.

## 4. Name the files

Each person gets a number. Name their reports by that number and the visit,
such as `p07-1.txt` and `p07-2.txt` for two visits by the same person. Never
use names or initials, because the scripts print file names.

## 5. Write each answer key twice

Two teammates each write a key for every report on their own, without looking
at each other's. Each person keeps their keys in their own folder, with the
same name as the report, such as `p07-1.json`:

```json
{"fractures": [{"bone": "radius", "side": "left"}]}
```

A report with no fracture the app can place gets `{"fractures": []}`.

**`bone`** is the `bone` value from `web/public/shared/bones.json`, which is
the bone without its side: `radius`, `metacarpal_5`, `hip_bone`,
`proximal_phalanx_hand_1`. To list every one with its everyday name, run this
from the repository folder:

```sh
python3 -c "import json; [print(b['bone'], '-', b['everyday']) for b in json.load(open('web/public/shared/bones.json')) if b['side'] == 'left']"
```

**`side`** is `left` or `right`, as the report gives it, either in the
sentence or in the Exam line. Use `""` only if the report never says which
side. An Exam line that names both sides doesn't say which one a fracture is
on.

What to list. These match how the reader is meant to work (Requirements A.1,
A.5, A.6, S2.1, S2.2, S2.4). If a case isn't covered here, raise it with the
team before keying it.

- List each fracture the **Findings** or **Impression** section describes. If
  the report has no section headings, read all of it. Leave out fractures
  that appear only in History, Indication, Comparison, or Technique.
- A fracture described in both Findings and Impression is listed **once**.
- "No fracture", "negative for fracture", and "no acute fracture" add
  nothing.
- **List uncertain fractures** ("possible", "probable", "suspected",
  "questionable", "cannot be excluded"). The app shows them as uncertain
  findings, so they count.
- List healing or old fractures described in Findings or Impression too.
- A fracture across more than one bone gets one entry per bone. For example,
  "fractures of the second and third metacarpals" is `metacarpal_2` and
  `metacarpal_3`.
- **Leave out** fractures outside coverage (skull, spine, sacrum, tailbone,
  ribs, breastbone, and hyoid). Also leave out fractures where the report
  names only a region, such as "wrist fracture" or "pelvic fracture", and no
  bone. The app lists those without a marker, and the score doesn't count
  them either way.

## 6. Compare the two sets of keys and settle them

From the `reader` folder, with the reader set up as in the README:

```sh
.venv/bin/python -m scoring.compare_keys /path/to/keys-first /path/to/keys-second
```

It lists every report whose two keys don't match, without saying what either
key lists. For each one, the two of you open both keys and the report, agree,
and write one settled key. Run it again until it prints `To settle: 0`.

## 7. Split the set in half

Put each report beside its settled key, in one of two folders:

- `rules/`: half the reports, for finding where the reader goes wrong
- `held-back/`: the other half, scored only for #41 and the final results

Keep each person's reports together in the same half, so follow-ups stay
together. Nobody changes the reader because of something they saw in a
`held-back` report.

When a `rules` report shows a miss, describe the pattern in an issue using
**made-up wording**, and add it as a test the same way. Never copy a sentence
from the report.

## 8. Score

From the `reader` folder:

```sh
.venv/bin/python -m scoring.score /path/to/test-set/rules
.venv/bin/python -m scoring.score /path/to/test-set/held-back
```

The last lines give the two NFR7 numbers, the slowest report (part of NFR1),
and `PASS` or `NOT YET`. A missing key, a key with a mistake, or a report the
reader fails on is listed as a problem, and the run can't pass until it's
fixed.

Post the summary lines from the `held-back` run in #41, and say how many
reports the set has and how many are Radiopaedia examples. Close #37 once the
set is ready and both halves score.
