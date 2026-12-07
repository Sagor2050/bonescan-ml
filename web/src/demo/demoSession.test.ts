import { afterEach, expect, test } from 'vitest'
import {
  DEMO_UNAVAILABLE,
  demoClient,
  demoUsesSupabase,
  endDemoSession,
  existingDemoClient,
  setDemoClientMaker,
} from './demoSession.ts'
import { fakeDemoClient, GUEST_ID } from './fakeDemoClient.ts'

afterEach(() => {
  setDemoClientMaker(() => null)
})

test('with accounts not set up, the demo has no client and reads without a sign-in', async () => {
  setDemoClientMaker(() => null)
  expect(demoUsesSupabase()).toBe(false)
  expect(await demoClient()).toBeNull()
  expect(await existingDemoClient()).toBeNull()
})

test('the first read signs the guest in once', async () => {
  const { fake, client } = fakeDemoClient()
  setDemoClientMaker(() => client)

  expect(await existingDemoClient()).toBeNull()
  expect(fake.auth.signInAnonymously).not.toHaveBeenCalled()

  expect(await demoClient()).toBe(client)
  expect(await demoClient()).toBe(client)
  expect(fake.auth.signInAnonymously).toHaveBeenCalledTimes(1)
  expect(await existingDemoClient()).toBe(client)
})

test('a guest from earlier in this browser is found without signing in again', async () => {
  const { fake, client } = fakeDemoClient({ signedIn: true })
  setDemoClientMaker(() => client)
  expect(await existingDemoClient()).toBe(client)
  expect(fake.auth.signInAnonymously).not.toHaveBeenCalled()
})

test('when guest sign-ins are off, it says the demo is not available', async () => {
  const { client } = fakeDemoClient({ signInError: true })
  setDemoClientMaker(() => client)
  await expect(demoClient()).rejects.toThrow(DEMO_UNAVAILABLE)
})

test('ending the demo removes every file, then the guest, then signs out', async () => {
  const { fake, client, removed } = fakeDemoClient({
    signedIn: true,
    files: {
      [`${GUEST_ID}/r1/1.png`]: new Blob(['one']),
      [`${GUEST_ID}/r1/2.png`]: new Blob(['two']),
      [`${GUEST_ID}/r2.pdf`]: new Blob(['%PDF-']),
      'someone-else/r3.pdf': new Blob(['%PDF-']),
    },
  })
  setDemoClientMaker(() => client)

  await endDemoSession()

  expect(removed.sort()).toEqual([
    `${GUEST_ID}/r1/1.png`,
    `${GUEST_ID}/r1/2.png`,
    `${GUEST_ID}/r2.pdf`,
  ])
  expect(fake.rpc).toHaveBeenCalledWith('end_guest_session')
  expect(fake.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  expect(await existingDemoClient()).toBeNull()
})

test('ending a demo that never signed in does nothing', async () => {
  const { fake, client } = fakeDemoClient()
  setDemoClientMaker(() => client)
  await expect(endDemoSession()).resolves.toBeUndefined()
  expect(fake.rpc).not.toHaveBeenCalled()
})

test('if the files can’t be removed, the guest is still signed out here', async () => {
  const { fake, client } = fakeDemoClient({
    signedIn: true,
    failRemove: true,
    files: { [`${GUEST_ID}/r.pdf`]: new Blob(['%PDF-']) },
  })
  setDemoClientMaker(() => client)
  await expect(endDemoSession()).resolves.toBeUndefined()
  // The clean-up deletes them within 24 hours instead.
  expect(fake.rpc).not.toHaveBeenCalled()
  expect(fake.auth.signOut).toHaveBeenCalled()
})
