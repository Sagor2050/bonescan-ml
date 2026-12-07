import type { AddFlow } from '../add-report/flow.ts'
import { paths } from '../routing/paths.ts'
import { demoFromDraft, setDemoReport } from './demoReport.ts'
import { demoClient } from './demoSession.ts'

// Adding a report in the quick demo (S11.1). The same screens as for an
// account, but confirming keeps the report in this tab's memory instead of
// saving it.
export const demoFlow: AddFlow = {
  client: () => demoClient(),
  addReport: paths.demo,
  checkText: paths.demoCheckText,
  verifyFindings: paths.demoVerifyFindings,
  addLead:
    'Add an imaging report as a PDF or as pictures, or paste its text. Nothing is saved, and the report is deleted when you close this tab.',
  confirmNote: 'Nothing is saved, even after you confirm.',
  confirm: async (draft, examDate) => {
    setDemoReport(demoFromDraft(draft, examDate))
    return paths.demoReport
  },
}
