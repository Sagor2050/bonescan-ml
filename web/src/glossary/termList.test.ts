import { describe, expect, test } from 'vitest'
import catalog from '../../public/shared/bones.json'
import termFile from '../../public/shared/terms.json'
import type { Bone } from '../viewer/bones.ts'
import { boneExplanation, parseTerms, type Term } from './glossary.ts'

// Checks every explanation the app can show (S9.1, NFR6, and the scope boundary
// in AGENTS.md). A teammate still reads each one before release.

const bones = catalog as unknown as Bone[]
const terms = termFile.terms as Term[]

// Counted here, with no library, as the issue asks. It is the usual rule of
// thumb: each group of vowels is a syllable, less a silent e, -es, or -ed.
function partSyllables(part: string) {
  const word = part.replace(/[^a-z]/g, '')
  if (!word) return 0
  let count = (word.match(/[aeiouy]+/g) ?? []).length
  if (count > 1) {
    if (/[^aeiouy]e$/.test(word) && !/[^aeiouy]le$/.test(word)) count--
    else if (/[^aeiouytd]ed$/.test(word)) count--
    else if (/[^aeiouysxzcg]es$/.test(word) && !/(ch|sh)es$/.test(word)) count--
  }
  return Math.max(1, count)
}

function syllables(word: string) {
  return word
    .toLowerCase()
    .split(/[-'’]/)
    .reduce((total, part) => total + partSyllables(part), 0)
}

function sentences(text: string) {
  return text.split(/[.!?]+(?=\s|$)/).filter((piece) => piece.trim() !== '')
}

function words(text: string) {
  return text.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) ?? []
}

// Flesch-Kincaid grade level.
function gradeLevel(text: string) {
  const all = words(text)
  const syllableCount = all.reduce((total, word) => total + syllables(word), 0)
  return (
    0.39 * (all.length / sentences(text).length) +
    11.8 * (syllableCount / all.length) -
    15.59
  )
}

// Words that would judge, predict, or advise, which explanations never do.
const OUT_OF_BOUNDS = [
  'normal',
  'normally',
  'abnormal',
  'worse',
  'worsen',
  'worsening',
  'better',
  'improve',
  'improving',
  'serious',
  'severe',
  'danger',
  'dangerous',
  'worry',
  'should',
  'must',
  'need',
  'needs',
  'recommend',
  'advise',
  'surgery',
  'surgical',
  'operation',
  'treatment',
  'treat',
  'treated',
  'therapy',
  'cast',
  'splint',
  'recover',
  'recovery',
  'prognosis',
  'outcome',
  'expect',
  'will',
  'good',
  'bad',
  'heal well',
  'healing well',
  'healing normally',
  'on track',
]

function outOfBounds(text: string) {
  return OUT_OF_BOUNDS.filter((word) =>
    new RegExp(`\\b${word}\\b`, 'i').test(text),
  )
}

const boneExplanations = [...new Set(bones.map(boneExplanation))]
const allExplanations = [
  ...terms.map(({ term, explanation }) => [term, explanation]),
  ...boneExplanations.map((explanation) => ['a bone word', explanation]),
]

describe('the rule of thumb for syllables', () => {
  test.each([
    ['bone', 1],
    ['bones', 1],
    ['moved', 1],
    ['the', 1],
    ['break', 1],
    ['pieces', 2],
    ['little', 2],
    ['broken', 2],
    ['X-ray', 2],
    ['angle', 2],
    ['fracture', 2],
    ['slanted', 2],
    ['lateral', 3],
    ['comminuted', 4],
    ['angulated', 4],
    ['anatomical', 5],
  ])('%s has %i', (word, count) => {
    expect(syllables(word)).toBe(count)
  })

  test('a grade level is what the formula gives', () => {
    // 7 words with 9 syllables, in 1 sentence.
    expect(gradeLevel('The broken pieces moved out of line.')).toBeCloseTo(
      0.39 * 7 + 11.8 * (9 / 7) - 15.59,
      5,
    )
  })
})

describe('the term list', () => {
  test('every entry is well formed', () => {
    expect(terms.length).toBeGreaterThan(0)
    expect(parseTerms(termFile)).toHaveLength(terms.length)
    for (const { term, spellings, explanation, source } of terms) {
      expect(term.trim()).toBe(term)
      expect(spellings.length).toBeGreaterThan(0)
      expect(spellings.map((spelling) => spelling.toLowerCase())).toContain(
        term.toLowerCase(),
      )
      expect(explanation.trim()).not.toBe('')
      expect(source).toMatch(/^https:\/\/[^\s]+$/)
    }
  })

  test('no spelling is listed twice', () => {
    const spellings = terms.flatMap((term) =>
      term.spellings.map((spelling) => spelling.toLowerCase()),
    )
    expect(spellings.length).toBe(new Set(spellings).size)
  })

  // A bone word is explained by its everyday name in bones.json, the one bone
  // catalog, so the term list never repeats one.
  test('no term is a bone word', () => {
    const boneWords = new Set(
      bones.flatMap((bone) => bone.words.map((word) => word.toLowerCase())),
    )
    const repeated = terms.flatMap((term) =>
      term.spellings.filter((spelling) => boneWords.has(spelling.toLowerCase())),
    )
    expect(repeated).toEqual([])
  })
})

describe.each(allExplanations)('the explanation of %s', (_term, explanation) => {
  test('is at most two sentences, each ending in a full stop', () => {
    expect(sentences(explanation).length).toBeLessThanOrEqual(2)
    expect(explanation).toMatch(/[.!?]$/)
  })

  test('scores at or below grade 8', () => {
    expect(gradeLevel(explanation)).toBeLessThanOrEqual(8)
  })

  test('says what the word means and never judges, predicts, or advises', () => {
    expect(outOfBounds(explanation)).toEqual([])
  })
})

test('the scope check catches a verdict', () => {
  expect(outOfBounds('Your fracture is healing normally.')).toEqual([
    'normally',
    'healing normally',
  ])
  expect(outOfBounds('This will need surgery.')).toEqual([
    'need',
    'surgery',
    'will',
  ])
})
