import { useEffect, useState } from 'react'
import { isSample, type SavedReport } from './reportStore.ts'
import styles from './ScanImages.module.css'
import {
  attachProblem,
  attachScanImages,
  downloadScanImage,
  MAX_SCAN_IMAGES,
  removeScanImage,
  type ScanImage,
} from './scanImages.ts'
import type { ScanImagesState } from './useScanImages.ts'

// One scan image, exactly as added (NFR4). Nothing is drawn on it.
function ScanImageView({ image }: { image: ScanImage }) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let made: string | null = null
    let cancelled = false
    downloadScanImage(image).then(
      (blob) => {
        if (cancelled) return
        made = URL.createObjectURL(blob)
        setUrl(made)
      },
      () => {
        if (!cancelled) setFailed(true)
      },
    )
    return () => {
      cancelled = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [image])

  if (failed) return <p>This scan image could not be loaded.</p>
  if (!url) return <p>Loading…</p>
  if (image.content_type === 'application/pdf') {
    return (
      <a href={url} target="_blank" rel="noreferrer">
        Open {image.file_name || 'this PDF'}
      </a>
    )
  }
  return (
    <>
      <img
        className={styles.image}
        src={url}
        alt={`Your scan image ${image.file_name}`.trim()}
      />
      <a href={url} target="_blank" rel="noreferrer">
        Open full size
      </a>
    </>
  )
}

// Asks first, because a removed image can't be recovered.
function RemoveScanImage({
  image,
  onRemoved,
}: {
  image: ScanImage
  onRemoved: () => void
}) {
  const [step, setStep] = useState<'closed' | 'asking' | 'removing' | 'failed'>(
    'closed',
  )
  const name = image.file_name || 'this scan image'

  if (step === 'closed') {
    return (
      <button
        type="button"
        className="btn-danger-quiet"
        aria-label={`Remove ${name}`}
        onClick={() => setStep('asking')}
      >
        Remove
      </button>
    )
  }

  async function remove() {
    setStep('removing')
    try {
      await removeScanImage(image)
    } catch {
      setStep('failed')
      return
    }
    onRemoved()
  }

  return (
    <div className={styles.confirm} role="group" aria-label={`Remove ${name}?`}>
      <p>Remove {name}? You can't get it back.</p>
      {step === 'failed' && (
        <p role="alert">We couldn't remove it. Please try again.</p>
      )}
      <div className={styles.confirmButtons}>
        <button
          type="button"
          autoFocus
          disabled={step === 'removing'}
          onClick={() => setStep('closed')}
        >
          Keep it
        </button>
        <button
          type="button"
          className="btn-danger"
          disabled={step === 'removing'}
          onClick={remove}
        >
          Remove
        </button>
      </div>
    </div>
  )
}

// S7.1. The patient's own scan images, beside the model. They are for looking
// at, and never place, move, or remove a marker (Requirements 3.2).
function ScanImages({
  report,
  state,
  setImages,
}: {
  report: SavedReport
  state: ScanImagesState
  setImages: (change: (images: ScanImage[]) => ScanImage[]) => void
}) {
  const [attaching, setAttaching] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const sample = isSample(report.id)

  if (state.status === 'loading') {
    return <p className="page-message">Loading your scan images…</p>
  }
  if (state.status === 'failed') {
    return (
      <p className="page-message">
        We couldn't load your scan images. Please try again.
      </p>
    )
  }

  const images = state.images
  const full = images.length >= MAX_SCAN_IMAGES

  async function attach(files: File[]) {
    if (files.length === 0) return
    const tooMany = attachProblem(files, images.length)
    if (tooMany) {
      setProblem(tooMany)
      return
    }
    setAttaching(true)
    setProblem(null)
    try {
      const { attached, failed } = await attachScanImages(
        report.id,
        files,
        images.length,
      )
      setImages((before) => [...before, ...attached])
      if (failed > 0) {
        setProblem(
          `${failed} of your scan images could not be attached. Please try again.`,
        )
      }
    } catch (error) {
      setProblem((error as Error).message)
    }
    setAttaching(false)
  }

  return (
    <div className={styles.scans}>
      <p className={styles.note}>
        Scan images are for you to compare with the skeleton. They are shown
        just as you added them, and they never change the markers. Only your
        report's words place a marker.
      </p>

      {sample ? (
        <p>Scan images can't be attached to the sample reports.</p>
      ) : (
        <div className={styles.attach}>
          <label className={`btn ${full || attaching ? styles.disabled : ''}`}>
            {attaching ? 'Attaching…' : 'Attach scan images'}
            <input
              type="file"
              multiple
              className="visually-hidden"
              accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
              disabled={full || attaching}
              onChange={(event) => {
                const files = Array.from(event.target.files ?? [])
                event.target.value = ''
                void attach(files)
              }}
            />
          </label>
          <span>
            {full
              ? `This report has ${MAX_SCAN_IMAGES} scan images, the most it can have.`
              : `JPEG, PNG, or PDF, up to 20 MB each. Up to ${MAX_SCAN_IMAGES} per report.`}
          </span>
        </div>
      )}

      {problem && (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      )}

      {images.length === 0 && !sample ? (
        <p>
          No scan images yet. You can attach X-ray images you got from your
          patient portal or imaging center.
        </p>
      ) : (
        <ul className={styles.list} aria-label="Your scan images">
          {images.map((image) => (
            <li key={image.id} className={styles.item}>
              <div className={styles.itemHeading}>
                <span className={styles.name}>{image.file_name}</span>
                <RemoveScanImage
                  image={image}
                  onRemoved={() =>
                    setImages((before) =>
                      before.filter((other) => other.id !== image.id),
                    )
                  }
                />
              </div>
              <ScanImageView image={image} />
            </li>
          ))}
        </ul>
      )}

      <p className={styles.careTeam}>
        Questions about your scans? Ask your care team.
      </p>
    </div>
  )
}

export default ScanImages
