import type { SupabaseClient } from '@supabase/supabase-js'
import { createDemoClient, REPORTS_BUCKET } from '../account/supabase.ts'

// The quick demo's guest (S11.1): an anonymous sign-in, made the first time the
// reader is needed, and kept in this browser until the guest's report is
// deleted or moved into an account (S11.2). It can save one report and nothing
// else (supabase/migrations/0007_guest_demo.sql).

export const DEMO_UNAVAILABLE =
  "The quick demo isn't available right now. You can create an account to add your report."

let client: SupabaseClient | null | undefined
let make: (() => SupabaseClient | null) | undefined

/** For tests: where the demo's client comes from. */
export function setDemoClientMaker(next: () => SupabaseClient | null) {
  make = next
  client = undefined
}

// Made the first time it's needed, not when this file loads.
function theClient() {
  if (client === undefined) client = (make ?? createDemoClient)()
  return client
}

/** Whether the demo keeps reports in Supabase. Not in tests or plain dev. */
export function demoUsesSupabase() {
  return theClient() !== null
}

/** The demo's client, signed in as a guest. Null when accounts aren't set up. */
export async function demoClient(): Promise<SupabaseClient | null> {
  const current = theClient()
  if (!current) return null
  const { data } = await current.auth.getSession()
  if (data.session) return current

  const { error } = await current.auth.signInAnonymously()
  if (error) throw new Error(DEMO_UNAVAILABLE)
  return current
}

/** The demo's client only if this browser already has a guest. Never signs in. */
export async function existingDemoClient(): Promise<SupabaseClient | null> {
  const current = theClient()
  if (!current) return null
  const { data } = await current.auth.getSession()
  return data.session ? current : null
}

// Every file under the guest's folder: the report's PDF, or its pictures.
async function guestFiles(current: SupabaseClient, folder: string) {
  const files = current.storage.from(REPORTS_BUCKET)
  const found: string[] = []
  async function walk(path: string) {
    const { data, error } = await files.list(path, { limit: 1000 })
    if (error) throw error
    for (const entry of data ?? []) {
      const child = `${path}/${entry.name}`
      if (entry.id) found.push(child)
      else await walk(child)
    }
  }
  await walk(folder)
  return found
}

/**
 * Deletes the guest now: their files, then their sign-in, which takes their
 * report and findings with it. If any step fails, the scheduled clean-up still
 * deletes all of it within 24 hours of the report being added (S11.1).
 */
export async function endDemoSession() {
  // The guest may be from an earlier visit, kept in this browser.
  const ending = theClient()
  if (!ending) return
  try {
    const { data } = await ending.auth.getSession()
    const guestId = data.session?.user?.id
    if (!guestId) return
    const files = await guestFiles(ending, guestId)
    if (files.length > 0) {
      // Never remove the guest while files remain: the clean-up finds files only
      // through the guest who owns them.
      const { error } = await ending.storage.from(REPORTS_BUCKET).remove(files)
      if (error) throw error
    }
    const { error } = await ending.rpc('end_guest_session')
    if (error) throw error
  } catch {
    // See above: the clean-up finishes the job.
  } finally {
    await ending.auth.signOut({ scope: 'local' }).catch(() => {})
  }
}
