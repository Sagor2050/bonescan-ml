import { useSyncExternalStore } from 'react'
import type { DraftReport } from '../add-report/draftReport.ts'
import type { ExamDateChoice } from '../add-report/saveReport.ts'
import type { SavedReport } from '../workspace/reportStore.ts'

// The quick demo's one report (S11.1). It lives only in this browser tab's
// memory, like a report that hasn't been confirmed yet, and is never sent to
// the database. Closing or reloading the tab deletes it.

export const DEMO_REPORT_ID = 'demo'

/** At most this long, even if the tab stays open (S11.1: within 24 hours). */
export const DEMO_LIFETIME_MS = 24 * 60 * 60 * 1000

export type DemoReport = {
  report: SavedReport
  /** The PDF, when the report was added as one. */
  file: File | null
  /** The pictures, when the report was added from pictures. */
  pictures: File[]
}

let demo: DemoReport | null = null
let expiry: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  return () => listeners.delete(onChange)
}

export function isDemo(reportId: string) {
  return reportId === DEMO_REPORT_ID
}

export function useDemoReport() {
  return useSyncExternalStore(subscribe, () => demo)
}

export function getDemoReport() {
  return demo
}

export function setDemoReport(next: DemoReport | null) {
  clearTimeout(expiry)
  demo = next
  if (next) expiry = setTimeout(() => setDemoReport(null), DEMO_LIFETIME_MS)
  listeners.forEach((listener) => listener())
}

/** The confirmed demo report, in the same shape as a saved one. */
export function demoFromDraft(
  draft: DraftReport,
  examDate: ExamDateChoice,
  now = new Date(),
): DemoReport {
  return {
    report: {
      id: DEMO_REPORT_ID,
      source: draft.source,
      file_path: '',
      raw_text: draft.text,
      exam_date: examDate.examDate,
      exam_date_source: examDate.source,
      added_at: now.toISOString(),
      findings: draft.findings.map(({ key: _key, ...finding }, index) => ({
        ...finding,
        id: `${DEMO_REPORT_ID}-finding-${index + 1}`,
        report_id: DEMO_REPORT_ID,
        position: index,
      })),
    },
    file: draft.file,
    pictures: draft.pictures,
  }
}
