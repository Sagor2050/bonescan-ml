// @vitest-environment node
import { expect, test, vi } from 'vitest'
import * as route from '../api/guests/clear-expired.js'
import {
  clearExpiredGuests,
  handleCleanupRequest,
  type GuestStore,
} from './guestCleanup.js'

function fakeStore(files: Record<string, string[]>, failOn?: string) {
  const removed: string[] = []
  const deleted: string[] = []
  const store: GuestStore = {
    expiredGuests: async () => Object.keys(files),
    guestFiles: async (guestId) => files[guestId],
    removeFiles: async (paths) => {
      if (failOn && paths.some((path) => path.startsWith(failOn))) {
        throw new Error('Storage is down')
      }
      removed.push(...paths)
    },
    deleteGuest: async (guestId) => {
      deleted.push(guestId)
    },
  }
  return { store, removed, deleted }
}

test('deletes each expired guest after their files', async () => {
  const { store, removed, deleted } = fakeStore({
    a: ['a/report.pdf'],
    b: ['b/report/1.png', 'b/report/2.jpg'],
    c: [],
  })
  expect(await clearExpiredGuests(store)).toEqual({ deleted: 3, failed: 0 })
  expect(removed).toEqual(['a/report.pdf', 'b/report/1.png', 'b/report/2.jpg'])
  expect(deleted).toEqual(['a', 'b', 'c'])
})

test('keeps a guest whose files could not be removed, for the next run', async () => {
  const { store, deleted } = fakeStore({ a: ['a/x.pdf'], b: ['b/y.pdf'] }, 'a/')
  expect(await clearExpiredGuests(store)).toEqual({ deleted: 1, failed: 1 })
  expect(deleted).toEqual(['b'])
})

const post = (headers: Record<string, string> = {}) =>
  new Request('https://bonescan.example/api/guests/clear-expired', {
    method: 'POST',
    headers,
  })

test('runs only for the scheduled job, which knows the secret', async () => {
  const { store, deleted } = fakeStore({ a: [] })
  const make = vi.fn(() => store)

  expect((await handleCleanupRequest(post(), make, 's3cret')).status).toBe(401)
  expect(
    (await handleCleanupRequest(post({ authorization: 'Bearer wrong' }), make, 's3cret'))
      .status,
  ).toBe(401)
  expect(
    (await handleCleanupRequest(post({ authorization: 'Bearer x' }), make, undefined))
      .status,
  ).toBe(401)
  expect(make).not.toHaveBeenCalled()

  const response = await handleCleanupRequest(
    post({ authorization: 'Bearer s3cret' }),
    make,
    's3cret',
  )
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ deleted: 1, failed: 0 })
  expect(deleted).toEqual(['a'])
})

test('the route refuses other methods and callers without the secret', async () => {
  for (const [method, handler] of Object.entries(route)) {
    const response = await handler(
      new Request('https://bonescan.example/api/guests/clear-expired', { method }),
    )
    expect(response.status).toBe(method === 'POST' ? 401 : 405)
  }
})
