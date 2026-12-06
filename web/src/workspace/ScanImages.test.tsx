import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { SavedReport } from './reportStore.ts'
import ScanImages from './ScanImages.tsx'
import type { ScanImage } from './scanImages.ts'
import type { ScanImagesState } from './useScanImages.ts'

const mocks = vi.hoisted(() => ({
  attachScanImages: vi.fn(),
  downloadScanImage: vi.fn(),
  labelScanImage: vi.fn(),
  removeScanImage: vi.fn(),
  turnModel: vi.fn(),
}))
vi.mock('./scanImages.ts', async (original) => ({
  ...(await original<typeof import('./scanImages.ts')>()),
  attachScanImages: mocks.attachScanImages,
  downloadScanImage: mocks.downloadScanImage,
  labelScanImage: mocks.labelScanImage,
  removeScanImage: mocks.removeScanImage,
}))

const report: SavedReport = {
  id: '11111111-2222-3333-4444-555555555555',
  source: 'pasted',
  file_path: '',
  raw_text: 'EXAM: XR WRIST LEFT, 3 VIEWS\nFINDINGS: Distal radius fracture.',
  exam_date: '2026-09-14',
  exam_date_source: 'report',
  added_at: '2026-09-15T12:00:00Z',
  findings: [],
}

const image = (
  n: number,
  type: ScanImage['content_type'] = 'image/png',
  view: ScanImage['view'] = null,
): ScanImage => ({
  id: `img-${n}`,
  report_id: report.id,
  file_path: `u/scans/${report.id}/img-${n}.png`,
  file_name: `xray-${n}.png`,
  content_type: type,
  added_at: `2026-10-0${n}T00:00:00Z`,
  view,
})

// Holds the images the way the report screen does.
function Harness({
  initial,
  rawText = report.raw_text,
}: {
  initial: ScanImage[]
  rawText?: string
}) {
  const [state, setState] = useState<ScanImagesState>({
    status: 'ready',
    images: initial,
  })
  return (
    <ScanImages
      report={{ ...report, raw_text: rawText }}
      state={state}
      setImages={(change) =>
        setState((s) => (s.status === 'ready' ? { status: 'ready', images: change(s.images) } : s))
      }
      turnModel={mocks.turnModel}
    />
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.downloadScanImage.mockResolvedValue(new Blob(['png']))
  mocks.turnModel.mockReturnValue({
    boneName: 'radius (forearm bone, thumb side)',
    side: 'left',
  })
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

// S7.2: matching the model to an image's view.
describe('views', () => {
  const menu = (name = 'xray-1.png') =>
    screen.getByRole('combobox', { name: `View ${name} shows` }) as HTMLSelectElement
  const options = (select: HTMLSelectElement) =>
    Array.from(select.options).map((option) => option.textContent)

  test('a report that names no views offers front, side, and angled (Requirements B.1)', () => {
    render(<Harness initial={[image(1)]} />)
    expect(options(menu())).toEqual(['Not labeled', 'Front', 'Side', 'Angled'])
  })

  test('a report that names its views offers those', () => {
    render(
      <Harness
        initial={[image(1)]}
        rawText={'EXAM: XR WRIST LEFT, PA AND LATERAL VIEWS\nFINDINGS: Fracture.'}
      />,
    )
    expect(options(menu())).toEqual(['Not labeled', 'PA (front)', 'Lateral (side)'])
  })

  test('labeling an image saves the label and turns the model to that view', async () => {
    mocks.labelScanImage.mockImplementation(async (img: ScanImage, view) => ({ ...img, view }))
    render(<Harness initial={[image(1)]} />)
    fireEvent.change(menu(), { target: { value: 'side' } })
    expect(
      (await screen.findByRole('status')).textContent,
    ).toBe(
      'The model is turned to show your left radius (forearm bone, thumb side) from the side, the view you chose for this image.',
    )
    expect(mocks.labelScanImage).toHaveBeenCalledWith(image(1), 'side')
    expect(mocks.turnModel).toHaveBeenCalledExactlyOnceWith('side')
    expect(menu().value).toBe('side')
    expect(screen.getByText('Looking at this one')).toBeTruthy()
  })

  test('looking at a labeled image turns the model, every time', async () => {
    render(<Harness initial={[image(1, 'image/png', 'oblique'), image(2)]} />)
    const img = await screen.findByRole('img', { name: 'Your scan image xray-1.png' })
    fireEvent.click(img)
    expect(mocks.turnModel).toHaveBeenLastCalledWith('angled')
    expect(screen.getByRole('status').textContent).toContain('from an angle')
    fireEvent.click(img)
    expect(mocks.turnModel).toHaveBeenCalledTimes(2)
  })

  test('opening a labeled image full size also turns the model', async () => {
    render(<Harness initial={[image(1, 'image/png', 'pa')]} />)
    fireEvent.click(await screen.findByRole('link', { name: 'Open full size' }))
    expect(mocks.turnModel).toHaveBeenCalledWith('front')
  })

  test('looking at an unlabeled image leaves the model where it is', async () => {
    render(<Harness initial={[image(1, 'image/png', 'lateral'), image(2)]} />)
    fireEvent.click(await screen.findByRole('img', { name: 'Your scan image xray-2.png' }))
    expect(mocks.turnModel).not.toHaveBeenCalled()
    expect(screen.getByText(/Choose the view this image shows/)).toBeTruthy()
  })

  test('clearing the label leaves the model where it is', async () => {
    mocks.labelScanImage.mockImplementation(async (img: ScanImage, view) => ({ ...img, view }))
    render(<Harness initial={[image(1, 'image/png', 'lateral')]} />)
    fireEvent.change(menu(), { target: { value: '' } })
    await waitFor(() => expect(menu().value).toBe(''))
    expect(mocks.labelScanImage).toHaveBeenCalledWith(image(1, 'image/png', 'lateral'), null)
    expect(mocks.turnModel).not.toHaveBeenCalled()
  })

  test('with no fracture marked, the model stays and the panel says why', async () => {
    mocks.turnModel.mockReturnValue(null)
    render(<Harness initial={[image(1, 'image/png', 'front')]} />)
    fireEvent.click(await screen.findByRole('img', { name: 'Your scan image xray-1.png' }))
    expect(screen.getByRole('status').textContent).toContain('stays where it is')
  })

  test('a label that could not be saved is kept as it was, and says so', async () => {
    mocks.labelScanImage.mockRejectedValue(new Error('down'))
    render(<Harness initial={[image(1)]} />)
    fireEvent.change(menu(), { target: { value: 'front' } })
    expect((await screen.findByRole('alert')).textContent).toContain("couldn't save the view")
    expect(menu().value).toBe('')
    expect(mocks.turnModel).not.toHaveBeenCalled()
  })

})
