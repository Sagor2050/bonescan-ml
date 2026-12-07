import { useState } from 'react'
import Link from '../routing/Link.tsx'
import { navigate } from '../routing/router.ts'
import Steps from '../ui/Steps.tsx'
import styles from './CheckTextScreen.module.css'
import {
  draftFromReader,
  pictureUrl,
  setDraftReport,
  setPictureDraft,
  usePictureDraft,
} from './draftReport.ts'
import { accountFlow, type AddFlow } from './flow.ts'
import { readReport } from './reader.ts'

// S8.1. The text read from pictures can have mistakes, and one wrong word can
// move a fracture to the wrong bone (OQ2). So the patient checks it, page by
// page, beside the picture, before any findings are picked out.
function CheckTextScreen({ flow = accountFlow }: { flow?: AddFlow }) {
  const picture = usePictureDraft()
  const [texts, setTexts] = useState(
    () => picture?.pages.map((page) => page.text) ?? [],
  )
  const [reading, setReading] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  if (!picture) {
    return (
      <main className={styles.screen}>
        <Steps current={1} />
        <h1>Check the text</h1>
        <p className={styles.lead}>There are no pictures to check right now.</p>
        <p>
          <Link className="btn" href={flow.addReport}>
            Add a report
          </Link>
        </p>
      </main>
    )
  }

  const current = picture
  const onePdf = current.pictures.length === 1 && current.pages.length > 1
  const ready = texts.some((text) => text.trim() !== '')

  async function findFractures() {
    setReading(true)
    setProblem(null)
    let client
    try {
      client = await flow.client()
    } catch (error) {
      setProblem((error as Error).message)
      setReading(false)
      return
    }
    const result = await readReport({ text: texts.join('\n\n') }, client)
    if (result.kind === 'read') {
      setDraftReport(
        draftFromReader(result.response, { pictures: current.pictures }),
      )
      setPictureDraft(null)
      navigate(flow.verifyFindings)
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
      <h1>Check the text</h1>
      <p className={styles.lead}>
        {current.fromScannedPdf
          ? 'Your PDF is a scan, so we read the text on each page. '
          : 'We read the text in your pictures. '}
        Reading pictures can get words wrong. Compare each page with the text
        we read, and fix anything that's different. Look closely at bone
        names, and at left and right.
      </p>

      <ol className={styles.pages}>
        {current.pages.map((page, index) => {
          const file = onePdf ? current.pictures[0] : current.pictures[index]
          const url = file ? pictureUrl(file) : null
          const pdf = file?.type === 'application/pdf'
          return (
            <li key={page.page} className={styles.page}>
              <div className={styles.picture}>
                {pdf ? (
                  <p>
                    Page {page.page} of your PDF.{' '}
                    {url && (
                      <a href={url} target="_blank" rel="noreferrer">
                        Open your PDF
                      </a>
                    )}
                  </p>
                ) : (
                  url && (
                    <img
                      src={url}
                      alt={`Page ${page.page} of your report, as you added it`}
                    />
                  )
                )}
              </div>
              <label className={styles.text}>
                Text on page {page.page}
                <textarea
                  rows={14}
                  value={texts[index] ?? ''}
                  spellCheck={false}
                  onChange={(event) =>
                    setTexts(
                      texts.map((text, i) =>
                        i === index ? event.target.value : text,
                      ),
                    )
                  }
                />
              </label>
            </li>
          )
        })}
      </ol>

      <div className={styles.actions}>
        {problem && (
          <p className={styles.problem} role="alert">
            {problem}
          </p>
        )}
        {reading && (
          <p className={styles.reading} role="status">
            Finding the fractures in your report.
          </p>
        )}
        <p>
          Your pictures are kept as your original report. Nothing is saved
          until you confirm the findings.
        </p>
        <div className={styles.buttons}>
          <Link className="btn" href={flow.addReport}>
            Back
          </Link>
          <button
            type="button"
            className="btn-primary btn-large"
            disabled={!ready || reading}
            onClick={findFractures}
          >
            The text is right. Find the fractures
          </button>
        </div>
      </div>
    </main>
  )
}

export default CheckTextScreen
