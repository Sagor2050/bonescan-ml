import { useEffect, useSyncExternalStore } from 'react'
import { REPORTS_BUCKET } from '../account/supabase.ts'
import type { DraftReport } from '../add-report/draftReport.ts'
import { saveReport, type ExamDateChoice } from '../add-report/saveReport.ts'
import type { SavedReport } from '../workspace/reportStore.ts'
import {
  demoClient,
  demoUsesSupabase,
  endDemoSession,
  existingDemoClient,
} from './demoSession.ts'

// The quick demo's one report (S11.1). Once the guest confirms it, it's saved
// in Supabase under the guest's sign-in, which only this browser holds. Within
// 24 hours of being added it's moved into an account (S11.2) or deleted, with
// everything made from it. Where accounts aren't set up, as in the tests and
// plain `npm run dev`, it's kept in this tab's memory instead.

/** The id the demo's screens use for the guest's report. */
export const DEMO_REPORT_ID = 'demo'

/** How long a guest's report is kept at most (S11.1). */
export const DEMO_LIFETIME_MS = 24 * 60 * 60 * 1000

export function isDemo(reportId: string) {
  return reportId === DEMO_REPORT_ID
}

/** A report's original files: its PDF, or its pictures in page order. */
export type OriginalFiles = { file: File | null; pictures: File[] }

type Keeper = {
  save(draft: DraftReport, examDate: ExamDateChoice): Promise<void>
  /** The guest's report, under the demo's id, or null if there's none. */
  load(): Promise<SavedReport | null>
  files(report: SavedReport): Promise<OriginalFiles>
  /** Deletes the report and everything made from it now. */
  end(): Promise<void>
}

function expired(report: SavedReport, now = Date.now()) {
  return now - Date.parse(report.added_at) >= DEMO_LIFETIME_MS
}

// A confirmed draft in the same shape as a saved report.
export function reportFromDraft(
  draft: DraftReport,
  examDate: ExamDateChoice,
  now = new Date(),
): SavedReport {
  return {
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
  }
}

let inMemory: { report: SavedReport; files: OriginalFiles } | null = null

const memoryKeeper: Keeper = {
  async save(draft, examDate) {
    inMemory = {
      report: reportFromDraft(draft, examDate),
      files: { file: draft.file, pictures: draft.pictures },
    }
  },
  async load() {
    if (inMemory && expired(inMemory.report)) inMemory = null
    return inMemory?.report ?? null
  },
  async files() {
    return inMemory?.files ?? { file: null, pictures: [] }
  },
  async end() {
    inMemory = null
  },
}

const supabaseKeeper: Keeper = {
  async save(draft, examDate) {
    const client = await demoClient()
    if (!client) throw new Error('The demo is not set up.')
    await saveReport(draft, examDate, client)
  },
  async load() {
    const client = await existingDemoClient()
    if (!client) return null
    // Row-level security shows the guest only their own one report.
    const { data, error } = await client
      .from('reports')
      .select('*, findings(*)')
      .order('position', { referencedTable: 'findings' })
      .limit(1)
      .maybeSingle()
    if (error) throw new Error('The demo report could not be loaded.')
    if (!data) return null
    const report = data as SavedReport
    // Past 24 hours, the clean-up is about to delete it, and it's gone already.
    if (expired(report)) return null
    return { ...report, id: DEMO_REPORT_ID }
  },
  async files(report) {
    const client = await existingDemoClient()
    const failed = new Error('The demo report could not be loaded.')
    if (!client) throw failed
    const storage = client.storage.from(REPORTS_BUCKET)
    if (report.source === 'pdf') {
      const { data, error } = await storage.download(report.file_path)
      if (error) throw failed
      return {
        file: new File([data], 'report.pdf', { type: 'application/pdf' }),
        pictures: [],
      }
    }
    if (report.source === 'pictures') {
      const { data: listed, error } = await storage.list(report.file_path, {
        limit: 100,
      })
      if (error) throw failed
      const pages = listed
        .map(({ name }) => ({ name, page: Number.parseInt(name, 10) }))
        .filter(({ page }) => Number.isInteger(page) && page > 0)
        .sort((a, b) => a.page - b.page)
      const pictures = await Promise.all(
        pages.map(async ({ name }) => {
          const { data, error: downloadError } = await storage.download(
            `${report.file_path}/${name}`,
          )
          if (downloadError) throw failed
          return new File([data], name, { type: data.type })
        }),
      )
      return { file: null, pictures }
    }
    return { file: null, pictures: [] }
  },
  end: endDemoSession,
}

function keeper() {
  return demoUsesSupabase() ? supabaseKeeper : memoryKeeper
}

export type DemoState =
  | { status: 'checking' }
  | { status: 'none' }
  | { status: 'ready'; report: SavedReport }

let state: DemoState = { status: 'checking' }
const listeners = new Set<() => void>()

function setState(next: DemoState) {
  state = next
  listeners.forEach((listener) => listener())
}

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  return () => listeners.delete(onChange)
}

/** Looks again for this browser's demo report. */
export async function refreshDemoReport() {
  try {
    const report = await keeper().load()
    setState(report ? { status: 'ready', report } : { status: 'none' })
  } catch {
    setState({ status: 'none' })
  }
}

/** The demo's report, checked for once when a demo screen first needs it. */
export function useDemoReport(): DemoState {
  useEffect(() => {
    if (state.status === 'checking') void refreshDemoReport()
  }, [])
  return useSyncExternalStore(subscribe, () => state)
}

/** Keeps the guest's confirmed report (S11.1). */
export async function saveDemoReport(
  draft: DraftReport,
  examDate: ExamDateChoice,
) {
  await keeper().save(draft, examDate)
  await refreshDemoReport()
}

export function loadDemoReport() {
  return keeper().load()
}

export function demoReportFiles(report: SavedReport) {
  return keeper().files(report)
}

/** Deletes the demo's report and everything made from it, now. */
export async function deleteDemoReport() {
  await keeper().end()
  setState({ status: 'none' })
}
