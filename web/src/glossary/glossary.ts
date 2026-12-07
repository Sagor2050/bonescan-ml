import { use } from 'react'
import { loadBones, type Bone } from '../viewer/bones.ts'

// The words the app explains (F9). Report words come from terms.json, and bone
// words from bones.json, the one bone catalog (Plan B.4). Both are read at
// runtime, so no component lists terms or bones of its own.

export const TERMS_URL = '/shared/terms.json'

/** An entry in terms.json. */
export type Term = {
  term: string
  /** The forms reports use, such as plurals. A spelling in capitals matches only in capitals. */
  spellings: string[]
  /** At most two sentences, at or below grade 8, checked by a teammate (NFR6). */
  explanation: string
  source: string
}

/** What an explanation shows: the word's name and what it means. */
export type Explanation = { term: string; explanation: string }

export type TermPiece = { text: string; explanation: Explanation | null }

type Matcher = {
  pattern: RegExp
  entries: Map<string, Explanation>
  keepCase: boolean
}

export type Glossary = { matchers: Matcher[] }

// A bone word means its bone, or a part of it: "glenoid" is part of the
// shoulder blade. Every bone word gets the bone's everyday name from the catalog.
export function boneExplanation(bone: Pick<Bone, 'everyday'>) {
  return `Refers to the ${bone.everyday}, or a part of it.`
}

function isTerm(value: unknown): value is Term {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Record<string, unknown>
  return (
    typeof entry.term === 'string' &&
    typeof entry.explanation === 'string' &&
    typeof entry.source === 'string' &&
    Array.isArray(entry.spellings) &&
    entry.spellings.length > 0 &&
    entry.spellings.every((spelling) => typeof spelling === 'string')
  )
}

// Keeps only well-formed entries, so a broken file means fewer explanations and
// never a broken report.
export function parseTerms(json: unknown): Term[] {
  const terms = (json as { terms?: unknown } | null)?.terms
  return Array.isArray(terms) ? terms.filter(isTerm) : []
}

const isCapitals = (spelling: string) => /^[A-Z]+$/.test(spelling)

// How a matched word is looked up: spaces and line breaks count the same, and
// so do straight and curly apostrophes.
function normal(text: string, keepCase: boolean) {
  const plain = text.replace(/\s+/g, ' ').replaceAll('’', "'")
  return keepCase ? plain : plain.toLowerCase()
}

function spellingPattern(spelling: string) {
  return spelling
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/'/g, "['’]")
    .replace(/ +/g, '\\s+')
}

// Letters, digits, and hyphens join a word, so "displaced" isn't found inside
// "non-displaced" or "nondisplaced".
const BEFORE = '(?<![\\p{L}\\p{N}-])'
const AFTER = '(?![\\p{L}\\p{N}-])'

function matcher(entries: Map<string, Explanation>, keepCase: boolean) {
  // Longest first, so "stress fracture" wins over "fracture".
  const spellings = [...entries.keys()].sort((a, b) => b.length - a.length)
  const pattern = new RegExp(
    `${BEFORE}(?:${spellings.map(spellingPattern).join('|')})${AFTER}`,
    keepCase ? 'gu' : 'giu',
  )
  return { pattern, entries, keepCase }
}

export function buildGlossary(terms: Term[], bones: Bone[]): Glossary {
  const anyCase = new Map<string, Explanation>()
  const capitals = new Map<string, Explanation>()

  for (const bone of bones) {
    const explanation = { term: bone.medical, explanation: boneExplanation(bone) }
    for (const word of bone.words) anyCase.set(normal(word, false), explanation)
  }
  // A term and a bone word never share a spelling (the term list test checks),
  // but if one ever did, the term's own explanation would win.
  for (const { term, spellings, explanation } of terms) {
    for (const spelling of spellings) {
      const keepCase = isCapitals(spelling)
      const into = keepCase ? capitals : anyCase
      into.set(normal(spelling, keepCase), { term, explanation })
    }
  }

  return {
    matchers: [
      ...(anyCase.size > 0 ? [matcher(anyCase, false)] : []),
      ...(capitals.size > 0 ? [matcher(capitals, true)] : []),
    ],
  }
}

type Match = { start: number; end: number; explanation: Explanation }

function findMatches(text: string, glossary: Glossary): Match[] {
  const found: Match[] = []
  for (const { pattern, entries, keepCase } of glossary.matchers) {
    for (const match of text.matchAll(pattern)) {
      const explanation = entries.get(normal(match[0], keepCase))
      if (explanation) {
        found.push({
          start: match.index,
          end: match.index + match[0].length,
          explanation,
        })
      }
    }
  }
  // Where two matches overlap, the one that starts first, then the longer, wins.
  found.sort((a, b) => a.start - b.start || b.end - a.end)
  const kept: Match[] = []
  for (const match of found) {
    const last = kept.at(-1)
    if (!last || match.start >= last.end) kept.push(match)
  }
  return kept
}

// Cuts text into plain pieces and listed terms. Joining the pieces always gives
// back the exact text, so the report is never changed (NFR4).
export function termPieces(text: string, glossary: Glossary): TermPiece[] {
  const pieces: TermPiece[] = []
  let at = 0
  for (const { start, end, explanation } of findMatches(text, glossary)) {
    if (start > at) pieces.push({ text: text.slice(at, start), explanation: null })
    pieces.push({ text: text.slice(start, end), explanation })
    at = end
  }
  if (at < text.length) pieces.push({ text: text.slice(at), explanation: null })
  return pieces
}

async function loadTerms(): Promise<Term[]> {
  const response = await fetch(TERMS_URL)
  if (!response.ok) throw new Error('The term list could not be loaded.')
  return parseTerms(await response.json())
}

let glossary: Promise<Glossary> | undefined

// Never fails. If a list can't be loaded, its words are shown as written.
export function loadGlossary() {
  glossary ??= Promise.all([
    loadTerms().catch(() => []),
    // Called inside a promise, so even a fetch that throws at once is caught.
    Promise.resolve()
      .then(loadBones)
      .catch(() => []),
  ]).then(([terms, bones]) => buildGlossary(terms, bones))
  return glossary
}

// Suspends until the glossary has loaded. Use it under a Suspense boundary.
export function useGlossary() {
  return use(loadGlossary())
}
