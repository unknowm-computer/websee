import { afterEach, describe, expect, it, vi } from 'vitest'

import { createTranslationEngine } from '@/services/imageTranslation/translationEngine'
import type { RecognizedTextRegion } from '@/types/imageTranslation'

afterEach(() => vi.unstubAllGlobals())

describe('manual Vision source language', () => {
  it.each(['apple', 'chrome'] as const)('bypasses language detection with %s translation', async id => {
    const create = vi.fn()
    vi.stubGlobal('LanguageDetector', { create })
    const engine = createTranslationEngine(id, 'low-latency', true, 'ja')
    const signal = new AbortController().signal
    const detector = await engine.prepareLanguageDetector(vi.fn(), signal)
    expect(create).not.toHaveBeenCalled()
    expect(await engine.detectSourceLanguage([], detector, signal)).toBe('ja')
  })

  it('preserves Korean OCR text without requiring a translation model', async () => {
    vi.stubGlobal('Translator', undefined)
    const engine = createTranslationEngine('chrome', 'low-latency', true, 'ko')
    const signal = new AbortController().signal
    await engine.assertReady(signal)
    const region: RecognizedTextRegion = {
      id: 'ko', kind: 'free-text', sourceText: '첫 줄\n둘째 줄',
      bounds: { x: 0, y: 0, width: 80, height: 80 }, detectionScore: 1,
    }
    const translated = await engine.translate([region], 'ko', vi.fn(), signal)
    expect(translated[0].translatedText).toBe(region.sourceText)
  })
})

describe('OCR line joining before translation', () => {
  it('normalizes each region independently and preserves Japanese and Chinese word boundaries', async () => {
    const cases = [
      ['WE CALL IT\nA SURFACE.', 'WE CALL IT A SURFACE.'],
      ['A KEYBOARD\r\n\r\nAND A KICKSTAND!', 'A KEYBOARD AND A KICKSTAND!'],
      ['これは\nペンです。', 'これはペンです。'],
      ['你好\n世界', '你好世界'],
      ['우리는\n이것을 부릅니다.', '우리는 이것을 부릅니다.'],
    ]
    const regions: RecognizedTextRegion[] = cases.map(([sourceText], index) => ({
      id: `r${index}`, kind: index % 2 ? 'free-text' : 'bubble', sourceText,
      bounds: { x: index * 100, y: 0, width: 100, height: 60 }, detectionScore: 0.9,
    }))
    const translate = vi.fn(async (_text: string) => '번역 결과')
    const destroy = vi.fn()
    vi.stubGlobal('Translator', { create: async () => ({ translate, destroy }) })
    const result = await createTranslationEngine('chrome').translate(regions, 'en', () => undefined, new AbortController().signal)
    expect(translate.mock.calls.map(([text]) => text)).toEqual(cases.map(([, expected]) => expected))
    expect(result).toEqual(regions.map((region) => ({ ...region, translatedText: '번역 결과' })))
    expect(destroy).toHaveBeenCalledOnce()
  })
})
