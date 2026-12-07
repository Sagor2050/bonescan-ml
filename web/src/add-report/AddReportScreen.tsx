import { useState, type ReactNode, type SubmitEvent } from 'react'
import type { Refusal } from '../findings/types.ts'
import { navigate } from '../routing/router.ts'
import { UploadIcon } from '../ui/icons.tsx'
import Steps from '../ui/Steps.tsx'
import styles from './AddReportScreen.module.css'
import {
  draftFromReader,
  setDraftReport,
  setPictureDraft,
} from './draftReport.ts'
import { accountFlow, type AddFlow } from './flow.ts'
import { readPictures, readReport } from './reader.ts'

type Mode = 'pdf' | 'pictures' | 'text'

// The reader takes up to this many pictures (S8.1).
const MAX_PICTURES = 10
const PICTURE_TYPES = ['image/png', 'image/jpeg', 'application/pdf']

function isPicture(file: File) {
  return (
    PICTURE_TYPES.includes(file.type) || /\.(png|jpe?g|pdf)$/i.test(file.name)
  )
}

function isPdf(file: File) {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
}

// The pictures of a report, in the order the patient chose (S8.1). A page the
// reader couldn't read is marked in words, not by color alone (NFR12).
function PictureList({
  pictures,
  unreadable,
  onMove,
  onReplace,
  onRemove,
}: {
  pictures: File[]
  unreadable: Set<File>
  onMove: (index: number, by: -1 | 1) => void
  onReplace: (index: number, file: File) => void
  onRemove: (index: number) => void
}) {
  return (
    <ol className={styles.pictures} aria-label="Your pictures, in page order">
      {pictures.map((picture, index) => {
        const page = index + 1
        const cantRead = unreadable.has(picture)
        return (
          <li
            key={`${page}-${picture.name}`}
            className={cantRead ? styles.unreadable : undefined}
          >
            <span className={styles.pictureName}>
              <strong>Page {page}</strong> {picture.name}
              {cantRead && (
                <span className={styles.cantRead}>
                  We couldn't read this page. Please replace it with a clearer
                  picture.
                </span>
              )}
            </span>
            <span className={styles.pictureActions}>
              <button
                type="button"
                className="btn-quiet"
                disabled={index === 0}
                aria-label={`Move page ${page} up`}
                onClick={() => onMove(index, -1)}
              >
                Move up
              </button>
              <button
                type="button"
                className="btn-quiet"
                disabled={index === pictures.length - 1}
                aria-label={`Move page ${page} down`}
                onClick={() => onMove(index, 1)}
              >
                Move down
              </button>
              <label className={`btn btn-quiet ${styles.replace}`}>
                Replace
                <input
                  type="file"
                  aria-label={`Replace page ${page}`}
                  accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                  className="visually-hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (file) onReplace(index, file)
                    event.target.value = ''
                  }}
                />
              </label>
              <button
                type="button"
                className="btn-danger-quiet"
                aria-label={`Remove page ${page}`}
                onClick={() => onRemove(index)}
              >
                Remove
              </button>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

// Plan A.3. The reader checks the file and proposes findings. Nothing is saved
// here, because the patient hasn't confirmed anything yet (Plan B.3). The quick
// demo (S11.1) uses this screen too, with its own flow.
function AddReportScreen({
  flow = accountFlow,
  notice,
}: {
  flow?: AddFlow
  /** Shown above the form, as the demo's word that nothing is saved. */
  notice?: ReactNode
}) {
  const [mode, setMode] = useState<Mode>('pdf')
  const [file, setFile] = useState<File | null>(null)
  const [pictures, setPictures] = useState<File[]>([])
  const [unreadable, setUnreadable] = useState<Set<File>>(new Set())
  const [text, setText] = useState('')
  const [reading, setReading] = useState<false | 'report' | 'pictures'>(false)
  const [dragging, setDragging] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  // A scanned PDF goes on its own, never among pictures.
  const pdfAmongPictures = pictures.length > 1 && pictures.some(isPdf)
  const ready =
    mode === 'pdf'
      ? file !== null
      : mode === 'pictures'
        ? pictures.length > 0 && !pdfAmongPictures
        : text.trim() !== ''

  function changePictures(next: File[]) {
    setPictures(next)
    setProblem(null)
  }

  function addPictures(chosen: File[]) {
    const usable = chosen.filter(isPicture)
    const next = [...pictures, ...usable]
    if (usable.length < chosen.length) {
      setProblem('You can add PNG or JPEG pictures, or one scanned PDF.')
    } else if (next.some(isPdf) && next.length > 1) {
      setProblem(
        'A scanned PDF needs to be added on its own. Remove it or the pictures.',
      )
    } else if (next.length > MAX_PICTURES) {
      setProblem(`You can add up to ${MAX_PICTURES} pictures.`)
    } else {
      setProblem(null)
    }
    setPictures(next.slice(0, MAX_PICTURES))
  }

  function movePicture(index: number, by: -1 | 1) {
    const next = [...pictures]
    ;[next[index], next[index + by]] = [next[index + by], next[index]]
    changePictures(next)
  }

  function replacePicture(index: number, replacement: File) {
    changePictures(pictures.map((p, i) => (i === index ? replacement : p)))
  }

  function removePicture(index: number) {
    changePictures(pictures.filter((_, i) => i !== index))
  }

  // The client whose sign-in the reader checks, or false when there's none to
  // be had, as when the demo isn't available. Then it says why and stops.
  async function clientOrProblem() {
    try {
      return await flow.client()
    } catch (error) {
      setProblem((error as Error).message)
      setReading(false)
      return false
    }
  }

  // Read the text in pictures, or in a PDF that turned out to be a scan, and
  // send the patient to check it. Returns the refusal, if any.
  async function readFromPictures(
    files: File[],
    fromScannedPdf: boolean,
  ): Promise<Refusal | string | null> {
    setReading('pictures')
    const client = await clientOrProblem()
    if (client === false) return null
    const result = await readPictures(files, client)
    if (result.kind === 'read') {
      setPictureDraft({
        pictures: files,
        pages: result.response.pages,
        fromScannedPdf,
      })
      navigate(flow.checkText)
      return null
    }
    return result.kind === 'refused' ? result.refusal : result.message
  }

  function showRefusal(refusal: Refusal | string, files: File[]) {
    if (typeof refusal === 'string') {
      setProblem(refusal)
      return
    }
    setProblem(refusal.message)
    if (refusal.refusal === 'unreadable_page' && refusal.pages) {
      setUnreadable(new Set(refusal.pages.map((page) => files[page - 1])))
    }
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!ready) return
    setProblem(null)
    setUnreadable(new Set())

    if (mode === 'pictures') {
      const refusal = await readFromPictures(pictures, false)
      if (refusal) showRefusal(refusal, pictures)
      setReading(false)
      return
    }

    setReading('report')
    const client = await clientOrProblem()
    if (client === false) return
    const result = await readReport(
      mode === 'pdf' && file ? { file } : { text },
      client,
    )
    if (result.kind === 'read') {
      setDraftReport(
        draftFromReader(
          result.response,
          mode === 'pdf' && file ? { file } : { pasted: true },
        ),
      )
      navigate(flow.verifyFindings)
      return
    }
    // A PDF with no text in it is usually a scan, so read the text in its pages
    // instead of turning it away (S8.1, which replaces this refusal in S1.1).
    if (
      mode === 'pdf' &&
      file &&
      result.kind === 'refused' &&
      result.refusal.refusal === 'no_text'
    ) {
      const refusal = await readFromPictures([file], true)
      if (refusal) showRefusal(refusal, [file])
      setReading(false)
      return
    }
    setProblem(
      result.kind === 'refused' ? result.refusal.message : result.message,
    )
    setReading(false)
  }

  return (
    <main className={styles.screen}>
      <Steps current={1} />
      <h1>Add a report</h1>
      {notice}
      <p className={styles.lead}>{flow.addLead}</p>

      <form className={styles.card} onSubmit={handleSubmit}>
        <fieldset className={styles.modes}>
          <legend className="visually-hidden">
            How would you like to add it?
          </legend>
          <label>
            <input
              type="radio"
              name="mode"
              checked={mode === 'pdf'}
              onChange={() => setMode('pdf')}
            />
            <span>Upload a PDF</span>
          </label>
          <label>
            <input
              type="radio"
              name="mode"
              checked={mode === 'pictures'}
              onChange={() => setMode('pictures')}
            />
            <span>Upload pictures</span>
          </label>
          <label>
            <input
              type="radio"
              name="mode"
              checked={mode === 'text'}
              onChange={() => setMode('text')}
            />
            <span>Paste the text</span>
          </label>
        </fieldset>

        {mode === 'pdf' && (
          <div
            className={`${styles.dropzone} ${dragging ? styles.dragging : ''}`}
          >
            {/* The browser's own file input covers the box, so clicking and
                dropping a file both work, and it stays usable by keyboard. */}
            <input
              type="file"
              accept=".pdf,application/pdf"
              aria-label="PDF file (up to 10 MB and 10 pages)"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              onDragEnter={() => setDragging(true)}
              onDragLeave={() => setDragging(false)}
              onDrop={() => setDragging(false)}
            />
            <UploadIcon />
            <strong>{file ? file.name : 'Choose a PDF file'}</strong>
            <span>
              {file
                ? 'Click to choose a different file.'
                : 'Or drag it here. Up to 10 MB and 10 pages.'}
            </span>
          </div>
        )}

        {mode === 'pictures' && (
          <>
            <div
              className={`${styles.dropzone} ${dragging ? styles.dragging : ''}`}
            >
              <input
                type="file"
                multiple
                accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf"
                aria-label="Pictures of your report (up to 10 PNG or JPEG pictures, or one scanned PDF)"
                onChange={(event) => {
                  addPictures(Array.from(event.target.files ?? []))
                  // So choosing the same picture again still adds it.
                  event.target.value = ''
                }}
                onDragEnter={() => setDragging(true)}
                onDragLeave={() => setDragging(false)}
                onDrop={() => setDragging(false)}
              />
              <UploadIcon />
              <strong>
                {pictures.length > 0
                  ? 'Add more pictures'
                  : 'Choose pictures of your report'}
              </strong>
              <span>
                Screenshots or photos (PNG or JPEG), up to 10 pages. Or one
                scanned PDF.
              </span>
            </div>
            {pictures.length > 0 && (
              <PictureList
                pictures={pictures}
                unreadable={unreadable}
                onMove={movePicture}
                onReplace={replacePicture}
                onRemove={removePicture}
              />
            )}
          </>
        )}

        {mode === 'text' && (
          <label className={styles.field}>
            Report text
            <textarea
              rows={12}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </label>
        )}

        {problem && (
          <p className={styles.problem} role="alert">
            {problem}
          </p>
        )}
        {reading === 'report' && (
          <p className={styles.reading} role="status">
            Reading your report. This can take up to a minute the first time.
          </p>
        )}
        {reading === 'pictures' && (
          <p className={styles.reading} role="status">
            {mode === 'pdf'
              ? 'Your PDF looks like a scan, so we are reading the text on each page. This can take a minute.'
              : 'Reading the text in your pictures. This can take a minute.'}
          </p>
        )}

        <button
          type="submit"
          className="btn-primary btn-large"
          disabled={!ready || reading !== false}
        >
          Read my report
        </button>
      </form>
    </main>
  )
}

export default AddReportScreen
