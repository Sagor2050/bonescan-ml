import { createClient } from '@supabase/supabase-js'
import type { GuestStore } from './guestCleanup.js'

const REPORTS_BUCKET = 'reports'

// Uses the service-role key, which row-level security doesn't limit, so it only
// ever touches the guests the database lists as expired. The key lives in the
// Vercel project's settings and never reaches a browser.
export function supabaseGuestStore(): GuestStore {
  const url = process.env.SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set.')
  }
  const db = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const files = db.storage.from(REPORTS_BUCKET)

  async function listAll(folder: string): Promise<string[]> {
    const { data, error } = await files.list(folder, { limit: 1000 })
    if (error) throw error
    const found: string[] = []
    for (const entry of data ?? []) {
      const path = `${folder}/${entry.name}`
      // Folders have no id. A guest's pictures are kept in one.
      found.push(...(entry.id ? [path] : await listAll(path)))
    }
    return found
  }

  return {
    async expiredGuests() {
      const { data, error } = await db.rpc('expired_guests')
      if (error) throw error
      return ((data ?? []) as { id: string }[]).map((row) => row.id)
    },
    guestFiles: (guestId) => listAll(guestId),
    async removeFiles(paths) {
      const { error } = await files.remove(paths)
      if (error) throw error
    },
    async deleteGuest(guestId) {
      const { error } = await db.auth.admin.deleteUser(guestId)
      if (error) throw error
    },
  }
}
