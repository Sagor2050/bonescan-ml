import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import bones from '../../public/shared/bones.json'
import b1 from '../../../tests/fixtures/read-b1-pasted.json'
import AddReportScreen from '../add-report/AddReportScreen.tsx'
import {
  draftFromReader,
  setDraftReport,
  setPictureDraft,
  useDraftReport,
  usePictureDraft,
} from '../add-report/draftReport.ts'
import type { AddFlow } from '../add-report/flow.ts'
import { saveReport } from '../add-report/saveReport.ts'
import VerifyFindingsScreen from '../add-report/VerifyFindingsScreen.tsx'
import { parseReadResponse } from '../findings/parse.ts'
import { demoFlow } from './demoFlow.ts'
import DemoLayout from './DemoLayout.tsx'
import {
  demoFromDraft,
  getDemoReport,
  setDemoReport,
  useDemoReport,
} from './demoReport.ts'
import { DemoAddScreen, DemoReportScreen } from './DemoScreens.tsx'
import { endDemo } from './endDemo.ts'

vi.mock('../add-report/saveReport.ts', () => ({
  saveReport: vi.fn(async () => 'saved-id'),
}))

const reader = parseReadResponse(b1)
const examDate = { examDate: '2026-09-14', source: 'report' } as const

function addDemoReport() {
  setDemoReport(
    demoFromDraft(draftFromReader(reader, { pasted: true }), examDate),
  )
}

beforeEach(() => {
  setDemoReport(null)
  setDraftReport(null)
  setPictureDraft(null)
  vi.mocked(saveReport).mockClear()
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(bones))),
  )
  window.history.replaceState(null, '', '/demo')
})

test('the demo says nothing is saved before a report is added', () => {
  render(
    <DemoLayout>
      <DemoAddScreen />
    </DemoLayout>,
  )
  const bar = screen.getByRole('region', { name: 'Quick demo' })
  expect(bar.textContent).toContain('Nothing is saved.')
  expect(bar.textContent).toContain(
    "It's deleted when you close the tab, end the demo, or create an account.",
  )
  expect(screen.getByText(/the report is deleted when you close this tab/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Read my report' })).toBeTruthy()
})

test('confirming in the demo keeps the report in memory and never saves it', async () => {
  setDraftReport(draftFromReader(reader, { pasted: true }))
  window.history.replaceState(null, '', '/demo/verify-findings')
  await act(async () => {
    render(<VerifyFindingsScreen flow={demoFlow} />)
  })
  expect(screen.getByText('Nothing is saved, even after you confirm.')).toBeTruthy()

  fireEvent.click(
    await screen.findByRole('button', { name: 'Confirm and see the skeleton' }),
  )

  await waitFor(() => expect(window.location.pathname).toBe('/demo/report'))
  expect(saveReport).not.toHaveBeenCalled()
  expect(getDemoReport()?.report.findings).toHaveLength(reader.findings.length)
  expect(renderHook(() => useDraftReport()).result.current).toBeNull()
})

test('when the demo is not available, the report is not read and it says why', async () => {
  const read = vi.fn()
  vi.stubGlobal('fetch', read)
  const unavailable: AddFlow = {
    ...demoFlow,
    client: async () => {
      throw new Error("The quick demo isn't available right now.")
    },
  }
  render(<AddReportScreen flow={unavailable} />)
  fireEvent.click(screen.getByLabelText('Paste the text'))
  fireEvent.change(screen.getByLabelText('Report text'), {
    target: { value: 'FINDINGS: Distal radius fracture.' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Read my report' }))

  expect(
    (await screen.findByRole('alert')).textContent,
  ).toBe("The quick demo isn't available right now.")
  expect(read).not.toHaveBeenCalled()
})

test('the demo holds one report: with one added, it offers to see or delete it', async () => {
  addDemoReport()
  render(<DemoAddScreen />)
  expect(screen.getByRole('heading', { name: 'You already added a demo report' })).toBeTruthy()
  expect(
    screen.getByRole('link', { name: 'See it on the skeleton' }).getAttribute('href'),
  ).toBe('/demo/report')

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Delete it and add another' }))
  })
  expect(getDemoReport()).toBeNull()
  expect(screen.getByRole('button', { name: 'Read my report' })).toBeTruthy()
})

test('with no demo report, the report screen says it was deleted', () => {
  window.history.replaceState(null, '', '/demo/report')
  render(<DemoReportScreen />)
  expect(screen.getByRole('heading', { name: "There's no demo report" })).toBeTruthy()
  expect(
    screen.getByRole('link', { name: 'Add a report to the demo' }).getAttribute('href'),
  ).toBe('/demo')
})

test('creating an account from the demo deletes everything first', async () => {
  addDemoReport()
  setDraftReport(draftFromReader(reader, { pasted: true }))
  render(
    <DemoLayout>
      <p>demo screen</p>
    </DemoLayout>,
  )
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }))
  })
  expect(getDemoReport()).toBeNull()
  expect(renderHook(() => useDraftReport()).result.current).toBeNull()
  expect(window.location.pathname).toBe('/create-account')
})

test('ending the demo deletes everything and goes to sign in', async () => {
  addDemoReport()
  render(
    <DemoLayout>
      <p>demo screen</p>
    </DemoLayout>,
  )
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'End the demo' }))
  })
  expect(getDemoReport()).toBeNull()
  expect(window.location.pathname).toBe('/sign-in')
})

test('ending the demo also drops pictures still being checked', async () => {
  addDemoReport()
  setPictureDraft({
    pictures: [new File(['png'], 'page.png', { type: 'image/png' })],
    pages: [{ page: 1, text: 'EXAM: XR WRIST LEFT' }],
    fromScannedPdf: false,
  })
  await endDemo()
  expect(renderHook(() => useDemoReport()).result.current).toBeNull()
  expect(renderHook(() => usePictureDraft()).result.current).toBeNull()
})
