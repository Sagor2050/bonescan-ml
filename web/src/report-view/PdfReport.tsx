import {
  getDocument,
  GlobalWorkerOptions,
  Util,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Term } from '../glossary/ExplainedText.tsx'
import { useGlossary } from '../glossary/glossary.ts'
import { loadReportPdf, type SavedReport } from '../workspace/reportStore.ts'
import { useWorkspace } from '../workspace/workspaceState.ts'
import { pageHighlights, type PageHighlight } from './highlights.ts'
import { FIT_TO_PANE } from './reportZoom.ts'
import styles from './PdfReport.module.css'
import {
  findingUnder,
  pdfTermMarks,
  type Measure,
  type PdfTextItem,
} from './termMarks.ts'

GlobalWorkerOptions.workerSrc = workerUrl

// Space between a page and the edges of the pane.
const PAGE_MARGIN = 10

type PageSize = { width: number; height: number }

// Where each run of text sits on the page, in PDF points from the top left, as
// PDF.js's own text layer works it out. Turned text is left out.
async function pageText(page: PDFPageProxy): Promise<PdfTextItem[]> {
  const viewport = page.getViewport({ scale: 1 })
  const content = await page.getTextContent()
  return content.items.flatMap((item) => {
    if (!('str' in item) || item.str === '') return []
    const [a, b, c, d, x, y] = Util.transform(viewport.transform, item.transform)
    if (Math.abs(b) > 0.001 || Math.abs(c) > 0.001 || a <= 0) return []
    const style = content.styles[item.fontName]
    const size = Math.abs(d)
    const ascent = style?.ascent || (style?.descent ? 1 + style.descent : 0.8)
    const descent = style?.descent ? -style.descent : 0.2
    return [
      {
        str: item.str,
        hasEOL: item.hasEOL,
        left: x,
        top: y - ascent * size,
        bottom: y + descent * size,
        width: item.width,
        font: `${size}px ${style?.fontFamily ?? 'sans-serif'}`,
      },
    ]
  })
}

// Measures letters in the run's font, so a word's box starts where the word
// does. Without a canvas, each letter counts the same.
function letterMeasure(): Measure | undefined {
  if (typeof OffscreenCanvas === 'undefined') return undefined
  const context = new OffscreenCanvas(1, 1).getContext('2d')
  if (!context) return undefined
  return (item, index) => {
    context.font = item.font ?? '10px sans-serif'
    const whole = context.measureText(item.str).width
    return whole > 0
      ? context.measureText(item.str.slice(0, index)).width / whole
      : index / item.str.length
  }
}

const measure = letterMeasure()

// Every listed term on the page, drawn over its words (S9.2). One inside a
// finding's highlight also chooses that finding, as the highlight does (S4.2).
function PageTerms({
  items,
  scale,
  highlights,
}: {
  items: PdfTextItem[]
  scale: number
  highlights: PageHighlight[]
}) {
  const glossary = useGlossary()
  const { selectFinding } = useWorkspace()
  const marks = useMemo(
    () => pdfTermMarks(items, glossary, measure),
    [items, glossary],
  )

  return marks.flatMap(({ word, explanation, boxes }, index) =>
    boxes.map((box, at) => {
      const [x0, top, x1, bottom] = box
      const findingId = findingUnder(box, highlights)
      return (
        <Term
          key={`${index}-${at}`}
          word={word}
          explanation={explanation}
          box={{
            left: x0 * scale,
            top: top * scale,
            width: (x1 - x0) * scale,
            height: (bottom - top) * scale,
          }}
          onActivate={findingId ? () => selectFinding(findingId) : undefined}
        />
      )
    }),
  )
}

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
  const [items, setItems] = useState<PdfTextItem[] | null>(null)

  // The page's text doesn't change with its size, so it's read once.
  useEffect(() => {
    let cancelled = false
    pdf
      .getPage(pageNumber)
      .then(pageText)
      .then((read) => {
        if (!cancelled) setItems(read)
      })
      .catch(() => {
        // No terms are marked on a page whose text can't be read.
      })
    return () => {
      cancelled = true
    }
  }, [pdf, pageNumber])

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
      {items && (
        <Suspense fallback={null}>
          <PageTerms items={items} scale={scale} highlights={highlights} />
        </Suspense>
      )}
    </div>
  )
}

// How wide this browser's scrollbars are: 0 where they float over the page, as
// on a Mac with a trackpad, and about 15 pixels with a mouse or on Windows.
function scrollbarWidth() {
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:absolute;top:-9999px;width:100px;height:100px;overflow:scroll'
  document.body.append(probe)
  const width = probe.offsetWidth - probe.clientWidth
  probe.remove()
  return width
}

function borderWidth(element: HTMLElement) {
  const style = getComputedStyle(element)
  return (
    Number.parseFloat(style.borderLeftWidth || '0') +
    Number.parseFloat(style.borderRightWidth || '0')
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
  // width that the pages fit to. That width leaves room for a scrollbar whether
  // or not one shows. Otherwise a page about as tall as the pane flickers: its
  // scrollbar narrows the pane, the narrower page fits, the scrollbar goes, the
  // page grows back, and so on (#157).
  useEffect(() => {
    const pane = containerRef.current?.parentElement
    if (!pane) return
    const scrollbar = scrollbarWidth()
    const observer = new ResizeObserver(() => {
      const available =
        pane.offsetWidth - borderWidth(pane) - scrollbar - PAGE_MARGIN * 2
      // A hidden pane has no width. Keep the pages as they are.
      if (available > 0) setWidth(available)
    })
    observer.observe(pane)
    return () => observer.disconnect()
  }, [])

  if (failed) {
    return (
      <p className={styles.message}>
        We couldn't show the original report. Please try again.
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
        : <p className={styles.message}>Loading the report…</p>}
    </div>
  )
}

export default PdfReport
