import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// The one Supabase client. It's null when the project isn't configured, as in
// tests and in plain `npm run dev`. See supabase/README.md for running it live.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabase: SupabaseClient | null =
  url && anonKey ? createClient(url, anonKey) : null

export const REPORTS_BUCKET = 'reports'

/** Where a report's original PDF is kept (Plan B.1). */
export function reportFilePath(userId: string, reportId: string) {
  return `${userId}/${reportId}.pdf`
}

/**
 * The folder that keeps a report's pictures, or its one scanned PDF, as the
 * original report (S8.1). It is the report's file_path.
 */
export function reportPicturesFolder(userId: string, reportId: string) {
  return `${userId}/${reportId}`
}

const PICTURE_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'application/pdf': 'pdf',
}

/**
 * Where a scan image attached to a report is kept (S7.1). Scan images have a
 * folder apart from the report's own files, so deleting one never touches them.
 */
export function scanImagePath(
  userId: string,
  reportId: string,
  imageId: string,
  contentType: string,
) {
  return `${userId}/scans/${reportId}/${imageId}.${PICTURE_EXTENSIONS[contentType] ?? 'png'}`
}

/** Where one picture is kept: its page number, then its kind, as in 2.jpg. */
export function reportPicturePath(folder: string, page: number, file: File) {
  return `${folder}/${page}.${PICTURE_EXTENSIONS[file.type] ?? 'png'}`
}
