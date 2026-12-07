import { act, render, screen } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import type { SavedReport } from '../workspace/reportStore.ts'
import WorkspaceController from '../workspace/WorkspaceController.tsx'
import ReportPane from './ReportPane.tsx'

const mocks = vi.hoisted(() => ({ loadReportPictures: vi.fn() }))
vi.mock('../workspace/reportStore.ts', async (original) => ({
  ...(await original<typeof import('../workspace/reportStore.ts')>()),
  loadReportPictures: mocks.loadReportPictures,
}))

const report: SavedReport = {
  id: 'report-1',
  source: 'pictures',
  file_path: 'user-1/report-1',
  raw_text: 'FINDINGS: Distal radius fracture.',
  exam_date: '2026-09-14',
  exam_date_source: 'report',
  added_at: '2026-09-15T12:00:00Z',
  findings: [
    {
      id: 'a',
      report_id: 'report-1',
      position: 0,
      bone: 'radius',
      side: 'left',
      part: [],
      type_words: [],
      certainty: 'certain',
      healing_words: [],
      status: 'placed',
      wording: [{ start: 10, end: 32, text: 'Distal radius fracture' }],
      entered_by_patient: false,
    },
  ],
}

beforeEach(() => {
  let made = 0
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: () => `blob:picture-${++made}`,
    revokeObjectURL: vi.fn(),
  })
})

// The text's terms load first (S9.2), so the render is awaited.
async function renderPane() {
  await act(async () => {
    render(
      <WorkspaceController>
        <ReportPane report={report} />
      </WorkspaceController>,
    )
  })
}

test('a report from pictures shows the checked text with its wording marked, then the pictures', async () => {
  mocks.loadReportPictures.mockResolvedValue([
    { page: 1, name: '1.png', blob: new Blob(['a']) },
    { page: 2, name: '2.jpg', blob: new Blob(['b']) },
  ])
  await renderPane()
  expect(screen.getByText(/Added from pictures/)).toBeTruthy()
  expect(
    screen.getByRole('button', { name: 'Distal radius fracture' }),
  ).toBeTruthy()
  const images = await screen.findAllByRole('img')
  expect(images.map((image) => image.getAttribute('alt'))).toEqual([
    'Page 1 of your report, as you added it',
    'Page 2 of your report, as you added it',
  ])
})

test('a scanned PDF is offered as a link', async () => {
  mocks.loadReportPictures.mockResolvedValue([
    { page: 1, name: '1.pdf', blob: new Blob(['%PDF-']) },
  ])
  await renderPane()
  expect(
    await screen.findByRole('link', { name: 'Open the scanned PDF you added' }),
  ).toBeTruthy()
})

test('says so when the pictures can’t be loaded', async () => {
  mocks.loadReportPictures.mockRejectedValue(new Error('down'))
  await renderPane()
  expect(await screen.findByText(/could not be loaded/)).toBeTruthy()
})
