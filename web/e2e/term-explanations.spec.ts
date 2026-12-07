import { expect, test, type Page } from '@playwright/test'
import { openFindingsTab, openViewer } from './viewer.ts'

const findings = (page: Page) => page.getByRole('region', { name: 'Findings' })
const model = (page: Page) => page.getByRole('region', { name: '3D skeleton' })

test.describe('S9.1: the words in my findings', () => {
  test.beforeEach(async ({ page }) => {
    await openViewer(page, '/reports/sample-b1-pasted')
    await openFindingsTab(page)
  })

  test('a listed word opens its explanation beside the model', async ({
    page,
  }) => {
    await findings(page)
      .getByRole('button', { name: 'angulation: what it means' })
      .click()
    const explanation = page.getByRole('dialog', { name: 'angulation' })
    await expect(explanation).toContainText(
      'The broken pieces meet at an angle instead of in a straight line.',
    )
    await expect(explanation).toContainText('Ask your care team')
    await expect(explanation).toBeInViewport()
    await expect(model(page)).toBeVisible()
  })

  test('works by keyboard, and Escape goes back to the word', async ({
    page,
  }) => {
    const word = findings(page).getByRole('button', {
      name: 'metaphysis: what it means',
    })
    await word.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'metaphysis' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(word).toBeFocused()
  })

  test('Tab closes the explanation and carries on to the next word', async ({
    page,
  }) => {
    await findings(page)
      .getByRole('button', { name: 'distal: what it means' })
      .focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'distal' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(
      findings(page).getByRole('button', { name: 'metaphysis: what it means' }),
    ).toBeFocused()
  })

  test('words not on the list are shown as written', async ({ page }) => {
    await expect(findings(page)).toContainText(
      'Report says: transverse, mild dorsal angulation',
    )
    await expect(
      findings(page).getByRole('button', { name: /^mild/ }),
    ).toHaveCount(0)
  })
})

const reportPane = (page: Page) =>
  page.getByRole('region', { name: 'Your original report' })

test.describe('S9.2: terms in the original PDF', () => {
  test.beforeEach(async ({ page }) => {
    await openViewer(page, '/reports/sample-b1')
    await expect(reportPane(page).locator('[data-page="1"]')).toHaveAttribute(
      'data-drawn',
      'true',
    )
  })

  test('marks every listed term on the page, over its own words', async ({
    page,
  }) => {
    const terms = reportPane(page).getByRole('button', {
      name: /: what it means$/,
    })
    await expect(terms).toHaveCount(14)
    // The reader's highlight for the B.1 wording and PDF.js's own text
    // positions agree on where "angulation" is.
    const term = await reportPane(page)
      .getByRole('button', { name: 'angulation: what it means' })
      .boundingBox()
    const highlights = await reportPane(page)
      .getByRole('button', { name: /Show on the model: There is a transverse/ })
      .evaluateAll((boxes) =>
        boxes.map((box) => {
          const { x, y, width, height } = box.getBoundingClientRect()
          return { x, y, width, height }
        }),
      )
    if (!term) throw new Error('Missing a box')
    const middle = { x: term.x + term.width / 2, y: term.y + term.height / 2 }
    expect(
      highlights.some(
        (box) =>
          middle.x >= box.x &&
          middle.x <= box.x + box.width &&
          middle.y >= box.y &&
          middle.y <= box.y + box.height,
      ),
    ).toBe(true)
  })

  test('a term outside the wording explains itself and chooses nothing', async ({
    page,
  }) => {
    await reportPane(page)
      .getByRole('button', { name: 'ulna: what it means' })
      .click()
    await expect(page.getByRole('dialog', { name: 'ulna' })).toContainText(
      'Refers to the forearm bone, little-finger side, or a part of it.',
    )
    await expect(
      reportPane(page).getByRole('button', { pressed: true }),
    ).toHaveCount(0)
  })

  test('a term inside the wording explains itself and chooses its finding', async ({
    page,
  }) => {
    await reportPane(page)
      .getByRole('button', { name: 'angulation: what it means' })
      .click()
    await expect(page.getByRole('dialog', { name: 'angulation' })).toBeVisible()
    await expect(
      reportPane(page)
        .getByRole('button', { name: /Show on the model: There is a transverse/ })
        .first(),
    ).toHaveAttribute('aria-pressed', 'true')
  })
})

test('S9.2: a term in pasted text opens its explanation without leaving the report', async ({
  page,
}) => {
  await openViewer(page, '/reports/sample-b2-pasted')
  await reportPane(page)
    .getByRole('button', { name: 'callus formation: what it means' })
    .click()
  await expect(
    page.getByRole('dialog', { name: 'callus formation' }),
  ).toContainText('New bone that forms around a break to repair it.')
  await expect(reportPane(page)).toBeVisible()
  await expect(
    reportPane(page).getByRole('button', { name: /^Again seen is/ }),
  ).toHaveAttribute('aria-pressed', 'true')
})
