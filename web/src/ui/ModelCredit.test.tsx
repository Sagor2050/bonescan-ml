import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import ModelCredit from './ModelCredit.tsx'

test('credits Z-Anatomy and BodyParts3D, says we changed the model, and names its license', () => {
  render(<ModelCredit />)
  expect(screen.getByText(/changed for BoneScan3D/)).toBeTruthy()
  expect(
    screen.getByRole('link', { name: 'Z-Anatomy' }).getAttribute('href'),
  ).toBe('https://www.z-anatomy.com')
  expect(
    screen.getByRole('link', { name: 'BodyParts3D' }).getAttribute('href'),
  ).toMatch(/dbarchive\.biosciencedbc\.jp\/en\/bodyparts3d\//)
  expect(
    screen.getByRole('link', { name: 'CC BY-SA 4.0' }).getAttribute('href'),
  ).toBe('https://creativecommons.org/licenses/by-sa/4.0/')
})

test('opens its links in a new tab, so the patient keeps their place', () => {
  render(<ModelCredit />)
  for (const link of screen.getAllByRole('link')) {
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noreferrer')
  }
})
