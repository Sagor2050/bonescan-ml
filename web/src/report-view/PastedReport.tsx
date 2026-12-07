import { Fragment, Suspense, type KeyboardEvent } from 'react'
import { Term } from '../glossary/ExplainedText.tsx'
import { useGlossary, type Glossary } from '../glossary/glossary.ts'
import type { SavedReport } from '../workspace/reportStore.ts'
import { useWorkspace } from '../workspace/workspaceState.ts'
import { textSegments } from './highlights.ts'
import styles from './ReportPane.module.css'
import { markedSegments } from './termMarks.ts'

// Pasted text as written, with the wording that produced a finding marked, and
// every listed term marked too (S9.2). A button can't wrap across lines, so the
// marks are made to act like buttons.
function PastedText({
  report,
  glossary,
}: {
  report: SavedReport
  glossary: Glossary | null
}) {
  const { selectedFindingId, selectFinding } = useWorkspace()

  function handleKey(event: KeyboardEvent, findingId: string) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      selectFinding(findingId)
    }
  }

  const segments = markedSegments(
    textSegments(report.raw_text, report.findings),
    glossary,
  )

  return (
    <pre className={styles.pasted}>
      {segments.map(({ text, findingId, pieces, lead }, index) => {
        if (!findingId) {
          return (
            <Fragment key={index}>
              {pieces.map((piece, at) =>
                piece.explanation ? (
                  <Term
                    key={at}
                    word={piece.text}
                    explanation={piece.explanation}
                  />
                ) : (
                  piece.text
                ),
              )}
            </Fragment>
          )
        }

        const selected = findingId === selectedFindingId
        const choose = () => selectFinding(findingId)
        if (lead === -1) {
          return (
            <mark
              key={index}
              className={styles.wording}
              data-finding={findingId}
              role="button"
              tabIndex={0}
              aria-pressed={selected}
              onClick={choose}
              onKeyDown={(event) => handleKey(event, findingId)}
            >
              {text}
            </mark>
          )
        }

        // The wording cut around its terms. The lead stands for all of it, for
        // the keyboard and screen readers, so the other plain pieces are only
        // more of the same place to click.
        return (
          <span
            key={index}
            className={`${styles.wordingRun} ${selected ? styles.selected : ''}`}
          >
            {pieces.map((piece, at) =>
              piece.explanation ? (
                <mark
                  key={at}
                  className={styles.wording}
                  data-finding={findingId}
                >
                  <Term
                    word={piece.text}
                    explanation={piece.explanation}
                    onActivate={choose}
                  />
                </mark>
              ) : at === lead ? (
                <mark
                  key={at}
                  className={`${styles.wording} ${styles.lead}`}
                  data-finding={findingId}
                  role="button"
                  tabIndex={0}
                  aria-label={text}
                  aria-pressed={selected}
                  onClick={choose}
                  onKeyDown={(event) => handleKey(event, findingId)}
                >
                  {piece.text}
                </mark>
              ) : (
                <mark
                  key={at}
                  className={styles.wording}
                  data-finding={findingId}
                  aria-hidden="true"
                  onClick={choose}
                >
                  {piece.text}
                </mark>
              ),
            )}
          </span>
        )
      })}
    </pre>
  )
}

function MarkedPastedText({ report }: { report: SavedReport }) {
  return <PastedText report={report} glossary={useGlossary()} />
}

// The text shows at once, and its terms are marked when the lists have loaded.
function PastedReport({ report }: { report: SavedReport }) {
  return (
    <Suspense fallback={<PastedText report={report} glossary={null} />}>
      <MarkedPastedText report={report} />
    </Suspense>
  )
}

export default PastedReport
