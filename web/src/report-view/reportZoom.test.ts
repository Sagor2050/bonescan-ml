import { describe, expect, test } from 'vitest'
import {
  biggerZoom,
  FIT_TO_PANE,
  smallerZoom,
  ZOOM_STEPS,
  zoomPercent,
} from './reportZoom.ts'

describe('report zoom', () => {
  test('starts by fitting the page to the pane', () => {
    expect(ZOOM_STEPS).toContain(FIT_TO_PANE)
    expect(zoomPercent(FIT_TO_PANE)).toBe('100%')
  })

  test('steps up and down through the sizes', () => {
    expect(biggerZoom(1)).toBe(1.25)
    expect(smallerZoom(1)).toBe(0.75)
    expect(biggerZoom(2)).toBe(2.5)
  })

  test('stops at the smallest and biggest sizes', () => {
    expect(smallerZoom(0.5)).toBe(0.5)
    expect(biggerZoom(3)).toBe(3)
  })

  test('says the size as a whole percentage', () => {
    expect(zoomPercent(1.25)).toBe('125%')
    expect(zoomPercent(0.75)).toBe('75%')
  })
})
