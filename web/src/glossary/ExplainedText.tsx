import {
  Suspense,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { useWording } from '../workspace/readOnly.ts'
import styles from './Glossary.module.css'
import { termPieces, useGlossary, type Explanation } from './glossary.ts'

// Space between a term and its explanation, and between the explanation and the
// edges of the window.
const GAP = 6
const EDGE = 8

type Place = { top: number; left: number }

// Below the term if it fits, otherwise above, and always inside the window.
function placeNear(anchor: DOMRect, box: DOMRect): Place {
  const below = anchor.bottom + GAP
  const fitsBelow = below + box.height <= window.innerHeight - EDGE
  const top = fitsBelow ? below : Math.max(EDGE, anchor.top - GAP - box.height)
  const left = Math.min(
    Math.max(EDGE, anchor.left),
    Math.max(EDGE, window.innerWidth - box.width - EDGE),
  )
  return { top, left }
}

function TermPopover({
  id,
  word,
  explanation,
  anchor,
  onClose,
}: {
  id: string
  word: string
  explanation: Explanation
  anchor: RefObject<HTMLElement | null>
  onClose: (returnFocus: boolean) => void
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  // A shared page speaks about the patient, not to them (S10.3).
  const wording = useWording()

  // Placed before it's first drawn, and follows the term while the page or a
  // pane scrolls. It's never hidden while being measured, because a hidden box
  // can't take focus.
  useLayoutEffect(() => {
    function follow() {
      const term = anchor.current
      const box = boxRef.current
      if (!term || !box) return
      const { top, left } = placeNear(
        term.getBoundingClientRect(),
        box.getBoundingClientRect(),
      )
      box.style.top = `${top}px`
      box.style.left = `${left}px`
    }
    follow()
    window.addEventListener('scroll', follow, true)
    window.addEventListener('resize', follow)
    return () => {
      window.removeEventListener('scroll', follow, true)
      window.removeEventListener('resize', follow)
    }
  }, [anchor])

  // The latest close, so a parent's re-render doesn't reset the listeners.
  const closeRef = useRef(onClose)
  useLayoutEffect(() => {
    closeRef.current = onClose
  })

  useEffect(() => {
    boxRef.current?.focus()
    // A click anywhere else closes it, as does moving focus away from it.
    function closeIfOutside(event: Event) {
      const target = event.target as Node | null
      if (!target) return
      if (boxRef.current?.contains(target) || anchor.current?.contains(target)) {
        return
      }
      closeRef.current(false)
    }
    document.addEventListener('pointerdown', closeIfOutside)
    document.addEventListener('focusin', closeIfOutside)
    return () => {
      document.removeEventListener('pointerdown', closeIfOutside)
      document.removeEventListener('focusin', closeIfOutside)
    }
  }, [anchor])

  function handleKey(event: KeyboardEvent) {
    // It sits inside the term's parents in React, so its keys and clicks stay
    // here and never choose the finding the term belongs to.
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose(true)
    } else if (event.key === 'Tab') {
      // Back to the term, and the Tab carries on from there, so the place in
      // the page isn't lost.
      onClose(true)
    }
  }

  return (
    <div
      ref={boxRef}
      id={id}
      className={styles.popover}
      role="dialog"
      aria-labelledby={`${id}-word`}
      aria-describedby={`${id}-meaning`}
      tabIndex={-1}
      onKeyDown={handleKey}
      onClick={(event) => event.stopPropagation()}
    >
      <div className={styles.popoverTop}>
        <p id={`${id}-word`} className={styles.word}>
          {word}
        </p>
        <button
          type="button"
          className={styles.close}
          aria-label="Close"
          onClick={() => onClose(true)}
        >
          ×
        </button>
      </div>
      <p id={`${id}-meaning`} className={styles.meaning}>
        {explanation.explanation}
      </p>
      <p className={styles.careTeam}>{wording.careTeam}</p>
    </div>
  )
}

// A listed word, which opens its explanation by click, Enter, or Space (S9.1,
// S9.2). Inline, it acts as a button but stays text, so a long term can wrap.
// Given a box, it's drawn over the word instead, as on a PDF page. A word inside
// a finding's wording also chooses that finding (onActivate), as the rest of the
// wording does (S4.2).
export function Term({
  word,
  explanation,
  box,
  onActivate,
}: {
  word: string
  explanation: Explanation
  box?: CSSProperties
  onActivate?: () => void
}) {
  const [open, setOpen] = useState(false)
  const termRef = useRef<HTMLElement>(null)
  const id = useId()
  // A term can break across lines in a report. Its name reads as one line.
  const name = word.replace(/\s+/g, ' ')

  function toggle() {
    if (!open) onActivate?.()
    setOpen(!open)
  }

  function close(returnFocus: boolean) {
    setOpen(false)
    if (returnFocus) termRef.current?.focus()
  }

  const shared = {
    'aria-label': `${name}: what it means`,
    'aria-expanded': open,
    'aria-controls': open ? id : undefined,
    onClick: (event: MouseEvent) => {
      event.stopPropagation()
      toggle()
    },
  }

  return (
    <>
      {box ? (
        <button
          ref={(element) => {
            termRef.current = element
          }}
          type="button"
          className={styles.termBox}
          style={box}
          {...shared}
        />
      ) : (
        <span
          ref={(element) => {
            termRef.current = element
          }}
          className={styles.term}
          role="button"
          tabIndex={0}
          {...shared}
          onKeyDown={(event: KeyboardEvent) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              event.stopPropagation()
              toggle()
            }
          }}
        >
          {word}
        </span>
      )}
      {open &&
        createPortal(
          <TermPopover
            id={id}
            word={name}
            explanation={explanation}
            anchor={termRef}
            onClose={close}
          />,
          document.body,
        )}
    </>
  )
}

function MarkedText({ text }: { text: string }) {
  const glossary = useGlossary()
  return termPieces(text, glossary).map((piece, index) =>
    piece.explanation ? (
      <Term key={index} word={piece.text} explanation={piece.explanation} />
    ) : (
      piece.text
    ),
  )
}

// Text with every listed word explained. Words not on the list are shown as
// written (S9.1), and so is everything until the lists have loaded.
function ExplainedText({ text }: { text: string }) {
  return (
    <Suspense fallback={text}>
      <MarkedText text={text} />
    </Suspense>
  )
}

export default ExplainedText
