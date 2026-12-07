import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, test, vi } from 'vitest'
import {
  attachProblem,
  attachScanImages,
  labelScanImage,
  removeScanImage,
  scanImageType,
} from './scanImages.ts'

const USER_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const REPORT_ID = '11111111-2222-3333-4444-555555555555'

const png = (name = 'xray.png', size = 10) =>
  new File([new Uint8Array(size)], name, { type: 'image/png' })

// A stand-in for the parts of Supabase scan images use. Records each step and
// every table touched, so a test can show findings are never touched.
function fakeClient({
  uploadFails = [] as number[],
  insertFails = [] as number[],
  left = [] as { name: string }[],
  deleted = [{ id: 'img' }] as { id: string }[],
} = {}) {
  const steps: string[] = []
  const tables: string[] = []
  let uploads = 0
  let inserts = 0
  const storage = {
    upload: vi.fn(async (path: string, _file: File, options: { contentType: string }) => {
      uploads += 1
      steps.push(`upload ${path} as ${options.contentType}`)
      return { error: uploadFails.includes(uploads) ? new Error('no') : null }
    }),
    remove: vi.fn(async (paths: string[]) => {
      steps.push(`remove ${paths.join(', ')}`)
      return { error: null }
    }),
    list: vi.fn(async () => {
      steps.push('check file')
      return { data: left, error: null }
    }),
  }
  const client = {
    auth: {
      getUser: async () => ({ data: { user: { id: USER_ID } }, error: null }),
    },
    storage: { from: () => storage },
    from: (table: string) => {
      tables.push(table)
      return {
        insert: (row: Record<string, unknown>) => ({
          select: () => ({
            single: async () => {
              inserts += 1
              steps.push(`insert ${row.file_name}`)
              return insertFails.includes(inserts)
                ? { data: null, error: new Error('no') }
                : { data: { ...row, added_at: 'now' }, error: null }
            },
          }),
        }),
        delete: () => ({
          eq: () => ({
            select: async () => {
              steps.push('delete row')
              return { data: deleted, error: null }
            },
          }),
        }),
      }
    },
  }
  return { client: client as unknown as SupabaseClient, steps, tables, storage }
}

describe('what can be attached', () => {
  test.each([
    ['image/jpeg', 'a.jpg', 'image/jpeg'],
    ['image/png', 'a.png', 'image/png'],
    ['application/pdf', 'a.pdf', 'application/pdf'],
    ['', 'a.JPEG', 'image/jpeg'],
    ['image/gif', 'a.gif', null],
    ['application/dicom', 'a.dcm', null],
  ])('a %s file named %s is %s', (type, name, expected) => {
    expect(scanImageType(new File(['x'], name, { type }))).toBe(expected)
  })

  test('each file can be up to 20 MB', () => {
    expect(attachProblem([png('a.png', 20 * 1024 * 1024)], 0)).toBeNull()
    expect(attachProblem([png('a.png', 20 * 1024 * 1024 + 1)], 0)).toContain('20 MB')
  })

  test('a report can have up to 10', () => {
    expect(attachProblem([png(), png()], 8)).toBeNull()
    expect(attachProblem([png(), png()], 9)).toContain('attach 1 more')
    expect(attachProblem([png()], 10)).toContain('Remove one')
  })
})

describe('attachScanImages', () => {
  test('saves each file, then its row, in the scans folder', async () => {
    const { client, steps, tables } = fakeClient()
    const { attached, failed } = await attachScanImages(
      REPORT_ID,
      [png('front.png'), new File(['%PDF-'], 'side.pdf', { type: 'application/pdf' })],
      0,
      client,
    )
    expect(failed).toBe(0)
    expect(attached.map((image) => image.file_name)).toEqual(['front.png', 'side.pdf'])
    expect(steps[0]).toMatch(
      new RegExp(`^upload ${USER_ID}/scans/${REPORT_ID}/[0-9a-f-]{36}\\.png as image/png$`),
    )
    expect(steps[1]).toBe('insert front.png')
    expect(steps[2]).toMatch(/\.pdf as application\/pdf$/)
    expect(attached[0].file_path).toBe(steps[0].split(' ')[1])
    // Attaching never touches findings, so no marker can change (Requirements 3.2).
    expect(tables).toEqual(['scan_images', 'scan_images'])
  })

  test('a file whose row can’t be saved is removed again', async () => {
    const { client, steps } = fakeClient({ insertFails: [2] })
    const { attached, failed } = await attachScanImages(
      REPORT_ID,
      [png('a.png'), png('b.png')],
      0,
      client,
    )
    expect(attached).toHaveLength(1)
    expect(failed).toBe(1)
    expect(steps.at(-1)).toMatch(/^remove .*\/scans\//)
  })

  test('says so when nothing could be attached', async () => {
    const { client } = fakeClient({ uploadFails: [1] })
    await expect(attachScanImages(REPORT_ID, [png()], 0, client)).rejects.toThrow(
      'could not be attached',
    )
  })

  test('refuses before sending anything when there would be more than 10', async () => {
    const { client, steps } = fakeClient()
    await expect(attachScanImages(REPORT_ID, [png()], 10, client)).rejects.toThrow()
    expect(steps).toEqual([])
  })
})

describe('removeScanImage', () => {
  const image = { id: 'img', file_path: `${USER_ID}/scans/${REPORT_ID}/img.png` }

  test('removes the file, checks it has gone, then the row', async () => {
    const { client, steps, tables } = fakeClient()
    await removeScanImage(image, client)
    expect(steps).toEqual([`remove ${image.file_path}`, 'check file', 'delete row'])
    expect(tables).toEqual(['scan_images'])
  })

  test('keeps the row when the file is still there', async () => {
    const { client, steps } = fakeClient({ left: [{ name: 'img.png' }] })
    await expect(removeScanImage(image, client)).rejects.toThrow()
    expect(steps).not.toContain('delete row')
  })

  test('fails when the database removed nothing', async () => {
    const { client } = fakeClient({ deleted: [] })
    await expect(removeScanImage(image, client)).rejects.toThrow()
  })
})

describe('labelScanImage', () => {
  function labelClient(result: { data: unknown; error: Error | null }) {
    const calls: unknown[] = []
    const client = {
      from: (table: string) => {
        calls.push(table)
        return {
          update: (row: unknown) => {
            calls.push(row)
            return {
              eq: (column: string, value: string) => {
                calls.push([column, value])
                return { select: () => ({ single: async () => result }) }
              },
            }
          },
        }
      },
    }
    return { client: client as unknown as SupabaseClient, calls }
  }

  test('saves only the view, on that scan image, and never touches findings', async () => {
    const saved = { id: 'img', view: 'lateral' }
    const { client, calls } = labelClient({ data: saved, error: null })
    expect(await labelScanImage({ id: 'img' }, 'lateral', client)).toEqual(saved)
    expect(calls).toEqual(['scan_images', { view: 'lateral' }, ['id', 'img']])
  })

  test('clearing the label saves an empty view', async () => {
    const { client, calls } = labelClient({ data: { id: 'img', view: null }, error: null })
    await labelScanImage({ id: 'img' }, null, client)
    expect(calls[1]).toEqual({ view: null })
  })

  test('says so when the view could not be saved', async () => {
    const { client } = labelClient({ data: null, error: new Error('no') })
    await expect(labelScanImage({ id: 'img' }, 'front', client)).rejects.toThrow(
      "couldn't save the view",
    )
  })
})
