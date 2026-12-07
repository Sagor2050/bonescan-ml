import { expect, test, type Page } from '@playwright/test'
import {
  boneOnScreen,
  cameraState,
  markerInfo,
  openViewer,
  waitForCameraToStop,
} from './viewer.ts'

const reportButton = (page: Page, date: string) =>
  page.getByRole('button', { name: new RegExp(date) })

test.beforeEach(async ({ page }) => {
  await openViewer(page, '/reports')
})

test('lists B.1 first by exam date, though B.2 was added first', async ({
  page,
}) => {
  const items = page.getByRole('listitem').filter({ hasText: /, 2026/ })
  await expect(items).toHaveCount(2)
  await expect(items.nth(0)).toContainText('Sep 14, 2026')
  await expect(items.nth(1)).toContainText('Oct 12, 2026')
})

test('each report shows its date and the bones it involves', async ({
  page,
}) => {
  const first = reportButton(page, 'Sep 14, 2026')
  await expect(first).toContainText('left radius')
})

test('starts on the latest report, with its findings on the model', async ({
  page,
}) => {
  await expect(reportButton(page, 'Oct 12, 2026')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect((await markerInfo(page, 'sample-b2-finding-1')).bone).toBe(
    'radius_left',
  )
})

test('moving to an older or newer report changes the model', async ({ page }) => {
  await page.getByRole('button', { name: 'Older', exact: true }).click()
  await expect(reportButton(page, 'Sep 14, 2026')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect
    .poll(async () => (await markerInfo(page, 'sample-b1-finding-1')).bone)
    .toBe('radius_left')
  await expect(page.getByRole('button', { name: 'Older', exact: true })).toBeDisabled()

  await page.getByRole('button', { name: 'Newer', exact: true }).click()
  await expect
    .poll(async () => (await markerInfo(page, 'sample-b2-finding-1')).bone)
    .toBe('radius_left')
  await expect(page.getByRole('button', { name: 'Newer', exact: true })).toBeDisabled()
})

test('choosing a report from the list changes the model', async ({ page }) => {
  await reportButton(page, 'Sep 14, 2026').click()
  await expect
    .poll(async () => (await markerInfo(page, 'sample-b1-finding-1')).bone)
    .toBe('radius_left')
})

test('opens a report beside the original', async ({ page }) => {
  await page.getByRole('link', { name: 'Open with the original report' }).click()
  await expect(page).toHaveURL('/reports/sample-b2')
  await expect(
    page.getByRole('region', { name: 'Your original report' }),
  ).toBeVisible()
})

test('moving to another report keeps the angle the patient was looking from', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  // The camera eases into place, so wait until it has all but arrived.
  await expect
    .poll(async () => Math.abs((await cameraState(page)).azimuth))
    .toBeCloseTo(Math.PI, 1)
  await waitForCameraToStop(page)
  const before = await cameraState(page)

  await page.getByRole('button', { name: 'Older', exact: true }).click()
  await expect(reportButton(page, 'Sep 14, 2026')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect((await cameraState(page)).azimuth).toBeCloseTo(before.azimuth, 1)
})

// S7.3: reports by bone.
test.describe('by bone', () => {
  test.beforeEach(async ({ page }) => {
    await page.getByRole('button', { name: 'By bone', exact: true }).click()
    await expect(
      page.getByRole('button', { name: 'By bone', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  const bonePanel = (page: Page, name: string) =>
    page.getByRole('region', { name: `Reports about Your ${name}` })

  test('choosing a bone lists its reports, oldest exam first', async ({ page }) => {
    await page.getByRole('combobox', { name: 'Bone' }).selectOption('radius_left')
    const panel = bonePanel(page, 'left radius (forearm bone, thumb side)')
    const dates = panel.locator('strong')
    await expect(dates).toHaveText(['Sep 14, 2026', 'Oct 12, 2026'])
  })

  test('clicking a marker chooses its bone', async ({ page }) => {
    await waitForCameraToStop(page)
    // Both reports' radius findings share one marker, carrying the later one.
    const marker = await markerInfo(page, 'sample-b2-finding-1')
    await page.mouse.click(marker.screenX, marker.screenY)
    await expect(
      bonePanel(page, 'left radius (forearm bone, thumb side)').locator('strong'),
    ).toHaveCount(2)
  })

  test('clicking a bone with no reports says none were found', async ({ page }) => {
    await waitForCameraToStop(page)
    const femur = await boneOnScreen(page, 'femur_left')
    await page.mouse.click(femur.x, femur.y)
    await expect(page.getByText('No reports found for your left femur.')).toBeVisible()
  })

  test('switching to By date and back keeps the bone', async ({ page }) => {
    await page.getByRole('combobox', { name: 'Bone' }).selectOption('radius_left')
    await page.getByRole('button', { name: 'By date', exact: true }).click()
    await expect(page.getByText('Oldest exam first')).toBeVisible()
    await expect(reportButton(page, 'Oct 12, 2026')).toBeVisible()
    await page.getByRole('button', { name: 'By bone', exact: true }).click()
    await expect(page.getByRole('combobox', { name: 'Bone' })).toHaveValue('radius_left')
  })
})
