import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../account/supabase.ts'
import { paths, reportPath } from '../routing/paths.ts'
import type { DraftReport } from './draftReport.ts'
import { saveReport, type ExamDateChoice } from './saveReport.ts'

/**
 * How a report is added: by a signed-in patient, who saves it, or in the quick
 * demo (S11.1), which keeps it only in the tab's memory. The screens are the
 * same, and only these differ.
 */
export type AddFlow = {
  /** The client whose sign-in the reader checks. */
  client: () => Promise<SupabaseClient | null>
  addReport: string
  checkText: string
  verifyFindings: string
  /** What the patient is told about saving, before they add a report. */
  addLead: string
  /** What the patient is told beside the confirm button. */
  confirmNote: string
  /** Keeps the confirmed report and returns where to see it. */
  confirm: (draft: DraftReport, examDate: ExamDateChoice) => Promise<string>
}

export const accountFlow: AddFlow = {
  client: async () => supabase,
  addReport: paths.addReport,
  checkText: paths.checkText,
  verifyFindings: paths.verifyFindings,
  addLead:
    "Add your imaging report as a PDF or as pictures, or paste its text. You'll check what we find before anything is saved.",
  confirmNote: 'Nothing is saved until you confirm.',
  confirm: async (draft, examDate) =>
    reportPath(await saveReport(draft, examDate)),
}
