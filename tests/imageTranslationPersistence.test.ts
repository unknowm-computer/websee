import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useImageTranslation } from '@/composables/useImageTranslation'
import { createMediaItem } from '@/utils/media'
import type { ImageTranslationWorkerRequest } from '@/types/imageTranslation'

vi.mock('vue', async importOriginal => ({
  ...await importOriginal<typeof import('vue')>(),
  onBeforeUnmount: vi.fn(),
}))

const first = createMediaItem(new File([], 'first.png'))
const second = createMediaItem(new File([], 'second.png'))

beforeEach(() => {
  vi.stubGlobal('window', { setTimeout: vi.fn(), clearTimeout: vi.fn() })
  vi.stubGlobal('Translator', {})
  vi.stubGlobal('Worker', class extends EventTarget {
    postMessage(message: ImageTranslationWorkerRequest): void {
      if (message.type !== 'analyze-image') return
      this.dispatchEvent(new MessageEvent('message', { data: {
        type: 'result', requestId: message.requestId, imageWidth: 50, imageHeight: 50, regions: [],
      } }))
    }
    terminate(): void {}
  })
})

afterEach(() => vi.unstubAllGlobals())

it('offers deletion after a successful save on the matching image, including after navigating back', async () => {
  let finishSave!: () => void
  const write = new Promise<void>(resolve => { finishSave = resolve })
  const saveResult = vi.fn(() => write)
  const translation = useImageTranslation({
    prepareResultPersistence: async () => true,
    saveResult,
    deleteSavedResult: async () => true,
  })
  translation.selectItem(first)
  await translation.start(first)
  await vi.waitFor(() => expect(saveResult).toHaveBeenCalledOnce())
  expect(translation.result.value?.itemId).toBe(first.id)
  expect(translation.hasSavedResult.value).toBe(false)

  translation.selectItem(second)
  finishSave()
  await write
  expect(translation.hasSavedResult.value).toBe(false)
  translation.selectItem(first)
  expect(translation.hasSavedResult.value).toBe(true)
  await translation.deleteResult(first)
  expect(translation.hasSavedResult.value).toBe(false)
  expect(translation.result.value).toBeUndefined()
})

it('keeps memory-only results available for retranslation when writing is denied or fails', async () => {
  const saveResult = vi.fn().mockRejectedValue(new Error('No space'))
  const translation = useImageTranslation({
    prepareResultPersistence: async item => item.id === second.id,
    saveResult,
  })
  for (const item of [first, second]) {
    translation.selectItem(item)
    await translation.start(item)
    await vi.waitFor(() => expect(translation.result.value?.itemId).toBe(item.id))
    expect(translation.hasSavedResult.value).toBe(false)
  }
  expect(saveResult).toHaveBeenCalledOnce()
  translation.selectItem(first)
  expect(translation.result.value?.itemId).toBe(first.id)
  expect(translation.hasSavedResult.value).toBe(false)
})

it('recognizes an existing sidecar and clears its saved status when a refresh finds it gone', async () => {
  const saved = { itemId: first.id, imageWidth: 50, imageHeight: 50, regions: [] }
  const loadSavedResult = vi.fn().mockResolvedValueOnce(saved).mockResolvedValue(undefined)
  const translation = useImageTranslation({ loadSavedResult, prepareResultPersistence: async () => false })
  translation.selectItem(first)
  await vi.waitFor(() => expect(translation.hasSavedResult.value).toBe(true))
  await translation.start(first)
  await vi.waitFor(() => expect(translation.result.value).not.toBe(saved))
  expect(translation.hasSavedResult.value).toBe(true)

  translation.selectItem(first, true)
  expect(translation.hasSavedResult.value).toBe(false)
  expect(translation.result.value).toBeUndefined()
})
