import type { Box } from '../findings/types.ts'
import {
  termPieces,
  type Explanation,
  type Glossary,
  type TermPiece,
} from '../glossary/glossary.ts'
import type { TextSegment } from './highlights.ts'

// Where the listed terms are in the original report (S9.2). The marks are drawn
// on top of the report and never change it (NFR4).

export type MarkedSegment = TextSegment & {
  pieces: TermPiece[]
  // A finding's wording with terms in it is cut around them, so each term can
  // be its own button. The lead is the plain piece that stands for the whole
  // wording and chooses the finding (S4.2). -1 when the wording isn't cut.
  lead: number
}

function lead(pieces: TermPiece[]) {
  const plain = pieces.flatMap((piece, index) =>
    piece.explanation ? [] : [index],
  )
  return plain.find((index) => /\S/.test(pieces[index].text)) ?? plain[0] ?? -1
}

export function markedSegments(
  segments: TextSegment[],
  glossary: Glossary | null,
): MarkedSegment[] {
  return segments.map((segment) => {
    const whole = [{ text: segment.text, explanation: null }]
    const pieces = glossary ? termPieces(segment.text, glossary) : whole
    if (!segment.findingId) return { ...segment, pieces, lead: -1 }
    const first = lead(pieces)
    // Wording that is only terms has no plain piece to stand for it, so it
    // stays one mark, as before.
    return pieces.length > 1 && first !== -1
      ? { ...segment, pieces, lead: first }
      : { ...segment, pieces: whole, lead: -1 }
  })
}

/** A run of text on a PDF page, in PDF points from the page's top left. */
export type PdfTextItem = {
  str: string
  hasEOL: boolean
  left: number
  top: number
  bottom: number
  width: number
  /** The CSS font closest to the run's, for measuring where letters fall. */
  font?: string
}

export type PdfTermMark = {
  word: string
  explanation: Explanation
  boxes: Box[]
}

/** How far along its run a character starts, from 0 to 1. */
export type Measure = (item: PdfTextItem, index: number) => number

const byCharacters: Measure = (item, index) =>
  item.str.length === 0 ? 0 : index / item.str.length

// The page's text is read in order, and each term found in it gets a box over
// each run it falls in. A term that breaks across lines gets a box on each.
export function pdfTermMarks(
  items: PdfTextItem[],
  glossary: Glossary,
  measure: Measure = byCharacters,
): PdfTermMark[] {
  let text = ''
  const runs = items.map((item) => {
    const start = text.length
    text += item.str
    const end = text.length
    if (item.hasEOL) text += '\n'
    return { item, start, end }
  })

  const marks: PdfTermMark[] = []
  let at = 0
  for (const piece of termPieces(text, glossary)) {
    const start = at
    const end = (at += piece.text.length)
    if (!piece.explanation) continue
    const boxes = runs.flatMap(({ item, start: runStart, end: runEnd }) => {
      const from = Math.max(start, runStart) - runStart
      const to = Math.min(end, runEnd) - runStart
      if (to <= from) return []
      const box: Box = [
        item.left + item.width * measure(item, from),
        item.top,
        item.left + item.width * measure(item, to),
        item.bottom,
      ]
      return [box]
    })
    if (boxes.length > 0) {
      marks.push({
        word: piece.text.replace(/\s+/g, ' '),
        explanation: piece.explanation,
        boxes,
      })
    }
  }
  return marks
}

// The finding whose highlight a term box sits in, if any, so that choosing the
// term chooses that finding too (S4.2).
export function findingUnder(
  box: Box,
  highlights: { findingId: string; box: Box }[],
): string | null {
  const x = (box[0] + box[2]) / 2
  const y = (box[1] + box[3]) / 2
  const under = highlights.find(
    ({ box: [x0, top, x1, bottom] }) =>
      x >= x0 && x <= x1 && y >= top && y <= bottom,
  )
  return under?.findingId ?? null
}
