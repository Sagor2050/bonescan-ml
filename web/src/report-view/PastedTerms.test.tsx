import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import bones from '../../public/shared/bones.json'
import terms from '../../public/shared/terms.json'
import { TERMS_URL } from '../glossary/glossary.ts'
import { BONES_URL } from '../viewer/bones.ts'
import type { SavedReport } from '../workspace/reportStore.ts'
import WorkspaceController from '../workspace/WorkspaceController.tsx'
import { useWorkspace } from '../workspace/workspaceState.ts'
import ReportPane from './ReportPane.tsx'

// S9.2 in pasted text: every listed term is marked, and the wording's links to
// the model (S4.2) still work.

const text =
  'HISTORY: Follow-up of distal radius fracture.\nFINDINGS: Again seen is the distal radius fracture with interval callus\nformation. Alignment is unchanged.'
const start = text.indexOf('Again')
const end = text.indexOf('formation.') + 'formation.'.length

const report: SavedReport = {
  id: 'report-1',
  source: 'pasted',
  file_path: '',
  raw_text: text,
  exam_date: '2026-10-12',
  exam_date_source: 'report',
  added_at: '2026-10-13T12:00:00Z',
  findings: [
    {
      id: 'a',
      report_id: 'report-1',
      position: 0,
      bone: 'radius',
      side: 'left',
      part: ['distal'],
      type_words: [],
      certainty: 'certain',
      healing_words: ['interval callus formation'],
      status: 'placed',
      wording: [{ start, end, text: text.slice(start, end) }],
      entered_by_patient: false,
    },
  ],
}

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

function Selected() {
  const { selectedFindingId } = useWorkspace()
  return <output>Selected: {selectedFindingId ?? 'nothing'}</output>
}

async function renderPane() {
  await act(async () => {
    render(
      <WorkspaceController>
        <Selected />
        <ReportPane report={report} />
      </WorkspaceController>,
    )
  })
  return screen.getByRole('region', { name: 'Your original report' })
}

const selected = () => screen.getByRole('status').textContent

test('every listed term is marked, inside the wording and out, and the text stays exact', async () => {
  const pane = await renderPane()
  expect(pane.querySelector('pre')?.textContent).toBe(text)
  expect(
    within(pane)
      .getAllByRole('button', { name: /: what it means$/ })
      .map((term) => term.textContent),
  ).toEqual([
    'distal',
    'radius',
    'fracture',
    'distal',
    'radius',
    'fracture',
    'callus\nformation',
    'Alignment',
  ])
})

test('the wording is still one button, named by all of it, that chooses its finding', async () => {
  const pane = await renderPane()
  const wording = within(pane).getByRole('button', {
    name: /^Again seen is the distal radius fracture/,
  })
  expect(within(pane).getAllByRole('button', { pressed: false })).toEqual([
    wording,
  ])
  fireEvent.click(wording)
  expect(selected()).toBe('Selected: a')
  expect(wording.getAttribute('aria-pressed')).toBe('true')
})

test('a term in plain text explains itself and chooses nothing', async () => {
  const pane = await renderPane()
  fireEvent.click(
    within(pane).getAllByRole('button', { name: 'distal: what it means' })[0],
  )
  expect(screen.getByRole('dialog', { name: 'distal' }).textContent).toContain(
    'Farther from the center of the body.',
  )
  expect(selected()).toBe('Selected: nothing')
})

test('a term in the wording explains itself and chooses the finding too', async () => {
  const pane = await renderPane()
  fireEvent.click(
    within(pane).getByRole('button', { name: 'callus formation: what it means' }),
  )
  expect(
    screen.getByRole('dialog', { name: 'callus formation' }).textContent,
  ).toContain('New bone that forms around a break to repair it.')
  expect(selected()).toBe('Selected: a')
})

test('the rest of the wording still chooses the finding by click', async () => {
  const pane = await renderPane()
  fireEvent.click(within(pane).getByText('with interval'))
  expect(selected()).toBe('Selected: a')
})
