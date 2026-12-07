import AddReportScreen from '../add-report/AddReportScreen.tsx'
import Link from '../routing/Link.tsx'
import { paths } from '../routing/paths.ts'
import ReportScreen from '../workspace/ReportScreen.tsx'
import styles from './Demo.module.css'
import { demoFlow } from './demoFlow.ts'
import { DEMO_REPORT_ID, useDemoReport } from './demoReport.ts'
import { endDemo } from './endDemo.ts'

// Adding the demo's report. The demo holds one report at a time (S11.1), so
// with one already added, the guest sees it or deletes it first.
export function DemoAddScreen() {
  const demo = useDemoReport()
  if (demo.status === 'checking') {
    return <p className="page-message">Loading the demo…</p>
  }
  if (demo.status === 'none') return <AddReportScreen flow={demoFlow} />
  return (
    <main className={styles.screen}>
      <h1>You already added a demo report</h1>
      <p>
        The demo shows one report at a time. To try a different one, delete
        this one first.
      </p>
      <div className={styles.screenActions}>
        <Link className="btn btn-primary" href={paths.demoReport}>
          See it on the skeleton
        </Link>
        <button type="button" className="btn" onClick={() => endDemo()}>
          Delete it and add another
        </button>
      </div>
    </main>
  )
}

// The demo's report beside the skeleton: the same screen as a saved report.
export function DemoReportScreen() {
  const demo = useDemoReport()
  if (demo.status === 'checking') {
    return <p className="page-message">Loading the demo…</p>
  }
  if (demo.status === 'ready') {
    return <ReportScreen reportId={DEMO_REPORT_ID} demo />
  }
  return (
    <main className={styles.screen}>
      <h1>There's no demo report</h1>
      <p>
        A demo report is deleted within 24 hours of being added, or when the
        demo ends.
      </p>
      <div className={styles.screenActions}>
        <Link className="btn btn-primary" href={paths.demo}>
          Add a report to the demo
        </Link>
      </div>
    </main>
  )
}
