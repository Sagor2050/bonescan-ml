import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import bones from '../../public/shared/bones.json'
import terms from '../../public/shared/terms.json'
import { BONES_URL } from '../viewer/bones.ts'
import ExplainedText from './ExplainedText.tsx'
import { TERMS_URL } from './glossary.ts'

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === TERMS_URL) return new Response(JSON.stringify(terms))
      if (url === BONES_URL) return new Response(JSON.stringify(bones))
      return new Response('', { status: 404 })
    }),
  )
})

async function show(text: string, onParentClick = () => {}) {
  await act(async () => {
    render(
      // A parent that does something on click, as a finding's row does.
      <p onClick={onParentClick}>
        <ExplainedText text={text} />
      </p>,
    )
  })
}

const term = (word: string) =>
  screen.getByRole('button', { name: `${word}: what it means` })

test('marks the listed words and shows the rest as written', async () => {
  await show('Mildly angulated distal radius fracture.')
  expect(
    screen.getAllByRole('button').map((button) => button.textContent),
  ).toEqual(['angulated', 'distal', 'radius', 'fracture'])
  expect(screen.getByText(/Mildly/).textContent).toBe(
    'Mildly angulated distal radius fracture.',
  )
})

test('a listed word opens its explanation, with the way back to the care team', async () => {
  await show('Comminuted fracture.')
  fireEvent.click(term('Comminuted'))

  expect(term('Comminuted').getAttribute('aria-expanded')).toBe('true')
  const explanation = screen.getByRole('dialog', { name: 'Comminuted' })
  expect(explanation.textContent).toContain('Broken into three or more pieces.')
  expect(explanation.textContent).toContain(
    'Questions about what this means? Ask your care team.',
  )
  expect(document.activeElement).toBe(explanation)
})

test('opens by keyboard and closes with Escape, back on the word', async () => {
  await show('Distal radius.')
  fireEvent.keyDown(term('Distal'), { key: 'Enter' })
  const explanation = screen.getByRole('dialog', { name: 'Distal' })

  fireEvent.keyDown(explanation, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(term('Distal'))

  fireEvent.keyDown(term('Distal'), { key: ' ' })
  expect(screen.getByRole('dialog', { name: 'Distal' })).toBeDefined()
})

test('closes from its button, from the word, or from a click elsewhere', async () => {
  await show('Spiral fracture.')

  fireEvent.click(term('Spiral'))
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(term('Spiral'))

  fireEvent.click(term('Spiral'))
  fireEvent.click(term('Spiral'))
  expect(screen.queryByRole('dialog')).toBeNull()

  fireEvent.click(term('Spiral'))
  fireEvent.pointerDown(document.body)
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('opening or reading an explanation never reaches the parent', async () => {
  const onParentClick = vi.fn()
  await show('Oblique fracture.', onParentClick)
  fireEvent.click(term('Oblique'))
  fireEvent.click(screen.getByRole('dialog', { name: 'Oblique' }))
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
  expect(onParentClick).not.toHaveBeenCalled()
})

test('opens one explanation at a time', async () => {
  await show('Displaced distal fracture.')
  fireEvent.click(term('Displaced'))
  fireEvent.pointerDown(term('distal'))
  fireEvent.click(term('distal'))
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  expect(screen.getByRole('dialog', { name: 'distal' })).toBeDefined()
})
