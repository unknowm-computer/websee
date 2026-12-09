import { describe, expect, it } from 'vitest'

import {
  createTextRegionCandidates,
  removeOverlappingFreeTextCandidates,
  type TextRegionCandidate,
} from '@/services/imageTranslation/comicLayoutDetector'

function createCandidate(
  id: string,
  kind: TextRegionCandidate['kind'],
  x: number,
  detectionScore: number,
): TextRegionCandidate {
  const bounds = { x, y: 10, width: 100, height: 40 }
  return {
    id,
    kind,
    bounds,
    cropBounds: bounds,
    detectionScore,
  }
}

describe('comic layout detector post-processing', () => {
  it('uses separate text bounds for OCR and display when bubble regions are disabled', () => {
    const bubble = { x: 10, y: 10, width: 180, height: 180 }
    const firstLine = { x: 50, y: 50, width: 100, height: 25 }
    const secondLine = { ...firstLine, y: 100 }
    const detections = [
      { label: 0, score: 0.95, bounds: bubble },
      { label: 1, score: 0.91, bounds: firstLine },
      { label: 1, score: 0.89, bounds: secondLine },
    ]

    expect(createTextRegionCandidates(detections, 200, 200, true)).toMatchObject([
      { kind: 'bubble', bounds: bubble },
    ])
    expect(createTextRegionCandidates(detections, 200, 200, false)).toMatchObject([
      { kind: 'free-text', bounds: firstLine, cropBounds: { x: 38, y: 47, width: 124, height: 31 } },
      { kind: 'free-text', bounds: secondLine, cropBounds: { x: 38, y: 97, width: 124, height: 31 } },
    ])
  })

  it('removes overlapping free-text candidates using the higher score', () => {
    const candidates = [
      createCandidate('weaker', 'free-text', 10, 0.7),
      createCandidate('stronger', 'free-text', 14, 0.9),
      createCandidate('separate', 'free-text', 180, 0.6),
    ]

    expect(removeOverlappingFreeTextCandidates(candidates).map((item) => item.id))
      .toEqual(['stronger', 'separate'])
  })

  it('does not remove bubble candidates even when they overlap', () => {
    const candidates = [
      createCandidate('bubble-1', 'bubble', 10, 0.7),
      createCandidate('bubble-2', 'bubble', 14, 0.9),
    ]

    expect(removeOverlappingFreeTextCandidates(candidates).map((item) => item.id))
      .toEqual(['bubble-1', 'bubble-2'])
  })
})
