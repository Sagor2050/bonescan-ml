import { useEffect, useSyncExternalStore } from 'react'
import { useSession } from '../account/session.ts'
import Link from '../routing/Link.tsx'
import { reportPath } from '../routing/paths.ts'
import { reloadReports } from '../workspace/useReports.ts'
import styles from './Demo.module.css'
import { moveGuestReport } from './moveGuestReport.ts'

// S11.2 on the account's side. Once an account is signed in, this browser's
// demo report, if any, moves into it, and the patient is told where it went.
// The moved report's id is kept here, so the message survives a change of
// screen while the report is moving.

let movedId: string | null = null
const listeners = new Set<() => void>()

function setMoved(next: string | null) {
  movedId = next
  listeners.forEach((listener) => listener())
}

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  return () => listeners.delete(onChange)
}

function MovedGuestReport() {
  const session = useSession()
  const signedIn = session.status === 'signed-in'
  const moved = useSyncExternalStore(subscribe, () => movedId)

  useEffect(() => {
    if (!signedIn) return
    moveGuestReport().then(
      (id) => {
        if (!id) return
        setMoved(id)
        reloadReports()
      },
      () => {
        // The demo report stays, and the next signed-in screen tries again.
      },
    )
  }, [signedIn])

  if (!moved) return null
  return (
    <div className={styles.moved} role="status">
      <p>Your demo report is now in your account.</p>
      <Link className="btn" href={reportPath(moved)} onClick={() => setMoved(null)}>
        See it
      </Link>
      <button
        type="button"
        className="btn-quiet"
        aria-label="Close this message"
        onClick={() => setMoved(null)}
      >
        ×
      </button>
    </div>
  )
}

export default MovedGuestReport
