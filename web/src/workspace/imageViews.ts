import type { ModelView } from '../viewer/cameraViews.ts'
import type { MarkerSpec } from '../viewer/markers.ts'

// The views a scan image can be labeled with (S7.2), from Requirements A.7. A
// report names some of the first five on its Exam line, or in its Technique or
// Views section. When it names none, the patient chooses from the last three.
export type ImageView =
  | 'ap'
  | 'pa'
  | 'frontal'
  | 'lateral'
  | 'oblique'
  | 'front'
  | 'side'
  | 'angled'

type ViewInfo = {
  label: string
  model: ModelView
  // How a report writes the view. Empty for the plain views no report uses.
  words: RegExp | null
}

// Requirements A.7: frontal (AP or PA) is seen from the front, lateral from the
// side, and oblique from the front turned about 45 degrees.
export const IMAGE_VIEWS: Record<ImageView, ViewInfo> = {
  ap: { label: 'AP (front)', model: 'front', words: /\b(ap|anteroposterior)\b/i },
  pa: { label: 'PA (front)', model: 'front', words: /\b(pa|posteroanterior)\b/i },
  frontal: { label: 'Frontal (front)', model: 'front', words: /\bfrontal\b/i },
  lateral: { label: 'Lateral (side)', model: 'side', words: /\b(lateral|lat)\b/i },
  oblique: {
    label: 'Oblique (angled)',
    model: 'angled',
    words: /\b(obliques?|obl)\b/i,
  },
  front: { label: 'Front', model: 'front', words: null },
  side: { label: 'Side', model: 'side', words: null },
  angled: { label: 'Angled', model: 'angled', words: null },
}

const REPORT_VIEWS: ImageView[] = ['ap', 'pa', 'frontal', 'lateral', 'oblique']
const PLAIN_VIEWS: ImageView[] = ['front', 'side', 'angled']

// A heading ends with a colon, or sits alone in capitals (Requirements A.1), as
// the reader reads them.
const HEADING = /^\s*([A-Za-z][A-Za-z /]{1,30}):\s*(.*)$/
const LONE_HEADING = /^\s*([A-Z][A-Z /]{2,30})\s*$/
const EXAM_HEADINGS = ['exam', 'examination', 'exam type', 'study', 'procedure']
const TECHNIQUE_HEADINGS = ['technique', 'views']
// A header line with no heading that still describes the exam, as in
// "XR WRIST LEFT, 3 VIEWS".
const UNTITLED_EXAM_LINE =
  /\b(xr|x-?rays?|ct|mri?|radiographs?|radiography|views?)\b/i
const MAX_UNTITLED_EXAM_LINE = 80

/**
 * The text where a report says which views were taken: the Exam line, an
 * untitled exam line above the first heading, and the Technique or Views
 * section (Requirements A.1, A.7). Findings, History, and Comparison never
 * count, so an earlier exam's views aren't offered.
 */
export function viewText(rawText: string) {
  const kept: string[] = []
  let section: 'none' | 'exam' | 'technique' | 'other' = 'none'
  let examLineTaken = false
  for (const line of rawText.split(/\r?\n/)) {
    const titled = HEADING.exec(line)
    const lone = titled ? null : LONE_HEADING.exec(line)
    const heading = (titled?.[1] ?? lone?.[1])?.trim().toLowerCase()
    // "XR WRIST LEFT" is in capitals too, but it is the exam line, not a heading.
    const untitledExamLine =
      lone !== null &&
      heading !== undefined &&
      !EXAM_HEADINGS.includes(heading) &&
      !TECHNIQUE_HEADINGS.includes(heading) &&
      UNTITLED_EXAM_LINE.test(line)
    if (heading !== undefined && !untitledExamLine) {
      section = EXAM_HEADINGS.includes(heading)
        ? 'exam'
        : TECHNIQUE_HEADINGS.includes(heading)
          ? 'technique'
          : 'other'
      const rest = titled?.[2].trim() ?? ''
      examLineTaken = section === 'exam' && rest !== ''
      if (section === 'exam' || section === 'technique') kept.push(rest)
      continue
    }
    const stripped = line.trim()
    if (section === 'technique') kept.push(stripped)
    // Only the Exam line belongs to the Exam section.
    if (section === 'exam' && !examLineTaken && stripped !== '') {
      kept.push(stripped)
      examLineTaken = true
    }
    if (
      section === 'none' &&
      UNTITLED_EXAM_LINE.test(stripped) &&
      stripped.length <= MAX_UNTITLED_EXAM_LINE &&
      !stripped.endsWith('.')
    ) {
      kept.push(stripped)
    }
  }
  return kept.join('\n')
}

/** The views the report names, in the order Requirements A.7 lists them. */
export function namedViews(rawText: string): ImageView[] {
  const text = viewText(rawText)
  return REPORT_VIEWS.filter((view) => IMAGE_VIEWS[view].words?.test(text))
}

/**
 * The views to offer for a report's scan images (S7.2): the ones it names, or
 * front, side, and angled when it names none. A label already saved stays on
 * offer, so it is never shown as something else.
 */
export function viewChoices(rawText: string, saved: ImageView | null = null) {
  const named = namedViews(rawText)
  const choices = named.length > 0 ? named : PLAIN_VIEWS
  return saved && !choices.includes(saved) ? [...choices, saved] : choices
}

/** Where the model turned for a scan image, so the panel can say so. */
export type TurnedTo = { boneName: string; side: 'left' | 'right' }

/**
 * The marker whose bone the model shows from a scan image's view (S7.2): the
 * chosen finding's, or else the first one. Null when no fracture is marked,
 * and then the model stays where it is.
 */
export function imageTurnMarker(
  markers: MarkerSpec[],
  selectedFindingId: string | null,
) {
  return (
    markers.find((marker) => marker.findingId === selectedFindingId) ??
    markers[0] ??
    null
  )
}
