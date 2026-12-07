import { expect, test, type Page } from '@playwright/test'
import { openFindingsTab, openReportTab, openViewer } from './viewer.ts'

const reportPane = (page: Page) =>
  page.getByRole('region', { name: 'Your original report' })
const model = (page: Page) => page.getByRole('region', { name: '3D skeleton' })

async function hasInk(page: Page, pageNumber: number) {
  return reportPane(page)
    .locator(`[data-page="${pageNumber}"] canvas`)
    .evaluate((canvas) => {
      // These names come from the browser, which the test's types don't know.
      const element = canvas as unknown as {
        width: number
        height: number
        getContext: (kind: string) => {
          getImageData: (
            ...area: number[]
          ) => { data: Uint8ClampedArray }
        }
      }
      const { data } = element
        .getContext('2d')
        .getImageData(0, 0, element.width, element.height)
      for (let at = 0; at < data.length; at += 4) {
        if (data[at + 3] > 0 && data[at] < 128) return true
      }
      return false
    })
}

test('shows the original PDF and the model at the same time', async ({
  page,
}) => {
  await openViewer(page, '/reports/sample-b1')
  const pdfPage = reportPane(page).locator('[data-page="1"]')
  await expect(pdfPage).toHaveAttribute('data-drawn', 'true')
  expect(await hasInk(page, 1)).toBe(true)
  await expect(pdfPage).toBeInViewport()
  await expect(model(page).locator('canvas')).toBeInViewport()
})

test('shows pasted text as written and the model at the same time', async ({
  page,
}) => {
  await openViewer(page, '/reports/sample-b1-pasted')
  await expect(reportPane(page).locator('pre')).toContainText(
    'EXAM: XR WRIST LEFT, 3 VIEWS',
  )
  await expect(model(page).locator('canvas')).toBeInViewport()
})

test('every page can be read while the model stays in view', async ({
  page,
}) => {
  await openViewer(page, '/reports/sample-two-pages')
  const second = reportPane(page).locator('[data-page="2"]')
  await expect(second).toHaveAttribute('data-drawn', 'true')
  expect(await hasInk(page, 2)).toBe(true)

  await second.scrollIntoViewIfNeeded()

  await expect(second).toBeInViewport()
  await expect(model(page).locator('canvas')).toBeInViewport()
})

test('the model can be viewed on its own and the report brought back', async ({
  page,
}) => {
  await openViewer(page, '/reports/sample-b1')
  const canvas = model(page).locator('canvas')
  const pdfPage = reportPane(page).locator('[data-page="1"]')
  await expect(pdfPage).toHaveAttribute('data-drawn', 'true')
  const widthBefore = (await canvas.boundingBox())?.width ?? 0

  await page.getByRole('button', { name: 'Show the skeleton only' }).click()
  await expect(reportPane(page)).toBeHidden()
  await expect(page.getByRole('tablist')).toBeHidden()
  await expect
    .poll(async () => (await canvas.boundingBox())?.width ?? 0)
    .toBeGreaterThan(widthBefore * 1.5)
  // The model still says it's a standard skeleton, and still credits its source
  // (NFR5).
  await expect(model(page)).toContainText('standard adult skeleton')
  await expect(model(page)).toContainText('Z-Anatomy')

  await page.getByRole('button', { name: 'Show the report again' }).click()
  await expect(pdfPage).toBeInViewport()
  await expect(canvas).toBeInViewport()
})

test('the report comes back from the keyboard, even after the findings were open', async ({
  page,
}) => {
  await openViewer(page, '/reports/sample-b1')
  await openFindingsTab(page)
  const hide = page.getByRole('button', { name: 'Show the skeleton only' })
  await hide.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Findings' })).toBeHidden()

  const show = page.getByRole('button', { name: 'Show the report again' })
  await expect(show).toBeFocused()
  await expect(show).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tab', { name: 'Your original report' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(reportPane(page)).toBeVisible()
})

test('every tab keeps the same width, so the model stays put', async ({
  page,
}) => {
  await openViewer(page, '/reports/sample-b1')
  const canvas = model(page).locator('canvas')
  const pdfPage = reportPane(page).locator('[data-page="1"]')
  await expect(pdfPage).toHaveAttribute('data-drawn', 'true')
  const modelBefore = await canvas.boundingBox()

  await openFindingsTab(page)
  await expect(reportPane(page)).toBeHidden()
  expect(await canvas.boundingBox()).toEqual(modelBefore)
  await page.getByRole('tab', { name: /^Scan images/ }).click()
  expect(await canvas.boundingBox()).toEqual(modelBefore)

  await openReportTab(page)
  await expect(pdfPage).toBeInViewport()
  await expect(canvas).toBeInViewport()
})

async function expectEveryTabNameToFit(page: Page) {
  await openViewer(page, '/reports/sample-b1')
  const tabs = page.getByRole('tablist')
  const bar = await tabs.boundingBox()
  for (const tab of await tabs.getByRole('tab').all()) {
    const box = await tab.boundingBox()
    expect(box!.x + box!.width).toBeLessThanOrEqual(bar!.x + bar!.width)
  }
}

test('every tab’s name fits on a 13-inch laptop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await expectEveryTabNameToFit(page)
})

// Fonts differ between computers, and a wider one needs more room for the tabs.
test('every tab’s name fits in a wide font too', async ({ page }) => {
  await page.addInitScript({
    content: `addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = ':root { font-family: Verdana, "DejaVu Sans", sans-serif !important; }'
      document.head.append(style)
    })`,
  })
  await page.setViewportSize({ width: 1280, height: 720 })
  await expectEveryTabNameToFit(page)
  // Choosing a tab makes its name bold, which mustn't move the model.
  const canvas = model(page).locator('canvas')
  const modelBefore = await canvas.boundingBox()
  await openFindingsTab(page)
  expect(await canvas.boundingBox()).toEqual(modelBefore)
})

test('a marker’s label fits inside the narrower model pane', async ({ page }) => {
  await openViewer(page, '/reports/sample-b1')
  const canvas = await model(page).locator('canvas').boundingBox()
  const label = model(page).getByRole('button', { name: /radius/ })
  await expect
    .poll(async () => {
      const box = await label.boundingBox()
      return (
        box !== null &&
        canvas !== null &&
        box.x >= canvas.x &&
        box.x + box.width <= canvas.x + canvas.width
      )
    })
    .toBe(true)
})

test('the findings come first when one has no marker, so the reason is not hidden', async ({
  page,
}) => {
  await openViewer(page, '/reports/sample-mixed')
  await expect(page.getByRole('tab', { name: /^Findings/ })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(page.getByText(/^Side not stated/)).toBeVisible()
})

test('the report and the findings both point back to the care team', async ({
  page,
}) => {
  await openViewer(page, '/reports/sample-b1')
  await expect(reportPane(page)).toContainText('Ask your care team')
  await openFindingsTab(page)
  await expect(
    page.getByRole('region', { name: 'Findings' }),
  ).toContainText('Ask your care team')
})

test('the arrow keys move between the report and the findings', async ({
  page,
}) => {
  await openViewer(page, '/reports/sample-b1')
  await page.getByRole('tab', { name: 'Your original report' }).focus()
  await page.keyboard.press('ArrowRight')
  const findingsTab = page.getByRole('tab', { name: /^Findings/ })
  await expect(findingsTab).toBeFocused()
  await expect(findingsTab).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('ArrowLeft')
  await expect(reportPane(page)).toBeVisible()
})

test('a report that does not exist says so', async ({ page }) => {
  await page.goto('/reports/no-such-report')
  await expect(page.getByText("We can't find that report.")).toBeVisible()
})

test.describe('the report can be made bigger or smaller (#115)', () => {
  const bigger = (page: Page) =>
    reportPane(page).getByRole('button', { name: 'Make the report bigger' })
  const smaller = (page: Page) =>
    reportPane(page).getByRole('button', { name: 'Make the report smaller' })
  const width = async (page: Page, selector: string) =>
    (await reportPane(page).locator(selector).first().boundingBox())?.width ?? 0

  test('the page and its highlights grow and shrink together', async ({
    page,
  }) => {
    await openViewer(page, '/reports/sample-b1')
    const pdfPage = reportPane(page).locator('[data-page="1"]')
    await expect(pdfPage).toHaveAttribute('data-drawn', 'true')
    await expect(reportPane(page).getByText('100%')).toBeVisible()
    const pageBefore = await width(page, '[data-page="1"]')
    const highlightBefore = await width(page, '[data-finding]')

    await bigger(page).click()
    await bigger(page).click()
    await bigger(page).click()
    await expect(reportPane(page).getByText('200%')).toBeVisible()
    expect(await width(page, '[data-page="1"]')).toBeCloseTo(pageBefore * 2, -1)
    expect(await width(page, '[data-finding]')).toBeCloseTo(
      highlightBefore * 2,
      -1,
    )
    // Drawn again at the new size, so the words stay sharp.
    await expect(pdfPage).toHaveAttribute('data-drawn', 'true')
    expect(await hasInk(page, 1)).toBe(true)

    await reportPane(page).getByRole('button', { name: 'Fit to pane' }).click()
    await expect(reportPane(page).getByText('100%')).toBeVisible()
    expect(await width(page, '[data-page="1"]')).toBeCloseTo(pageBefore, -1)
  })

  test('a page bigger than the pane scrolls across, and the model stays put', async ({
    page,
  }) => {
    await openViewer(page, '/reports/sample-b1')
    const scroller = reportPane(page).locator('[tabindex="0"]')
    const canvas = model(page).locator('canvas')
    const modelBefore = await canvas.boundingBox()
    await bigger(page).click()
    await bigger(page).click()
    await expect
      .poll(() =>
        scroller.evaluate(
          (element) => element.scrollWidth > element.clientWidth,
        ),
      )
      .toBe(true)
    expect(await canvas.boundingBox()).toEqual(modelBefore)
  })

  test('the sizes stop at the smallest and biggest', async ({ page }) => {
    await openViewer(page, '/reports/sample-b1')
    for (let step = 0; step < 2; step++) await smaller(page).click()
    await expect(smaller(page)).toBeDisabled()
    await expect(reportPane(page).getByText('50%')).toBeVisible()
    for (let step = 0; step < 7; step++) await bigger(page).click()
    await expect(bigger(page)).toBeDisabled()
    await expect(reportPane(page).getByText('300%')).toBeVisible()
  })

  test('making the report bigger keeps the patient’s place', async ({ page }) => {
    await openViewer(page, '/reports/sample-two-pages')
    const second = reportPane(page).locator('[data-page="2"]')
    await expect(second).toHaveAttribute('data-drawn', 'true')
    await second.scrollIntoViewIfNeeded()
    await expect(second).toBeInViewport()
    await bigger(page).click()
    await bigger(page).click()
    await expect(second).toBeInViewport()
  })

  test('a pasted report has no size buttons', async ({ page }) => {
    await openViewer(page, '/reports/sample-b1-pasted')
    await expect(bigger(page)).toHaveCount(0)
  })
})
