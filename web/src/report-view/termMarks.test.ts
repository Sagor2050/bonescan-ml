import { describe, expect, test } from 'vitest'
import catalog from '../../public/shared/bones.json'
import termFile from '../../public/shared/terms.json'
import type { Box } from '../findings/types.ts'
import { buildGlossary, parseTerms } from '../glossary/glossary.ts'
import type { Bone } from '../viewer/bones.ts'
import { textSegments } from './highlights.ts'
import {
  findingUnder,
  markedSegments,
  pdfTermMarks,
  type PdfTextItem,
} from './termMarks.ts'

const glossary = buildGlossary(
  parseTerms(termFile),
  catalog as unknown as Bone[],
)

const B2 =
  'FINDINGS: Again seen is the distal radius fracture with interval callus\nformation. Alignment is unchanged.'

function segmentsOf(text: string, start: number, end: number) {
  const findings = [
    { id: 'a', wording: [{ start, end, text: text.slice(start, end) }] },
  ]
  return markedSegments(textSegments(text, findings), glossary)
}

describe('markedSegments', () => {
  test('marks terms in plain text and keeps the text exact', () => {
    const segments = segmentsOf(B2, 10, 82)
    const joined = segments
      .flatMap((segment) => segment.pieces.map((piece) => piece.text))
      .join('')
    expect(joined).toBe(B2)
    const after = segments[2]
    expect(after.findingId).toBeNull()
    expect(
      after.pieces.filter((piece) => piece.explanation).map((piece) => piece.text),
    ).toEqual(['Alignment'])
  })

  test('cuts a finding’s wording around its terms, led by its first plain words', () => {
    const [, wording] = segmentsOf(B2, 10, 82)
    expect(wording.findingId).toBe('a')
    expect(wording.pieces.map((piece) => piece.text)).toEqual([
      'Again seen is the ',
      'distal',
      ' ',
      'radius',
      ' ',
      'fracture',
      ' with interval ',
      'callus\nformation',
      '.',
    ])
    expect(wording.lead).toBe(0)
  })

  test('a wording that starts with a term is led by the first plain words after it', () => {
    const text = 'Distal radius fracture, angulated.'
    const [wording] = segmentsOf(text, 0, text.length)
    expect(wording.pieces[wording.lead].text).toBe(', ')
  })

  test('a wording with no terms, or only terms, stays one mark', () => {
    const text = 'Fictional text. Distal radius'
    const [plain] = segmentsOf(text, 0, 15)
    expect(plain.pieces).toEqual([{ text: 'Fictional text.', explanation: null }])
    expect(plain.lead).toBe(-1)
    const onlyTerm = segmentsOf(text, 16, 22)[1]
    expect(onlyTerm.pieces).toEqual([{ text: 'Distal', explanation: null }])
    expect(onlyTerm.lead).toBe(-1)
  })

  test('before the lists load, nothing is cut', () => {
    const segments = markedSegments(
      textSegments(B2, [{ id: 'a', wording: [{ start: 10, end: 82, text: '' }] }]),
      null,
    )
    expect(segments.every((segment) => segment.pieces.length === 1)).toBe(true)
  })
})

describe('pdfTermMarks', () => {
  const line = (str: string, top: number, hasEOL = true): PdfTextItem => ({
    str,
    hasEOL,
    left: 100,
    top,
    bottom: top + 10,
    width: str.length * 5,
  })

  test('puts a box over each term, where its letters fall in the run', () => {
    const marks = pdfTermMarks([line('No fracture of the ulna.', 50)], glossary)
    expect(marks.map((mark) => [mark.word, mark.boxes])).toEqual([
      ['fracture', [[115, 50, 155, 60]]],
      ['ulna', [[195, 50, 215, 60]]],
    ])
  })

  test('a term broken across lines gets a box on each line', () => {
    const marks = pdfTermMarks(
      [line('with interval callus', 50), line('formation.', 62)],
      glossary,
    )
    expect(marks).toHaveLength(1)
    expect(marks[0].word).toBe('callus formation')
    expect(marks[0].boxes).toEqual([
      [170, 50, 200, 60],
      [100, 62, 145, 72],
    ])
  })

  test('uses the measure it is given', () => {
    const [mark] = pdfTermMarks([line('AP view', 0)], glossary, (_item, index) =>
      index === 0 ? 0 : 0.25,
    )
    expect(mark.boxes).toEqual([[100, 0, 108.75, 10]])
  })
})

test('findingUnder finds the highlight a term box sits in', () => {
  const highlights = [{ findingId: 'a', box: [100, 50, 300, 62] as Box }]
  expect(findingUnder([150, 51, 180, 61], highlights)).toBe('a')
  expect(findingUnder([150, 70, 180, 80], highlights)).toBeNull()
})
