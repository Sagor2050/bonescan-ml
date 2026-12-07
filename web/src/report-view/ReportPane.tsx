import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { MinusIcon, PlusIcon } from '../ui/icons.tsx'
import { useWording } from '../workspace/readOnly.ts'
import type { SavedReport } from '../workspace/reportStore.ts'
import { useWorkspace } from '../workspace/workspaceState.ts'
import PastedReport from './PastedReport.tsx'
import PicturesReport from './PicturesReport.tsx'
import styles from './ReportPane.module.css'
import {
  biggerZoom,
  FIT_TO_PANE,
  smallerZoom,
  ZOOM_STEPS,
  zoomPercent,
} from './reportZoom.ts'

// PDF.js is large, and pasted reports don't need it.
const PdfReport = lazy(() => import('./PdfReport.tsx'))

function isInView(element: Element, container: Element) {
  const box = element.getBoundingClientRect()
  const view = container.getBoundingClientRect()
  return box.top >= view.top && box.bottom <= view.bottom
}

// The original report, exactly as added (NFR4). The app's own words stay outside
// the page, and highlights are drawn on top of it.
function ReportPane({
  report,
  visible = true,
}: {
  report: SavedReport
  // Whether the pane is showing. Wording can't be scrolled to while it's hidden.
  visible?: boolean
}) {
  const { selectedFindingId, selectionCount } = useWorkspace()
  const wording = useWording()
  const pageRef = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(FIT_TO_PANE)
  // Where the middle of the view was in the report, as a share of its size,
  // so changing the size keeps the patient's place.
  const place = useRef<{ x: number; y: number } | null>(null)

  function changeZoom(next: number) {
    const page = pageRef.current
    if (page && page.scrollHeight > 0) {
      place.current = {
        x: (page.scrollLeft + page.clientWidth / 2) / page.scrollWidth,
        y: (page.scrollTop + page.clientHeight / 2) / page.scrollHeight,
      }
    }
    setZoom(next)
  }

  // The pages take their new size as they render, so this runs once they have.
  useLayoutEffect(() => {
    const page = pageRef.current
    const kept = place.current
    place.current = null
    if (!page || !kept) return
    page.scrollTop = kept.y * page.scrollHeight - page.clientHeight / 2
    page.scrollLeft = kept.x * page.scrollWidth - page.clientWidth / 2
  }, [zoom])

  const selected = report.findings.find(
    (finding) => finding.id === selectedFindingId,
  )
  const enteredWithNoWording =
    selected?.entered_by_patient && selected.wording.length === 0

  // Selecting a finding brings its wording into view (S4.2), unless some of it
  // is already showing. So clicking the Impression doesn't jump to the Findings.
  useEffect(() => {
    const page = pageRef.current
    if (!page || !selectedFindingId || !visible) return
    const pieces = Array.from(
      page.querySelectorAll(`[data-finding="${CSS.escape(selectedFindingId)}"]`),
    )
    if (pieces.length === 0 || pieces.some((piece) => isInView(piece, page))) {
      return
    }
    pieces[0].scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [selectedFindingId, selectionCount, visible])

  const isPdf = report.source === 'pdf'
  const document = (
    <div
      ref={pageRef}
      className={`${styles.page} ${isPdf ? styles.pdfPages : ''}`}
      tabIndex={0}
    >
      {isPdf ? (
        <Suspense fallback={<p>Loading the report…</p>}>
          <PdfReport report={report} zoom={zoom} />
        </Suspense>
      ) : report.source === 'pictures' ? (
        <PicturesReport report={report} />
      ) : (
        <PastedReport report={report} />
      )}
    </div>
  )

  return (
    <section className={styles.pane} aria-label={wording.originalReport}>
      {enteredWithNoWording && (
        <p className={styles.note}>
          {wording.enteredByPatient}. This finding has no wording in the
          report.
        </p>
      )}
      {isPdf ? (
        // Dark around the pages, with the size buttons along the top, as in
        // most PDF readers, so the buttons read as working on the PDF (#115).
        <div className={styles.pdfViewer}>
          <div className={styles.zoom} role="group" aria-label="Report size">
            <button
              aria-label="Make the report smaller"
              title="Make the report smaller"
              disabled={zoom === ZOOM_STEPS[0]}
              onClick={() => changeZoom(smallerZoom(zoom))}
            >
              <MinusIcon />
            </button>
            <output className={styles.zoomLevel} aria-live="polite">
              {zoomPercent(zoom)}
            </output>
            <button
              aria-label="Make the report bigger"
              title="Make the report bigger"
              disabled={zoom === ZOOM_STEPS[ZOOM_STEPS.length - 1]}
              onClick={() => changeZoom(biggerZoom(zoom))}
            >
              <PlusIcon />
            </button>
            <button
              disabled={zoom === FIT_TO_PANE}
              onClick={() => changeZoom(FIT_TO_PANE)}
            >
              Fit to pane
            </button>
          </div>
          {document}
        </div>
      ) : (
        document
      )}
      <p className={styles.careTeam}>{wording.careTeam}</p>
    </section>
  )
}

export default ReportPane
