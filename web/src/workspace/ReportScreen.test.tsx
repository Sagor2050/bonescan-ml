import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import bones from '../../public/shared/bones.json'
import ReportScreen from './ReportScreen.tsx'
import { loadReport, type SavedReport } from './reportStore.ts'
import WorkspaceController from './WorkspaceController.tsx'

vi.mock('./reportStore.ts', async (original) => ({
  ...(await original<typeof import('./reportStore.ts')>()),
  loadReport: vi.fn(),
}))

// The 3D model needs WebGL, which the test browser doesn't have. The E2E tests
// check the real model.
vi.mock('../viewer/SkeletonViewer.tsx', () => ({
  default: () => <section aria-label="3D skeleton">The model</section>,
}))

vi.mock('./useScanImages.ts', () => ({
  useScanImages: () => ({
    state: { status: 'ready', images: [] },
    setImages: vi.fn(),
  }),
}))

const report: SavedReport = {
  id: 'report-1',
  source: 'pasted',
  file_path: '',
  raw_text: 'Fracture of the distal radius.',
  exam_date: '2026-09-14',
  exam_date_source: 'report',
  added_at: '2026-09-15T12:00:00Z',
  findings: [
    {
      id: 'finding-1',
      report_id: 'report-1',
      position: 0,
      bone: 'radius',
      side: 'left',
      part: ['distal'],
      type_words: [],
      certainty: 'certain',
      healing_words: [],
      status: 'placed',
      wording: [{ start: 0, end: 29, text: 'Fracture of the distal radius' }],
      entered_by_patient: false,
    },
  ],
}

async function open() {
  await act(async () => {
    render(
      <WorkspaceController>
        <ReportScreen reportId="report-1" />
      </WorkspaceController>,
    )
  })
}

const hideButton = () =>
  screen.getByRole('button', { name: 'Show the skeleton only' })
const showButton = () =>
  screen.getByRole('button', { name: 'Show the report again' })
const tablist = () =>
  screen.queryByRole('tablist', { name: 'Beside the skeleton' })

beforeEach(() => {
  vi.mocked(loadReport).mockReset().mockResolvedValue(report)
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve(bones) }),
    ),
  )
})

test('starts with the report beside the model', async () => {
  await open()
  expect(await screen.findByRole('region', { name: '3D skeleton' })).toBeTruthy()
  expect(tablist()).toBeTruthy()
  expect(hideButton().getAttribute('aria-expanded')).toBe('true')
})

test('hides the panel so the model is on its own, and brings the report back', async () => {
  await open()
  await screen.findByRole('region', { name: '3D skeleton' })

  fireEvent.click(hideButton())
  expect(tablist()).toBeNull()
  expect(showButton().getAttribute('aria-expanded')).toBe('false')
  expect(screen.getByRole('region', { name: '3D skeleton' })).toBeTruthy()

  fireEvent.click(showButton())
  expect(tablist()).toBeTruthy()
  expect(
    screen.getByRole('tab', { name: 'Your original report' }).getAttribute(
      'aria-selected',
    ),
  ).toBe('true')
  expect(screen.getByRole('region', { name: 'Your original report' })).toBeTruthy()
})

test('brings back the report even when the findings were open', async () => {
  await open()
  await screen.findByRole('region', { name: '3D skeleton' })
  fireEvent.click(screen.getByRole('tab', { name: /^Findings/ }))

  fireEvent.click(hideButton())
  fireEvent.click(showButton())

  expect(
    screen.getByRole('tab', { name: 'Your original report' }).getAttribute(
      'aria-selected',
    ),
  ).toBe('true')
})

test('keeps the report in the page while hidden, so its place isn’t lost', async () => {
  await open()
  await screen.findByRole('region', { name: '3D skeleton' })
  fireEvent.click(hideButton())
  const pane = screen.getByRole('region', {
    name: 'Your original report',
    hidden: true,
  })
  expect(pane.textContent).toContain('Fracture of the distal radius.')
})

test('the quick demo has nothing to go back to, change, delete, or attach', async () => {
  await act(async () => {
    render(
      <WorkspaceController>
        <ReportScreen reportId="report-1" demo />
      </WorkspaceController>,
    )
  })
  await screen.findByRole('region', { name: '3D skeleton' })
  expect(screen.queryByRole('link', { name: /My reports/ })).toBeNull()
  expect(
    screen.queryByRole('link', { name: 'Change the date or findings' }),
  ).toBeNull()
  expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull()
  expect(screen.queryByRole('tab', { name: /Scan images/ })).toBeNull()
  expect(screen.getAllByRole('tab').map((tab) => tab.id)).toEqual([
    'tab-report',
    'tab-findings',
  ])
  expect(hideButton()).toBeTruthy()
})
