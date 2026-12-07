import { afterEach, expect, test, vi } from 'vitest'
import b1 from '../../../tests/fixtures/read-b1-pasted.json'
import { draftFromReader } from '../add-report/draftReport.ts'
import { parseReadResponse } from '../findings/parse.ts'
import {
  loadReport,
  loadReportPdf,
  loadReportPictures,
} from '../workspace/reportStore.ts'
import {
  DEMO_LIFETIME_MS,
  DEMO_REPORT_ID,
  demoFromDraft,
  getDemoReport,
  isDemo,
  setDemoReport,
} from './demoReport.ts'

const reader = parseReadResponse(b1)
const examDate = { examDate: '2026-09-14', source: 'report' } as const

afterEach(() => {
  setDemoReport(null)
  vi.useRealTimers()
})

test('a confirmed demo report has the shape of a saved one, kept in memory', () => {
  const pdf = new File(['%PDF-'], 'b1.pdf', { type: 'application/pdf' })
  const demo = demoFromDraft(
    draftFromReader(reader, { file: pdf }),
    examDate,
    new Date('2026-12-07T12:00:00Z'),
  )
  expect(demo.report).toMatchObject({
    id: DEMO_REPORT_ID,
    source: 'pdf',
    file_path: '',
    raw_text: reader.text,
    exam_date: '2026-09-14',
    exam_date_source: 'report',
    added_at: '2026-12-07T12:00:00.000Z',
  })
  expect(demo.report.findings).toHaveLength(reader.findings.length)
  expect(demo.report.findings[0]).toMatchObject({
    ...reader.findings[0],
    id: 'demo-finding-1',
    report_id: DEMO_REPORT_ID,
    position: 0,
  })
  expect('key' in demo.report.findings[0]).toBe(false)
  expect(demo.file).toBe(pdf)
})

test('only the demo id is the demo', () => {
  expect(isDemo('demo')).toBe(true)
  expect(isDemo('sample-b1')).toBe(false)
  expect(isDemo('6f1c2b8e-0000-4000-8000-000000000000')).toBe(false)
})

test('the report screen loads the demo report and its PDF from memory', async () => {
  const pdf = new File(['%PDF-1.4 fictional'], 'b1.pdf', {
    type: 'application/pdf',
  })
  setDemoReport(demoFromDraft(draftFromReader(reader, { file: pdf }), examDate))

  expect((await loadReport(DEMO_REPORT_ID))?.findings).toHaveLength(
    reader.findings.length,
  )
  const report = getDemoReport()!.report
  const bytes = new Uint8Array(await loadReportPdf(report))
  expect(new TextDecoder().decode(bytes)).toBe('%PDF-1.4 fictional')
})

test('the report screen loads the demo pictures from memory, in page order', async () => {
  const pages = [
    new File(['one'], 'first.png', { type: 'image/png' }),
    new File(['two'], 'second.png', { type: 'image/png' }),
  ]
  setDemoReport(
    demoFromDraft(draftFromReader(reader, { pictures: pages }), examDate),
  )
  const pictures = await loadReportPictures(getDemoReport()!.report)
  expect(pictures.map(({ page, name }) => [page, name])).toEqual([
    [1, 'first.png'],
    [2, 'second.png'],
  ])
})

test('with no demo report, there is nothing to load', async () => {
  expect(await loadReport(DEMO_REPORT_ID)).toBeNull()
})

test('a demo report is deleted after a day, even with the tab open', () => {
  vi.useFakeTimers()
  setDemoReport(
    demoFromDraft(draftFromReader(reader, { pasted: true }), examDate),
  )
  vi.advanceTimersByTime(DEMO_LIFETIME_MS - 1000)
  expect(getDemoReport()).not.toBeNull()
  vi.advanceTimersByTime(1000)
  expect(getDemoReport()).toBeNull()
})
