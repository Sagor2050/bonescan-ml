import { lazy, Suspense } from 'react'
import AccountScreen from './account/AccountScreen.tsx'
import AddReportScreen from './add-report/AddReportScreen.tsx'
import CheckTextScreen from './add-report/CheckTextScreen.tsx'
import VerifyFindingsScreen from './add-report/VerifyFindingsScreen.tsx'
import { demoFlow } from './demo/demoFlow.ts'
import DemoLayout from './demo/DemoLayout.tsx'
import { DemoAddScreen, DemoReportScreen } from './demo/DemoScreens.tsx'
import HomePage from './pages/HomePage.tsx'
import RegisterPage from './pages/RegisterPage.tsx'
import ResetPasswordPage from './pages/ResetPasswordPage.tsx'
import SignInPage from './pages/SignInPage.tsx'
import NotFoundScreen from './routing/NotFoundScreen.tsx'
import { paths } from './routing/paths.ts'
import Routes, { type Route } from './routing/Routes.tsx'
import SharedReportsScreen from './share/SharedReportsScreen.tsx'
import ChangeReportScreen from './workspace/ChangeReportScreen.tsx'
import Footer from './ui/Footer.tsx'
import ReportScreen from './workspace/ReportScreen.tsx'
import SharedLinksScreen from './sharing/SharedLinksScreen.tsx'
import ShareReportsScreen from './sharing/ShareReportsScreen.tsx'
import TimelineScreen from './timeline/TimelineScreen.tsx'
import WorkspaceController from './workspace/WorkspaceController.tsx'
import WorkspaceLayout from './workspace/WorkspaceLayout.tsx'

// For the team's marker point check (#39). Production builds leave it out.
const MarkerPointsPage = import.meta.env.DEV
  ? lazy(() => import('./viewer/MarkerPointsPage.tsx'))
  : null

const routes: Route[] = [
  { path: paths.home, render: () => <HomePage /> },
  {
    path: paths.signIn,
    render: () => <SignInPage />,
  },
  {
    path: paths.createAccount,
    render: () => <RegisterPage />,
  },
  {
    path: paths.resetPassword,
    render: () => <ResetPasswordPage />,
  },
  {
    path: paths.addReport,
    render: () => (
      <WorkspaceLayout>
        <AddReportScreen />
      </WorkspaceLayout>
    ),
  },
  {
    path: paths.checkText,
    render: () => (
      <WorkspaceLayout>
        <CheckTextScreen />
      </WorkspaceLayout>
    ),
  },
  {
    path: paths.verifyFindings,
    render: () => (
      <WorkspaceLayout>
        <VerifyFindingsScreen />
      </WorkspaceLayout>
    ),
  },
  {
    path: paths.report,
    render: ({ reportId }) => (
      <WorkspaceLayout>
        <ReportScreen reportId={reportId} />
      </WorkspaceLayout>
    ),
  },
  {
    path: paths.changeReport,
    render: ({ reportId }) => (
      <WorkspaceLayout>
        <ChangeReportScreen reportId={reportId} />
      </WorkspaceLayout>
    ),
  },
  {
    path: paths.reports,
    render: () => (
      <WorkspaceLayout>
        <TimelineScreen />
      </WorkspaceLayout>
    ),
  },
  {
    path: paths.account,
    render: () => (
      <WorkspaceLayout>
        <AccountScreen />
      </WorkspaceLayout>
    ),
  },
  {
    path: paths.shareReports,
    render: () => (
      <WorkspaceLayout>
        <ShareReportsScreen />
      </WorkspaceLayout>
    ),
  },
  {
    path: paths.sharedLinks,
    render: () => (
      <WorkspaceLayout>
        <SharedLinksScreen />
      </WorkspaceLayout>
    ),
  },
  // Outside WorkspaceLayout: a share link needs no account and shows no
  // account navigation (S10.3).
  {
    path: paths.shared,
    render: ({ token }) => <SharedReportsScreen key={token} token={token} />,
  },
  // The quick demo (S11.1): no account, and the report is kept at most 24
  // hours unless it moves into one (S11.2).
  {
    path: paths.demo,
    render: () => (
      <DemoLayout>
        <DemoAddScreen />
      </DemoLayout>
    ),
  },
  {
    path: paths.demoCheckText,
    render: () => (
      <DemoLayout>
        <CheckTextScreen flow={demoFlow} />
      </DemoLayout>
    ),
  },
  {
    path: paths.demoVerifyFindings,
    render: () => (
      <DemoLayout>
        <VerifyFindingsScreen flow={demoFlow} />
      </DemoLayout>
    ),
  },
  {
    path: paths.demoReport,
    render: () => (
      <DemoLayout>
        <DemoReportScreen />
      </DemoLayout>
    ),
  },
  ...(MarkerPointsPage
    ? [
        {
          path: '/dev/marker-points',
          render: () => (
            <WorkspaceLayout>
              <Suspense fallback={<p>Loading…</p>}>
                <MarkerPointsPage />
              </Suspense>
            </WorkspaceLayout>
          ),
        },
      ]
    : []),
]

function App() {
  return (
    <WorkspaceController>
      <div className="app-shell">
        <Routes routes={routes} notFound={<NotFoundScreen />} />
        <Footer />
      </div>
    </WorkspaceController>
  )
}

export default App
