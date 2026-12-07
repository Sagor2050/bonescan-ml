import { boneId } from '../findings/types.ts'
import type { Bone } from '../viewer/bones.ts'
import {
  CERTAINTY_TITLES,
  markersFor,
  withStackIndexes,
  type MarkerSpec,
} from '../viewer/markers.ts'
import { formatExamDate } from '../workspace/examDate.ts'
import { healingLines } from '../workspace/healingStatus.ts'
import type { SavedFinding, SavedReport } from '../workspace/reportStore.ts'

// Reports by bone (S7.3, #120): every report that names a bone, so the patient
// can follow that one bone across their reports.

export type BoneReport = {
  report: SavedReport
  // This report's findings on the bone.
  findings: SavedFinding[]
  // True when every one of them names the bone but not the side, so the report
  // may be about the other side. The list says so rather than guessing (S2.4).
  sideNotStated: boolean
}

/**
 * The reports with a finding on this bone, in the order given (exam order).
 * A finding on the same bone with no side is included and flagged, since the
 * report doesn't say it is the other side.
 */
export function reportsForBone(
  reports: SavedReport[],
  bone: Pick<Bone, 'bone' | 'side'>,
): BoneReport[] {
  const found: BoneReport[] = []
  for (const report of reports) {
    const findings = report.findings.filter(
      (finding) =>
        finding.bone === bone.bone &&
        (finding.side === bone.side || finding.side === ''),
    )
    if (findings.length === 0) continue
    found.push({
      report,
      findings,
      sideNotStated: findings.every((finding) => finding.side === ''),
    })
  }
  return found
}

/** The catalog's bones that a report places a finding on, in catalog order. */
export function bonesInReports(reports: SavedReport[], bones: Bone[]) {
  const ids = new Set(
    reports.flatMap((report) => report.findings.map(boneId)),
  )
  return bones.filter((bone) => ids.has(bone.id))
}

/** The bone a finding is placed on, if it is placed. */
export function findingBone(
  reports: SavedReport[],
  findingId: string,
  bones: Bone[],
) {
  for (const report of reports) {
    const finding = report.findings.find(({ id }) => id === findingId)
    if (finding) {
      const id = boneId(finding)
      return bones.find((bone) => bone.id === id) ?? null
    }
  }
  return null
}

/**
 * Every report's findings on one skeleton, to choose a bone from. Findings at
 * the same spot share one marker, showing the latest report's certainty, so a
 * bone followed over many reports isn't buried under its labels. The healing
 * words keep each report's date, in the report's own words (S5.3).
 */
export function allReportMarkers(reports: SavedReport[], bones: Bone[]) {
  const examDates = new Map<string, string>()
  const all: SavedFinding[] = []
  for (const report of reports) {
    for (const finding of report.findings) {
      examDates.set(finding.id, formatExamDate(report.exam_date))
      all.push(finding)
    }
  }

  const atSpots = new Map<string, MarkerSpec[]>()
  for (const marker of markersFor(all, bones)) {
    const spot = `${marker.boneId}:${marker.point?.join(',') ?? 'whole'}`
    atSpots.set(spot, [...(atSpots.get(spot) ?? []), marker])
  }

  const markers: MarkerSpec[] = []
  for (const atSpot of atSpots.values()) {
    const latest = atSpot[atSpot.length - 1]
    markers.push({
      ...latest,
      title: CERTAINTY_TITLES[latest.certainty],
      subtitle:
        atSpot.length === 1
          ? examDates.get(latest.findingId) ?? null
          : `In ${atSpot.length} reports`,
      healing: atSpot.flatMap((marker) => {
        const finding = all.find(({ id }) => id === marker.findingId)
        return healingLines(finding?.healing_words ?? []).map(
          (line) => `${examDates.get(marker.findingId)}: ${line}`,
        )
      }),
      enteredByPatient: atSpot.some((marker) => marker.enteredByPatient),
    })
  }
  return withStackIndexes(markers)
}
