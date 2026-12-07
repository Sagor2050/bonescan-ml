import { MODEL_SOURCES } from './modelSources.ts'

// Shown on the model, so the credit is there wherever the model is (#40). The
// links open in a new tab, so the patient doesn't lose their place.
function ModelCredit({ className }: { className?: string }) {
  return (
    <p className={className}>
      Skeleton model from{' '}
      <a href={MODEL_SOURCES.zAnatomy} target="_blank" rel="noreferrer">
        Z-Anatomy
      </a>{' '}
      and{' '}
      <a href={MODEL_SOURCES.bodyParts3d} target="_blank" rel="noreferrer">
        BodyParts3D
      </a>
      , changed for BoneScan3D. License:{' '}
      <a href={MODEL_SOURCES.ccBySa4} target="_blank" rel="noreferrer">
        CC BY-SA 4.0
      </a>
      .
    </p>
  )
}

export default ModelCredit
