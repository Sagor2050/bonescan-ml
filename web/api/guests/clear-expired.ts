import { handleCleanupRequest } from '../../server/guestCleanup.js'
import { supabaseGuestStore } from '../../server/supabaseGuestStore.js'

// POST /api/guests/clear-expired: deletes the quick demo's expired guests
// (S11.1). Called every 5 minutes by the database's scheduled job, with the
// secret in supabase/README.md. Every other caller and method is refused.
const handle = (request: Request) =>
  handleCleanupRequest(request, supabaseGuestStore)

export {
  handle as GET,
  handle as POST,
  handle as PUT,
  handle as PATCH,
  handle as DELETE,
}
