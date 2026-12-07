import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import Link from '../routing/Link.tsx'
import { paths } from '../routing/paths.ts'
import { navigate } from '../routing/router.ts'
import TopBar from '../ui/TopBar.tsx'
import styles from './Demo.module.css'
import { endDemo } from './endDemo.ts'

// The frame around the quick demo's screens (S11.1). No sign-in is needed, and
// the bar says on every screen that nothing is saved, before a report is added.
function DemoLayout({ children }: { children: ReactNode }) {
  const [ending, setEnding] = useState(false)
  const bar = useRef<HTMLElement>(null)

  // Screens that fill the window, like the report beside the skeleton, leave
  // room for this bar as well as the top bar.
  useLayoutEffect(() => {
    const element = bar.current
    if (!element) return
    const root = document.documentElement.style
    const measure = () =>
      root.setProperty('--banner-height', `${element.offsetHeight}px`)
    measure()
    // Every supported browser has ResizeObserver. The unit tests' stand-in
    // browser doesn't, and there the first measure is enough.
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(element)
    return () => {
      observer?.disconnect()
      root.removeProperty('--banner-height')
    }
  }, [])

  async function leaveTo(path: string) {
    setEnding(true)
    await endDemo()
    navigate(path)
  }

  return (
    <>
      <TopBar brandHref={paths.home}>
        <Link className="nav-button" href={paths.signIn}>
          Sign in
        </Link>
      </TopBar>
      <section ref={bar} className={styles.bar} aria-label="Quick demo">
        <p>
          <strong>Quick demo.</strong> Nothing is saved. Your report stays only
          in this browser tab. It's deleted when you close the tab, end the
          demo, or create an account.
        </p>
        <div className={styles.barActions}>
          <button
            type="button"
            className="btn btn-quiet"
            disabled={ending}
            onClick={() => leaveTo(paths.signIn)}
          >
            End the demo
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={ending}
            onClick={() => leaveTo(paths.createAccount)}
          >
            Create an account
          </button>
        </div>
      </section>
      {children}
    </>
  )
}

export default DemoLayout
