# Report reader contract

This is the findings format between the web app and the report reader. It
fills in what [Plan B.2](project-plan.pdf) leaves open. It was fixed in #32, and
changing it needs agreement from both the web app and the reader sides.

- Python: `reader/app/contract.py`
- TypeScript: `web/src/findings/types.ts`
- Sample responses both sides test against: `tests/fixtures/read-*.json`

## Request

`POST /read` as `multipart/form-data`, with exactly one of these fields:

| Field  | Holds                |
| ------ | -------------------- |
| `file` | A PDF file           |
| `text` | Pasted report text   |

Send the signed-in user's Supabase access token as
`Authorization: Bearer <token>`.

## Responses

| Status | Meaning                                  | Body                  |
| ------ | ---------------------------------------- | --------------------- |
| 200    | The report was read                      | `ReadResponse`        |
| 401    | The token is missing or not valid        | None the app relies on |
| 422    | The report was refused, or the request has neither or both fields | `Refusal`, when refused |

A refusal is `{ "refusal": code, "message": text }`, where `code` is `not_pdf`,
`too_large`, `too_many_pages`, or `no_text`. Show `message` to the patient.
Nothing is kept in any of these cases.

A PDF with no text, such as a scanned report, is refused with `no_text`. The
web app can then send it to `POST /ocr` (below) instead.

## Reports from pictures (S8.1)

`POST /ocr` as `multipart/form-data`, with the same sign-in as `POST /read`.
Send the pages as repeated `file` fields, in the order the patient chose:

- 1 to 10 PNG or JPEG pictures, each at most 10 MB, or
- one PDF of scanned pages, at most 10 MB and 10 pages.

It reads the text with Tesseract on the reader's own server and returns
`{ "pages": [{ "page": 1, "text": "..." }, ...] }`, one entry per page, in the
order sent. It picks out no findings. The patient checks and corrects the text,
then the web app sends the corrected text to `POST /read` as `text`.

| Status | Meaning                                               | Body          |
| ------ | ----------------------------------------------------- | ------------- |
| 200    | Every page was read                                   | `OcrResponse` |
| 401    | The token is missing or not valid                     | None the app relies on |
| 422    | The pictures were refused, or no files were sent      | `Refusal`, when refused |
| 503    | Tesseract isn't available on the reader               | None the app relies on |

Refusals add three codes: `not_image` (not a PNG, JPEG, or PDF that opens),
`too_many_images` (more than 10), and `unreadable_page`. They can also be
`too_large`, `too_many_pages`, or `not_pdf`. An `unreadable_page` refusal adds
`pages`, the page numbers (from 1) that couldn't be read, and its `message`
names them. No other refusal has `pages`. If any page can't be read, no text is
returned for any page.

A page counts as readable when Tesseract finds at least 3 words with an average
confidence of at least 60%. These are starting values until OQ2 is tested.

## ReadResponse

- `text`: the report text, as extracted or pasted.
- `exam_date`: `YYYY-MM-DD` if the report states exactly one exam date,
  otherwise `null`.
- `candidate_dates`: the dates to choose between when there isn't exactly one.
  Empty when `exam_date` is set, or when the report states no date.
- `findings`: the proposed findings, with the fields below.

## Finding

| Field                | Values                                                               |
| -------------------- | -------------------------------------------------------------------- |
| `bone`               | A `bone` from `bones.json`, or empty if it isn't one or isn't stated |
| `side`               | `left`, `right`, or empty                                            |
| `part`               | Keys of that bone's `parts`. Empty means the whole bone              |
| `type_words`         | Fracture-type and alignment words                                    |
| `certainty`          | `certain` or `uncertain`                                             |
| `healing_words`      | The report's healing words. Empty if none                            |
| `status`             | `placed`, `outside_coverage`, `side_not_stated`, or `bone_not_stated` |
| `wording`            | The report wording it came from                                      |
| `entered_by_patient` | Always `false` from the reader                                       |

The model node for a placed finding is `bone` + `_` + `side`. See `boneId` in
`web/src/findings/types.ts`.

## Wording

Each piece of wording has `text`, with any line breaks replaced by one space.
A finding described in both Findings and Impression has two pieces.

- **From a PDF:** `page` (counted from 1) and `boxes`, one per line of text.
  Each box is `[x0, top, x1, bottom]` in PDF points from the top-left corner of
  the page as displayed, after any crop or rotation. To draw a box in PDF.js,
  multiply each number by the viewport's `scale`.
- **From pasted text:** `start` and `end`, a character range in the response's
  `text`.

## Corrections to Plan B.2

The example in Plan B.2 repeats the Impression sentence in both `wording`
entries. The first entry is the Findings sentence, as in
`tests/fixtures/read-b1-pdf.json`. Its boxes were made-up numbers. The samples
use the real positions from `tests/fixtures/report-b1.pdf`.
