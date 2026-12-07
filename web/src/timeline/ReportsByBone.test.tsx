import { fireEvent, render, screen, within } from '@testing-library/react'
import { Suspense, useState } from 'react'
import { beforeEach, expect, test, vi } from 'vitest'
import catalog from '../../public/shared/bones.json'
import type { Bone } from '../viewer/bones.ts'
import type { SavedFinding, SavedReport } from '../workspace/reportStore.ts'
import ReportsByBone from './ReportsByBone.tsx'

const bones = catalog as unknown as Bone[]
const bone = (id: string) => bones.find((entry) => entry.id === id) as Bone

const mocks = vi.hoisted(() => ({ loadAllScanImages: vi.fn() }))
vi.mock('../workspace/scanImages.ts', async (original) => ({
  ...(await original<typeof import('../workspace/scanImages.ts')>()),
  loadAllScanImages: mocks.loadAllScanImages,
}))
vi.mock('../viewer/bones.ts', async (original) => ({
  ...(await original<typeof import('../viewer/bones.ts')>()),
  useBones: () => bones,
}))

const finding = (id: string, fields: Partial<SavedFinding> = {}) =>
  ({
    bone: 'radius',
    side: 'left',
    part: [],
    type_words: ['transverse'],
    certainty: 'certain',
    healing_words: [],
    status: 'placed',
    wording: [],
    entered_by_patient: false,
    id,
    report_id: 'r',
    position: 0,
    ...fields,
  }) as SavedFinding

const report = (id: string, examDate: string, findings: SavedFinding[]) =>
  ({
    id,
    source: 'pasted',
    file_path: '',
    raw_text: '',
    exam_date: examDate,
    exam_date_source: 'report',
    added_at: `${examDate}T12:00:00Z`,
    findings,
  }) as SavedReport

const reports = [
  report('first', '2026-09-14', [finding('f1')]),
  report('second', '2026-10-12', [
    finding('f2', { type_words: [], healing_words: ['healing'] }),
    finding('f3', { bone: 'ulna', side: 'right' }),
  ]),
]

function Harness({ initial = null }: { initial?: Bone | null }) {
  const [chosen, setChosen] = useState<Bone | null>(initial)
  return (
    <Suspense>
      <ReportsByBone reports={reports} chosenBone={chosen} onChooseBone={setChosen} />
    </Suspense>
  )
}

beforeEach(() => {
  mocks.loadAllScanImages.mockResolvedValue([
    { id: 's1', report_id: 'second', file_name: 'wrist-pa.png' },
  ])
})

test('choosing a bone lists its reports by exam date, with their scan images', async () => {
  render(<Harness />)
  const menu = screen.getByRole('combobox', { name: 'Bone' })
  expect(
    Array.from((menu as HTMLSelectElement).options).map((option) => option.value),
  ).toEqual(['', 'radius_left', 'ulna_right'])

  fireEvent.change(menu, { target: { value: 'radius_left' } })
  const found = screen.getByRole('region', {
    name: 'Reports about Your left radius (forearm bone, thumb side)',
  })
  const items = within(found).getAllByRole('listitem').filter((item) =>
    item.querySelector('strong'),
  )
  expect(items.map((item) => item.querySelector('strong')?.textContent)).toEqual([
    'Sep 14, 2026',
    'Oct 12, 2026',
  ])
  expect(items[0].textContent).toContain('Fracture: transverse')
  expect(await within(items[1]).findByText(/wrist-pa\.png/)).toBeTruthy()
  expect(items[0].textContent).toContain('No scan images attached.')
  // The ulna is the other report's other finding, and isn't listed here.
  expect(found.textContent).not.toContain('ulna')
  expect(within(items[1]).getByRole('link', { name: 'Open this report' })).toBeTruthy()
})

test('a bone with no reports says so', () => {
  render(<Harness initial={bone('femur_left')} />)
  expect(screen.getByRole('status').textContent).toBe(
    'No reports found for your left femur.',
  )
  // A bone clicked on the model stays shown as chosen.
  expect((screen.getByRole('combobox', { name: 'Bone' }) as HTMLSelectElement).value).toBe(
    'femur_left',
  )
})

test('a report that gives no side is listed for both sides, and says so', () => {
  const noSide = [report('x', '2026-12-01', [finding('n', { side: '', status: 'side_not_stated' })])]
  render(
    <Suspense>
      <ReportsByBone reports={noSide} chosenBone={bone('radius_right')} onChooseBone={() => {}} />
    </Suspense>,
  )
  expect(screen.getByText(/doesn't say which side/)).toBeTruthy()
})

test('says so when the scan images can’t be loaded', async () => {
  mocks.loadAllScanImages.mockRejectedValue(new Error('down'))
  render(<Harness initial={bone('radius_left')} />)
  expect((await screen.findAllByText(/couldn't load the scan images/)).length).toBe(2)
})
