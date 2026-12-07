import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { useSession } from '../account/session.ts'
import MovedGuestReport from './MovedGuestReport.tsx'
import { moveGuestReport } from './moveGuestReport.ts'

vi.mock('../account/session.ts', () => ({ useSession: vi.fn() }))
vi.mock('./moveGuestReport.ts', () => ({ moveGuestReport: vi.fn() }))

beforeEach(() => {
  vi.mocked(moveGuestReport).mockReset()
})

test('once an account is signed in, the demo report moves and the patient is told where', async () => {
  vi.mocked(useSession).mockReturnValue({
    status: 'signed-in',
    session: {} as never,
  })
  vi.mocked(moveGuestReport).mockResolvedValue('moved-id')

  await act(async () => {
    render(<MovedGuestReport />)
  })

  expect(moveGuestReport).toHaveBeenCalledTimes(1)
  const message = screen.getByRole('status')
  expect(message.textContent).toContain('Your demo report is now in your account.')
  expect(
    screen.getByRole('link', { name: 'See it' }).getAttribute('href'),
  ).toBe('/reports/moved-id')

  fireEvent.click(screen.getByRole('button', { name: 'Close this message' }))
  expect(screen.queryByRole('status')).toBeNull()
})

test('signed out, nothing moves, and with nothing to move, nothing is said', async () => {
  vi.mocked(useSession).mockReturnValue({ status: 'signed-out' })
  await act(async () => {
    render(<MovedGuestReport />)
  })
  expect(moveGuestReport).not.toHaveBeenCalled()

  vi.mocked(useSession).mockReturnValue({
    status: 'signed-in',
    session: {} as never,
  })
  vi.mocked(moveGuestReport).mockResolvedValue(null)
  await act(async () => {
    render(<MovedGuestReport />)
  })
  expect(moveGuestReport).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('status')).toBeNull()
})
