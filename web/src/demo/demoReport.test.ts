import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import b1 from '../../../tests/fixtures/read-b1-pasted.json'
import { draftFromReader } from '../add-report/draftReport.ts'
import { saveReport } from '../add-report/saveReport.ts'
import { parseReadResponse } from '../findings/parse.ts'
import {
  loadReport,
  loadReportPdf,
  loadReportPictures,
} from '../workspace/reportStore.ts'
import {
  DEMO_LIFETIME_MS,
  DEMO_REPORT_ID,
  deleteDemoReport,
  isDemo,
  refreshDemoReport,
  reportFromDraft,
  saveDemoReport,
  useDemoReport,
} from './demoReport.ts'
import { setDemoClientMaker } from './demoSession.ts'
import { fakeDemoClient, GUEST_ID } from './fakeDemoClient.ts'

vi.mock('../add-report/saveReport.ts', () => ({
  saveReport: vi.fn(async () => 'saved-id'),
}))

const reader = parseReadResponse(b1)
const examDate = { examDate: '2026-09-14', source: 'report' } as const

beforeEach(async () => {
  setDemoClientMaker(() => null)
  await deleteDemoReport()
  vi.mocked(saveReport).mockClear()
})

afterEach(() => {
  vi.useRealTimers()
})

test('a confirmed demo report has the shape of a saved one', () => {
  const report = reportFromDraft(
    draftFromReader(reader, { pasted: true }),
    examDate,
    new Date('2026-12-07T12:00:00Z'),
  )
  expect(report).toMatchObject({
    id: DEMO_REPORT_ID,
    source: 'pasted',
    raw_text: reader.text,
    exam_date: '2026-09-14',
    exam_date_source: 'report',
    added_at: '2026-12-07T12:00:00.000Z',
  })
  expect(report.findings[0]).toMatchObject({ ...reader.findings[0], position: 0 })
  expect('key' in report.findings[0]).toBe(false)
})

test('only the demo id is the demo', () => {
  expect(isDemo('demo')).toBe(true)
  expect(isDemo('sample-b1')).toBe(false)
})

// Where accounts aren't set up, as in these tests and plain `npm run dev`.
test('without accounts, the report and its PDF are kept in memory', async () => {
  const pdf = new File(['%PDF-1.4 fictional'], 'b1.pdf', { type: 'application/pdf' })
  await saveDemoReport(draftFromReader(reader, { file: pdf }), examDate)

  expect(saveReport).not.toHaveBeenCalled()
  const report = await loadReport(DEMO_REPORT_ID)
  expect(report?.findings).toHaveLength(reader.findings.length)
  const bytes = new Uint8Array(await loadReportPdf(report!))
  expect(new TextDecoder().decode(bytes)).toBe('%PDF-1.4 fictional')
})

test('without accounts, pictures come back in page order', async () => {
  const pages = [
    new File(['one'], 'first.png', { type: 'image/png' }),
    new File(['two'], 'second.png', { type: 'image/png' }),
  ]
  await saveDemoReport(draftFromReader(reader, { pictures: pages }), examDate)
  const pictures = await loadReportPictures((await loadReport(DEMO_REPORT_ID))!)
  expect(pictures.map(({ page, name }) => [page, name])).toEqual([
    [1, 'first.png'],
    [2, 'second.png'],
  ])
})

test('a demo report is gone 24 hours after it was added', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-07T12:00:00Z'))
  await saveDemoReport(draftFromReader(reader, { pasted: true }), examDate)

  vi.setSystemTime(Date.now() + DEMO_LIFETIME_MS - 1000)
  expect(await loadReport(DEMO_REPORT_ID)).not.toBeNull()
  vi.setSystemTime(Date.now() + 1000)
  expect(await loadReport(DEMO_REPORT_ID)).toBeNull()
})

test('the demo screens follow the report as it is added and deleted', async () => {
  const { result } = renderHook(() => useDemoReport())
  await waitFor(() => expect(result.current.status).toBe('none'))

  await saveDemoReport(draftFromReader(reader, { pasted: true }), examDate)
  await waitFor(() => expect(result.current.status).toBe('ready'))

  await deleteDemoReport()
  await waitFor(() => expect(result.current.status).toBe('none'))
})

// With accounts set up: the guest's own report in Supabase.
const row = {
  id: 'r-1',
  source: 'pdf',
  file_path: `${GUEST_ID}/r-1.pdf`,
  raw_text: reader.text,
  exam_date: '2026-09-14',
  exam_date_source: 'report',
  findings: reader.findings.map((finding, position) => ({
    ...finding,
    id: `f-${position}`,
    report_id: 'r-1',
    position,
  })),
}

test('with accounts, confirming saves the report under the guest’s sign-in', async () => {
  const { fake, client } = fakeDemoClient()
  setDemoClientMaker(() => client)
  const draft = draftFromReader(reader, { pasted: true })

  await saveDemoReport(draft, examDate)

  expect(fake.auth.signInAnonymously).toHaveBeenCalledTimes(1)
  expect(saveReport).toHaveBeenCalledWith(draft, examDate, client)
})

test('with accounts, the guest’s report and PDF load from Supabase, under the demo id', async () => {
  const { client } = fakeDemoClient({
    signedIn: true,
    report: { ...row, added_at: new Date().toISOString() },
    files: { [`${GUEST_ID}/r-1.pdf`]: new Blob(['%PDF-1.4 kept']) },
  })
  setDemoClientMaker(() => client)

  const report = await loadReport(DEMO_REPORT_ID)
  expect(report).toMatchObject({ id: DEMO_REPORT_ID, file_path: `${GUEST_ID}/r-1.pdf` })
  expect(report?.findings).toHaveLength(reader.findings.length)
  const bytes = new Uint8Array(await loadReportPdf(report!))
  expect(new TextDecoder().decode(bytes)).toBe('%PDF-1.4 kept')
})

test('with accounts, pictures load from the guest’s folder in page order', async () => {
  const { client } = fakeDemoClient({
    signedIn: true,
    report: {
      ...row,
      source: 'pictures',
      file_path: `${GUEST_ID}/r-1`,
      added_at: new Date().toISOString(),
    },
    files: {
      [`${GUEST_ID}/r-1/2.png`]: new Blob(['two'], { type: 'image/png' }),
      [`${GUEST_ID}/r-1/1.jpg`]: new Blob(['one'], { type: 'image/jpeg' }),
    },
  })
  setDemoClientMaker(() => client)
  const pictures = await loadReportPictures((await loadReport(DEMO_REPORT_ID))!)
  expect(pictures.map(({ page, name }) => [page, name])).toEqual([
    [1, '1.jpg'],
    [2, '2.png'],
  ])
})

test('with accounts, a report added 24 hours ago is gone, and no guest means no report', async () => {
  const { client } = fakeDemoClient({
    signedIn: true,
    report: { ...row, added_at: new Date(Date.now() - DEMO_LIFETIME_MS).toISOString() },
  })
  setDemoClientMaker(() => client)
  expect(await loadReport(DEMO_REPORT_ID)).toBeNull()

  const { fake: nobody, client: noGuest } = fakeDemoClient()
  setDemoClientMaker(() => noGuest)
  await refreshDemoReport()
  expect(await loadReport(DEMO_REPORT_ID)).toBeNull()
  expect(nobody.auth.signInAnonymously).not.toHaveBeenCalled()
})
