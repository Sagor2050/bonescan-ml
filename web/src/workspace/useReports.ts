import { useEffect, useState, useSyncExternalStore } from 'react'
import { loadReports, type SavedReport } from './reportStore.ts'

export type ReportsState =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; reports: SavedReport[] }

// Goes up whenever reports change from outside the screen showing them, as when
// a demo report moves into the account (S11.2), so the list loads again.
let version = 0
const listeners = new Set<() => void>()

export function reloadReports() {
  version++
  listeners.forEach((listener) => listener())
}

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  return () => listeners.delete(onChange)
}

export function useReports() {
  const [state, setState] = useState<ReportsState>({ status: 'loading' })
  const loadCount = useSyncExternalStore(subscribe, () => version)

  useEffect(() => {
    const load = { current: true }
    loadReports().then(
      (reports) => {
        if (load.current) setState({ status: 'ready', reports })
      },
      () => {
        if (load.current) setState({ status: 'failed' })
      },
    )
    return () => {
      load.current = false
    }
  }, [loadCount])

  return state
}
