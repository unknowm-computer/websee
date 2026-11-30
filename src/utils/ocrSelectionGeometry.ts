import type { ImageBounds } from '@/types/imageTranslation'
import type { ViewerPoint } from './viewerGeometry'

export function selectionRectangle(start: ViewerPoint, end: ViewerPoint): ImageBounds {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  }
}

/** Convert a screen-space rectangle on the displayed page to original image pixels. */
export function getOcrSelectionBounds(
  selection: ImageBounds,
  displayedPage: ImageBounds,
  sourcePage: ImageBounds,
  rotation: number,
): ImageBounds | undefined {
  if (displayedPage.width <= 0 || displayedPage.height <= 0) return

  function toSourcePoint(x: number, y: number): ViewerPoint {
    const u = Math.max(0, Math.min(1, (x - displayedPage.x) / displayedPage.width))
    const v = Math.max(0, Math.min(1, (y - displayedPage.y) / displayedPage.height))
    let column = u
    let row = v
    switch ((rotation % 360 + 360) % 360) {
      case 90:
        column = v
        row = 1 - u
        break
      case 180:
        column = 1 - u
        row = 1 - v
        break
      case 270:
        column = 1 - v
        row = u
        break
    }
    return { x: sourcePage.x + column * sourcePage.width, y: sourcePage.y + row * sourcePage.height }
  }

  const start = toSourcePoint(selection.x, selection.y)
  const end = toSourcePoint(selection.x + selection.width, selection.y + selection.height)
  const rect = selectionRectangle(start, end)
  if (!rect.width || !rect.height) return
  const x = Math.floor(rect.x)
  const y = Math.floor(rect.y)
  return { x, y, width: Math.ceil(rect.x + rect.width) - x, height: Math.ceil(rect.y + rect.height) - y }
}
