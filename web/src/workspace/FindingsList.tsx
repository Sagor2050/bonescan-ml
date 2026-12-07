import ExplainedText from '../glossary/ExplainedText.tsx'
import { ChevronLeftIcon, ChevronRightIcon } from '../ui/icons.tsx'
import { useBones } from '../viewer/bones.ts'
import { findingSummary } from './findingSummary.ts'
import { useWording } from './readOnly.ts'
import styles from './FindingsList.module.css'
import { healingGroups } from './healingStatus.ts'
import type { SavedFinding } from './reportStore.ts'
import { steppedFinding, useWorkspace } from './workspaceState.ts'

// The report's findings, listed while the model is in view (S3.3). Choosing one
// selects it, and the skeleton follows the selection. Each row stays short until
// it's chosen, so a long report's list can still be taken in at a glance.
// The report's own words sit beside the row's button, not in it, so each listed
// word can open its explanation without leaving the model (S9.1).
function FindingsList({
  findings,
  showHeading = true,
}: {
  findings: SavedFinding[]
  showHeading?: boolean
}) {
  const bones = useBones()
  const wording = useWording()
  const { selectedFindingId, selectFinding } = useWorkspace()
  const ids = findings.map((finding) => finding.id)
  const previous = steppedFinding(ids, selectedFindingId, -1)
  const next = steppedFinding(ids, selectedFindingId, 1)
  const selectedIndex = selectedFindingId ? ids.indexOf(selectedFindingId) : -1
  const canStep = findings.length > 1

  return (
    <section className={styles.list} aria-label="Findings">
      {(showHeading || canStep) && (
        <div className={styles.header}>
          {showHeading && <h2>Findings</h2>}
          {canStep && (
            <div className={styles.stepper}>
              <span aria-live="polite">
                {selectedIndex === -1
                  ? `${findings.length} found`
                  : `${selectedIndex + 1} of ${findings.length}`}
              </span>
              <div className={styles.arrows}>
                <button
                  aria-label="Previous"
                  title="Previous"
                  disabled={!previous}
                  onClick={() => previous && selectFinding(previous)}
                >
                  <ChevronLeftIcon />
                </button>
                <button
                  aria-label="Next"
                  title="Next"
                  disabled={!next}
                  onClick={() => next && selectFinding(next)}
                >
                  <ChevronRightIcon />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {findings.length === 0 ? (
        <p className={styles.empty}>This report has no findings to show.</p>
      ) : (
        <ol>
          {findings.map((finding) => {
            const summary = findingSummary(finding, bones, wording)
            const selected = finding.id === selectedFindingId
            const showDetails = selected || findings.length === 1
            const healing = healingGroups(finding.healing_words)
            const detailsId = `finding-words-${finding.id}`
            const hasDetails =
              (showDetails && (summary.parts || summary.reportWords)) ||
              healing.length > 0 ||
              summary.reportSentence
            return (
              <li
                key={finding.id}
                className={selected ? styles.selected : undefined}
              >
                <button
                  className={styles.finding}
                  aria-pressed={selected}
                  aria-describedby={hasDetails ? detailsId : undefined}
                  onClick={() => selectFinding(finding.id)}
                >
                  {summary.boneName && <strong>{summary.boneName}</strong>}
                  <span className={styles.status}>
                    {summary.noMarkerReason ? (
                      <span className={styles.noMarker} aria-hidden="true">
                        ○
                      </span>
                    ) : (
                      <span
                        className={
                          finding.certainty === 'certain'
                            ? styles.certain
                            : styles.uncertain
                        }
                        aria-hidden="true"
                      >
                        {finding.certainty === 'certain' ? '●' : '◆'}
                      </span>
                    )}{' '}
                    {summary.title}
                    {summary.sideLabel && ` · ${summary.sideLabel}`}
                  </span>
                  {summary.noMarkerReason && (
                    <em>{summary.noMarkerReason}</em>
                  )}
                  {summary.enteredByPatient && <em>{wording.enteredByPatient}</em>}
                </button>
                {hasDetails && (
                  <div id={detailsId} className={styles.words}>
                    {showDetails && summary.parts && (
                      <span className={styles.detail}>
                        Part: <ExplainedText text={summary.parts} />
                      </span>
                    )}
                    {showDetails && summary.reportWords && (
                      <span className={styles.detail}>
                        Report says: <ExplainedText text={summary.reportWords} />
                      </span>
                    )}
                    {healing.map(({ label, words }) => (
                      <span key={label} className={styles.healing}>
                        {label}:{' '}
                        {words.map((word, index) => (
                          <span key={index}>
                            {index > 0 && ', '}“<ExplainedText text={word} />”
                          </span>
                        ))}
                      </span>
                    ))}
                    {summary.reportSentence && (
                      <span className={styles.detail}>
                        Report says: “
                        <ExplainedText text={summary.reportSentence} />”
                      </span>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}

      <p className={styles.careTeam}>{wording.careTeam}</p>
    </section>
  )
}

export default FindingsList
