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
