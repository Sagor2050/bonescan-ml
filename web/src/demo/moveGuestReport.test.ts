import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, expect, test, vi } from 'vitest'
import b1 from '../../../tests/fixtures/read-b1-pasted.json'
import { draftFromReader, type DraftReport } from '../add-report/draftReport.ts'
import { saveReport } from '../add-report/saveReport.ts'
import { parseReadResponse } from '../findings/parse.ts'
import { deleteDemoReport, loadDemoReport, saveDemoReport } from './demoReport.ts'
import { setDemoClientMaker } from './demoSession.ts'
import { fakeDemoClient, GUEST_ID } from './fakeDemoClient.ts'
import { moveGuestReport } from './moveGuestReport.ts'

vi.mock('../add-report/saveReport.ts', () => ({
  saveReport: vi.fn(async () => 'moved-id'),
}))

const reader = parseReadResponse(b1)
const account = { name: 'the account' } as unknown as SupabaseClient

// The guest's report in Supabase, with a finding the patient entered.
const findings = [
  ...reader.findings,
  { ...reader.findings[0], side: 'right' as const, entered_by_patient: true },
].map((finding, position) => ({
  ...finding,
  id: `f-${position}`,
  report_id: 'r-1',
  position,
}))

function guestWithReport(addedAt = new Date()) {
  return fakeDemoClient({
    signedIn: true,
    report: {
      id: 'r-1',
      source: 'pdf',
      file_path: `${GUEST_ID}/r-1.pdf`,
      raw_text: reader.text,
      exam_date: '2026-09-14',
      exam_date_source: 'patient',
      added_at: addedAt.toISOString(),
      findings,
    },
    files: { [`${GUEST_ID}/r-1.pdf`]: new Blob(['%PDF-1.4 kept']) },
  })
}

beforeEach(async () => {
  setDemoClientMaker(() => null)
  await deleteDemoReport()
  vi.mocked(saveReport).mockReset().mockResolvedValue('moved-id')
})

test('signing in moves the report and its checked findings into the account (S11.2)', async () => {
  const guest = guestWithReport()
  setDemoClientMaker(() => guest.client)

  expect(await moveGuestReport(account)).toBe('moved-id')

  const [draft, examDate, client] = vi.mocked(saveReport).mock.calls[0] as [
    DraftReport,
    unknown,
    unknown,
  ]
  expect(client).toBe(account)
  expect(examDate).toEqual({ examDate: '2026-09-14', source: 'patient' })
  expect(draft).toMatchObject({ source: 'pdf', text: reader.text, pictures: [] })
  expect(await draft.file?.text()).toBe('%PDF-1.4 kept')
  expect(draft.findings).toHaveLength(findings.length)
  draft.findings.forEach((finding, index) => {
    const { id: _id, report_id: _report, position: _position, ...checked } = findings[index]
    expect(finding).toEqual({ ...checked, key: expect.any(String) })
  })
  expect(draft.findings.at(-1)?.entered_by_patient).toBe(true)

  // Then the guest's copy is gone.
  expect(guest.removed).toEqual([`${GUEST_ID}/r-1.pdf`])
  expect(guest.fake.rpc).toHaveBeenCalledWith('end_guest_session')
  expect(await loadDemoReport()).toBeNull()
})

test('with no demo report in this browser, nothing moves', async () => {
  const nobody = fakeDemoClient()
  setDemoClientMaker(() => nobody.client)
  expect(await moveGuestReport(account)).toBeNull()
  expect(saveReport).not.toHaveBeenCalled()
  expect(nobody.fake.auth.signInAnonymously).not.toHaveBeenCalled()
})

test('a report added 24 hours ago or more is not moved', async () => {
  const guest = guestWithReport(new Date(Date.now() - 24 * 60 * 60 * 1000))
  setDemoClientMaker(() => guest.client)
  expect(await moveGuestReport(account)).toBeNull()
  expect(saveReport).not.toHaveBeenCalled()
})

test('if the account can’t save it, the demo report stays to try again', async () => {
  const guest = guestWithReport()
  setDemoClientMaker(() => guest.client)
  vi.mocked(saveReport).mockRejectedValueOnce(new Error('offline'))

  await expect(moveGuestReport(account)).rejects.toThrow('offline')
  expect(guest.removed).toEqual([])
  expect(guest.fake.rpc).not.toHaveBeenCalled()
  expect(await loadDemoReport()).not.toBeNull()
})

test('with accounts not set up, there is nothing to move into', async () => {
  await saveDemoReport(draftFromReader(reader, { pasted: true }), {
    examDate: '2026-09-14',
    source: 'report',
  })
  expect(await moveGuestReport(null)).toBeNull()
  expect(saveReport).not.toHaveBeenCalled()
})
