import {
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import b1 from '../../../tests/fixtures/read-b1-pdf.json'
import AddReportScreen from './AddReportScreen.tsx'
import {
  setDraftReport,
  setPictureDraft,
  useDraftReport,
  usePictureDraft,
} from './draftReport.ts'

const pdf = new File(['%PDF-'], 'report.pdf', { type: 'application/pdf' })

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

const reader = vi.fn(async () => jsonResponse(b1))

function currentDraft() {
  return renderHook(() => useDraftReport()).result.current
}

function currentPictures() {
  return renderHook(() => usePictureDraft()).result.current
}

const png = (name: string) => new File(['png'], name, { type: 'image/png' })

function choosePictures(...files: File[]) {
  fireEvent.click(screen.getByLabelText('Upload pictures'))
  fireEvent.change(screen.getByLabelText(/Pictures of your report/), {
    target: { files },
  })
}

function pictureItems() {
  const list = screen.getByRole('list', { name: 'Your pictures, in page order' })
  return within(list).getAllByRole('listitem')
}

function pageNames() {
  return pictureItems().map(
    (item) => item.textContent?.match(/[\w-]+\.(png|pdf)/)?.[0],
  )
}

function sentFiles(call: number) {
  const [url, options] = reader.mock.calls[call] as unknown as [string, RequestInit]
  return { url, files: (options.body as FormData).getAll('file') as File[] }
}

function choosePdf() {
  fireEvent.change(screen.getByLabelText(/PDF file/), {
    target: { files: [pdf] },
  })
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Read my report' }))
}

beforeEach(() => {
  setDraftReport(null)
  setPictureDraft(null)
  reader.mockClear()
  vi.stubGlobal('fetch', reader)
  window.history.replaceState(null, '', '/add-report')
})

test('needs a report before it can read one', () => {
  render(<AddReportScreen />)
  expect(
    screen.getByRole('button', { name: 'Read my report' }),
  ).toHaveProperty('disabled', true)
})

test('a PDF goes to the reader, then to checking the findings', async () => {
  render(<AddReportScreen />)
  choosePdf()
  submit()
  await waitFor(() =>
    expect(window.location.pathname).toBe('/verify-findings'),
  )
  const [url, options] = reader.mock.calls[0] as unknown as [string, RequestInit]
  expect(url).toMatch(/\/read$/)
  expect((options.body as FormData).get('file')).toBeInstanceOf(File)
  const draft = currentDraft()
  expect(draft?.source).toBe('pdf')
  expect(draft?.file?.name).toBe('report.pdf')
  expect(draft?.findings[0].bone).toBe('radius')
})

test('pasted text is sent exactly as pasted and treated the same from then on', async () => {
  const pasted = '  EXAM: XR LEFT WRIST\n\nFINDINGS: Radius fracture.  \n'
  render(<AddReportScreen />)
  fireEvent.click(screen.getByLabelText('Paste the text'))
  fireEvent.change(screen.getByLabelText('Report text'), {
    target: { value: pasted },
  })
  submit()
  await waitFor(() =>
    expect(window.location.pathname).toBe('/verify-findings'),
  )
  const [, options] = reader.mock.calls[0] as unknown as [string, RequestInit]
  expect((options.body as FormData).get('text')).toBe(pasted)
  expect(currentDraft()?.source).toBe('pasted')
  expect(currentDraft()?.file).toBeNull()
})

test.each([
  ['not_pdf', "This file isn't a PDF we can open, so it wasn't added."],
  ['too_large', 'This file is over the 10 MB limit, so it wasn’t added.'],
  ['too_many_pages', 'This file has more than 10 pages.'],
])('a %s refusal shows the reader’s message and saves nothing', async (code, message) => {
  reader.mockResolvedValueOnce(jsonResponse({ refusal: code, message }, 422))
  render(<AddReportScreen />)
  choosePdf()
  submit()
  expect((await screen.findByRole('alert')).textContent).toBe(message)
  expect(window.location.pathname).toBe('/add-report')
  expect(currentDraft()).toBeNull()
})

test('an expired sign-in asks the patient to sign in again', async () => {
  reader.mockResolvedValueOnce(jsonResponse({ detail: 'Sign in first.' }, 401))
  render(<AddReportScreen />)
  choosePdf()
  submit()
  expect((await screen.findByRole('alert')).textContent).toContain('sign in')
})

test('a reader it can’t reach says so, and the report can be tried again', async () => {
  reader.mockRejectedValueOnce(new TypeError('network'))
  render(<AddReportScreen />)
  choosePdf()
  submit()
  expect((await screen.findByRole('alert')).textContent).toContain(
    "couldn't reach",
  )
  expect(
    screen.getByRole('button', { name: 'Read my report' }),
  ).toHaveProperty('disabled', false)
})

test('a response in the wrong format never reaches the findings', async () => {
  reader.mockResolvedValueOnce(jsonResponse({ text: 'x', findings: 'nope' }))
  render(<AddReportScreen />)
  choosePdf()
  submit()
  await screen.findByRole('alert')
  expect(currentDraft()).toBeNull()
})

test('says the first read can be slow while the reader wakes', async () => {
  let finish = (_value: Response) => {}
  reader.mockImplementationOnce(
    () => new Promise((resolve) => (finish = resolve)),
  )
  render(<AddReportScreen />)
  choosePdf()
  submit()
  expect((await screen.findByRole('status')).textContent).toContain(
    'up to a minute',
  )
  finish(jsonResponse(b1))
  await waitFor(() =>
    expect(window.location.pathname).toBe('/verify-findings'),
  )
})

describe('a report from pictures (S8.1)', () => {
  const ocrPages = (count: number) => ({
    pages: Array.from({ length: count }, (_, i) => ({
      page: i + 1,
      text: `Text on page ${i + 1}`,
    })),
  })

  test('a PDF with no text is read as a scan instead of being turned away', async () => {
    reader
      .mockResolvedValueOnce(
        jsonResponse({ refusal: 'no_text', message: 'No text.' }, 422),
      )
      .mockResolvedValueOnce(jsonResponse(ocrPages(2)))
    render(<AddReportScreen />)
    choosePdf()
    submit()
    await waitFor(() => expect(window.location.pathname).toBe('/check-text'))
    const { url, files } = sentFiles(1)
    expect(url).toMatch(/\/ocr$/)
    expect(files.map((file) => file.name)).toEqual(['report.pdf'])
    expect(currentPictures()).toMatchObject({
      fromScannedPdf: true,
      pages: [{ page: 1 }, { page: 2 }],
    })
    expect(currentDraft()).toBeNull()
  })

  test('pictures are sent in the order the patient chose', async () => {
    reader.mockResolvedValueOnce(jsonResponse(ocrPages(3)))
    render(<AddReportScreen />)
    choosePictures(png('a.png'), png('b.png'), png('c.png'))
    fireEvent.click(screen.getByRole('button', { name: 'Move page 3 up' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove page 1' }))
    fireEvent.change(screen.getByLabelText(/Pictures of your report/), {
      target: { files: [png('d.png')] },
    })
    expect(pageNames()).toEqual(['c.png', 'b.png', 'd.png'])
    submit()
    await waitFor(() => expect(window.location.pathname).toBe('/check-text'))
    expect(sentFiles(0).files.map((file) => file.name)).toEqual([
      'c.png',
      'b.png',
      'd.png',
    ])
    expect(currentPictures()?.fromScannedPdf).toBe(false)
  })

  test('an unreadable page is named, and replacing it clears the mark', async () => {
    reader.mockResolvedValueOnce(
      jsonResponse(
        {
          refusal: 'unreadable_page',
          message: "We couldn't read the text on page 2.",
          pages: [2],
        },
        422,
      ),
    )
    render(<AddReportScreen />)
    choosePictures(png('a.png'), png('blurry.png'))
    submit()
    expect((await screen.findByRole('alert')).textContent).toContain('page 2')
    const [first, second] = pictureItems()
    expect(first.textContent).not.toContain("couldn't read this page")
    expect(second.textContent).toContain("couldn't read this page")
    expect(currentPictures()).toBeNull()

    fireEvent.change(screen.getByLabelText('Replace page 2'), {
      target: { files: [png('clear.png')] },
    })
    expect(pageNames()).toEqual(['a.png', 'clear.png'])
    expect(screen.queryByText(/couldn't read this page/)).toBeNull()
  })

  test('a scanned PDF can’t be mixed with pictures', () => {
    render(<AddReportScreen />)
    choosePictures(png('a.png'), pdf)
    expect(screen.getByRole('alert').textContent).toContain('on its own')
    expect(
      screen.getByRole('button', { name: 'Read my report' }),
    ).toHaveProperty('disabled', true)
  })

  test('no more than 10 pictures are kept', () => {
    render(<AddReportScreen />)
    choosePictures(...Array.from({ length: 11 }, (_, i) => png(`${i}.png`)))
    expect(pictureItems()).toHaveLength(10)
    expect(screen.getByRole('alert').textContent).toContain('up to 10')
  })
})
