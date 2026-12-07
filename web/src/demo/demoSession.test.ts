import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, expect, test, vi } from 'vitest'
import { DEMO_UNAVAILABLE, demoClient, endDemoSession } from './demoSession.ts'

// A stand-in for the demo's Supabase client.
function fakeClient({ signInError = false } = {}) {
  let session: object | null = null
  const client = {
    auth: {
      getSession: vi.fn(async () => ({ data: { session } })),
      signInAnonymously: vi.fn(async () => {
        if (signInError) {
          return { data: {}, error: new Error('Anonymous sign-ins are disabled') }
        }
        session = { access_token: 'guest-token' }
        return { data: { session }, error: null }
      }),
      signOut: vi.fn(async () => {
        session = null
        return { error: null }
      }),
    },
    rpc: vi.fn(() => Promise.resolve({ error: null })),
  }
  return client
}

const asClient = (client: ReturnType<typeof fakeClient>) =>
  client as unknown as SupabaseClient

afterEach(async () => {
  await endDemoSession()
})

test('with accounts not set up, the demo reads without a sign-in', async () => {
  expect(await demoClient(() => null)).toBeNull()
})

test('the first read signs the guest in once, and clears old guests', async () => {
  const client = fakeClient()
  const make = vi.fn(() => asClient(client))

  expect(await demoClient(make)).toBe(client)
  expect(await demoClient(make)).toBe(client)

  expect(make).toHaveBeenCalledTimes(1)
  expect(client.auth.signInAnonymously).toHaveBeenCalledTimes(1)
  expect(client.rpc).toHaveBeenCalledWith('clear_old_guest_sessions')
})

test('when guest sign-ins are off, it says the demo is not available', async () => {
  const client = fakeClient({ signInError: true })
  await expect(demoClient(() => asClient(client))).rejects.toThrow(
    DEMO_UNAVAILABLE,
  )
})

test('ending the demo removes the guest sign-in, and the next demo starts fresh', async () => {
  const first = fakeClient()
  await demoClient(() => asClient(first))

  await endDemoSession()

  expect(first.rpc).toHaveBeenCalledWith('end_guest_session')
  expect(first.auth.signOut).toHaveBeenCalled()

  const second = fakeClient()
  expect(await demoClient(() => asClient(second))).toBe(second)
  expect(second.auth.signInAnonymously).toHaveBeenCalledTimes(1)
})

test('ending a demo that never signed in does nothing', async () => {
  await expect(endDemoSession()).resolves.toBeUndefined()
})

test('ending still finishes if removing the sign-in fails', async () => {
  const client = fakeClient()
  await demoClient(() => asClient(client))
  client.rpc.mockImplementation(() => Promise.reject(new Error('offline')))
  await expect(endDemoSession()).resolves.toBeUndefined()
})
