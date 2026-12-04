import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, expect, test, vi } from 'vitest'
import type { SavedReport } from './reportStore.ts'
import ScanImages from './ScanImages.tsx'
import type { ScanImage } from './scanImages.ts'
import type { ScanImagesState } from './useScanImages.ts'

const mocks = vi.hoisted(() => ({
  attachScanImages: vi.fn(),
  downloadScanImage: vi.fn(),
  removeScanImage: vi.fn(),
}))
vi.mock('./scanImages.ts', async (original) => ({
  ...(await original<typeof import('./scanImages.ts')>()),
  ...mocks,
}))

const report: SavedReport = {
  id: '11111111-2222-3333-4444-555555555555',
  source: 'pasted',
  file_path: '',
  raw_text: 'FINDINGS: Distal radius fracture.',
  exam_date: '2026-09-14',
  exam_date_source: 'report',
  added_at: '2026-09-15T12:00:00Z',
  findings: [],
}

const image = (n: number, type: ScanImage['content_type'] = 'image/png'): ScanImage => ({
  id: `img-${n}`,
  report_id: report.id,
  file_path: `u/scans/${report.id}/img-${n}.png`,
  file_name: `xray-${n}.png`,
  content_type: type,
  added_at: `2026-10-0${n}T00:00:00Z`,
})

// Holds the images the way the report screen does.
function Harness({ initial }: { initial: ScanImage[] }) {
  const [state, setState] = useState<ScanImagesState>({
    status: 'ready',
    images: initial,
  })
  return (
    <ScanImages
      report={report}
      state={state}
      setImages={(change) =>
        setState((s) => (s.status === 'ready' ? { status: 'ready', images: change(s.images) } : s))
      }
    />
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.downloadScanImage.mockResolvedValue(new Blob(['png']))
  let made = 0
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: () => `blob:scan-${++made}`,
    revokeObjectURL: vi.fn(),
  })
})

test('shows each image as added, with a way to see it full size', async () => {
  render(<Harness initial={[image(1), image(2, 'application/pdf')]} />)
  const img = await screen.findByRole('img', { name: 'Your scan image xray-1.png' })
  expect(img.getAttribute('src')).toBe('blob:scan-1')
  expect(screen.getByRole('link', { name: 'Open full size' }).getAttribute('target')).toBe('_blank')
  expect(await screen.findByRole('link', { name: 'Open xray-2.png' })).toBeTruthy()
  expect(screen.getByText(/never change the markers/)).toBeTruthy()
})

test('attaching adds the new images to the list', async () => {
  mocks.attachScanImages.mockResolvedValue({ attached: [image(2)], failed: 0 })
  render(<Harness initial={[image(1)]} />)
  const file = new File(['png'], 'xray-2.png', { type: 'image/png' })
  fireEvent.change(screen.getByLabelText('Attach scan images'), {
    target: { files: [file] },
  })
  await screen.findByText('xray-2.png')
  expect(mocks.attachScanImages).toHaveBeenCalledWith(report.id, [file], 1)
})

test('a file that can’t be attached is explained before anything is sent', () => {
  render(<Harness initial={[]} />)
  fireEvent.change(screen.getByLabelText('Attach scan images'), {
    target: { files: [new File(['x'], 'scan.dcm', { type: 'application/dicom' })] },
  })
  expect(screen.getByRole('alert').textContent).toContain('JPEG, PNG, or PDF')
  expect(mocks.attachScanImages).not.toHaveBeenCalled()
})

test('with 10 images, no more can be attached', () => {
  render(<Harness initial={Array.from({ length: 10 }, (_, i) => image(i))} />)
  expect(screen.getByLabelText('Attach scan images')).toHaveProperty('disabled', true)
  expect(screen.getByText(/the most it can have/)).toBeTruthy()
})

test('removing asks first, and keeping it changes nothing', async () => {
  mocks.removeScanImage.mockResolvedValue(undefined)
  render(<Harness initial={[image(1), image(2)]} />)
  fireEvent.click(screen.getByRole('button', { name: 'Remove xray-1.png' }))
  fireEvent.click(screen.getByRole('button', { name: 'Keep it' }))
  expect(mocks.removeScanImage).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: 'Remove xray-1.png' }))
  const question = screen.getByRole('group', { name: 'Remove xray-1.png?' })
  fireEvent.click(within(question).getByRole('button', { name: 'Remove' }))
  await waitFor(() => expect(screen.queryByText('xray-1.png')).toBeNull())
  expect(mocks.removeScanImage).toHaveBeenCalledWith(image(1))
  expect(screen.getByText('xray-2.png')).toBeTruthy()
})

test('a failed removal keeps the image and says so', async () => {
  mocks.removeScanImage.mockRejectedValue(new Error('down'))
  render(<Harness initial={[image(1)]} />)
  fireEvent.click(screen.getByRole('button', { name: 'Remove xray-1.png' }))
  fireEvent.click(
    within(screen.getByRole('group')).getByRole('button', { name: 'Remove' }),
  )
  expect((await screen.findByRole('alert')).textContent).toContain("couldn't remove")
  expect(screen.getByText(/xray-1.png\?/)).toBeTruthy()
})
