import { describe, expect, test } from 'vitest'
import catalog from '../../public/shared/bones.json'
import termFile from '../../public/shared/terms.json'
import type { Bone } from '../viewer/bones.ts'
import {
  buildGlossary,
  parseTerms,
  termPieces,
  type Term,
} from './glossary.ts'

const bones = catalog as unknown as Bone[]
const glossary = buildGlossary(parseTerms(termFile), bones)

// The marked words and what each is explained as.
function marked(text: string) {
  return termPieces(text, glossary)
    .filter((piece) => piece.explanation)
    .map((piece) => [piece.text, piece.explanation?.term])
}

describe('termPieces', () => {
  test('joining the pieces gives back the exact text', () => {
    const text =
      'FINDINGS: There is a transverse fracture of the distal radial metaphysis with\nmild dorsal angulation.'
    expect(
      termPieces(text, glossary)
        .map((piece) => piece.text)
        .join(''),
    ).toBe(text)
  })

  test('marks the listed words in the B.1 findings, and only those', () => {
    expect(
      marked(
        'There is a transverse fracture of the distal radial metaphysis with mild dorsal angulation.',
      ),
    ).toEqual([
      ['transverse', 'transverse'],
      ['fracture', 'fracture'],
      ['distal', 'distal'],
      ['radial', 'radius'],
      ['metaphysis', 'metaphysis'],
      ['dorsal', 'dorsal'],
      ['angulation', 'angulated'],
    ])
  })

  test('explains a bone word by its everyday name from the catalog', () => {
    const [piece] = termPieces('radius', glossary)
    expect(piece.explanation?.explanation).toBe(
      'Refers to the forearm bone, thumb side, or a part of it.',
    )
  })

  test('the longest listed words win', () => {
    expect(marked('A stress fracture of the medial malleolus.')).toEqual([
      ['stress fracture', 'stress fracture'],
      ['medial malleolus', 'tibia'],
    ])
    expect(marked('Fracture of the proximal phalanx of thumb.')).toEqual([
      ['Fracture', 'fracture'],
      ['proximal phalanx of thumb', 'proximal phalanx of thumb'],
    ])
  })

  test('finds a word only as a whole word', () => {
    expect(marked('Nondisplaced and non-displaced, not displaced.')).toEqual([
      ['Nondisplaced', 'nondisplaced'],
      ['non-displaced', 'nondisplaced'],
      ['displaced', 'displaced'],
    ])
    expect(marked('Nonunion, non-union, and union.')).toEqual([
      ['Nonunion', 'nonunion'],
      ['non-union', 'nonunion'],
      ['union', 'united'],
    ])
    expect(marked('The headache and the forehead.')).toEqual([])
  })

  test('ignores case, except for words written in capitals', () => {
    expect(marked('HEALING DISTAL RADIUS FRACTURE')).toEqual([
      ['HEALING', 'healing'],
      ['DISTAL', 'distal'],
      ['RADIUS', 'radius'],
      ['FRACTURE', 'fracture'],
    ])
    expect(marked('AP and lateral views. A pa of mine.')).toEqual([
      ['AP', 'AP'],
      ['lateral', 'lateral'],
    ])
  })

  test('a term can break across lines and use either apostrophe', () => {
    expect(marked('interval callus\nformation')).toEqual([
      ['callus\nformation', 'callus'],
    ])
    expect(marked('A boxer’s fracture and a Colles’ fracture.')).toEqual([
      ['boxer’s fracture', "boxer's fracture"],
      ['Colles’ fracture', 'Colles fracture'],
    ])
  })

  test('words not on the list are shown as written', () => {
    expect(termPieces('Soft tissue swelling.', glossary)).toEqual([
      { text: 'Soft tissue swelling.', explanation: null },
    ])
  })

  test('with no lists, nothing is marked', () => {
    const empty = buildGlossary([], [])
    expect(termPieces('Distal radius fracture.', empty)).toEqual([
      { text: 'Distal radius fracture.', explanation: null },
    ])
  })
})

describe('parseTerms', () => {
  test('keeps only well-formed entries', () => {
    const good: Term = {
      term: 'spiral',
      spellings: ['spiral'],
      explanation: 'A break that twists around the bone.',
      source: 'https://example.org',
    }
    expect(
      parseTerms({
        terms: [good, { term: 'oblique' }, null, { ...good, spellings: [] }],
      }),
    ).toEqual([good])
    expect(parseTerms(bones)).toEqual([])
    expect(parseTerms(null)).toEqual([])
  })
})
