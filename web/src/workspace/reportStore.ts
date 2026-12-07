import type { SupabaseClient } from '@supabase/supabase-js'
import { REPORTS_BUCKET, supabase } from '../account/supabase.ts'
import type { DraftFinding } from '../add-report/draftReport.ts'
import { sameFracture } from '../add-report/findingEdits.ts'
import {
  demoReportFiles,
  isDemo,
  loadDemoReport,
} from '../demo/demoReport.ts'
import type { Finding } from '../findings/types.ts'
import { removeScanImageFiles } from './scanImages.ts'

// A confirmed report and its findings as the database holds them (Plan B.1).
// Only a confirmed report ever reaches the model (Plan B.3).
export type SavedFinding = Finding & {
  id: string
  report_id: string
  position: number
}

export type SavedReport = {
  id: string
  source: 'pdf' | 'pasted' | 'pictures'
  /** The PDF's path, or for pictures the folder that holds them (S8.1). */
  file_path: string
  raw_text: string
  exam_date: string
  exam_date_source: 'report' | 'patient'
  added_at: string
  findings: SavedFinding[]
  // Only on a report someone shared (S10.3). Its file comes from the share link,
  // and its file_path is left empty, because that path names the owner's account.
  shared?: SharedFiles
}

export type SharedFiles = {
  confirmed: boolean
  fileUrl: string | null
  scanImageUrls: string[]
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The fictional reports in sampleReports.ts exist only in development. Production
// builds leave them out.
export function isSample(id: string) {
  return import.meta.env.DEV && id.startsWith('sample-')
}

// Row-level security limits these to the signed-in account's own rows (NFR8), so
// the queries don't filter by user.
export async function loadReport(id: string): Promise<SavedReport | null> {
  // The quick demo's report, under the guest's own sign-in (S11.1).
  if (isDemo(id)) return loadDemoReport()
  if (isSample(id)) {
    const { loadSampleReport } = await import('./sampleReports.ts')
    return loadSampleReport(id)
  }
  if (!supabase || !UUID.test(id)) return null

  const { data, error } = await supabase
    .from('reports')
    .select('*, findings(*)')
    .eq('id', id)
    .order('position', { referencedTable: 'findings' })
    .maybeSingle()
  if (error) throw new Error('The report could not be loaded.')
  return data as SavedReport | null
}

// Exam date first, oldest first. Reports with the same exam date keep the order
// they were added (S5.1). The added time is never the main order, so a report
// added later with an earlier exam takes its place by exam date.
export function inExamOrder(reports: SavedReport[]) {
  return [...reports].sort(
    (a, b) =>
      a.exam_date.localeCompare(b.exam_date) ||
      a.added_at.localeCompare(b.added_at),
  )
}

export async function loadReports(): Promise<SavedReport[]> {
  if (!supabase) {
    if (!import.meta.env.DEV) return []
    const { loadSampleReports } = await import('./sampleReports.ts')
    return inExamOrder(await loadSampleReports())
  }

  const { data, error } = await supabase
    .from('reports')
    .select('*, findings(*)')
    .order('exam_date')
    .order('added_at')
    .order('position', { referencedTable: 'findings' })
  if (error) throw new Error('Your reports could not be loaded.')
  return inExamOrder(data as SavedReport[])
}

// The original PDF, exactly as it was added (NFR4).
export async function loadReportPdf(report: SavedReport): Promise<ArrayBuffer> {
  if (report.shared) {
    if (!report.shared.fileUrl) throw new Error('The report could not be loaded.')
    const response = await fetch(report.shared.fileUrl, {
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok) throw new Error('The report could not be loaded.')
    return response.arrayBuffer()
  }
  if (isDemo(report.id)) {
    const { file } = await demoReportFiles(report)
    if (!file) throw new Error('The report could not be loaded.')
    return file.arrayBuffer()
  }
  if (isSample(report.id)) {
    const { loadSamplePdf } = await import('./sampleReports.ts')
    return loadSamplePdf(report.file_path)
  }
  if (!supabase) throw new Error('The report could not be loaded.')

  const { data, error } = await supabase.storage
    .from(REPORTS_BUCKET)
    .download(report.file_path)
  if (error) throw new Error('The report could not be loaded.')
  return data.arrayBuffer()
}

/** One original picture of a report, or its one scanned PDF (S8.1). */
export type ReportPicture = { page: number; name: string; blob: Blob }

// The pictures a report was added from, exactly as added, in page order. Each
// is named for its page, as in 2.jpg.
export async function loadReportPictures(
  report: SavedReport,
): Promise<ReportPicture[]> {
  const failed = new Error('The pictures of your report could not be loaded.')
  if (isDemo(report.id)) {
    const { pictures } = await demoReportFiles(report).catch(() => {
      throw failed
    })
    if (pictures.length === 0) throw failed
    return pictures.map((file, index) => ({
      page: index + 1,
      name: file.name,
      blob: file,
    }))
  }
  if (!supabase || report.source !== 'pictures') throw failed
  const files = supabase.storage.from(REPORTS_BUCKET)
  const { data: listed, error } = await files.list(report.file_path, {
    limit: 100,
  })
  if (error) throw failed

  const pages = listed
    .map((file) => ({ name: file.name, page: Number.parseInt(file.name, 10) }))
    .filter(({ page }) => Number.isInteger(page) && page > 0)
    .sort((a, b) => a.page - b.page)
  return Promise.all(
    pages.map(async ({ name, page }) => {
      const { data, error: downloadError } = await files.download(
        `${report.file_path}/${name}`,
      )
      if (downloadError) throw failed
      return { page, name, blob: data }
    }),
  )
}

// Deletes a report for good (S1.3). The file goes first: if that fails, the row
// is still there to try again from. The other way round could leave the file
// online with nothing pointing to it (NFR10). The database removes the findings
// along with the report.
export async function deleteReport(
  report: Pick<SavedReport, 'id' | 'file_path' | 'source'>,
  client: SupabaseClient | null = supabase,
): Promise<void> {
  const failed = new Error('The report could not be deleted.')
  if (!client) throw failed

  // Its scan images go first (S1.3). The database removes their rows with it.
  await removeScanImageFiles(report.id, client, failed)

  if (report.file_path && report.source === 'pictures') {
    // Every picture in the report's folder, then a check that none are left.
    const folder = report.file_path
    const files = client.storage.from(REPORTS_BUCKET)
    const { data: inFolder, error: listError } = await files.list(folder, {
      limit: 100,
    })
    if (listError) throw failed
    if (inFolder.length > 0) {
      const { error } = await files.remove(
        inFolder.map((file) => `${folder}/${file.name}`),
      )
      if (error) throw failed
      const { data: left, error: checkError } = await files.list(folder, {
        limit: 100,
      })
      if (checkError || left.length > 0) throw failed
    }
  } else if (report.file_path) {
    const files = client.storage.from(REPORTS_BUCKET)
    const { error } = await files.remove([report.file_path])
    if (error) throw failed

    // Storage reports no error when the access rules stop a delete, so check
    // that the file has gone.
    const slash = report.file_path.lastIndexOf('/')
    const folder = report.file_path.slice(0, slash)
    const name = report.file_path.slice(slash + 1)
    const { data: left, error: listError } = await files.list(folder, {
      search: name,
    })
    if (listError || left.some((file) => file.name === name)) throw failed
  }

  // The same goes for the row, so count what was deleted.
  const { data, error } = await client
    .from('reports')
    .delete()
    .eq('id', report.id)
    .select('id')
  if (error || data.length === 0) throw failed
}

// What changed in a report's findings, so only those rows are written. An existing
// finding keeps its id as its key in the editor. The report's wording is never
// among the changes (NFR4), and the database refuses it anyway.
export function findingChanges(
  reportId: string,
  before: SavedFinding[],
  after: DraftFinding[],
) {
  const known = new Map(before.map((finding) => [finding.id, finding]))
  const kept = new Set(after.map((finding) => finding.key))
  const added: (Finding & { report_id: string; position: number })[] = []
  const updated: { id: string; fields: Partial<SavedFinding> }[] = []

  after.forEach(({ key, ...finding }, position) => {
    const was = known.get(key)
    if (!was) {
      added.push({ ...finding, report_id: reportId, position })
      return
    }
    const fields: Partial<SavedFinding> = {}
    if (finding.bone !== was.bone) fields.bone = finding.bone
    if (finding.side !== was.side) fields.side = finding.side
    if (finding.part.join() !== was.part.join()) fields.part = finding.part
    if (finding.status !== was.status) fields.status = finding.status
    if (finding.entered_by_patient !== was.entered_by_patient) {
      fields.entered_by_patient = finding.entered_by_patient
    }
    if (position !== was.position) fields.position = position
    if (Object.keys(fields).length > 0) updated.push({ id: key, fields })
  })

  return {
    added,
    updated,
    removed: before.filter(({ id }) => !kept.has(id)).map(({ id }) => id),
  }
}

export type ReportChanges = { examDate: string; findings: DraftFinding[] }

// Saves a patient's corrections to a confirmed report (S1.2, S2.3). The original
// report isn't touched (NFR4). Removing comes last, so a failure partway can't lose
// a finding. The database holds each fracture once (#111), so a removed finding the
// patient entered again is removed first, and changes come before additions, since
// a change can free a fracture. Row-level security reports no error when it stops a
// write, so each write counts the rows it changed.
export async function saveReportChanges(
  report: SavedReport,
  changes: ReportChanges,
  client: SupabaseClient | null = supabase,
): Promise<void> {
  if (isSample(report.id)) {
    const { changeSampleReport } = await import('./sampleReports.ts')
    changeSampleReport(report, changes)
    return
  }
  const failed = new Error(
    'Your changes could not all be saved. Please check this report and try again.',
  )
  if (!client) throw failed

  const { added, updated, removed } = findingChanges(
    report.id,
    report.findings,
    changes.findings,
  )

  async function remove(ids: string[]) {
    if (ids.length === 0) return
    const { data, error } = await client!
      .from('findings')
      .delete()
      .in('id', ids)
      .select('id')
    if (error || data.length !== ids.length) throw failed
  }

  const reentered = new Set(
    report.findings
      .filter(({ id }) => removed.includes(id))
      .filter((was) => changes.findings.some((now) => sameFracture(now, was)))
      .map(({ id }) => id),
  )
  await remove([...reentered])
  for (const { id, fields } of updated) {
    const { data, error } = await client
      .from('findings')
      .update(fields)
      .eq('id', id)
      .select('id')
    if (error || data.length === 0) throw failed
  }
  if (added.length > 0) {
    const { error } = await client.from('findings').insert(added)
    if (error) throw failed
  }
  await remove(removed.filter((id) => !reentered.has(id)))
  if (changes.examDate !== report.exam_date) {
    const { data, error } = await client
      .from('reports')
      .update({ exam_date: changes.examDate, exam_date_source: 'patient' })
      .eq('id', report.id)
      .select('id')
    if (error || data.length === 0) throw failed
  }
}
