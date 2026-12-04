import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import b1 from '../../../tests/fixtures/read-b1-pasted.json'
import CheckTextScreen from './CheckTextScreen.tsx'
import {
  setDraftReport,
  setPictureDraft,
  useDraftReport,
  usePictureDraft,
} from './draftReport.ts'

const reader = vi.fn(async () => new Response(JSON.stringify(b1)))
const pictures = [
  new File(['png'], 'one.png', { type: 'image/png' }),
  new File(['jpeg'], 'two.jpg', { type: 'image/jpeg' }),
]

function showPictures(fromScannedPdf = false) {
  setPictureDraft({
    pictures,
    pages: [
      { page: 1, text: 'EXAM: XR WRIST LEFT' },
      { page: 2, text: 'FINDINGS: Distal radlal fracture.' },
    ],
    fromScannedPdf,
  })
}

beforeEach(() => {
  setDraftReport(null)
  setPictureDraft(null)
  reader.mockClear()
  vi.stubGlobal('fetch', reader)
  // jsdom has no links to files, so each picture gets a stand-in.
  let made = 0
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: () => `blob:picture-${++made}`,
    revokeObjectURL: vi.fn(),
  })
  window.history.replaceState(null, '', '/check-text')
})

test('shows each picture beside the text read from it', () => {
  showPictures()
  render(<CheckTextScreen />)
  const images = screen.getAllByRole('img')
  expect(images.map((image) => image.getAttribute('alt'))).toEqual([
    'Page 1 of your report, as you added it',
    'Page 2 of your report, as you added it',
  ])
  expect(screen.getByLabelText('Text on page 2')).toHaveProperty(
    'value',
    'FINDINGS: Distal radlal fracture.',
  )
})

test('the corrected text is what gets read, and the pictures stay with it', async () => {
  showPictures()
  render(<CheckTextScreen />)
  fireEvent.change(screen.getByLabelText('Text on page 2'), {
    target: { value: 'FINDINGS: Distal radial fracture.' },
  })
  fireEvent.click(screen.getByRole('button', { name: /Find the fractures/ }))
  await waitFor(() => expect(window.location.pathname).toBe('/verify-findings'))

  const [url, options] = reader.mock.calls[0] as unknown as [string, RequestInit]
  expect(url).toMatch(/\/read$/)
  expect((options.body as FormData).get('text')).toBe(
    'EXAM: XR WRIST LEFT\n\nFINDINGS: Distal radial fracture.',
  )
  const draft = renderHook(() => useDraftReport()).result.current
  expect(draft?.source).toBe('pictures')
  expect(draft?.pictures).toEqual(pictures)
  expect(draft?.file).toBeNull()
  expect(renderHook(() => usePictureDraft()).result.current).toBeNull()
})

test('says when the text came from a scanned PDF', () => {
  setPictureDraft({
    pictures: [new File(['%PDF-'], 'scan.pdf', { type: 'application/pdf' })],
    pages: [
      { page: 1, text: 'a' },
      { page: 2, text: 'b' },
    ],
    fromScannedPdf: true,
  })
  render(<CheckTextScreen />)
  expect(screen.getByText(/Your PDF is a scan/)).toBeTruthy()
  expect(screen.getAllByRole('link', { name: 'Open your PDF' })).toHaveLength(2)
})

test('can’t go on with no text at all', () => {
  showPictures()
  render(<CheckTextScreen />)
  for (const page of [1, 2]) {
    fireEvent.change(screen.getByLabelText(`Text on page ${page}`), {
      target: { value: '  ' },
    })
  }
  expect(
    screen.getByRole('button', { name: /Find the fractures/ }),
  ).toHaveProperty('disabled', true)
})

test('with nothing to check, points back to adding a report', () => {
  render(<CheckTextScreen />)
  expect(screen.getByText(/no pictures to check/)).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Add a report' })).toBeTruthy()
})
