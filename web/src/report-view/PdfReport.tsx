import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
} from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { useEffect, useRef, useState } from 'react'
import { loadReportPdf, type SavedReport } from '../workspace/reportStore.ts'
import { useWorkspace } from '../workspace/workspaceState.ts'
import { pageHighlights, type PageHighlight } from './highlights.ts'
import { FIT_TO_PANE } from './reportZoom.ts'
import styles from './PdfReport.module.css'

GlobalWorkerOptions.workerSrc = workerUrl

// Space between a page and the edges of the pane.
const PAGE_MARGIN = 10

type PageSize = { width: number; height: number }

function PdfPage({
  pdf,
  pageNumber,
  size,
  scale,
  highlights,
}: {
  pdf: PDFDocumentProxy
  pageNumber: number
  // The page's own size, before scaling.
  size: PageSize
  scale: number
  highlights: PageHighlight[]
}) {
  const { selectedFindingId, selectFinding } = useWorkspace()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // The size the page was last drawn at, so it counts as drawn only once the
  // drawing at this size is done.
  const [drawnScale, setDrawnScale] = useState<number | null>(null)

  useEffect(() => {
    const draw: { cancelled: boolean; task?: { cancel: () => void } } = {
      cancelled: false,
    }

    pdf
      .getPage(pageNumber)
      .then((page) => {
        const canvas = canvasRef.current
        if (draw.cancelled || !canvas) return

        const viewport = page.getViewport({ scale })
        // Draws at the screen's real pixel size, so the text stays sharp.
        const pixelRatio = window.devicePixelRatio || 1
        canvas.width = Math.floor(viewport.width * pixelRatio)
        canvas.height = Math.floor(viewport.height * pixelRatio)

        const task = page.render({
          canvas,
          viewport,
          transform:
            pixelRatio === 1 ? undefined : [pixelRatio, 0, 0, pixelRatio, 0, 0],
        })
        draw.task = task
        return task.promise.then(() => {
          if (!draw.cancelled) setDrawnScale(scale)
        })
      })
      .catch(() => {
        // Cancelled because the size changed. A new draw is on its way.
      })

    return () => {
      draw.cancelled = true
      draw.task?.cancel()
    }
  }, [pdf, pageNumber, scale])

  // The page takes its new size at once, so the pane can keep the patient's
  // place. Until the new drawing is ready, the old one stretches to fit.
  return (
    <div
      className={styles.page}
      data-page={pageNumber}
      data-drawn={drawnScale === scale}
      style={{
        width: Math.floor(size.width * scale),
        height: Math.floor(size.height * scale),
      }}
    >
      <canvas ref={canvasRef} role="img" aria-label={`Page ${pageNumber}`} />
      {highlights.map(({ findingId, box, text }, index) => {
        const [x0, top, x1, bottom] = box
        return (
          <button
            key={index}
            className={styles.highlight}
            data-finding={findingId}
            aria-label={`Show on the model: ${text}`}
            aria-pressed={findingId === selectedFindingId}
            style={{
              left: x0 * scale,
              top: top * scale,
              width: (x1 - x0) * scale,
              height: (bottom - top) * scale,
            }}
            onClick={() => selectFinding(findingId)}
          />
        )
      })}
    </div>
  )
}

async function pageSizes(pdf: PDFDocumentProxy) {
  return Promise.all(
    Array.from({ length: pdf.numPages }, async (_page, index) => {
      const { width, height } = (await pdf.getPage(index + 1)).getViewport({
        scale: 1,
      })
      return { width, height }
    }),
  )
}

// Shows every page with PDF.js, in a column that scrolls within the pane (S4.1).
// `zoom` is the pages' width as a share of the pane's (#115).
function PdfReport({
  report,
  zoom = FIT_TO_PANE,
}: {
  report: SavedReport
  zoom?: number
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [pages, setPages] = useState<{
    pdf: PDFDocumentProxy
    sizes: PageSize[]
  } | null>(null)
  const [failed, setFailed] = useState(false)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    let cancelled = false
    const loading: { task?: ReturnType<typeof getDocument> } = {}

    loadReportPdf(report)
      .then((bytes) => {
        if (cancelled) return
        // PDF.js takes over the bytes it is given, so it gets a copy.
        loading.task = getDocument({ data: bytes.slice(0) })
        return loading.task.promise
      })
      .then(async (document) => {
        if (!document || cancelled) return
        const sizes = await pageSizes(document)
        if (!cancelled) setPages({ pdf: document, sizes })
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })

    return () => {
      cancelled = true
      void loading.task?.destroy()
      setPages(null)
    }
  }, [report])

  // The pane scrolls, and the pages can be wider than it, so it's the pane's
  // width that the pages fit to.
  useEffect(() => {
    const pane = containerRef.current?.parentElement
    if (!pane) return
    const observer = new ResizeObserver(() => {
      const available = pane.clientWidth - PAGE_MARGIN * 2
      // A hidden pane has no width. Keep the pages as they are.
      if (available > 0) setWidth(available)
    })
    observer.observe(pane)
    return () => observer.disconnect()
  }, [])

  if (failed) {
    return (
      <p className={styles.message}>
        We couldn't show your original report. Please try again.
      </p>
    )
  }

  return (
    <div ref={containerRef} className={styles.pages}>
      {pages && width > 0
        ? pages.sizes.map((size, index) => (
            <PdfPage
              key={index}
              pdf={pages.pdf}
              pageNumber={index + 1}
              size={size}
              scale={(width * zoom) / size.width}
              highlights={pageHighlights(report.findings, index + 1)}
            />
          ))
        : <p className={styles.message}>Loading your report…</p>}
    </div>
  )
}

export default PdfReport
