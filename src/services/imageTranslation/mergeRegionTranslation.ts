import type { ImageBounds, ImageTranslationRegion, ImageTranslationResult } from '@/types/imageTranslation'
import { mapBoundsToDisplay } from './detectorGeometry'

function displayedBounds({ bounds, rotation }: ImageTranslationRegion): ImageBounds {
  if (!rotation) return bounds
  // Vision 글줄은 회전 전의 직사각형으로 저장되므로 화면에 표시되는 범위를 비교한다.
  const radians = rotation * Math.PI / 180
  const cos = Math.abs(Math.cos(radians))
  const sin = Math.abs(Math.sin(radians))
  const width = bounds.width * cos + bounds.height * sin
  const height = bounds.height * cos + bounds.width * sin
  return {
    x: bounds.x + (bounds.width - width) / 2,
    y: bounds.y + (bounds.height - height) / 2,
    width,
    height,
  }
}

function coversRegion(selection: ImageBounds, region: ImageBounds): boolean {
  const width = Math.min(selection.x + selection.width, region.x + region.width) - Math.max(selection.x, region.x)
  const height = Math.min(selection.y + selection.height, region.y + region.height) - Math.max(selection.y, region.y)
  // 여러 글줄을 한 번에 다시 번역하되 가장자리만 걸친 이웃 영역은 보존한다.
  return width > 0 && height > 0 && width * height >= region.width * region.height * 0.5
}

export function mergeRegionTranslation(
  existing: ImageTranslationResult | undefined,
  selection: ImageTranslationResult,
): ImageTranslationResult {
  if (!existing || existing.itemId !== selection.itemId) return selection
  const selected = selection.regions[0]
  if (!selected?.translatedText.trim()) return existing

  const source = { width: existing.imageWidth, height: existing.imageHeight }
  const target = { width: selection.imageWidth, height: selection.imageHeight }
  const regions = existing.regions.map(region => ({
    ...region,
    bounds: mapBoundsToDisplay(region.bounds, source, target, region.rotation === undefined),
  })).filter(region => !coversRegion(selected.bounds, displayedBounds(region)))

  const ids = new Set(regions.map(region => region.id))
  let id = selected.id
  let suffix = 2
  while (ids.has(id)) id = `${selected.id}-${suffix++}`
  return { ...selection, regions: [...regions, { ...selected, id }] }
}
