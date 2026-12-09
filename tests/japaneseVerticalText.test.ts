import { afterEach, expect, it, vi } from 'vitest'
import { groupJapaneseVerticalText } from '@/services/imageTranslation/japaneseVerticalText'
import { createTranslationEngine } from '@/services/imageTranslation/translationEngine'
import type { RecognizedTextRegion } from '@/types/imageTranslation'

// Supply the pre-rotation rectangle that Vision reports for each physical column.
function column(sourceText: string, x: number, y: number, height = 100, thickness = 20, rotation = 90): RecognizedTextRegion {
  return {
    id: sourceText, kind: 'free-text', sourceText, detectionScore: 1, rotation,
    bounds: { x: x + (thickness - height) / 2, y: y + (height - thickness) / 2, width: height, height: thickness },
  }
}

const right = column('それにしても', 110, 20)
const middle = column('ダーブラがいたのは', 80, 22, 155, 20, -90)
const left = column('大誤算でした……', 50, 25, 110)
const sentence = 'それにしてもダーブラがいたのは大誤算でした……'

afterEach(() => vi.unstubAllGlobals())

it('turns neighboring Japanese columns into a single horizontal block in right-to-left order', () => {
  const regions = groupJapaneseVerticalText([left, right, middle])
  expect(regions).toHaveLength(1)
  expect(regions[0]).toMatchObject({ id: right.id, sourceText: sentence, rotation: 0 })
  const { x, y, width, height } = regions[0].bounds
  expect(x).toBeCloseTo(50)
  expect(y).toBeCloseTo(20)
  expect(width).toBeCloseTo(80)
  expect(height).toBeCloseTo(157)
})

it('separates different blocks, small ruby, and slanted horizontal captions', () => {
  const lower = column('次の段', 80, 240)
  const distant = column('別の台詞', 230, 20)
  const ruby = column('ごさん', 74, 25, 40, 7)
  const caption = { ...right, id: 'caption', sourceText: '傾いた見出し', rotation: 12 }
  const latin = column('STATION', 30, 25)
  const result = groupJapaneseVerticalText([left, caption, latin, lower, ruby, distant, right, middle])
  expect(result.map(region => region.sourceText)).toEqual([sentence, caption.sourceText, latin.sourceText, lower.sourceText, ruby.sourceText, distant.sourceText])
  expect(result[1]).toBe(caption)
  expect(result[2]).toBe(latin)
  expect(result[3].rotation).toBe(0)
})

it('also groups upright narrow OCR boxes and preserves bubble regions', () => {
  const a = { ...right, rotation: undefined, bounds: { x: 110, y: 20, width: 20, height: 100 } }
  const b = { ...middle, rotation: undefined, bounds: { x: 80, y: 22, width: 20, height: 155 } }
  const bubble = { ...left, kind: 'bubble' as const }
  const result = groupJapaneseVerticalText([b, bubble, a])
  expect(result.map(region => region.sourceText)).toEqual([a.sourceText + b.sourceText, bubble.sourceText])
  expect(result[1]).toBe(bubble)
})

it('sends one translation request for the group only with bubbles off and Japanese as the source', async () => {
  const translate = vi.fn(async (text: string) => text === sentence ? '큰 오산이었습니다.' : text)
  vi.stubGlobal('Translator', { create: async () => ({ translate, destroy: vi.fn() }) })
  for (const [lang, bubbles] of [['ja', false], ['ja', true], ['zh', false]] as const) {
    translate.mockClear()
    const result = await createTranslationEngine('chrome', 'low-latency', bubbles).translate(
      [left, right, middle], lang, vi.fn(), new AbortController().signal,
    )
    if (lang === 'ja' && !bubbles) {
      expect(translate.mock.calls.map(([text]) => text)).toEqual([sentence])
      expect(result[0]).toMatchObject({ sourceText: sentence, translatedText: '큰 오산이었습니다.', rotation: 0 })
    } else {
      expect(translate.mock.calls.map(([text]) => text)).toEqual([left.sourceText, right.sourceText, middle.sourceText])
    }
  }
})
