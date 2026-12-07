import { useEffect, useState } from 'react'
import {
  loadReportPictures,
  type SavedReport,
} from '../workspace/reportStore.ts'
import PastedReport from './PastedReport.tsx'
import styles from './ReportPane.module.css'

type Shown = { page: number; url: string; pdf: boolean }

// The pictures the report was added from, exactly as added (S8.1, NFR4).
function OriginalPictures({ report }: { report: SavedReport }) {
  const [shown, setShown] = useState<Shown[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let made: Shown[] = []
    let cancelled = false
    loadReportPictures(report)
      .then((pictures) => {
        if (cancelled) return
        made = pictures.map(({ page, name, blob }) => ({
          page,
          url: URL.createObjectURL(blob),
          pdf: name.endsWith('.pdf'),
        }))
        setShown(made)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      made.forEach(({ url }) => URL.revokeObjectURL(url))
    }
  }, [report])

  if (failed) {
    return <p>The pictures of your report could not be loaded.</p>
  }
  if (!shown) return <p>Loading your pictures…</p>
  return (
    <ol className={styles.pictures}>
      {shown.map(({ page, url, pdf }) => (
        <li key={page}>
          {pdf ? (
            <a href={url} target="_blank" rel="noreferrer">
              Open the scanned PDF you added
            </a>
          ) : (
            <img src={url} alt={`Page ${page} of your report, as you added it`} />
          )}
        </li>
      ))}
    </ol>
  )
}

// A report added from pictures (S8.1). Its findings point into the text the
// patient checked, so that text is shown with the wording marked, and the
// pictures follow as the original report.
function PicturesReport({ report }: { report: SavedReport }) {
  return (
    <div className={styles.fromPictures}>
      <p className={styles.note}>
        Added from pictures. This is the text you checked. Your pictures are
        below.
      </p>
      <PastedReport report={report} />
      <h3 className={styles.picturesTitle}>Your pictures</h3>
      <OriginalPictures report={report} />
    </div>
  )
}

export default PicturesReport
