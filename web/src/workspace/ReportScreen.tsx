import {
  lazy,
  Suspense,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import ReportPane from '../report-view/ReportPane.tsx'
import Link from '../routing/Link.tsx'
import { changeReportPath, paths } from '../routing/paths.ts'
import { useBones } from '../viewer/bones.ts'
import type { ImageTurn, ModelView } from '../viewer/cameraViews.ts'
import { markersFor } from '../viewer/markers.ts'
import DeleteReport from './DeleteReport.tsx'
import { formatExamDate } from './examDate.ts'
import FindingsList from './FindingsList.tsx'
import { imageTurnMarker, type TurnedTo } from './imageViews.ts'
import { useReadOnly, useWording } from './readOnly.ts'
import styles from './ReportScreen.module.css'
import type { SavedFinding, SavedReport } from './reportStore.ts'
import ScanImages from './ScanImages.tsx'
import { useScanImages } from './useScanImages.ts'
import { useReport } from './useReport.ts'
import { useWorkspace } from './workspaceState.ts'

// The 3D code is large, so only this screen loads it.
const SkeletonViewer = lazy(() => import('../viewer/SkeletonViewer.tsx'))

type Tab = 'report' | 'findings' | 'scans'
const TABS: Tab[] = ['report', 'findings', 'scans']
// Someone a report was shared with sees no scan images: they aren't part of a
// share, and the tab is where images are added (S10.3). The quick demo can't
// attach them either (S11.1).
const READ_ONLY_TABS: Tab[] = ['report', 'findings']
const PANEL_ID = 'beside-the-skeleton'

// The report starts beside the model (S4.1). If the skeleton can't show everything
// the report found, the findings come first, so the reason isn't hidden (S2.4).
function firstTab(findings: SavedFinding[]): Tab {
  const allPlaced =
    findings.length > 0 &&
    findings.every((finding) => finding.status === 'placed')
  return allPlaced ? 'report' : 'findings'
}

// The panel beside the model holds the report, the findings, or the scan images
// (S7.1), and the model takes the rest of the width (Plan A.5). The panel can be
// hidden so the model has the whole width (S4.1). Everything stays mounted, so
// the place in the report isn't lost when switching or hiding. The shared page
// gives it only the report, so it keeps its own tab, and the panel stays shown.
export function ReportWorkspace({
  report,
  chosenTab,
  setTab,
  panelShown = true,
  demo = false,
}: {
  report: SavedReport
  chosenTab?: Tab | null
  setTab?: (tab: Tab) => void
  panelShown?: boolean
  demo?: boolean
}) {
  const readOnly = useReadOnly()
  const wording = useWording()
  const tabs = readOnly || demo ? READ_ONLY_TABS : TABS
  const [ownTab, setOwnTab] = useState<Tab | null>(null)
  const chooseTab = setTab ?? setOwnTab
  const tab = (setTab ? chosenTab : ownTab) ?? firstTab(report.findings)
  const buttons = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({})
  const scans = useScanImages(report)
  const bones = useBones()
  const markers = useMemo(
    () => markersFor(report.findings, bones, wording),
    [report.findings, bones, wording],
  )
  const { selectedFindingId } = useWorkspace()
  const [imageTurn, setImageTurn] = useState<ImageTurn | null>(null)

  // Turns the model to a labeled scan image's view (S7.2).
  function turnModel(view: ModelView): TurnedTo | null {
    const marker = imageTurnMarker(markers, selectedFindingId)
    const bone = marker && bones.find((other) => other.id === marker.boneId)
    if (!marker || !bone) return null
    setImageTurn((previous) => ({
      findingId: marker.findingId,
      view,
      count: (previous?.count ?? 0) + 1,
    }))
    return { boneName: marker.boneName, side: bone.side }
  }

  const labels: Record<Tab, string> = {
    report: wording.originalReport,
    findings: `Findings (${report.findings.length})`,
    scans:
      scans.state.status === 'ready'
        ? `Scan images (${scans.state.images.length})`
        : 'Scan images',
  }

  function handleKey(event: KeyboardEvent) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const by = event.key === 'ArrowRight' ? 1 : -1
    const next = tabs[(tabs.indexOf(tab) + by + tabs.length) % tabs.length]
    chooseTab(next)
    buttons.current[next]?.focus()
  }

  return (
    <div
      className={`${styles.layout} ${panelShown ? '' : styles.modelOnly}`}
    >
      <div id={PANEL_ID} className={styles.panel} hidden={!panelShown}>
        <div
          className={styles.tabs}
          role="tablist"
          aria-label="Beside the skeleton"
          onKeyDown={handleKey}
        >
          {tabs.map((name) => (
            <button
              key={name}
              ref={(button) => {
                buttons.current[name] = button
              }}
              type="button"
              role="tab"
              id={`tab-${name}`}
              className={styles.tab}
              aria-selected={tab === name}
              aria-controls={`panel-${name}`}
              tabIndex={tab === name ? 0 : -1}
              onClick={() => chooseTab(name)}
            >
              <span className={styles.tabName}>{labels[name]}</span>
              {/* Unseen, in bold: holds the room the name takes when the tab
                  is chosen, so choosing one doesn't change the width. */}
              <span className={styles.tabRoom} aria-hidden="true">
                {labels[name]}
              </span>
            </button>
          ))}
        </div>
        <div
          id="panel-report"
          className={styles.tabPanel}
          role="tabpanel"
          aria-labelledby="tab-report"
          hidden={tab !== 'report'}
        >
          <ReportPane
            report={report}
            visible={panelShown && tab === 'report'}
          />
        </div>
        <div
          id="panel-findings"
          className={styles.tabPanel}
          role="tabpanel"
          aria-labelledby="tab-findings"
          hidden={tab !== 'findings'}
        >
          <FindingsList findings={report.findings} showHeading={false} />
        </div>
        {!readOnly && !demo && (
          <div
            id="panel-scans"
            className={styles.tabPanel}
            role="tabpanel"
            aria-labelledby="tab-scans"
            hidden={tab !== 'scans'}
          >
            <ScanImages
              report={report}
              state={scans.state}
              setImages={scans.setImages}
              turnModel={turnModel}
            />
          </div>
        )}
      </div>
      <SkeletonViewer markers={markers} imageTurn={imageTurn} />
    </div>
  )
}

// The original report, the model, and the findings for one report (Plan A.5).
// Keyed by the report, so the chosen tab and a hidden panel start fresh for each.
// In the quick demo (S11.1), the guest's one report has no list to go back to,
// and isn't changed or deleted here: the demo's own bar ends it.
function ReportScreen({
  reportId,
  demo = false,
}: {
  reportId: string
  demo?: boolean
}) {
  return <OneReport key={reportId} reportId={reportId} demo={demo} />
}

function OneReport({ reportId, demo }: { reportId: string; demo: boolean }) {
  const report = useReport(reportId)
  const [chosenTab, setTab] = useState<Tab | null>(null)
  const [panelShown, setPanelShown] = useState(true)

  // Bringing the panel back always opens the report, as the button says (S4.1).
  function togglePanel() {
    if (!panelShown) setTab('report')
    setPanelShown(!panelShown)
  }

  return (
    <main className={styles.screen}>
      <div className={styles.heading}>
        <div className={styles.title}>
          {!demo && (
            <Link className={styles.back} href={paths.reports}>
              ← My reports
            </Link>
          )}
          <div className={styles.titleLine}>
            <h1>Your report and skeleton</h1>
            {report.status === 'ready' && (
              <p className={styles.examDate}>
                Exam date: {formatExamDate(report.report.exam_date)}
              </p>
            )}
          </div>
        </div>
        {report.status === 'ready' && (
          <div className={styles.actions}>
            <button
              type="button"
              className="btn btn-quiet"
              aria-controls={PANEL_ID}
              aria-expanded={panelShown}
              onClick={togglePanel}
            >
              {panelShown ? 'Show the skeleton only' : 'Show the report again'}
            </button>
            {!demo && (
              <>
                <Link
                  className="btn btn-quiet"
                  href={changeReportPath(reportId)}
                >
                  Change the date or findings
                </Link>
                <DeleteReport report={report.report} />
              </>
            )}
          </div>
        )}
      </div>
      {report.status === 'loading' && (
        <p className="page-message">Loading your report…</p>
      )}
      {report.status === 'missing' && (
        <p className="page-message">We can't find that report.</p>
      )}
      {report.status === 'failed' && (
        <p className="page-message">
          We couldn't load your report. Please try again.
        </p>
      )}
      {report.status === 'ready' && (
        <Suspense
          fallback={<p className="page-message">Loading the skeleton…</p>}
        >
          <ReportWorkspace
            report={report.report}
            chosenTab={chosenTab}
            setTab={setTab}
            panelShown={panelShown}
            demo={demo}
          />
        </Suspense>
      )}
    </main>
  )
}

export default ReportScreen
