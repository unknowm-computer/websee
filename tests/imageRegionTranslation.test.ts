import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useImageTranslation } from '@/composables/useImageTranslation'
import { useRegionOcr } from '@/composables/useRegionOcr'
import { extractRegionText } from '@/services/imageTranslation/extractRegionText'
import type { ImageTranslationResult } from '@/types/imageTranslation'
import type { VisionOcrLanguage } from '@/types/translationEngine'
import { createMediaItem } from '@/utils/media'

vi.mock('vue', async importOriginal => ({
  ...await importOriginal<typeof import('vue')>(),
  onBeforeUnmount: vi.fn(),
}))
vi.mock('@/services/imageTranslation/extractRegionText', () => ({ extractRegionText: vi.fn() }))

const image = createMediaItem(new File([], 'scan.png'))
const other = createMediaItem(new File([], 'other.png'))
const selection = {
  imageWidth: 801, imageHeight: 600,
  bounds: { x: 550, y: 50, width: 120, height: 200 },
}
const extract = vi.mocked(extractRegionText)
const translate = vi.fn()
const availability = vi.fn()

beforeEach(() => {
  extract.mockReset().mockResolvedValue('Hello')
  translate.mockReset().mockResolvedValue('안녕하세요')
  availability.mockReset().mockResolvedValue('available')
  vi.stubGlobal('window', { setTimeout: vi.fn(), clearTimeout: vi.fn() })
  vi.stubGlobal('Translator', {
    availability,
    create: async () => ({ translate, destroy: vi.fn() }),
  })
})

afterEach(() => vi.unstubAllGlobals())

function setup(getVisionOcrLanguage: () => VisionOcrLanguage = () => 'auto') {
  const saved: ImageTranslationResult = {
    itemId: image.id, imageWidth: 801, imageHeight: 600,
    regions: [{
      id: 'left', kind: 'bubble', detectionScore: 0.9,
      bounds: { x: 10, y: 15, width: 50, height: 40 },
      sourceText: 'Yes', translatedText: '네',
    }],
  }
  const saveResult = vi.fn().mockResolvedValue(undefined)
  const translation = useImageTranslation({
    getOcrEngine: () => 'apple-vision',
    getVisionOcrLanguage,
    getUseBubbleRegions: () => false,
    loadSavedResult: async item => item.id === image.id ? saved : undefined,
    prepareResultPersistence: async () => true,
    saveResult,
  })
  translation.selectItem(image)
  return { translation, saved, saveResult }
}

it('translates only the selected crop and saves it together with an existing sidecar region', async () => {
  const { translation, saved, saveResult } = setup()
  // Start while the initial sidecar read is still in flight.
  await translation.startRegion(image, selection)
  await vi.waitFor(() => expect(saveResult).toHaveBeenCalledOnce())
  expect(extract).toHaveBeenCalledWith(
    image.file, selection.bounds, 'apple-vision', expect.any(AbortSignal), expect.any(Function), 'auto',
  )
  expect(translate).toHaveBeenCalledOnce()
  expect(translate.mock.calls[0][0]).toBe('Hello')
  const result = translation.result.value
  expect(result).toMatchObject({ itemId: image.id, imageWidth: 801, imageHeight: 600 })
  expect(result?.regions).toHaveLength(2)
  expect(result?.regions).toContainEqual(saved.regions[0])
  expect(result?.regions).toContainEqual(expect.objectContaining({
    bounds: selection.bounds, sourceText: 'Hello', translatedText: '안녕하세요',
  }))
  expect(translation.overlayVisible.value).toBe(true)
  expect(saveResult).toHaveBeenCalledWith(image, result)
})

it('keeps the Vision language during permission checks and refreshes it on the next crop', async () => {
  let language: VisionOcrLanguage = 'ja'
  const { translation, saveResult } = setup(() => language)
  const first = translation.startRegion(image, selection)
  language = 'en'
  await first
  await vi.waitFor(() => expect(saveResult).toHaveBeenCalledOnce())
  await translation.startRegion(image, selection)
  await vi.waitFor(() => expect(saveResult).toHaveBeenCalledTimes(2))
  expect(extract.mock.calls.map(args => args[5])).toEqual(['ja', 'en'])
  expect(availability.mock.calls.map(args => args[0].sourceLanguage)).toEqual(['ja', 'en'])
})

it('uses the selected Vision language for text extraction without translating', async () => {
  const ocr = useRegionOcr()
  ocr.select('extract')
  await ocr.recognize(image.file, selection.bounds, 'apple-vision', 'zh-Hant')
  expect(extract).toHaveBeenCalledWith(
    image.file, selection.bounds, 'apple-vision', expect.any(AbortSignal), expect.any(Function), 'zh-Hant',
  )
  expect(ocr.state.value).toEqual({ phase: 'result', text: 'Hello' })
  expect(translate).not.toHaveBeenCalled()
})

it('keeps the original translation when the selection contains no recognized text', async () => {
  const { translation, saved, saveResult } = setup()
  await vi.waitFor(() => expect(translation.hasSavedResult.value).toBe(true))
  extract.mockResolvedValueOnce('  \n ')
  await translation.startRegion(image, selection)
  await vi.waitFor(() => expect(translation.processing.value).toBe(false))
  expect(translation.result.value).toEqual(saved)
  expect(translation.overlayVisible.value).toBe(true)
  expect(translate).not.toHaveBeenCalled()
  expect(saveResult).not.toHaveBeenCalled()
})

it('adds a first translation with the default OCR engine and respects a hidden overlay', async () => {
  const translation = useImageTranslation({ initialOverlayVisible: false, getVisionOcrLanguage: () => 'ja' })
  translation.selectItem(image)
  await translation.startRegion(image, selection)
  await vi.waitFor(() => expect(translation.result.value?.regions).toHaveLength(1))
  expect(extract.mock.calls[0][2]).toBe('baberu')
  expect(extract.mock.calls[0][5]).toBe('auto')
  expect(availability.mock.calls[0][0].sourceLanguage).toBe('en')
  expect(translation.overlayVisible.value).toBe(false)
  expect(translation.notice.value).toContain('T를 눌러')
  translation.toggleOverlay()
  expect(translation.overlayVisible.value).toBe(true)
})

it('does not overwrite a sidecar that could not be read before merging', async () => {
  const saveResult = vi.fn()
  const translation = useImageTranslation({
    loadSavedResult: vi.fn().mockRejectedValue(new Error('Read failed')),
    prepareResultPersistence: async () => true,
    saveResult,
  })
  translation.selectItem(image)
  await translation.startRegion(image, selection)
  await vi.waitFor(() => expect(translation.result.value?.regions).toHaveLength(1))
  await translation.startRegion(image, { ...selection, bounds: { ...selection.bounds, x: 10 } })
  await vi.waitFor(() => expect(translation.result.value?.regions).toHaveLength(2))
  expect(translation.hasSavedResult.value).toBe(false)
  expect(saveResult).not.toHaveBeenCalled()
})

it.each(['cancel', 'navigate'])('discards late crop recognition after %s', async action => {
  const { translation, saved, saveResult } = setup()
  await vi.waitFor(() => expect(translation.hasSavedResult.value).toBe(true))
  let finish!: (text: string) => void
  extract.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const request = translation.startRegion(image, selection)
  await vi.waitFor(() => expect(extract).toHaveBeenCalledOnce())
  if (action === 'cancel') translation.cancel()
  else translation.selectItem(other)
  expect(extract.mock.calls[0][3].aborted).toBe(true)
  finish('Late result')
  await request
  if (action === 'navigate') {
    expect(translation.result.value).toBeUndefined()
    translation.selectItem(image)
  }
  expect(translation.result.value).toEqual(saved)
  expect(translate).not.toHaveBeenCalled()
  expect(saveResult).not.toHaveBeenCalled()
})

it('retries the same rectangle and continues a pending model download without repeating OCR', async () => {
  const { translation, saveResult } = setup()
  extract.mockRejectedValueOnce(new Error('OCR failed'))
  await translation.startRegion(image, selection)
  await vi.waitFor(() => expect(translation.progress.value.phase).toBe('error'))
  availability.mockResolvedValueOnce('downloadable')
  await translation.retry(image)
  await vi.waitFor(() => expect(translation.progress.value.phase).toBe('awaiting-translation'))
  expect(extract.mock.calls[1][1]).toEqual(selection.bounds)
  expect(saveResult).not.toHaveBeenCalled()
  translation.continueTranslation()
  await vi.waitFor(() => expect(saveResult).toHaveBeenCalledOnce())
  expect(extract).toHaveBeenCalledTimes(2)
  expect(translation.result.value?.regions).toHaveLength(2)
})
