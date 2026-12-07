import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

// The quick demo (S11.1): a report on the skeleton with no account. Live, it's
// kept under the guest's sign-in in Supabase for up to 24 hours. These tests
// run without Supabase, where the demo keeps it in the tab's memory instead.
// The reader runs as a separate service, so these tests answer for it, with
// the fictional Appendix B report B.1.
const B1_PDF = '../tests/fixtures/report-b1.pdf'
const B1_RESPONSE = readFileSync('../tests/fixtures/read-b1-pdf.json', 'utf8')
const CORS = { 'Access-Control-Allow-Origin': '*' }

const demoBar = (page: Page) =>
  page.getByRole('region', { name: 'Quick demo' })
const model = (page: Page) => page.getByRole('region', { name: '3D skeleton' })

async function addB1ToTheDemo(page: Page) {
  await page.route('**/read', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: CORS,
      body: B1_RESPONSE,
    }),
  )
  await page.goto('/sign-in')
  await page.getByRole('link', { name: 'Try a quick demo' }).click()
  await expect(page).toHaveURL('/demo')
  await expect(demoBar(page)).toContainText(
    'Your report is deleted within 24 hours.',
  )

  await page.getByLabel(/PDF file/).setInputFiles(B1_PDF)
  await page.getByRole('button', { name: 'Read my report' }).click()
  await expect(page).toHaveURL('/demo/verify-findings')
  await expect(
    page.getByText(
      'Nothing is saved until you confirm. Then the demo keeps your report for up to 24 hours.',
    ),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Confirm and see the skeleton' }).click()
  await expect(page).toHaveURL('/demo/report')
}

test('a guest sees their report on the skeleton without an account', async ({
  page,
}) => {
  await addB1ToTheDemo(page)

  await expect(model(page).locator('canvas')).toBeVisible()
  await expect(model(page).getByRole('button', { name: /radius/ })).toBeVisible()
  await expect(model(page)).toContainText('standard adult skeleton')
  // The demo bar takes room too, and the whole model still fits in the window.
  const canvas = await model(page).locator('canvas').boundingBox()
  expect(canvas!.y + canvas!.height).toBeLessThanOrEqual(
    page.viewportSize()!.height,
  )
  const pdfPage = page
    .getByRole('region', { name: 'Your original report' })
    .locator('[data-page="1"]')
  await expect(pdfPage).toHaveAttribute('data-drawn', 'true')

  // Only the report and its findings: nothing to change, delete, or attach.
  await expect(page.getByRole('tab')).toHaveCount(2)
  await expect(
    page.getByRole('link', { name: 'Change the date or findings' }),
  ).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Delete/ })).toHaveCount(0)
  await expect(demoBar(page)).toBeVisible()
})

test('creating an account from the demo keeps the demo report (S11.2)', async ({
  page,
}) => {
  await addB1ToTheDemo(page)
  await demoBar(page).getByRole('link', { name: 'Create an account' }).click()
  await expect(page).toHaveURL('/create-account')

  await page.goBack()
  await expect(page).toHaveURL('/demo/report')
  await expect(model(page).getByRole('button', { name: /radius/ })).toBeVisible()
})

test('the demo holds one report at a time', async ({ page }) => {
  await addB1ToTheDemo(page)
  // Back to adding, inside the same tab, so the demo report is still in memory.
  // Written as a string, because these tests' types don't know the browser's.
  await page.evaluate(
    "history.pushState(null, '', '/demo'); dispatchEvent(new PopStateEvent('popstate'))",
  )
  await expect(
    page.getByRole('heading', { name: 'You already added a demo report' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Delete it and add another' }).click()
  await expect(page.getByRole('button', { name: 'Read my report' })).toBeVisible()
})

test('the homepage opens the demo, saying how long its report is kept', async ({
  page,
}) => {
  await page.goto('/')
  await expect(
    page.getByText("One report, no account. It's deleted within 24 hours."),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Try a quick demo' }).click()
  await expect(page).toHaveURL('/demo')
  await expect(demoBar(page)).toContainText(
    'Your report is deleted within 24 hours.',
  )
})
