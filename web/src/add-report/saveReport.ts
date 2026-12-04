import type { SupabaseClient } from '@supabase/supabase-js'
import {
  REPORTS_BUCKET,
  reportFilePath,
  reportPicturePath,
  reportPicturesFolder,
  supabase,
} from '../account/supabase.ts'
import type { DraftReport } from './draftReport.ts'

export type ExamDateChoice = {
  examDate: string
  source: 'report' | 'patient'
}

/**
 * Save a confirmed report (Plan B.3: Confirmed): the original file, then the report,
 * then its findings. If any step fails, the earlier ones are undone, so a report is
 * never left half saved. Returns the new report's id.
 */
export async function saveReport(
  draft: DraftReport,
  examDate: ExamDateChoice,
  client: SupabaseClient | null = supabase,
): Promise<string> {
  if (!client) throw new Error('Saving reports is not set up yet.')
  const {
    data: { user },
    error: userError,
  } = await client.auth.getUser()
  if (userError || !user) throw new Error('Sign in to save your report.')

  const id = crypto.randomUUID()
  const files = client.storage.from(REPORTS_BUCKET)
  // Each original file and where it goes: the PDF, or the pictures in page order.
  let filePath = ''
  let uploads: { path: string; file: File }[] = []
  if (draft.source === 'pictures') {
    filePath = reportPicturesFolder(user.id, id)
    uploads = draft.pictures.map((file, index) => ({
      path: reportPicturePath(filePath, index + 1, file),
      file,
    }))
  } else if (draft.file) {
    filePath = reportFilePath(user.id, id)
    uploads = [{ path: filePath, file: draft.file }]
  }
  const uploaded: string[] = []

  async function undo() {
    await client!.from('reports').delete().eq('id', id)
    if (uploaded.length > 0) await files.remove(uploaded)
  }

  for (const { path, file } of uploads) {
    const { error } = await files.upload(path, file, {
      contentType: file.type || 'application/pdf',
      upsert: false,
    })
    if (error) {
      // No report row exists yet, so only the pictures already sent go.
      if (uploaded.length > 0) await files.remove(uploaded)
      throw new Error('Your report could not be saved. Please try again.')
    }
    uploaded.push(path)
  }

  const { error: reportError } = await client.from('reports').insert({
    id,
    source: draft.source,
    file_path: filePath,
    raw_text: draft.text,
    exam_date: examDate.examDate,
    exam_date_source: examDate.source,
  })
  if (reportError) {
    await undo()
    throw new Error('Your report could not be saved. Please try again.')
  }

  if (draft.findings.length > 0) {
    const { error: findingsError } = await client.from('findings').insert(
      draft.findings.map(({ key: _key, ...finding }, position) => ({
        ...finding,
        report_id: id,
        position,
      })),
    )
    if (findingsError) {
      await undo()
      throw new Error('Your report could not be saved. Please try again.')
    }
  }
  return id
}
