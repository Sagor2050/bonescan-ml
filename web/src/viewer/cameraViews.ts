// Where the camera can go. The model stands facing +Z with the patient's left on
// +X (Requirements A.4), so a camera at +Z sees the patient's left on the
// viewer's right.

export const FIELD_OF_VIEW = 30

// A little below the middle of the skeleton, which lifts it in the view, and far
// enough back to see all of it, clear of the notice at the top of the view and the
// controls at the bottom.
export const START_TARGET: [number, number, number] = [0, 0.66, 0]
export const START_POSITION: [number, number, number] = [0, 0.66, 3.6]

// Close enough for one finger to fill the view (S3.2).
export const MIN_DISTANCE = 0.1
export const MAX_DISTANCE = 6

export const ZOOM_STEP = 0.35

export type ViewName = 'front' | 'back' | 'left' | 'right'

// Each view's camera direction, as an angle around the vertical axis from +Z
// toward +X. The left and right views look at the patient's own left and right.
export const VIEWS: { name: ViewName; azimuth: number }[] = [
  { name: 'front', azimuth: 0 },
  { name: 'back', azimuth: Math.PI },
  { name: 'left', azimuth: Math.PI / 2 },
  { name: 'right', azimuth: -Math.PI / 2 },
]

// owner says whose sides they are, as in "Your left side".
export function viewLabel(name: ViewName, owner: string) {
  if (name === 'front') return 'Front'
  if (name === 'back') return 'Back'
  return `${owner} ${name} side`
}

// How the camera looks at one fracture (S3.3): from the front and outer side,
// where other bones are least likely to be in the way, and slightly from above.
// The bone's size sets how close, with a limit for the smallest bones.
const FRONT_BIAS = 0.15
const FOCUS_ELEVATION = 0.15
const BONE_FILLS_VIEW = 0.6

function boneDistance(boneRadius: number) {
  const halfHeightPerDistance = Math.tan(((FIELD_OF_VIEW / 2) * Math.PI) / 180)
  return Math.min(
    MAX_DISTANCE,
    Math.max(
      MIN_DISTANCE,
      boneRadius / (halfHeightPerDistance * BONE_FILLS_VIEW),
    ),
  )
}

function lookFrom(
  target: [number, number, number],
  distance: number,
  azimuth: number,
  elevation: number,
) {
  const [x, y, z] = target
  const polar = Math.PI / 2 - elevation
  const position: [number, number, number] = [
    x + distance * Math.sin(polar) * Math.sin(azimuth),
    y + distance * Math.cos(polar),
    z + distance * Math.sin(polar) * Math.cos(azimuth),
  ]
  return { position, target, distance }
}

export function focusView(
  target: [number, number, number],
  boneRadius: number,
) {
  const [x, , z] = target
  const azimuth = Math.atan2(x, z + FRONT_BIAS)
  return lookFrom(target, boneDistance(boneRadius), azimuth, FOCUS_ELEVATION)
}

// The views an X-ray can be taken from, as the model shows them (Requirements
// A.7): front for AP or PA, the side for lateral, and the front turned about 45
// degrees for oblique.
export type ModelView = 'front' | 'side' | 'angled'

/**
 * A request to turn the model to a scan image's view (S7.2), looking at one
 * finding's bone. `count` goes up with every request, even the same one, so
 * looking at an image again turns the model back to it.
 */
export type ImageTurn = { findingId: string; view: ModelView; count: number }

// The side and angled views look from the bone's outer side: the patient's left
// for a bone on the left, where no other bone is in the way.
export function imageViewAzimuth(view: ModelView, side: 'left' | 'right') {
  const outward = side === 'left' ? 1 : -1
  if (view === 'side') return (outward * Math.PI) / 2
  if (view === 'angled') return (outward * Math.PI) / 4
  return 0
}

// How the camera looks at a fractured bone to match a scan image's view (S7.2):
// level, like an X-ray, and as close as when going to the fracture (S3.3).
export function imageView(
  target: [number, number, number],
  boneRadius: number,
  view: ModelView,
  side: 'left' | 'right',
) {
  return lookFrom(
    target,
    boneDistance(boneRadius),
    imageViewAzimuth(view, side),
    0,
  )
}

// The camera's angle keeps growing as it circles, so turning straight to an
// angle could spin the long way round. This gives the nearest equal angle.
export function nearestAzimuth(current: number, wanted: number) {
  const fullTurn = 2 * Math.PI
  const difference = (wanted - current) % fullTurn
  const shortest =
    difference > Math.PI
      ? difference - fullTurn
      : difference < -Math.PI
        ? difference + fullTurn
        : difference
  return current + shortest
}
