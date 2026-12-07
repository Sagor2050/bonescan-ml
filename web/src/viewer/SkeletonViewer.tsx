import { CameraControls, Outlines, useGLTF } from '@react-three/drei'
import {
  Canvas,
  createPortal,
  useThree,
  type ThreeEvent,
} from '@react-three/fiber'
import {
  Fragment,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  AlwaysStencilFunc,
  CustomBlending,
  DoubleSide,
  LessEqualDepth,
  Mesh,
  MeshBasicMaterial,
  NotEqualStencilFunc,
  ReplaceStencilOp,
  ShaderMaterial,
  Sphere,
  Vector3,
  type Object3D,
} from 'three'
import {
  CrossIcon,
  InfoIcon,
  MinusIcon,
  PlusIcon,
  ResetViewIcon,
} from '../ui/icons.tsx'
import ModelCredit from '../ui/ModelCredit.tsx'
import { useWording, type Wording } from '../workspace/readOnly.ts'
import { useWorkspace } from '../workspace/workspaceState.ts'
import { boneLabel, useBones, type Bone } from './bones.ts'
import {
  FIELD_OF_VIEW,
  focusView,
  imageView,
  MAX_DISTANCE,
  MIN_DISTANCE,
  nearestAzimuth,
  START_POSITION,
  START_TARGET,
  viewLabel,
  VIEWS,
  ZOOM_STEP,
  type ImageTurn,
} from './cameraViews.ts'
import FractureMarker from './FractureMarker.tsx'
import {
  openCardLimit,
  openCards,
  withChoice,
  type CardChoice,
} from './fractureCards.ts'
import LabelLayout from './LabelLayout.tsx'
import type { PlacedLabel } from './labelSpacing.ts'
import type { MarkerSpec } from './markers.ts'
import SceneLights from './SceneLights.tsx'
import {
  boneBox,
  boneIdOf,
  boneMeshes,
  highlightBone,
  markerPosition,
  MODEL_URL,
  prepareSkeleton,
  showOnlyBone,
} from './skeletonObjects.ts'
import styles from './SkeletonViewer.module.css'
import ViewerErrorBoundary from './ViewerErrorBoundary.tsx'

useGLTF.preload(MODEL_URL)

function moveCameraTo(
  controls: CameraControls,
  bone: Object3D,
  point: Vector3,
) {
  const { radius } = boneBox(bone).getBoundingSphere(new Sphere())
  const { position, target } = focusView([point.x, point.y, point.z], radius)
  void controls.setLookAt(...position, ...target, true)
}

// The clicked bone's outline (#114): a ring around the bone, so it is seen where
// the patient is looking, with the name below to say which bone it is. It
// surrounds the bone rather than recoloring it, so it can't be confused with a
// highlighted whole-bone fracture (S3.1), and the label names the bone in words
// (NFR12).
//
// It is drawn in two steps after the bones and before the markers. First the
// bone's shape is marked in the stencil buffer, then the outline is drawn
// everywhere outside that shape. So the ring is whole even where the bone
// touches its neighbors, as a small finger bone does, and never covers the bone.
// Bones in front of the selected bone still hide the outline, so it doesn't seem
// to circle them instead.
const OUTLINE_COLOR = '#0f5e66'
const OUTLINE_PIXELS = 4
const STENCIL_MARK = 1
// After the bones (0) and before the markers (10 and 11), so neither covers a
// marker.
const TINT_RENDER_ORDER = 4
const MASK_RENDER_ORDER = 5
const OUTLINE_RENDER_ORDER = 6
const TINT_OPACITY = 0.3

// A see-through teal layer over the parts of the bone in view. The small hand
// and foot bones have too few corners for an even outline, so this is what
// makes them stand out. It is a layer of its own, so the bone's own colors are
// untouched. A bone highlighted for a whole-bone fracture already stands out and
// gets no tint, which would muddy its highlight (S3.1).
const outlineTint = new MeshBasicMaterial({
  name: 'selected-bone-tint',
  color: OUTLINE_COLOR,
  opacity: TINT_OPACITY,
  // Blends without joining the see-through objects drawn last, so it stays
  // before the markers.
  transparent: false,
  blending: CustomBlending,
  depthWrite: false,
  depthFunc: LessEqualDepth,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
})

// Marks the bone's whole shape on screen, even the parts behind other bones.
// It draws no color.
const outlineMask = new MeshBasicMaterial({
  colorWrite: false,
  depthTest: false,
  depthWrite: false,
  side: DoubleSide,
  stencilWrite: true,
  stencilRef: STENCIL_MARK,
  stencilFunc: AlwaysStencilFunc,
  stencilZPass: ReplaceStencilOp,
})

const noRaycast = () => {}

function BoneOutline({ bone, tint }: { bone: Object3D; tint: boolean }) {
  const meshes = useMemo(() => boneMeshes(bone), [bone])
  const invalidate = useThree((state) => state.invalidate)
  // drei doesn't take these as props. Its outline meshes exist by now, since
  // they are made in layout effects.
  useEffect(() => {
    for (const mesh of meshes) {
      for (const child of mesh.children) {
        child.traverse((object) => {
          if (object instanceof Mesh && object.material instanceof ShaderMaterial) {
            object.material.depthWrite = false
            object.material.stencilWrite = true
            object.material.stencilRef = STENCIL_MARK
            object.material.stencilFunc = NotEqualStencilFunc
            object.raycast = noRaycast
          }
        })
      }
    }
    invalidate()
  }, [meshes, invalidate])
  return meshes.map((mesh) => (
    <Fragment key={mesh.uuid}>
      {createPortal(
        <>
          {tint && (
            <mesh
              geometry={mesh.geometry}
              material={outlineTint}
              renderOrder={TINT_RENDER_ORDER}
              raycast={noRaycast}
            />
          )}
          <mesh
            geometry={mesh.geometry}
            material={outlineMask}
            renderOrder={MASK_RENDER_ORDER}
            raycast={noRaycast}
          />
          {/* Without drei's `screenspace`, thickness is in pixels, so the
              outline stays the same width at any zoom. */}
          <Outlines
            color={OUTLINE_COLOR}
            thickness={OUTLINE_PIXELS}
            renderOrder={OUTLINE_RENDER_ORDER}
          />
        </>,
        mesh,
      )}
    </Fragment>
  ))
}

// Movement of more pixels than this between press and release is a drag.
const CLICK_DRAG_LIMIT = 4

function Skeleton({
  bones,
  markers,
  controls,
  selectedFindingId,
  selectionCount,
  shownAloneId,
  wording,
  imageTurn,
  selectedBoneId,
  onSelectBone,
  onSelectFinding,
}: {
  bones: Bone[]
  markers: MarkerSpec[]
  controls: CameraControls | null
  selectedFindingId: string | null
  selectionCount: number
  shownAloneId: string | null
  wording: Wording
  imageTurn: ImageTurn | null
  selectedBoneId: string | null
  onSelectBone: (bone: Bone | null) => void
  onSelectFinding: (findingId: string) => void
}) {
  const { scene } = useGLTF(MODEL_URL)
  const invalidate = useThree((state) => state.invalidate)
  const skeleton = useMemo(() => prepareSkeleton(scene), [scene])
  const byId = useMemo(
    () => new Map(bones.map((bone) => [bone.id, bone])),
    [bones],
  )
  const ids = useMemo(() => new Set(byId.keys()), [byId])
  const labels = useMemo(() => new Map<string, PlacedLabel>(), [])

  // Only a few cards are open at once, fewer in a smaller view, so the model
  // stays in sight (#113). Choosing a finding opens its card.
  const size = useThree((state) => state.size)
  const [cardChoices, setCardChoices] = useState<CardChoice[]>([])
  const [openedFor, setOpenedFor] = useState<[string | null, number] | null>(
    null,
  )
  if (openedFor?.[0] !== selectedFindingId || openedFor[1] !== selectionCount) {
    setOpenedFor([selectedFindingId, selectionCount])
    if (selectedFindingId) {
      setCardChoices((choices) => withChoice(choices, selectedFindingId, true))
    }
  }
  const shownMarkers = markers.filter(
    (marker) => !shownAloneId || marker.boneId === shownAloneId,
  )
  const open = openCards(
    shownMarkers.map((marker) => marker.findingId),
    cardChoices,
    openCardLimit(size.width, size.height),
  )

  // A finding with no named part marks the whole bone (S3.1).
  const wholeBoneIds = useMemo(
    () =>
      [
        ...new Set(
          markers
            .filter((marker) => marker.point === null)
            .map((marker) => marker.boneId),
        ),
      ].join(' '),
    [markers],
  )
  useEffect(() => {
    if (!wholeBoneIds) return
    const undo = wholeBoneIds.split(' ').flatMap((id) => {
      const bone = skeleton.getObjectByName(id)
      return bone ? [highlightBone(bone)] : []
    })
    invalidate()
    return () => {
      undo.forEach((restore) => restore())
      invalidate()
    }
  }, [skeleton, wholeBoneIds, invalidate])

  // Choosing a finding centers its fracture in the view (S3.3).
  useEffect(() => {
    if (!controls || !selectedFindingId) return
    const marker = markers.find(
      (candidate) => candidate.findingId === selectedFindingId,
    )
    const bone = marker && skeleton.getObjectByName(marker.boneId)
    if (!marker || !bone) return
    const point = bone.localToWorld(markerPosition(bone, marker.point))
    moveCameraTo(controls, bone, point)
  }, [controls, markers, selectedFindingId, selectionCount, skeleton])

  // Looking at a labeled scan image turns the model to show the fractured bone
  // from that image's view (S7.2). Only a request does this, so an unlabeled
  // image leaves the model where it is.
  useEffect(() => {
    if (!controls || !imageTurn) return
    const marker = markers.find(
      (candidate) => candidate.findingId === imageTurn.findingId,
    )
    const bone = marker && skeleton.getObjectByName(marker.boneId)
    const side = marker && byId.get(marker.boneId)?.side
    if (!marker || !bone || !side) return
    const point = bone.localToWorld(markerPosition(bone, marker.point))
    const { radius } = boneBox(bone).getBoundingSphere(new Sphere())
    const { position, target } = imageView(
      [point.x, point.y, point.z],
      radius,
      imageTurn.view,
      side,
    )
    void controls.setLookAt(...position, ...target, true)
  }, [byId, controls, imageTurn, markers, skeleton])

  // A clicked bone becomes the point the camera turns and zooms around (#114).
  // The view slides over to center it, keeping the angle and the distance, so
  // the patient still sees the bone from where they were looking.
  const selectedBone = selectedBoneId
    ? skeleton.getObjectByName(selectedBoneId)
    : undefined
  useEffect(() => {
    if (!controls || !selectedBone) return
    const center = boneBox(selectedBone).getCenter(new Vector3())
    void controls.moveTo(center.x, center.y, center.z, true)
  }, [controls, selectedBone])

  // Showing a bone on its own also brings it into the view.
  useEffect(() => {
    showOnlyBone(skeleton, shownAloneId)
    const bone = shownAloneId && skeleton.getObjectByName(shownAloneId)
    if (controls && bone) {
      moveCameraTo(controls, bone, boneBox(bone).getCenter(new Vector3()))
    }
    invalidate()
  }, [controls, invalidate, shownAloneId, skeleton])

  function handleClick(event: ThreeEvent<MouseEvent>) {
    if (event.delta > CLICK_DRAG_LIMIT) return
    // Hidden bones still catch the ray, so a click passes through them.
    const clickedId = boneIdOf(event.object, ids)
    if (shownAloneId && clickedId !== shownAloneId) return
    // Markers draw on top of the bones, so one wins even if a bone is nearer.
    const hitMarker = event.intersections.some(
      (hit) => hit.object.userData.findingId,
    )
    if (hitMarker) return
    event.stopPropagation()
    onSelectBone(clickedId ? (byId.get(clickedId) ?? null) : null)
  }

  return (
    <>
      <primitive object={skeleton} onClick={handleClick} />
      {selectedBone && (
        <BoneOutline
          bone={selectedBone}
          tint={!wholeBoneIds.split(' ').includes(selectedBone.name)}
        />
      )}
      {shownMarkers.map((marker) => {
        const bone = skeleton.getObjectByName(marker.boneId)
        return bone ? (
          <FractureMarker
            key={marker.findingId}
            marker={marker}
            bone={bone}
            selected={marker.findingId === selectedFindingId}
            onSelect={onSelectFinding}
            enteredByLabel={wording.enteredByPatient}
            open={open.has(marker.findingId)}
            onToggle={(findingId, opening) =>
              setCardChoices((choices) =>
                withChoice(choices, findingId, opening),
              )
            }
            labels={labels}
          />
        ) : null
      })}
      <LabelLayout labels={labels} />
    </>
  )
}

// Lets the end-to-end tests read the camera and the scene. It is left out of
// production builds.
function ExposeForTests({ controls }: { controls: CameraControls | null }) {
  const camera = useThree((state) => state.camera)
  const scene = useThree((state) => state.scene)
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const target = window as unknown as Record<string, unknown>
    target.__bonescanViewer = { camera, scene, controls }
    return () => {
      delete target.__bonescanViewer
    }
  }, [camera, scene, controls])
  return null
}

function SkeletonViewer({
  markers,
  imageTurn = null,
  onBoneClick,
  onMarkerClick,
}: {
  markers: MarkerSpec[]
  imageTurn?: ImageTurn | null
  // Called when the patient clicks a bone, as reports by bone do (S7.3).
  onBoneClick?: (bone: Bone) => void
  // Called with the finding when the patient clicks its marker.
  onMarkerClick?: (findingId: string) => void
}) {
  const bones = useBones()
  const wording = useWording()
  const { selectedFindingId, selectionCount, selectFinding, clearSelection } =
    useWorkspace()
  const controlsRef = useRef<CameraControls | null>(null)
  const [controls, setControls] = useState<CameraControls | null>(null)
  const [selectedBone, setSelectedBone] = useState<Bone | null>(null)
  const [aloneId, setAloneId] = useState<string | null>(null)

  const selectedMarker = markers.find(
    (marker) => marker.findingId === selectedFindingId,
  )
  // Choosing a finding on another bone brings that bone back into view.
  const shownAloneId =
    aloneId && (!selectedMarker || selectedMarker.boneId === aloneId)
      ? aloneId
      : null
  const boneToShowAlone = selectedMarker?.boneId ?? selectedBone?.id ?? null

  // Has to stay the same function. React reconnects a ref that changes, and that
  // would put the camera back at the start on every render.
  const connectControls = useCallback((instance: CameraControls | null) => {
    controlsRef.current = instance
    if (!instance) return
    instance.setLookAt(...START_POSITION, ...START_TARGET, false)
    setControls(instance)
  }, [])

  function selectBone(bone: Bone | null) {
    setSelectedBone(bone)
    clearSelection()
  }

  function goToView(azimuth: number) {
    const current = controlsRef.current
    if (!current) return
    void current.rotateTo(
      nearestAzimuth(current.azimuthAngle, azimuth),
      Math.PI / 2,
      true,
    )
  }

  function zoom(direction: 1 | -1) {
    const current = controlsRef.current
    if (!current) return
    void current.dolly(direction * current.distance * ZOOM_STEP, true)
  }

  function resetView() {
    void controlsRef.current?.setLookAt(
      ...START_POSITION,
      ...START_TARGET,
      true,
    )
  }

  return (
    <section className={styles.viewer} aria-label="3D skeleton">
      <div className={styles.stage}>
        <p className={styles.notice}>
          <InfoIcon />
          <span>
            This is a standard adult skeleton, not a model of {wording.ownBones}.
          </span>
        </p>
        <ViewerErrorBoundary
          fallback={
            <p className={styles.message}>
              We can't show the 3D skeleton in this browser. Try the latest
              version of Chrome, Safari, Firefox, or Edge.
            </p>
          }
        >
          <Suspense
            fallback={<p className={styles.message}>Loading the skeleton…</p>}
          >
            <Canvas
              frameloop="demand"
              // The selected bone's outline needs a stencil buffer (#114).
              gl={{ stencil: true }}
              dpr={[1, 2]}
              camera={{
                fov: FIELD_OF_VIEW,
                near: 0.01,
                far: 20,
                position: START_POSITION,
              }}
              onPointerMissed={() => setSelectedBone(null)}
            >
              <SceneLights />
              <Skeleton
                bones={bones}
                markers={markers}
                controls={controls}
                selectedFindingId={selectedFindingId}
                selectionCount={selectionCount}
                shownAloneId={shownAloneId}
                wording={wording}
                imageTurn={imageTurn}
                selectedBoneId={selectedBone?.id ?? null}
                onSelectBone={(bone) => {
                  selectBone(bone)
                  if (bone) onBoneClick?.(bone)
                }}
                onSelectFinding={(findingId) => {
                  selectFinding(findingId)
                  onMarkerClick?.(findingId)
                }}
              />
              <CameraControls
                ref={connectControls}
                makeDefault
                minDistance={MIN_DISTANCE}
                maxDistance={MAX_DISTANCE}
                // With a bone or a fracture chosen, zooming goes toward it
                // rather than the pointer (#114).
                dollyToCursor={!selectedBone && !selectedFindingId}
                smoothTime={0.2}
              />
              <ExposeForTests controls={controls} />
            </Canvas>
          </Suspense>
        </ViewerErrorBoundary>

        {/* On the model, like a map's controls, so the model keeps the room. */}
        <div className={styles.views} role="group" aria-label="Views">
          {VIEWS.map((view) => (
            <button key={view.name} onClick={() => goToView(view.azimuth)}>
              {viewLabel(view.name, wording.owner)}
            </button>
          ))}
        </div>
        <div className={styles.zoom} role="group" aria-label="Zoom">
          <button aria-label="Zoom in" title="Zoom in" onClick={() => zoom(1)}>
            <PlusIcon />
          </button>
          <button aria-label="Zoom out" title="Zoom out" onClick={() => zoom(-1)}>
            <MinusIcon />
          </button>
          <button
            aria-label="Starting view"
            title="Starting view"
            onClick={resetView}
          >
            <ResetViewIcon />
          </button>
        </div>

        {/* The clicked bone's name, on the model beside its outline and in the
            same teal, apart from the help below (#114). */}
        <div className={styles.selection} aria-live="polite">
          {selectedBone && (
            <p className={styles.selected}>
              <span className={styles.selectedTag}>Selected</span>
              <button
                className={styles.clear}
                aria-label="Clear the selected bone"
                title="Clear the selected bone"
                onClick={() => setSelectedBone(null)}
              >
                <CrossIcon />
              </button>
              <strong>
                {wording.owner} {selectedBone.side} {boneLabel(selectedBone)}
              </strong>
            </p>
          )}
        </div>
      </div>

      <div className={styles.below}>
        <div className={styles.captions}>
          <p className={styles.help}>
            {!selectedBone && <strong>Click a bone to see its name.</strong>}{' '}
            Drag to turn. Scroll to zoom. Right-drag to move sideways.
          </p>
          <ModelCredit className={styles.credit} />
        </div>
        {/* Only offered once there's a bone to show. */}
        {(shownAloneId || boneToShowAlone) && (
          <div role="group" aria-label="Bones shown">
            {shownAloneId ? (
              <button onClick={() => setAloneId(null)}>
                Show the full skeleton
              </button>
            ) : (
              <button onClick={() => setAloneId(boneToShowAlone)}>
                Show this bone on its own
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

export default SkeletonViewer
