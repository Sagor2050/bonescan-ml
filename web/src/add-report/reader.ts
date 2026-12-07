import { isAuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../account/supabase.ts'
import {
  isRefusal,
  parseOcrResponse,
  parseReadResponse,
} from '../findings/parse.ts'
import type { OcrResponse, ReadResponse, Refusal } from '../findings/types.ts'

const READER_URL =
  (import.meta.env.VITE_READER_URL as string | undefined) ??
  'http://localhost:8000'

export type ReportInput = { file: File } | { text: string }

type Result<T> =
  | { kind: 'read'; response: T }
  | { kind: 'refused'; refusal: Refusal }
  | { kind: 'failed'; message: string }

export type ReadResult = Result<ReadResponse>
export type OcrResult = Result<OcrResponse>

const CANT_REACH =
  "We couldn't reach the service that reads reports. Please try again in a minute."
const SIGN_IN_AGAIN = 'Please sign in again, then add your report.'
const NOT_WORKING =
  "The service that reads reports isn't working right now, so your report wasn't read. Signing in again won't help. Please try again later."
const PICTURES_NOT_WORKING =
  "We can't read pictures right now, so your report wasn't read. Please try again later, or paste the report text instead."

// The reader refuses with a 401 when a sign-in has ended, and also when its own
// settings stop it from checking sign-ins (#86). Only Supabase can tell these
// apart, and only the first is something the patient can fix.
async function whyTheReaderRefused(client: SupabaseClient | null) {
  if (!client) return SIGN_IN_AGAIN
  const { data, error } = await client.auth.getUser()
  if (data.user) return NOT_WORKING
  return isAuthRetryableFetchError(error) ? CANT_REACH : SIGN_IN_AGAIN
}

// Send a form to the reader and sort out what came back. `parse` checks a
// successful response, and throws if it's in the wrong format.
async function send<T>(
  path: '/read' | '/ocr',
  form: FormData,
  parse: (body: unknown) => T,
  client: SupabaseClient | null,
): Promise<Result<T>> {
  const headers: Record<string, string> = {}
  const token = (await client?.auth.getSession())?.data.session?.access_token
  if (token) headers.Authorization = `Bearer ${token}`

  let response: Response
  try {
    response = await fetch(`${READER_URL}${path}`, {
      method: 'POST',
      headers,
      body: form,
    })
  } catch {
    return { kind: 'failed', message: CANT_REACH }
  }

  if (response.status === 401) {
    return { kind: 'failed', message: await whyTheReaderRefused(client) }
  }
  // Only /ocr answers 503, when the reader can't run Tesseract.
  if (path === '/ocr' && response.status === 503) {
    return { kind: 'failed', message: PICTURES_NOT_WORKING }
  }
  try {
    const body: unknown = await response.json()
    if (response.status === 422 && isRefusal(body)) {
      return { kind: 'refused', refusal: body }
    }
    if (response.ok) {
      return { kind: 'read', response: parse(body) }
    }
  } catch {
    return { kind: 'failed', message: CANT_REACH }
  }
  return { kind: 'failed', message: CANT_REACH }
}

/** Send a report to the reader, which returns proposed findings and forgets it. */
export async function readReport(
  input: ReportInput,
  client: SupabaseClient | null = supabase,
): Promise<ReadResult> {
  const form = new FormData()
  if ('file' in input) form.append('file', input.file)
  else form.append('text', input.text)
  return send('/read', form, parseReadResponse, client)
}

/**
 * Send pictures of a report, or one scanned PDF, in page order (S8.1). The
 * reader returns the text on each page and forgets them. It picks out no
 * findings: the patient checks the text first.
 */
export async function readPictures(
  pictures: File[],
  client: SupabaseClient | null = supabase,
): Promise<OcrResult> {
  const form = new FormData()
  for (const picture of pictures) form.append('file', picture)
  return send('/ocr', form, parseOcrResponse, client)
}
