import { describe, expect, test } from 'vitest'
import catalog from '../../public/shared/bones.json'
import type { Finding } from '../findings/types.ts'
import type { Bone } from '../viewer/bones.ts'
import type { SavedFinding, SavedReport } from '../workspace/reportStore.ts'
import {
  allReportMarkers,
  bonesInReports,
  findingBone,
  reportsForBone,
} from './reportsByBone.ts'

const bones = catalog as unknown as Bone[]
const bone = (id: string) => bones.find((entry) => entry.id === id) as Bone

function finding(id: string, fields: Partial<Finding> = {}): SavedFinding {
  return {
    bone: 'radius',
    side: 'left',
    part: [],
    type_words: [],
    certainty: 'certain',
    healing_words: [],
    status: 'placed',
    wording: [],
    entered_by_patient: false,
    id,
    report_id: 'r',
    position: 0,
    ...fields,
  }
}

function report(id: string, examDate: string, findings: SavedFinding[]): SavedReport {
  return {
    id,
    source: 'pasted',
    file_path: '',
    raw_text: '',
    exam_date: examDate,
    exam_date_source: 'report',
    added_at: `${examDate}T12:00:00Z`,
    findings,
  }
}

// In exam order, as loadReports gives them.
const first = report('first', '2026-09-14', [finding('f1')])
const second = report('second', '2026-10-12', [
  finding('f2', { healing_words: ['healing'] }),
  finding('f3', { bone: 'ulna', side: 'right' }),
])
const third = report('third', '2026-11-20', [finding('f4', { bone: 'tibia', side: 'left' })])
const reports = [first, second, third]

describe('reportsForBone', () => {
  test('lists the reports about a bone, oldest exam first', () => {
    const found = reportsForBone(reports, bone('radius_left'))
    expect(found.map(({ report }) => report.id)).toEqual(['first', 'second'])
    expect(found[1].findings.map(({ id }) => id)).toEqual(['f2'])
  })

  test('keeps the two sides apart', () => {
    expect(reportsForBone(reports, bone('radius_right'))).toEqual([])
    expect(reportsForBone(reports, bone('ulna_right')).map(({ report }) => report.id)).toEqual([
      'second',
    ])
  })

  test('is empty for a bone no report names', () => {
    expect(reportsForBone(reports, bone('femur_left'))).toEqual([])
  })

  test('includes a finding with no side, and flags it rather than guessing', () => {
    const noSide = report('no-side', '2026-12-01', [
      finding('f5', { side: '', status: 'side_not_stated' }),
    ])
    for (const id of ['radius_left', 'radius_right']) {
      const [found] = reportsForBone([noSide], bone(id))
      expect(found.sideNotStated).toBe(true)
    }
    const [mixed] = reportsForBone(
      [report('mixed', '2026-12-01', [finding('a'), finding('b', { side: '' })])],
      bone('radius_left'),
    )
    expect(mixed.sideNotStated).toBe(false)
  })
})

test('bonesInReports gives each placed bone once, with its side', () => {
  expect(bonesInReports(reports, bones).map(({ id }) => id).sort()).toEqual([
    'radius_left',
    'tibia_left',
    'ulna_right',
  ])
})

test('findingBone finds the bone a marker belongs to', () => {
  expect(findingBone(reports, 'f3', bones)?.id).toBe('ulna_right')
  expect(findingBone(reports, 'missing', bones)).toBeNull()
})

describe('allReportMarkers', () => {
  const markers = allReportMarkers(reports, bones)

  test('one marker for each spot, carrying the latest report’s finding', () => {
    const radius = markers.filter((marker) => marker.boneId === 'radius_left')
    expect(radius).toHaveLength(1)
    expect(radius[0].findingId).toBe('f2')
    expect(radius[0].subtitle).toBe('In 2 reports')
  })

  test('a spot in one report is labeled with its exam date', () => {
    const ulna = markers.find((marker) => marker.boneId === 'ulna_right')
    expect(ulna?.subtitle).toBe('Oct 12, 2026')
  })

  test('healing words keep their report’s date and own words (S5.3)', () => {
    const radius = markers.find((marker) => marker.boneId === 'radius_left')
    expect(radius?.healing).toHaveLength(1)
    expect(radius?.healing[0]).toMatch(/^Oct 12, 2026: .*healing/)
  })

  test('findings that can’t be placed get no marker (S2.4)', () => {
    const unplaced = report('u', '2026-12-01', [
      finding('x', { side: '', status: 'side_not_stated' }),
    ])
    expect(allReportMarkers([unplaced], bones)).toEqual([])
  })
})
