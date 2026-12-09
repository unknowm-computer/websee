import type { RecognizedTextRegion } from '@/types/imageTranslation'

interface Column {
  index: number
  centerX: number
  thickness: number
  left: number
  right: number
  top: number
  bottom: number
}

function getColumn(region: RecognizedTextRegion, index: number): Column | undefined {
  if (region.kind !== 'free-text' || !/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(region.sourceText)) return
  const { x, y, width, height } = region.bounds
  const angle = Math.abs(region.rotation ?? 0)
  // Vision은 회전 전의 글줄과 각도를, 영역 감지기는 이미지에 정렬된 사각형을 반환한다.
  const sideways = Math.abs(angle - 90) <= 20
  const upright = Math.min(angle, 180 - angle) <= 20
  if (!(sideways && width >= height) && !(upright && height >= width * 1.7)) return

  const radians = angle * Math.PI / 180
  const cos = Math.abs(Math.cos(radians))
  const sin = Math.abs(Math.sin(radians))
  const halfWidth = (width * cos + height * sin) / 2
  const halfHeight = (width * sin + height * cos) / 2
  const centerX = x + width / 2
  const centerY = y + height / 2
  return {
    index, centerX, thickness: sideways ? height : width,
    left: centerX - halfWidth, right: centerX + halfWidth,
    top: centerY - halfHeight, bottom: centerY + halfHeight,
  }
}

interface ColumnGroup {
  columns: Column[]
  commonTop: number
  commonBottom: number
}

function neighborDistance(group: ColumnGroup, column: Column): number {
  const previous = group.columns[group.columns.length - 1]
  const thickness = Math.min(previous.thickness, column.thickness)
  const distance = previous.centerX - column.centerX
  // 글자 폭에 비해 먼 열, 같은 열에 쌓인 문장, 크기가 다른 후리가나는 분리한다.
  if (Math.max(previous.thickness, column.thickness) > thickness * 1.8
    || distance < thickness * 0.6
    || distance > (previous.thickness + column.thickness) / 2 + thickness * 1.2) return Infinity

  const overlap = Math.min(previous.bottom, column.bottom) - Math.max(previous.top, column.top)
  const sharedBand = Math.min(group.commonBottom, column.bottom) - Math.max(group.commonTop, column.top)
  if (sharedBand <= 0 || overlap < Math.min(previous.bottom - previous.top, column.bottom - column.top) * 0.5) return Infinity
  return distance
}

export function groupJapaneseVerticalText(regions: readonly RecognizedTextRegion[]): RecognizedTextRegion[] {
  const columns = regions.map(getColumn).filter((column): column is Column => column !== undefined)
  columns.sort((a, b) => b.centerX - a.centerX || a.top - b.top)
  const groups: ColumnGroup[] = []
  for (const column of columns) {
    let nearest: ColumnGroup | undefined
    let bestDistance = Infinity
    for (const group of groups) {
      const distance = neighborDistance(group, column)
      if (distance < bestDistance) {
        nearest = group
        bestDistance = distance
      }
    }
    if (nearest) {
      nearest.columns.push(column)
      nearest.commonTop = Math.max(nearest.commonTop, column.top)
      nearest.commonBottom = Math.min(nearest.commonBottom, column.bottom)
    } else {
      groups.push({ columns: [column], commonTop: column.top, commonBottom: column.bottom })
    }
  }

  const result: (RecognizedTextRegion | undefined)[] = [...regions]
  for (const group of groups) {
    const members = group.columns
    const first = regions[members[0].index]
    const x = Math.min(...members.map(c => c.left))
    const y = Math.min(...members.map(c => c.top))
    const width = Math.max(...members.map(c => c.right)) - x
    const height = Math.max(...members.map(c => c.bottom)) - y
    for (const { index } of members) result[index] = undefined
    result[Math.min(...members.map(c => c.index))] = {
      ...first,
      sourceText: members.map(c => regions[c.index].sourceText.trim()).join(''),
      bounds: { x, y, width, height },
      rotation: first.rotation === undefined ? undefined : 0,
      detectionScore: Math.min(...members.map(c => regions[c.index].detectionScore)),
    }
  }
  return result.filter((region): region is RecognizedTextRegion => region !== undefined)
}
