import { expect, test, type Page } from '@playwright/test'

// #157: at 100%, a PDF about as tall as its pane flickered where scrollbars take
// room, as with a mouse or on Windows. Its scrollbar narrowed the pane, the
// narrower page then fit, the scrollbar went, the page grew back, and so on.
// These tests show real scrollbars, which Playwright hides by default.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } })

const firstPage = (page: Page) =>
  page
    .getByRole('region', { name: 'Your original report' })
    .locator('[data-page="1"]')

async function widthAt(page: Page, height: number) {
  await page.setViewportSize({ width: 1280, height })
  await page.goto('/reports/sample-b1')
  await expect(firstPage(page)).toHaveAttribute('data-drawn', 'true')
  await page.waitForTimeout(500)
  return (await firstPage(page).boundingBox())?.width
}

test('the page is as wide with a scrollbar as without one', async ({ page }) => {
  // Short enough that the page needs a scrollbar, then tall enough that it doesn't.
  const withScrollbar = await widthAt(page, 640)
  const withoutScrollbar = await widthAt(page, 1000)
  expect(withScrollbar).toBeGreaterThan(0)
  expect(withScrollbar).toBe(withoutScrollbar)
})

test('a page about as tall as the pane holds still', async ({ page }) => {
  for (const height of [792, 796, 800, 804]) {
    await widthAt(page, height)
    const widths = new Set<number>()
    for (let sample = 0; sample < 10; sample++) {
      widths.add((await firstPage(page).boundingBox())?.width ?? 0)
      await page.waitForTimeout(60)
    }
    expect([...widths], `at a window ${height} px tall`).toHaveLength(1)
  }
})
