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
  deleteDemoReport,
  loadDemoReport,
  saveDemoReport,
  useDemoReport,
} from './demoReport.ts'
import { DemoAddScreen, DemoReportScreen } from './DemoScreens.tsx'
import { endDemo } from './endDemo.ts'

vi.mock('../add-report/saveReport.ts', () => ({
  saveReport: vi.fn(async () => 'saved-id'),
}))

const reader = parseReadResponse(b1)
const examDate = { examDate: '2026-09-14', source: 'report' } as const

async function addDemoReport() {
  await saveDemoReport(draftFromReader(reader, { pasted: true }), examDate)
}

beforeEach(async () => {
  await deleteDemoReport()
  setDraftReport(null)
  setPictureDraft(null)
  vi.mocked(saveReport).mockClear()
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(bones))),
  )
  window.history.replaceState(null, '', '/demo')
})

test('before a report is added, the demo says it is deleted within 24 hours', async () => {
  await act(async () => {
    render(
      <DemoLayout>
        <DemoAddScreen />
      </DemoLayout>,
    )
  })
  const bar = screen.getByRole('region', { name: 'Quick demo' })
  expect(bar.textContent).toContain('Your report is deleted within 24 hours.')
  expect(bar.textContent).toContain(
    'To keep it, create an account or sign in, in this same browser.',
  )
  expect(screen.getByText(/your report is deleted within 24 hours/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Read my report' })).toBeTruthy()
})

test('confirming in the demo keeps the report as the guest’s one report', async () => {
  setDraftReport(draftFromReader(reader, { pasted: true }))
  window.history.replaceState(null, '', '/demo/verify-findings')
  await act(async () => {
    render(<VerifyFindingsScreen flow={demoFlow} />)
  })
  expect(
    screen.getByText(
      'Nothing is saved until you confirm. Then the demo keeps your report for up to 24 hours.',
    ),
  ).toBeTruthy()

  fireEvent.click(
    await screen.findByRole('button', { name: 'Confirm and see the skeleton' }),
  )

  await waitFor(() => expect(window.location.pathname).toBe('/demo/report'))
  // Not into an account: accounts aren't set up here, so the demo keeps it in
  // memory. With accounts, it's saved under the guest's sign-in (demoReport.test).
  expect(saveReport).not.toHaveBeenCalled()
  expect((await loadDemoReport())?.findings).toHaveLength(reader.findings.length)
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
  await addDemoReport()
  await act(async () => {
    render(<DemoAddScreen />)
  })
  expect(screen.getByRole('heading', { name: 'You already added a demo report' })).toBeTruthy()
  expect(
    screen.getByRole('link', { name: 'See it on the skeleton' }).getAttribute('href'),
  ).toBe('/demo/report')

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Delete it and add another' }))
  })
  expect(await loadDemoReport()).toBeNull()
  expect(screen.getByRole('button', { name: 'Read my report' })).toBeTruthy()
})

test('with no demo report, the report screen says when they are deleted', async () => {
  window.history.replaceState(null, '', '/demo/report')
  await act(async () => {
    render(<DemoReportScreen />)
  })
  expect(screen.getByRole('heading', { name: "There's no demo report" })).toBeTruthy()
  expect(screen.getByText(/deleted within 24 hours of being added/)).toBeTruthy()
  expect(
    screen.getByRole('link', { name: 'Add a report to the demo' }).getAttribute('href'),
  ).toBe('/demo')
})

test('creating an account from the demo keeps the report, to move it (S11.2)', async () => {
  await addDemoReport()
  render(
    <DemoLayout>
      <p>demo screen</p>
    </DemoLayout>,
  )
  const create = screen.getByRole('link', { name: 'Create an account' })
  expect(create.getAttribute('href')).toBe('/create-account')
  await act(async () => {
    fireEvent.click(create)
  })
  expect(window.location.pathname).toBe('/create-account')
  expect(await loadDemoReport()).not.toBeNull()
})

test('ending the demo deletes everything and goes to sign in', async () => {
  await addDemoReport()
  setDraftReport(draftFromReader(reader, { pasted: true }))
  render(
    <DemoLayout>
      <p>demo screen</p>
    </DemoLayout>,
  )
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'End the demo' }))
  })
  expect(await loadDemoReport()).toBeNull()
  expect(renderHook(() => useDraftReport()).result.current).toBeNull()
  expect(window.location.pathname).toBe('/sign-in')
})

test('ending the demo also drops pictures still being checked', async () => {
  await addDemoReport()
  setPictureDraft({
    pictures: [new File(['png'], 'page.png', { type: 'image/png' })],
    pages: [{ page: 1, text: 'EXAM: XR WRIST LEFT' }],
    fromScannedPdf: false,
  })
  await endDemo()
  expect(renderHook(() => useDemoReport()).result.current).toEqual({ status: 'none' })
  expect(renderHook(() => usePictureDraft()).result.current).toBeNull()
})
