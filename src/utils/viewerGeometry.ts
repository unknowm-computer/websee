export interface ViewerPoint {
  x: number
  y: number
}

export const MIN_VIEWER_SCALE = 0.03
const MAX_VIEWER_SCALE = 16

export function clampScale(value: number, minimum = MIN_VIEWER_SCALE): number {
  return Math.min(MAX_VIEWER_SCALE, Math.max(minimum, value))
}

export function clampPanValue(value: number, limit: number): number {
  return Math.min(limit, Math.max(-limit, value))
}

export function getWheelPanDelta(event: WheelEvent, width: number, height: number): ViewerPoint {
  function normalize(delta: number, pageSize: number): number {
    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return delta * 16
    if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return delta * pageSize
    return delta
  }

  const dx = normalize(event.deltaX, width)
  const dy = normalize(event.deltaY, height)
  return { x: event.shiftKey && dx === 0 ? dy : dx, y: event.shiftKey ? 0 : dy }
}

export function calculateAnchoredPan(
  currentPan: ViewerPoint,
  anchor: ViewerPoint,
  scaleRatio: number,
): ViewerPoint {
  return {
    x: anchor.x - (anchor.x - currentPan.x) * scaleRatio,
    y: anchor.y - (anchor.y - currentPan.y) * scaleRatio,
  }
}
