// Deletes the quick demo's expired guests (S11.1): each guest's files, then the
// guest, whose report and findings the database removes with it. Files can only
// be deleted through Storage, so this runs here and not in the database.
// supabase/README.md schedules it every 5 minutes. The database decides who has
// expired (public.expired_guests), so each guest goes within 24 hours.

export type GuestStore = {
  expiredGuests(): Promise<string[]>
  /** Every file under the guest's folder, at any depth. */
  guestFiles(guestId: string): Promise<string[]>
  removeFiles(paths: string[]): Promise<void>
  deleteGuest(guestId: string): Promise<void>
}

export type CleanupResult = { deleted: number; failed: number }

export async function clearExpiredGuests(store: GuestStore): Promise<CleanupResult> {
  let deleted = 0
  let failed = 0
  for (const guestId of await store.expiredGuests()) {
    try {
      // Files first: once the guest is gone, nothing points at them.
      const files = await store.guestFiles(guestId)
      if (files.length > 0) await store.removeFiles(files)
      await store.deleteGuest(guestId)
      deleted++
    } catch {
      // The next run, 5 minutes later, tries this guest again.
      failed++
    }
  }
  return { deleted, failed }
}

// Only the scheduled job knows the secret, so no one else can start a run.
export async function handleCleanupRequest(
  request: Request,
  store: () => GuestStore,
  secret: string | undefined = process.env.GUEST_CLEANUP_SECRET,
): Promise<Response> {
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 })
  }
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'Not allowed' }, { status: 401 })
  }
  const result = await clearExpiredGuests(store())
  return Response.json(result, { status: result.failed > 0 ? 500 : 200 })
}
