import { expect, test, type Page } from '@playwright/test'
import {
  boneOnScreen,
  cameraState,
  openViewer,
  waitForCameraToStop,
} from './viewer.ts'

test('says it is a standard skeleton, not the patient’s own bones', async ({
  page,
}) => {
  await openViewer(page)
  await expect(
    page.getByText(
      'This is a standard adult skeleton, not a model of your own bones.',
    ),
  ).toBeVisible()
})

test('credits the skeleton model and its license on the model itself', async ({
  page,
}) => {
  await openViewer(page)
  const model = page.getByRole('region', { name: '3D skeleton' })
  await expect(model.getByText(/Skeleton model from/)).toBeVisible()
  await expect(model.getByRole('link', { name: 'Z-Anatomy' })).toBeVisible()
  await expect(model.getByRole('link', { name: 'BodyParts3D' })).toBeVisible()
  await expect(model.getByRole('link', { name: 'CC BY-SA 4.0' })).toBeVisible()
})

test('starts from the front, with the patient’s left on the viewer’s right', async ({
  page,
}) => {
  await openViewer(page)
  expect((await boneOnScreen(page, 'radius_left')).ndcX).toBeGreaterThan(0)
  expect((await boneOnScreen(page, 'radius_right')).ndcX).toBeLessThan(0)
})

test('goes straight to the back, left-side, and right-side views', async ({
  page,
}) => {
  await openViewer(page)

  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await waitForCameraToStop(page)
  expect((await cameraState(page)).z).toBeLessThan(-2)
  expect((await boneOnScreen(page, 'radius_left')).ndcX).toBeLessThan(0)

  await page.getByRole('button', { name: 'Your left side', exact: true }).click()
  await waitForCameraToStop(page)
  expect((await cameraState(page)).x).toBeGreaterThan(2)

  await page.getByRole('button', { name: 'Your right side', exact: true }).click()
  await waitForCameraToStop(page)
  expect((await cameraState(page)).x).toBeLessThan(-2)

  await page.getByRole('button', { name: 'Front', exact: true }).click()
  await waitForCameraToStop(page)
  expect((await cameraState(page)).z).toBeGreaterThan(2)
  expect((await boneOnScreen(page, 'radius_left')).ndcX).toBeGreaterThan(0)
})

test('the whole skeleton starts clear of the notice and the view controls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openViewer(page)
  const model = page.getByRole('region', { name: '3D skeleton' })
  const notice = await model.getByText('This is a standard adult skeleton').boundingBox()
  const views = await model.getByRole('group', { name: 'Views' }).boundingBox()
  const shoulder = await boneOnScreen(page, 'clavicle_left')
  const foot = await boneOnScreen(page, 'calcaneus_left')
  expect(shoulder.y).toBeGreaterThan(notice!.y + notice!.height)
  expect(foot.y).toBeLessThan(views!.y)
})

test('dragging turns the model, and the starting view returns', async ({
  page,
}) => {
  await openViewer(page)
  const box = await page.getByRole('region', { name: '3D skeleton' }).locator('canvas').boundingBox()
  if (!box) throw new Error('No canvas')
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }

  await page.mouse.move(middle.x, middle.y)
  await page.mouse.down()
  await page.mouse.move(middle.x + 150, middle.y + 40, { steps: 5 })
  await page.mouse.up()
  await waitForCameraToStop(page)
  expect(Math.abs((await cameraState(page)).azimuth)).toBeGreaterThan(0.3)

  await page.getByRole('button', { name: 'Starting view' }).click()
  await waitForCameraToStop(page)
  const camera = await cameraState(page)
  expect(camera.x).toBeCloseTo(0, 1)
  expect(camera.distance).toBeCloseTo(3.6, 1)
})

test('the zoom buttons move the camera in and out', async ({ page }) => {
  await openViewer(page)
  const start = (await cameraState(page)).distance

  await page.getByRole('button', { name: 'Zoom in' }).click()
  await waitForCameraToStop(page)
  const closer = (await cameraState(page)).distance
  expect(closer).toBeLessThan(start)

  await page.getByRole('button', { name: 'Zoom out' }).click()
  await waitForCameraToStop(page)
  expect((await cameraState(page)).distance).toBeGreaterThan(closer)
})

test('zooms in far enough to tell the bones of one finger apart', async ({
  page,
}) => {
  await openViewer(page)

  const scroll = async () => {
    const finger = await boneOnScreen(page, 'middle_phalanx_hand_3_left')
    await page.mouse.move(finger.x, finger.y)
    await page.mouse.wheel(0, -400)
    await waitForCameraToStop(page)
  }
  await expect
    .poll(
      async () => {
        await scroll()
        return (await cameraState(page)).distance
      },
      { timeout: 60_000 },
    )
    .toBeLessThan(0.15)

  const middle = await boneOnScreen(page, 'middle_phalanx_hand_3_left')
  const tip = await boneOnScreen(page, 'distal_phalanx_hand_3_left')
  const gap = Math.hypot(middle.x - tip.x, middle.y - tip.y)
  expect(gap).toBeGreaterThan(40)
})

test('clicking a bone names it, on the patient’s own side', async ({ page }) => {
  await openViewer(page)

  const left = await boneOnScreen(page, 'femur_left')
  await page.mouse.click(left.x, left.y)
  await expect(page.getByText('Your left femur (thigh bone)')).toBeVisible()

  const right = await boneOnScreen(page, 'femur_right')
  await page.mouse.click(right.x, right.y)
  await expect(page.getByText('Your right femur (thigh bone)')).toBeVisible()
})

test('a drag that ends on a bone does not select it', async ({ page }) => {
  await openViewer(page)
  const femur = await boneOnScreen(page, 'femur_left')

  await page.mouse.move(femur.x - 100, femur.y)
  await page.mouse.down()
  await page.mouse.move(femur.x, femur.y, { steps: 5 })
  await page.mouse.up()

  await expect(page.getByText('Click a bone to see its name.')).toBeVisible()
})

test('clicking a bone keeps the angle the patient was looking from', async ({
  page,
}) => {
  await openViewer(page)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  // The camera eases into place, so wait until it has all but arrived.
  await expect
    .poll(async () => Math.abs((await cameraState(page)).azimuth))
    .toBeCloseTo(Math.PI, 1)
  await waitForCameraToStop(page)
  const before = await cameraState(page)

  const femur = await boneOnScreen(page, 'femur_left')
  await page.mouse.click(femur.x, femur.y)
  await expect(page.getByText(/^Your left femur/)).toBeVisible()
  expect((await cameraState(page)).azimuth).toBeCloseTo(before.azimuth, 1)
})

// #114: the clicked bone's outline, and turning and zooming around it.
function outlinedBones(page: Page) {
  return page.evaluate(() => {
    const hook = (globalThis as unknown as {
      __bonescanViewer?: {
        scene: {
          traverse: (visit: (object: {
            name: string
            parent: unknown
            isMesh?: boolean
            material?: { type: string }
          }) => void) => void
        }
      }
    }).__bonescanViewer
    const names = new Set<string>()
    hook?.scene.traverse((object) => {
      if (object.isMesh && object.material?.type === 'ShaderMaterial') {
        // The outline sits in a group inside one of the bone's meshes.
        let bone = object.parent as { name: string; parent: unknown } | null
        while (bone && !/_(left|right)$/.test(bone.name)) {
          bone = bone.parent as { name: string; parent: unknown } | null
        }
        if (bone) names.add(bone.name)
      }
    })
    return [...names]
  })
}

// The bones with the selected-bone tint on them.
function tintedBones(page: Page) {
  return page.evaluate(() => {
    const hook = (globalThis as unknown as {
      __bonescanViewer?: {
        scene: {
          traverse: (visit: (object: {
            name: string
            parent: unknown
            material?: { name?: string }
          }) => void) => void
        }
      }
    }).__bonescanViewer
    const names = new Set<string>()
    hook?.scene.traverse((object) => {
      if (object.material?.name !== 'selected-bone-tint') return
      let bone = object.parent as { name: string; parent: unknown } | null
      while (bone && !/_(left|right)$/.test(bone.name)) {
        bone = bone.parent as { name: string; parent: unknown } | null
      }
      if (bone) names.add(bone.name)
    })
    return [...names]
  })
}

async function wheelInCorner(page: Page, times: number) {
  const box = await page.locator('[aria-label="3D skeleton"] canvas').boundingBox()
  if (!box) throw new Error('No canvas')
  await page.mouse.move(box.x + 60, box.y + 80)
  for (let i = 0; i < times; i++) {
    await page.mouse.wheel(0, -250)
    await page.waitForTimeout(60)
  }
  await page.waitForTimeout(300)
  await waitForCameraToStop(page)
}

test('the clicked bone is outlined, and the outline follows the label', async ({
  page,
}) => {
  await openViewer(page)
  await waitForCameraToStop(page)
  expect(await outlinedBones(page)).toEqual([])

  const femur = await boneOnScreen(page, 'femur_left')
  await page.mouse.click(femur.x, femur.y)
  await expect(page.getByText(/^Your left femur/)).toBeVisible()
  await expect.poll(() => outlinedBones(page)).toEqual(['femur_left'])
  // Tinted too, which is what makes small bones stand out.
  expect(await tintedBones(page)).toEqual(['femur_left'])

  await waitForCameraToStop(page)
  const humerus = await boneOnScreen(page, 'humerus_right')
  await page.mouse.click(humerus.x, humerus.y)
  await expect(page.getByText(/^Your right humerus/)).toBeVisible()
  await expect.poll(() => outlinedBones(page)).toEqual(['humerus_right'])

  // Clicking empty space clears both.
  const box = await page.locator('[aria-label="3D skeleton"] canvas').boundingBox()
  await page.mouse.click(box!.x + 40, box!.y + box!.height / 2)
  await expect(page.getByText('Click a bone to see its name.')).toBeVisible()
  await expect.poll(() => outlinedBones(page)).toEqual([])
})

test('with a bone chosen, zooming goes toward it, not the pointer', async ({
  page,
}) => {
  await openViewer(page)
  await waitForCameraToStop(page)
  const femur = await boneOnScreen(page, 'femur_left')
  await page.mouse.click(femur.x, femur.y)
  await waitForCameraToStop(page)
  // The view slides over to center the bone, keeping its angle.
  const centered = await boneOnScreen(page, 'femur_left')
  expect(Math.abs(centered.ndcX)).toBeLessThan(0.05)

  await wheelInCorner(page, 6)
  // The camera centers the middle of the bone, a little off the bone's origin
  // measured here, and zooming in widens that gap. Zooming toward the corner
  // would move it well off the screen (beyond 1).
  const after = await boneOnScreen(page, 'femur_left')
  expect(Math.abs(after.ndcX)).toBeLessThan(0.15)
  expect(Math.abs(after.ndcY)).toBeLessThan(0.15)
})

test('with nothing chosen, zooming still goes toward the pointer', async ({
  page,
}) => {
  await openViewer(page)
  await waitForCameraToStop(page)
  const before = await boneOnScreen(page, 'femur_left')
  await wheelInCorner(page, 4)
  const after = await boneOnScreen(page, 'femur_left')
  // Zooming toward the top left corner pushes the femur down and to the right.
  expect(after.ndcX).toBeGreaterThan(before.ndcX + 0.1)
})

test('a bone highlighted for a whole-bone fracture is outlined but not tinted', async ({
  page,
}) => {
  // The left humerus finding names no part, so the whole bone is highlighted.
  await openViewer(page, '/reports/sample-mixed')
  await waitForCameraToStop(page)
  const humerus = await boneOnScreen(page, 'humerus_left')
  // Above the marker, which sits in the middle of the bone.
  await page.mouse.click(humerus.x, humerus.y - 20)
  await expect(page.getByText(/^Your left humerus/)).toBeVisible()
  await expect.poll(() => outlinedBones(page)).toEqual(['humerus_left'])
  expect(await tintedBones(page)).toEqual([])
})

test('the chosen bone’s name shows on the model, and Clear clears it', async ({
  page,
}) => {
  await openViewer(page)
  await waitForCameraToStop(page)
  const femur = await boneOnScreen(page, 'femur_left')
  await page.mouse.click(femur.x, femur.y)
  const chip = page
    .getByRole('region', { name: '3D skeleton' })
    .getByText('Selected', { exact: true })
  await expect(chip).toBeVisible()
  await expect(page.getByText('Your left femur (thigh bone)')).toBeVisible()

  await page.getByRole('button', { name: 'Clear the selected bone' }).click()
  await expect(chip).toBeHidden()
  await expect(page.getByText('Click a bone to see its name.')).toBeVisible()
  await expect.poll(() => outlinedBones(page)).toEqual([])
})

test('in a narrow window the chosen bone’s name stays inside its box', async ({
  page,
}) => {
  await page.setViewportSize({ width: 930, height: 900 })
  await openViewer(page)
  await waitForCameraToStop(page)
  const tibia = await boneOnScreen(page, 'tibia_right')
  await page.mouse.click(tibia.x, tibia.y)
  const name = page.getByText('Your right tibia (shinbone)')
  await expect(name).toBeVisible()
  const box = await name.locator('..').boundingBox()
  const text = await name.boundingBox()
  expect(text!.x + text!.width).toBeLessThanOrEqual(box!.x + box!.width)
  // Above the views along the bottom, not squeezed in beside them.
  const views = await page.getByRole('group', { name: 'Views' }).boundingBox()
  expect(box!.y + box!.height).toBeLessThanOrEqual(views!.y)
})
