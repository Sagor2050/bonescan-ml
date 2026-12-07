import type { SupabaseClient } from '@supabase/supabase-js'
import {
  REPORTS_BUCKET,
  scanImagePath,
  supabase,
} from '../account/supabase.ts'
import type { ImageView } from './imageViews.ts'

// Scan images the patient attaches to a report (S7.1). They are for comparing
// with the model and are shown exactly as added (NFR4). They never place, move,
// or remove a marker (Requirements 3.2), so nothing here reads or writes
// findings.

export const MAX_SCAN_IMAGES = 10
export const MAX_SCAN_IMAGE_BYTES = 20 * 1024 * 1024
export const SCAN_IMAGE_TYPES = ['image/jpeg', 'image/png', 'application/pdf']

export type ScanImage = {
  id: string
  report_id: string
  file_path: string
  file_name: string
  content_type: 'image/jpeg' | 'image/png' | 'application/pdf'
  added_at: string
  // The view the patient says the image shows (S7.2), or null if not labeled.
  view: ImageView | null
}

const EXTENSION_TYPES: Record<string, ScanImage['content_type']> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  pdf: 'application/pdf',
}

/** The file's kind, from its type or, when the browser gives none, its name. */
export function scanImageType(file: File): ScanImage['content_type'] | null {
  if (SCAN_IMAGE_TYPES.includes(file.type)) {
    return file.type as ScanImage['content_type']
  }
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  return file.type === '' ? (EXTENSION_TYPES[extension] ?? null) : null
}

/** Why some of these files can't be attached, or null if all of them can. */
export function attachProblem(files: File[], alreadyAttached: number) {
  if (files.some((file) => scanImageType(file) === null)) {
    return 'Scan images can be JPEG, PNG, or PDF files.'
  }
  if (files.some((file) => file.size > MAX_SCAN_IMAGE_BYTES)) {
    return 'Each scan image can be up to 20 MB.'
  }
  if (alreadyAttached + files.length > MAX_SCAN_IMAGES) {
    const left = MAX_SCAN_IMAGES - alreadyAttached
    return left > 0
      ? `A report can have up to ${MAX_SCAN_IMAGES} scan images. You can attach ${left} more.`
      : `A report can have up to ${MAX_SCAN_IMAGES} scan images. Remove one to attach another.`
  }
  return null
}

const NOT_SET_UP = 'Scan images are not set up yet.'

// Row-level security limits these to the signed-in account's own reports (NFR8).
export async function loadScanImages(
  reportId: string,
  client: SupabaseClient | null = supabase,
): Promise<ScanImage[]> {
  if (!client) return []
  const { data, error } = await client
    .from('scan_images')
    .select('*')
    .eq('report_id', reportId)
    .order('added_at')
  if (error) throw new Error('Your scan images could not be loaded.')
  return data as ScanImage[]
}

/** Every scan image in the account, oldest first, for reports by bone (S7.3). */
export async function loadAllScanImages(
  client: SupabaseClient | null = supabase,
): Promise<ScanImage[]> {
  if (!client) return []
  const { data, error } = await client
    .from('scan_images')
    .select('*')
    .order('added_at')
  if (error) throw new Error('Your scan images could not be loaded.')
  return data as ScanImage[]
}

export async function downloadScanImage(
  image: ScanImage,
  client: SupabaseClient | null = supabase,
): Promise<Blob> {
  if (!client) throw new Error(NOT_SET_UP)
  const { data, error } = await client.storage
    .from(REPORTS_BUCKET)
    .download(image.file_path)
  if (error) throw new Error('This scan image could not be loaded.')
  return data
}

/**
 * Attach scan images to a report, in the order given. Each file is saved, then
 * its row, so a row never points to a missing file. If a row can't be saved,
 * its file is removed again. Returns the images attached before any failure,
 * and throws only if none were.
 */
export async function attachScanImages(
  reportId: string,
  files: File[],
  alreadyAttached: number,
  client: SupabaseClient | null = supabase,
): Promise<{ attached: ScanImage[]; failed: number }> {
  if (!client) throw new Error(NOT_SET_UP)
  const problem = attachProblem(files, alreadyAttached)
  if (problem) throw new Error(problem)
  const {
    data: { user },
    error: userError,
  } = await client.auth.getUser()
  if (userError || !user) throw new Error('Sign in to attach scan images.')

  const storage = client.storage.from(REPORTS_BUCKET)
  const attached: ScanImage[] = []
  let failed = 0
  for (const file of files) {
    const id = crypto.randomUUID()
    const contentType = scanImageType(file) as ScanImage['content_type']
    const path = scanImagePath(user.id, reportId, id, contentType)
    const { error: uploadError } = await storage.upload(path, file, {
      contentType,
      upsert: false,
    })
    if (uploadError) {
      failed += 1
      continue
    }
    const { data, error } = await client
      .from('scan_images')
      .insert({
        id,
        report_id: reportId,
        file_path: path,
        file_name: file.name,
        content_type: contentType,
      })
      .select()
      .single()
    if (error) {
      await storage.remove([path])
      failed += 1
      continue
    }
    attached.push(data as ScanImage)
  }
  if (attached.length === 0) {
    throw new Error('Your scan images could not be attached. Please try again.')
  }
  return { attached, failed }
}

/**
 * Label a scan image with the view it shows, or clear the label (S7.2). The
 * label is the only thing about a scan image that can change.
 */
export async function labelScanImage(
  image: Pick<ScanImage, 'id'>,
  view: ImageView | null,
  client: SupabaseClient | null = supabase,
): Promise<ScanImage> {
  const failed = new Error("We couldn't save the view. Please try again.")
  if (!client) throw failed
  const { data, error } = await client
    .from('scan_images')
    .update({ view })
    .eq('id', image.id)
    .select()
    .single()
  if (error || !data) throw failed
  return data as ScanImage
}

/**
 * Remove a scan image for good. The file goes first, and is checked to be gone,
 * so a failure leaves the row to try again from (NFR10).
 */
export async function removeScanImage(
  image: Pick<ScanImage, 'id' | 'file_path'>,
  client: SupabaseClient | null = supabase,
): Promise<void> {
  const failed = new Error('The scan image could not be removed.')
  if (!client) throw failed
  const storage = client.storage.from(REPORTS_BUCKET)
  await removeFilesChecked(storage, [image.file_path], failed)

  const { data, error } = await client
    .from('scan_images')
    .delete()
    .eq('id', image.id)
    .select('id')
  if (error || data.length === 0) throw failed
}

/**
 * Remove every scan image file of a report, before the report itself is
 * deleted. The database removes the rows along with the report.
 */
export async function removeScanImageFiles(
  reportId: string,
  client: SupabaseClient,
  failed: Error,
): Promise<void> {
  const { data, error } = await client
    .from('scan_images')
    .select('file_path')
    .eq('report_id', reportId)
  if (error) throw failed
  const paths = (data as { file_path: string }[]).map((row) => row.file_path)
  if (paths.length === 0) return
  await removeFilesChecked(client.storage.from(REPORTS_BUCKET), paths, failed)
}

type Storage = ReturnType<SupabaseClient['storage']['from']>

// Storage reports no error when access rules stop a delete, so check that each
// file has gone.
async function removeFilesChecked(storage: Storage, paths: string[], failed: Error) {
  const { error } = await storage.remove(paths)
  if (error) throw failed
  for (const path of paths) {
    const slash = path.lastIndexOf('/')
    const { data: left, error: listError } = await storage.list(
      path.slice(0, slash),
      { search: path.slice(slash + 1) },
    )
    if (listError || left.some((file) => file.name === path.slice(slash + 1))) {
      throw failed
    }
  }
}
