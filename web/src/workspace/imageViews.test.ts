import { describe, expect, test } from 'vitest'
import type { MarkerSpec } from '../viewer/markers.ts'
import {
  IMAGE_VIEWS,
  imageTurnMarker,
  namedViews,
  viewChoices,
} from './imageViews.ts'

// Requirements B.1, a fictional report.
const FIRST_REPORT = `EXAM: XR WRIST LEFT, 3 VIEWS
DATE OF EXAM: 09/14/2026
HISTORY: Fall on outstretched hand.
COMPARISON: None.
FINDINGS: There is a transverse fracture of the distal radial metaphysis with
mild dorsal angulation. No fracture of the ulna. The carpal bones are intact.
Soft tissue swelling over the dorsal wrist.
IMPRESSION: Mildly angulated distal left radius fracture.`

describe('namedViews', () => {
  test('"3 views" names no views, so front, side, and angled are offered (Requirements B.1)', () => {
    expect(namedViews(FIRST_REPORT)).toEqual([])
    expect(viewChoices(FIRST_REPORT)).toEqual(['front', 'side', 'angled'])
  })

  test('takes the views the Exam line names, in the order A.7 lists them', () => {
    const report = 'EXAM: XR WRIST LEFT, OBLIQUE, LATERAL AND PA VIEWS\nFINDINGS: Normal.'
    expect(namedViews(report)).toEqual(['pa', 'lateral', 'oblique'])
    expect(viewChoices(report)).toEqual(['pa', 'lateral', 'oblique'])
  })

  test('reads short forms on an untitled exam line', () => {
    expect(namedViews('XR ANKLE RIGHT 3V AP/LAT/OBL\n\nFINDINGS: Normal.')).toEqual([
      'ap',
      'lateral',
      'oblique',
    ])
  })

  test('reads an exam line in capitals with no heading', () => {
    expect(namedViews('XR HAND LEFT PA LATERAL\nFINDINGS: Normal.')).toEqual([
      'pa',
      'lateral',
    ])
  })

  test('reads the line under an Exam heading that stands alone', () => {
    expect(namedViews('EXAM\nXR KNEE RIGHT, AP AND LATERAL\nFINDINGS: Normal.')).toEqual([
      'ap',
      'lateral',
    ])
  })

  test('reads the Technique and Views sections', () => {
    expect(
      namedViews(
        'EXAM: XR LEFT KNEE\nTECHNIQUE: Frontal and\nlateral views of the left knee.\nFINDINGS: Normal.',
      ),
    ).toEqual(['frontal', 'lateral'])
    expect(namedViews('EXAM: XR FOOT\nVIEWS: AP, oblique\nFINDINGS: Normal.')).toEqual([
      'ap',
      'oblique',
    ])
  })

  test('never takes views from Findings, History, or Comparison', () => {
    const report = `EXAM: XR ANKLE LEFT, 2 VIEWS
HISTORY: Pain on the lateral side after a fall.
COMPARISON: AP view from 08/01/2026.
FINDINGS: Fracture of the lateral malleolus, best seen on the oblique view.`
    expect(namedViews(report)).toEqual([])
  })

  test('"bilateral" is not "lateral"', () => {
    expect(namedViews('EXAM: XR HANDS BILATERAL, 2 VIEWS')).toEqual([])
  })
})

describe('viewChoices', () => {
  test('keeps a saved label on offer, so it is never shown as something else', () => {
    expect(viewChoices(FIRST_REPORT, 'lateral')).toEqual([
      'front',
      'side',
      'angled',
      'lateral',
    ])
  })
})

describe('IMAGE_VIEWS', () => {
  test('match the model views in Requirements A.7', () => {
    expect(IMAGE_VIEWS.ap.model).toBe('front')
    expect(IMAGE_VIEWS.pa.model).toBe('front')
    expect(IMAGE_VIEWS.frontal.model).toBe('front')
    expect(IMAGE_VIEWS.lateral.model).toBe('side')
    expect(IMAGE_VIEWS.oblique.model).toBe('angled')
  })
})

describe('imageTurnMarker', () => {
  const marker = (findingId: string) => ({ findingId }) as MarkerSpec

  test('shows the chosen finding’s bone', () => {
    expect(imageTurnMarker([marker('a'), marker('b')], 'b')?.findingId).toBe('b')
  })

  test('shows the first marked bone when no finding is chosen', () => {
    expect(imageTurnMarker([marker('a'), marker('b')], null)?.findingId).toBe('a')
    expect(imageTurnMarker([marker('a')], 'unmarked')?.findingId).toBe('a')
  })

  test('is null when no fracture is marked, so the model stays where it is', () => {
    expect(imageTurnMarker([], null)).toBeNull()
  })
})
