import type { SupabaseClient } from '@supabase/supabase-js'
import { vi } from 'vitest'

// A stand-in for the quick demo's Supabase client, for tests only: a guest
// sign-in, their one report row, and their files in Storage.

export const GUEST_ID = 'guest-1'

export function fakeDemoClient({
  signedIn = false,
  signInError = false,
  report = null as object | null,
  files = {} as Record<string, Blob>,
  failRemove = false,
} = {}) {
  let session: { user: { id: string } } | null = signedIn
    ? { user: { id: GUEST_ID } }
    : null
  const stored = new Map(Object.entries(files))
  const removed: string[] = []

  const query = {
    select: () => query,
    order: () => query,
    limit: () => query,
    maybeSingle: async () => ({ data: report, error: null }),
  }

  const storage = {
    download: async (path: string) =>
      stored.has(path)
        ? { data: stored.get(path)!, error: null }
        : { data: null, error: new Error('Not found') },
    list: async (folder: string) => {
      const entries = new Map<string, { name: string; id: string | null }>()
      for (const path of stored.keys()) {
        if (!path.startsWith(`${folder}/`)) continue
        const [name, ...rest] = path.slice(folder.length + 1).split('/')
        entries.set(name, { name, id: rest.length > 0 ? null : `id-${name}` })
      }
      return { data: [...entries.values()], error: null }
    },
    remove: async (paths: string[]) => {
      if (failRemove) return { data: null, error: new Error('Storage is down') }
      for (const path of paths) {
        stored.delete(path)
        removed.push(path)
      }
      return { data: [], error: null }
    },
  }

  const client = {
    auth: {
      getSession: vi.fn(async () => ({ data: { session } })),
      signInAnonymously: vi.fn(async () => {
        if (signInError) {
          return { data: {}, error: new Error('Anonymous sign-ins are disabled') }
        }
        session = { user: { id: GUEST_ID } }
        return { data: { session }, error: null }
      }),
      signOut: vi.fn(async () => {
        session = null
        return { error: null }
      }),
    },
    from: vi.fn(() => query),
    rpc: vi.fn(async () => ({ error: null })),
    storage: { from: () => storage },
  }
  return {
    fake: client,
    client: client as unknown as SupabaseClient,
    removed,
    stored,
  }
}
