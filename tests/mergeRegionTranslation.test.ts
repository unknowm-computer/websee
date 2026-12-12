import { describe, expect, it } from 'vitest'
import { mergeRegionTranslation } from '@/services/imageTranslation/mergeRegionTranslation'
import type { ImageTranslationRegion, ImageTranslationResult } from '@/types/imageTranslation'

function region(id: string, x: number, y = 20): ImageTranslationRegion {
  return {
    id, kind: 'free-text', bounds: { x, y, width: 100, height: 40 },
    sourceText: 'Hello', translatedText: '안녕하세요', detectionScore: 1,
  }
}

function result(...regions: ImageTranslationRegion[]): ImageTranslationResult {
  return { itemId: 'page', imageWidth: 800, imageHeight: 600, regions }
}

describe('mergeRegionTranslation', () => {
  it('starts a new result without carrying translations across image IDs', () => {
    const selection = result(region('selection', 250))
    expect(mergeRegionTranslation(undefined, selection)).toEqual(selection)
    expect(mergeRegionTranslation({ ...result(region('old', 50)), itemId: 'other' }, selection)).toEqual(selection)
  })

  it('keeps the existing translations when nothing was translated', () => {
    const existing = result(region('old', 50))
    expect(mergeRegionTranslation(existing, result())).toEqual(existing)
    expect(mergeRegionTranslation(existing, result({ ...region('selection', 50), translatedText: '  ' }))).toEqual(existing)
  })

  it('replaces covered lines but preserves an adjacent bubble and the original input', () => {
    const bubble = { ...region('bubble', 140), kind: 'bubble' as const }
    const existing = result(region('line1', 30), region('line2', 20, 65), bubble)
    const selected = { ...region('selection', 40), bounds: { x: 40, y: 10, width: 110, height: 100 } }
    const merged = mergeRegionTranslation(existing, result(selected))
    expect(merged.regions).toEqual([bubble, selected])
    expect(existing.regions).toHaveLength(3)
  })

  it('normalizes saved coordinates and compares a rotated Vision line as displayed', () => {
    const vertical = { ...region('vertical', -20, 50), rotation: 90 }
    const retained = { ...region('retained', 200), rotation: -5 }
    const existing = { ...result(vertical, retained), imageWidth: 400, imageHeight: 300 }
    const selected = { ...region('selection', 20), bounds: { x: 20, y: 40, width: 80, height: 200 } }
    expect(mergeRegionTranslation(existing, result(selected))).toEqual(result(
      { ...retained, bounds: { x: 400, y: 40, width: 200, height: 80 } },
      selected,
    ))
    expect(retained.bounds.width).toBe(100)
  })

  it('keeps distinct selection IDs and replaces a repeated selection without duplicates', () => {
    const starting = result(region('selection', 10), region('selection-2', 200))
    const third = result(region('selection', 400))
    const merged = mergeRegionTranslation(starting, third)
    expect(new Set(merged.regions.map(r => r.id)).size).toBe(3)
    expect(mergeRegionTranslation(merged, third)).toEqual(merged)
  })
})
