import type { SupabaseClient } from '@supabase/supabase-js'
import { createDemoClient } from '../account/supabase.ts'

// The reader only reads reports for a signed-in user. In the quick demo
// (S11.1) that's an anonymous sign-in, made the first time the reader is
// needed. It can't save anything (supabase/migrations/0007_guest_demo.sql), and
// it lives only in this tab's memory.

export const DEMO_UNAVAILABLE =
  "The quick demo isn't available right now. You can create an account to add your report."

let client: SupabaseClient | null | undefined

/** The demo's client, signed in as a guest. Null when accounts aren't set up. */
export async function demoClient(
  make: () => SupabaseClient | null = createDemoClient,
): Promise<SupabaseClient | null> {
  if (client === undefined) client = make()
  if (!client) return null
  const { data } = await client.auth.getSession()
  if (data.session) return client

  const { error } = await client.auth.signInAnonymously()
  if (error) throw new Error(DEMO_UNAVAILABLE)
  // Guests who closed their tab couldn't end their demo, so each new demo
  // removes those more than a day old. If this fails, the next one tries again.
  client.rpc('clear_old_guest_sessions').then(
    () => {},
    () => {},
  )
  return client
}

/**
 * Removes the guest's sign-in. It holds nothing of the report, so if this
 * fails, the next demo's clean-up removes it within a day.
 */
export async function endDemoSession() {
  const ending = client
  client = undefined
  if (!ending) return
  try {
    const { data } = await ending.auth.getSession()
    if (!data.session) return
    await ending.rpc('end_guest_session')
    await ending.auth.signOut({ scope: 'local' })
  } catch {
    // Nothing to do: see above.
  }
}
