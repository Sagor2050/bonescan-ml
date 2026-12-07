import { setDraftReport, setPictureDraft } from '../add-report/draftReport.ts'
import { deleteDemoReport } from './demoReport.ts'

/**
 * Ends the quick demo now (S11.1): deletes the guest's report and everything
 * made from it, anything still being checked, and the guest's sign-in. Used
 * when the guest ends the demo or deletes the report to add another. Creating
 * an account or signing in doesn't end it: that moves the report (S11.2).
 */
export async function endDemo() {
  setDraftReport(null)
  setPictureDraft(null)
  await deleteDemoReport()
}
