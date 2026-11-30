import { describe, expect, it } from 'vitest'

import { getOcrSelectionBounds, selectionRectangle } from '@/utils/ocrSelectionGeometry'

describe('OCR region selection in the image viewer', () => {
  const sourcePage = { x: 400, y: 0, width: 400, height: 200 }
  const selection = selectionRectangle({ x: 40, y: 120 }, { x: 15, y: 95 })

  it.each([
    [0, { width: 200, height: 100 }, { x: 450, y: 50, width: 50, height: 50 }],
    [90, { width: 100, height: 200 }, { x: 450, y: 100, width: 50, height: 50 }],
    [180, { width: 200, height: 100 }, { x: 700, y: 100, width: 50, height: 50 }],
    [270, { width: 100, height: 200 }, { x: 700, y: 50, width: 50, height: 50 }],
  ] as const)('maps a reverse drag on the right half at %i degrees to original pixels', (rotation, size, expected) => {
    const displayedPage = { x: -10, y: 70, ...size }
    expect(getOcrSelectionBounds(selection, displayedPage, sourcePage, rotation)).toEqual(expected)
  })

  it('allows a drag from margins to select an entire odd-width page', () => {
    const oddPage = { x: 400, y: 0, width: 401, height: 252 }
    const screen = { x: 20, y: 15, width: 126, height: 200.5 }
    expect(getOcrSelectionBounds({ x: 0, y: 0, width: 800, height: 600 }, screen, oddPage, 90)).toEqual(oddPage)
  })

  it('rounds a fractional selection outward to include touched source pixels', () => {
    const page = { x: 0, y: 0, width: 100, height: 100 }
    expect(getOcrSelectionBounds({ x: 5.5, y: 3.25, width: 5, height: 5 }, page, page, 0))
      .toEqual({ x: 5, y: 3, width: 6, height: 6 })
  })

  it('ignores clicks, flat rectangles and selections outside the image', () => {
    const page = { x: 30, y: 20, width: 200, height: 100 }
    expect(getOcrSelectionBounds({ x: 50, y: 50, width: 0, height: 0 }, page, sourcePage, 90)).toBeUndefined()
    expect(getOcrSelectionBounds({ x: 50, y: 50, width: 40, height: 0 }, page, sourcePage, 0)).toBeUndefined()
    expect(getOcrSelectionBounds({ x: 0, y: 40, width: 10, height: 30 }, page, sourcePage, 270)).toBeUndefined()
  })
})
