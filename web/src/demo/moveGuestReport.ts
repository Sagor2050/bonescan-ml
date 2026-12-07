import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../account/supabase.ts'
import { newFindingKey, type DraftReport } from '../add-report/draftReport.ts'
import { saveReport } from '../add-report/saveReport.ts'
import type { SavedReport } from '../workspace/reportStore.ts'
import {
  deleteDemoReport,
  demoReportFiles,
  loadDemoReport,
  type OriginalFiles,
} from './demoReport.ts'

// S11.2: a guest who added a report less than 24 hours ago, and then creates an
// account or signs in in the same browser, keeps it. This browser holds both
// sign-ins then, so each side does only what its own rules allow: the guest's
// side reads the report and its files, the account's side saves them as its own
// report, and then the guest's side deletes its copy. Nothing in the database
// has to act for two users.

// The report as a draft the account can save: the same text, files, exam date,
// and checked findings, including any the patient entered.
export function draftFromGuestReport(
  report: SavedReport,
  files: OriginalFiles,
): DraftReport {
  return {
    source: report.source,
    file: files.file,
    pictures: files.pictures,
    text: report.raw_text,
    readerExamDate: null,
    candidateDates: [],
    findings: report.findings.map((finding) => ({
      bone: finding.bone,
      side: finding.side,
      part: finding.part,
      type_words: finding.type_words,
      certainty: finding.certainty,
      healing_words: finding.healing_words,
      status: finding.status,
      wording: finding.wording,
      entered_by_patient: finding.entered_by_patient,
      key: newFindingKey(),
    })),
  }
}

/**
 * Moves this browser's demo report into the signed-in account, if there is one
 * less than 24 hours old. Returns the report's new id, or null if there was
 * nothing to move. If saving fails, the demo report stays, to try again.
 */
export async function moveGuestReport(
  account: SupabaseClient | null = supabase,
): Promise<string | null> {
  if (!account) return null

  async function move() {
    const report = await loadDemoReport()
    if (!report) return null
    const files = await demoReportFiles(report)
    const id = await saveReport(
      draftFromGuestReport(report, files),
      { examDate: report.exam_date, source: report.exam_date_source },
      account!,
    )
    await deleteDemoReport()
    return id
  }

  // Two tabs that both see the account signing in must not move it twice.
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  return locks ? locks.request('bonescan-guest-report', move) : move()
}
