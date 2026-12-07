import { useCallback, useEffect, useState } from 'react'
import { isDemo } from '../demo/demoReport.ts'
import { isSample, type SavedReport } from './reportStore.ts'
import { loadScanImages, type ScanImage } from './scanImages.ts'

export type ScanImagesState =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; images: ScanImage[] }

/** A report's scan images, kept by the report screen so its tab can count them. */
export function useScanImages(report: SavedReport) {
  const [loaded, setLoaded] = useState<{
    reportId: string
    state: ScanImagesState
  } | null>(null)

  useEffect(() => {
    let current = true
    if (isSample(report.id) || isDemo(report.id)) {
      // The fictional samples in development, and the quick demo (S11.1), have
      // nowhere to keep images.
      Promise.resolve().then(() => {
        if (current) {
          setLoaded({ reportId: report.id, state: { status: 'ready', images: [] } })
        }
      })
      return () => {
        current = false
      }
    }
    loadScanImages(report.id).then(
      (images) => {
        if (current) {
          setLoaded({ reportId: report.id, state: { status: 'ready', images } })
        }
      },
      () => {
        if (current) setLoaded({ reportId: report.id, state: { status: 'failed' } })
      },
    )
    return () => {
      current = false
    }
  }, [report.id])

  const state: ScanImagesState =
    loaded?.reportId === report.id ? loaded.state : { status: 'loading' }

  const setImages = useCallback(
    (change: (images: ScanImage[]) => ScanImage[]) =>
      setLoaded((previous) =>
        previous?.state.status === 'ready'
          ? {
              reportId: previous.reportId,
              state: { status: 'ready', images: change(previous.state.images) },
            }
          : previous,
      ),
    [],
  )

  return { state, setImages }
}
