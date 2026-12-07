import type { AddFlow } from '../add-report/flow.ts'
import { paths } from '../routing/paths.ts'
import { saveDemoReport } from './demoReport.ts'
import { demoClient } from './demoSession.ts'

// Adding a report in the quick demo (S11.1). The same screens as for an
// account, but confirming keeps the report as the guest's one demo report,
// which is deleted within 24 hours unless it moves into an account (S11.2).
export const demoFlow: AddFlow = {
  client: () => demoClient(),
  addReport: paths.demo,
  checkText: paths.demoCheckText,
  verifyFindings: paths.demoVerifyFindings,
  addLead:
    'Add an imaging report as a PDF or as pictures, or paste its text. In the demo, your report is deleted within 24 hours.',
  confirmNote:
    'Nothing is saved until you confirm. Then the demo keeps your report for up to 24 hours.',
  confirm: async (draft, examDate) => {
    await saveDemoReport(draft, examDate)
    return paths.demoReport
  },
}
