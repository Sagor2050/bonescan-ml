import { useEffect, useState } from 'react'
import type { ModelView } from '../viewer/cameraViews.ts'
import {
  IMAGE_VIEWS,
  viewChoices,
  type ImageView,
  type TurnedTo,
} from './imageViews.ts'
import { isSample, type SavedReport } from './reportStore.ts'
import styles from './ScanImages.module.css'
import {
  attachProblem,
  attachScanImages,
  downloadScanImage,
  labelScanImage,
  MAX_SCAN_IMAGES,
  removeScanImage,
  type ScanImage,
} from './scanImages.ts'
import type { ScanImagesState } from './useScanImages.ts'

// One scan image, exactly as added (NFR4). Nothing is drawn on it. Clicking it,
// or opening it, is looking at it (S7.2).
function ScanImageView({
  image,
  lookingAt,
  onLook,
}: {
  image: ScanImage
  lookingAt: boolean
  onLook: () => void
}) {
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
      <a href={url} target="_blank" rel="noreferrer" onClick={onLook}>
        Open {image.file_name || 'this PDF'}
      </a>
    )
  }
  return (
    <>
      <button
        type="button"
        className={styles.imageButton}
        aria-pressed={lookingAt}
        onClick={onLook}
      >
        <img
          className={styles.image}
          src={url}
          alt={`Your scan image ${image.file_name}`.trim()}
        />
      </button>
      <a href={url} target="_blank" rel="noreferrer" onClick={onLook}>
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

const SEEN_FROM: Record<ModelView, string> = {
  front: 'from the front',
  side: 'from the side',
  angled: 'from an angle',
}

// What happened to the model when the patient last looked at this image.
type Turn = { imageId: string; to: TurnedTo | null }

function turnMessage(image: ScanImage, turn: Turn | null) {
  if (!image.view) {
    return 'Choose the view this image shows, and the model turns to match it.'
  }
  if (turn?.imageId !== image.id) return null
  if (!turn.to) {
    return 'Your report has no fracture marked on the model, so the model stays where it is.'
  }
  return `The model is turned to show your ${turn.to.side} ${turn.to.boneName} ${SEEN_FROM[IMAGE_VIEWS[image.view].model]}, the view you chose for this image.`
}

// The view a scan image shows, as the patient labels it (S7.2): one of the views
// the report names, or front, side, or angled when it names none (Requirements
// A.7). The label is the patient's own, and the app never guesses it.
function ViewMenu({
  image,
  rawText,
  onLabeled,
}: {
  image: ScanImage
  rawText: string
  onLabeled: (image: ScanImage) => void
}) {
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const name = image.file_name || 'this scan image'

  async function label(value: string) {
    setSaving(true)
    setFailed(false)
    try {
      onLabeled(await labelScanImage(image, (value || null) as ImageView | null))
    } catch {
      setFailed(true)
    }
    setSaving(false)
  }

  return (
    <div className={styles.viewMenu}>
      <label>
        View this image shows{' '}
        <select
          aria-label={`View ${name} shows`}
          value={image.view ?? ''}
          disabled={saving}
          onChange={(event) => void label(event.target.value)}
        >
          <option value="">Not labeled</option>
          {viewChoices(rawText, image.view).map((view) => (
            <option key={view} value={view}>
              {IMAGE_VIEWS[view].label}
            </option>
          ))}
        </select>
      </label>
      {failed && (
        <p role="alert">We couldn't save the view. Please try again.</p>
      )}
    </div>
  )
}

// S7.1. The patient's own scan images, beside the model. They are for looking
// at, and never place, move, or remove a marker (Requirements 3.2).
function ScanImages({
  report,
  state,
  setImages,
  turnModel,
}: {
  report: SavedReport
  state: ScanImagesState
  setImages: (change: (images: ScanImage[]) => ScanImage[]) => void
  // Turns the model to a view and says to which bone, or returns null when no
  // fracture is marked (S7.2).
  turnModel: (view: ModelView) => TurnedTo | null
}) {
  const [attaching, setAttaching] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [lookingAtId, setLookingAtId] = useState<string | null>(null)
  const [turn, setTurn] = useState<Turn | null>(null)
  const sample = isSample(report.id)

  // Looking at a labeled image turns the model to its view. Looking at an
  // unlabeled one leaves the model where it is (S7.2).
  function lookAt(image: ScanImage) {
    setLookingAtId(image.id)
    setTurn(
      image.view
        ? { imageId: image.id, to: turnModel(IMAGE_VIEWS[image.view].model) }
        : null,
    )
  }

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
      {images.length > 0 && (
        <p className={styles.howTo}>
          Choose the view each image shows. Then click an image to look at it,
          and the model turns to show the marked bone from that view.
        </p>
      )}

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
          {images.map((image) => {
            const lookingAt = image.id === lookingAtId
            const message = lookingAt ? turnMessage(image, turn) : null
            return (
              <li
                key={image.id}
                className={`${styles.item} ${lookingAt ? styles.lookingAt : ''}`}
                aria-current={lookingAt ? 'true' : undefined}
              >
                <div className={styles.itemHeading}>
                  <span className={styles.name}>
                    {image.file_name}
                    {lookingAt && (
                      <span className={styles.lookingAtTag}>
                        Looking at this one
                      </span>
                    )}
                  </span>
                  <RemoveScanImage
                    image={image}
                    onRemoved={() => {
                      setImages((before) =>
                        before.filter((other) => other.id !== image.id),
                      )
                      if (lookingAt) setLookingAtId(null)
                    }}
                  />
                </div>
                {/* A third of the width, so the image doesn't push the rest
                    out of the pane. Open full size shows all of it. */}
                <div className={styles.itemBody}>
                  <div className={styles.thumbnail}>
                    <ScanImageView
                      image={image}
                      lookingAt={lookingAt}
                      onLook={() => lookAt(image)}
                    />
                  </div>
                  <div className={styles.itemDetails}>
                    <ViewMenu
                      image={image}
                      rawText={report.raw_text}
                      onLabeled={(labeled) => {
                        setImages((before) =>
                          before.map((other) =>
                            other.id === labeled.id ? labeled : other,
                          ),
                        )
                        lookAt(labeled)
                      }}
                    />
                    {message && (
                      <p className={styles.turned} role="status">
                        {message}
                      </p>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <p className={styles.careTeam}>
        Questions about your scans? Ask your care team.
      </p>
    </div>
  )
}

export default ScanImages
