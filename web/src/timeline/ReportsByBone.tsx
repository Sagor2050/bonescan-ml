import { useEffect, useState } from 'react'
import Link from '../routing/Link.tsx'
import { reportPath } from '../routing/paths.ts'
import { boneLabel, useBones, type Bone } from '../viewer/bones.ts'
import { formatExamDate } from '../workspace/examDate.ts'
import { findingSummary } from '../workspace/findingSummary.ts'
import { loadAllScanImages, type ScanImage } from '../workspace/scanImages.ts'
import { bonesInReports, reportsForBone } from './reportsByBone.ts'
import type { SavedReport } from '../workspace/reportStore.ts'
import styles from './TimelineScreen.module.css'

type ScansState =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; images: ScanImage[] }

function useAllScanImages(): ScansState {
  const [state, setState] = useState<ScansState>({ status: 'loading' })
  useEffect(() => {
    let current = true
    loadAllScanImages().then(
      (images) => current && setState({ status: 'ready', images }),
      () => current && setState({ status: 'failed' }),
    )
    return () => {
      current = false
    }
  }, [])
  return state
}

const yourBone = (bone: Bone) => `Your ${bone.side} ${boneLabel(bone)}`

function ScanImageNames({
  reportId,
  scans,
}: {
  reportId: string
  scans: ScansState
}) {
  if (scans.status === 'loading') return <p>Loading scan images…</p>
  if (scans.status === 'failed') {
    return <p>We couldn't load the scan images. Please try again.</p>
  }
  const names = scans.images
    .filter((image) => image.report_id === reportId)
    .map((image) => image.file_name || 'Scan image')
  return names.length === 0 ? (
    <p>No scan images attached.</p>
  ) : (
    <p>
      Scan images: {names.join(', ')}. See them in the report's Scan images tab.
    </p>
  )
}

/**
 * Reports by bone (S7.3, #120): the reports and scan images about one bone, by
 * exam date, oldest first. The bone comes from clicking the model, or from the
 * menu here, which also works without a mouse.
 */
function ReportsByBone({
  reports,
  chosenBone,
  onChooseBone,
}: {
  reports: SavedReport[]
  chosenBone: Bone | null
  onChooseBone: (bone: Bone | null) => void
}) {
  const bones = useBones()
  const scans = useAllScanImages()
  const choices = bonesInReports(reports, bones)
  // A bone clicked on the model may have no reports, and is still shown chosen.
  const options =
    chosenBone && !choices.includes(chosenBone) ? [...choices, chosenBone] : choices
  const found = chosenBone ? reportsForBone(reports, chosenBone) : []

  return (
    <div className={styles.byBone}>
      <p>Click a bone or a marker on the model, or choose a bone here.</p>
      <label className={styles.picker}>
        Bone
        <select
          value={chosenBone?.id ?? ''}
          onChange={(event) =>
            onChooseBone(
              bones.find((bone) => bone.id === event.target.value) ?? null,
            )
          }
        >
          <option value="">Choose a bone</option>
          {options.map((bone) => (
            <option key={bone.id} value={bone.id}>
              {yourBone(bone)}
            </option>
          ))}
        </select>
      </label>

      {chosenBone && (
        <section
          className={styles.boneReports}
          aria-label={`Reports about ${yourBone(chosenBone)}`}
        >
          <h2>{yourBone(chosenBone)}</h2>
          {found.length === 0 ? (
            <p role="status">
              No reports found for your {chosenBone.side} {chosenBone.medical}.
            </p>
          ) : (
            <>
              <h3 className={styles.order}>Oldest exam first</h3>
              <ol className={styles.boneReportList}>
                {found.map(({ report, findings, sideNotStated }) => (
                  <li key={report.id}>
                    <strong>{formatExamDate(report.exam_date)}</strong>
                    <ul>
                      {findings.map((finding) => {
                        const summary = findingSummary(finding, bones)
                        return (
                          <li key={finding.id}>
                            {summary.title}
                            {summary.reportWords && `: ${summary.reportWords}`}
                            {summary.healing.map((line) => (
                              <span key={line} className={styles.healing}>
                                {line}
                              </span>
                            ))}
                          </li>
                        )
                      })}
                    </ul>
                    {sideNotStated && (
                      <p>
                        This report doesn't say which side, so it may be about
                        your other {chosenBone.medical}.
                      </p>
                    )}
                    <ScanImageNames reportId={report.id} scans={scans} />
                    <Link href={reportPath(report.id)}>Open this report</Link>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
      )}
    </div>
  )
}

export default ReportsByBone
