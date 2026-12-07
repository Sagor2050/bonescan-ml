import { setDraftReport, setPictureDraft } from '../add-report/draftReport.ts'
import { setDemoReport } from './demoReport.ts'
import { endDemoSession } from './demoSession.ts'

/**
 * Deletes everything from the quick demo (S11.1): the report, anything still
 * being checked, and the guest's sign-in. Used when the guest ends the demo,
 * creates an account, or signs in. Closing the tab deletes the same things,
 * because they only ever lived in its memory.
 */
export async function endDemo() {
  setDemoReport(null)
  setDraftReport(null)
  setPictureDraft(null)
  await endDemoSession()
}
