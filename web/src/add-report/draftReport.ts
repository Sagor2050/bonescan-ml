import { useSyncExternalStore } from 'react'
import type { Finding, OcrPage, ReadResponse } from '../findings/types.ts'

// A report the patient hasn't confirmed yet (Plan B.3: Unconfirmed). It lives only
// in this browser tab's memory. Nothing is saved until the patient confirms.

export type DraftFinding = Finding & { key: string }

export type DraftReport = {
  source: 'pdf' | 'pasted' | 'pictures'
  /** The PDF, when source is 'pdf'. */
  file: File | null
  /** The pictures, or the one scanned PDF, in page order, when source is 'pictures'. */
  pictures: File[]
  /** For pictures, the text the patient checked. Findings point into it. */
  text: string
  readerExamDate: string | null
  candidateDates: string[]
  findings: DraftFinding[]
}

let draft: DraftReport | null = null
const listeners = new Set<() => void>()

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  return () => listeners.delete(onChange)
}

export function useDraftReport() {
  return useSyncExternalStore(subscribe, () => draft)
}

export function setDraftReport(next: DraftReport | null) {
  draft = next
  listeners.forEach((listener) => listener())
}

export function newFindingKey() {
  return crypto.randomUUID()
}

/** Start a draft from what the reader proposed. */
export function draftFromReader(
  response: ReadResponse,
  source: { file: File } | { pasted: true } | { pictures: File[] },
): DraftReport {
  return {
    source:
      'file' in source ? 'pdf' : 'pictures' in source ? 'pictures' : 'pasted',
    file: 'file' in source ? source.file : null,
    pictures: 'pictures' in source ? source.pictures : [],
    text: response.text,
    readerExamDate: response.exam_date,
    candidateDates: response.candidate_dates,
    findings: response.findings.map((finding) => ({
      ...finding,
      key: newFindingKey(),
    })),
  }
}

// Pictures of a report and the text read from them, while the patient checks
// that text (S8.1). Like a draft report, it lives only in this tab's memory.
export type PictureDraft = {
  pictures: File[]
  pages: OcrPage[]
  /** True when the patient added a PDF and it turned out to be a scan. */
  fromScannedPdf: boolean
}

let pictureDraft: PictureDraft | null = null
const pictureListeners = new Set<() => void>()

function subscribeToPictures(onChange: () => void) {
  pictureListeners.add(onChange)
  return () => pictureListeners.delete(onChange)
}

export function usePictureDraft() {
  return useSyncExternalStore(subscribeToPictures, () => pictureDraft)
}

export function setPictureDraft(next: PictureDraft | null) {
  // Let go of the links to pictures that are no longer being checked.
  for (const [file, url] of pictureUrls) {
    if (!next?.pictures.includes(file)) {
      URL.revokeObjectURL(url)
      pictureUrls.delete(file)
    }
  }
  pictureDraft = next
  pictureListeners.forEach((listener) => listener())
}

// A link to a picture the patient added, made in the browser and never sent
// anywhere, so the picture can be shown beside its text.
const pictureUrls = new Map<File, string>()

export function pictureUrl(file: File) {
  let url = pictureUrls.get(file)
  if (!url) {
    url = URL.createObjectURL(file)
    pictureUrls.set(file, url)
  }
  return url
}
