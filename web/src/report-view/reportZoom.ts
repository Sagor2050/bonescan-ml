// How big the pages of a PDF report are drawn (#115), as a share of the pane's
// width: 1 fits the page to the pane, which is where every report starts.
export const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3]
export const FIT_TO_PANE = 1

/** The next size up, or this one if it's already the biggest. */
export function biggerZoom(zoom: number) {
  return ZOOM_STEPS.find((step) => step > zoom) ?? zoom
}

/** The next size down, or this one if it's already the smallest. */
export function smallerZoom(zoom: number) {
  return ZOOM_STEPS.findLast((step) => step < zoom) ?? zoom
}

/** The size as a percentage of the pane's width, for the patient to read. */
export function zoomPercent(zoom: number) {
  return `${Math.round(zoom * 100)}%`
}
