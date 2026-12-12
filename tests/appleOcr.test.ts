import { afterEach, describe, expect, it, vi } from 'vitest'

import { checkAppleOcr, recognizeAppleImage, recognizeAppleRegions } from '@/services/imageTranslation/appleOcr'
import { extractRegionText } from '@/services/imageTranslation/extractRegionText'
import { ImageTranslationRunner } from '@/services/imageTranslation/imageTranslationRunner'
import type { TextRegionCandidate } from '@/types/imageTranslation'

const candidate: TextRegionCandidate = {
  id: 'bubble-1', kind: 'bubble', detectionScore: 0.9,
  bounds: { x: 50, y: 20, width: 100, height: 60 },
  cropBounds: { x: 40, y: 10, width: 120, height: 80 },
}

function mockNativeHost(respond: (request: Record<string, unknown>) => unknown) {
  const requests: Record<string, unknown>[] = []
  const ports: Array<{ disconnect: ReturnType<typeof vi.fn> }> = []
  vi.stubGlobal('chrome', { runtime: {
    id: 'a'.repeat(32),
    connectNative: () => {
      const listeners = new Set<(value: unknown) => void>()
      const port = {
        disconnect: vi.fn(),
        onMessage: {
          addListener: (fn: (value: unknown) => void) => listeners.add(fn),
          removeListener: (fn: (value: unknown) => void) => listeners.delete(fn),
        },
        onDisconnect: { addListener: vi.fn(), removeListener: vi.fn() },
        postMessage: (request: Record<string, unknown>): void => {
          requests.push(request)
          const response = respond(request)
          if (response === undefined) return
          queueMicrotask(() => {
            for (const listener of listeners) listener({ type: 'progress', completed: 1, total: 2 })
            for (const listener of listeners) listener(response)
          })
        },
      }
      ports.push(port)
      return port
    },
  } })
  return { requests, ports }
}

function mockImage(width = 200, height = 100) {
  const bitmap = { width, height, close: vi.fn() }
  const draw = vi.fn()
  const contexts: Array<{ filter: string }> = []
  const closeCrop = vi.fn()
  const convert = vi.fn(async () => new Blob(['test-image'], { type: 'image/jpeg' }))
  vi.stubGlobal('Image', class {
    naturalWidth = 200
    naturalHeight = 100
    decode = vi.fn(async () => undefined)
  })
  vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap))
  vi.stubGlobal('OffscreenCanvas', class {
    constructor(readonly width: number, readonly height: number) {}
    getContext() {
      const context = { fillStyle: '', fillRect: vi.fn(), drawImage: draw, filter: 'none' }
      contexts.push(context)
      return context
    }
    transferToImageBitmap() { return { width: this.width, height: this.height, close: closeCrop } }
    convertToBlob = convert
  })
  return { bitmap, convert, draw, closeCrop, contexts }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('macOS Vision OCR', () => {
  it('requires an OCR-capable helper and accepts the new version', async () => {
    mockNativeHost(() => ({ type: 'result', value: 'websee-translation-v2' }))
    await expect(checkAppleOcr()).rejects.toThrow('업데이트')
    const { requests } = mockNativeHost(() => ({ type: 'result', value: 'websee-translation-v3' }))
    await checkAppleOcr()
    expect(requests).toEqual([{ operation: 'ping' }])
  })

  it('requests a helper update for full-image layout on a crop-only helper', async () => {
    mockNativeHost(() => ({ type: 'result', value: 'websee-translation-v3' }))
    await expect(checkAppleOcr(undefined, true)).rejects.toThrow('업데이트')
  })

  it('requires explicit language support only when a source language is selected', async () => {
    mockNativeHost(() => ({ type: 'result', value: 'websee-translation-v3' }))
    await checkAppleOcr(undefined, false, 'auto')
    await expect(checkAppleOcr(undefined, false, 'ja')).rejects.toThrow('원문 언어')
    const { requests } = mockNativeHost(() => ({ type: 'result', value: 'ocr-language' }))
    await checkAppleOcr(undefined, true, 'zh-Hans')
    expect(requests).toEqual([{ operation: 'ping', capability: 'ocr-language' }])
  })

  it('maps normalized Vision lines back to the original size after downscaling', async () => {
    const { draw } = mockImage(32000, 2000)
    const { requests } = mockNativeHost(() => ({ type: 'result', value: [
      { text: 'Hello', confidence: 0.9, x: 0.25, y: 0.125, width: 0.5, height: 0.25, rotation: -8 },
    ] }))
    const result = await recognizeAppleImage(new File([], 'large.jpg'), new AbortController().signal)
    expect(draw).toHaveBeenCalledWith(expect.anything(), 0, 0, 16384, 1024)
    expect(requests).toEqual([{ operation: 'ocr-layout', image: btoa('test-image') }])
    expect(result).toMatchObject({ imageWidth: 32000, imageHeight: 2000, regions: [{
      kind: 'free-text', sourceText: 'Hello', detectionScore: 0.9, rotation: -8,
      bounds: { x: 8000, y: 250, width: 16000, height: 500 },
    }] })
  })

  it('handles a blank full-image result and rejects invalid Vision coordinates', async () => {
    mockImage()
    const signal = new AbortController().signal
    const file = new File([], 'empty.png')
    mockNativeHost(() => ({ type: 'result', value: [] }))
    expect((await recognizeAppleImage(file, signal)).regions).toEqual([])
    mockNativeHost(() => ({ type: 'result', value: [{ text: 'Hello', confidence: 1, x: 0, y: 1, width: 1, height: 1, rotation: 0 }] }))
    await expect(recognizeAppleImage(file, signal)).rejects.toThrow('글자 위치')
  })

  it('reads a blank page once at its original size with the selected language and no filter', async () => {
    const { draw, contexts } = mockImage()
    const { requests } = mockNativeHost(() => ({ type: 'result', value: [] }))
    const result = await recognizeAppleImage(new File([], 'empty.png'), new AbortController().signal, 'zh-Hant')
    expect(result.regions).toEqual([])
    expect(requests).toMatchObject([{ operation: 'ocr-layout', sourceLanguage: 'zh-Hant' }])
    expect(draw).toHaveBeenCalledOnce()
    expect(draw).toHaveBeenCalledWith(expect.anything(), 0, 0, 200, 100)
    expect(contexts[0].filter).toBe('none')
  })

  it('caps oversized pages at the helper pixel limit and returns original coordinates', async () => {
    const { draw } = mockImage(16000, 8000)
    const { requests } = mockNativeHost(() => ({ type: 'result', value: [
      { text: 'A', confidence: 1, x: 0.25, y: 0.5, width: 0.5, height: 0.125, rotation: 0 },
    ] }))
    const result = await recognizeAppleImage(new File([], 'scan.png'), new AbortController().signal)
    expect(requests).toHaveLength(1)
    expect(draw).toHaveBeenCalledWith(expect.anything(), 0, 0, 8000, 4000)
    expect(result.regions[0].bounds).toEqual({ x: 4000, y: 4000, width: 8000, height: 1000 })
  })

  it('reads all crops once in the selected language without shifting results past a blank crop', async () => {
    const { draw, contexts } = mockImage()
    const { requests } = mockNativeHost(() => ({ type: 'result', value: ['One', ' ', 'Three'] }))
    const candidates = [0, 1, 2].map(i => ({
      ...candidate, id: String(i), cropBounds: { x: i * 50, y: 0, width: 50, height: 50 },
    }))
    const result = await recognizeAppleRegions(new File([], 'bubbles.png'), candidates, vi.fn(), new AbortController().signal, 'ja')
    expect(result.map(r => [r.id, r.sourceText])).toEqual([['0', 'One'], ['2', 'Three']])
    expect(requests).toMatchObject([{ operation: 'ocr', sourceLanguage: 'ja' }])
    expect(draw).toHaveBeenCalledOnce()
    expect(draw).toHaveBeenCalledWith(expect.anything(), 0, 0, 200, 100)
    expect(contexts[0].filter).toBe('none')
  })

  it('translates lines from one full-image Vision request without starting a detector worker', async () => {
    const { draw, contexts } = mockImage()
    const worker = vi.fn()
    vi.stubGlobal('Worker', worker)
    vi.stubGlobal('LanguageDetector', undefined)
    const { requests } = mockNativeHost(request => ({
      type: 'result', value: request.operation === 'ping' ? 'ocr-layout' : [
        { text: 'Hello', confidence: 1, x: 0, y: 0.5, width: 0.75, height: 0.25, rotation: 0 },
      ],
    }))
    vi.stubGlobal('Translator', {
      availability: async () => 'available',
      create: async () => ({ translate: async () => '안녕하세요', destroy: vi.fn() }),
    })
    const runner = new ImageTranslationRunner('chrome', 'low-latency', 'apple-vision', false)
    try {
      const result = await runner.translate(new File([], 'sign.png'), 'sign', {
        signal: new AbortController().signal, onProgress: vi.fn(), waitForTranslationStart: vi.fn(),
      })
      expect(worker).not.toHaveBeenCalled()
      expect(draw).toHaveBeenCalledWith(expect.anything(), 0, 0, 200, 100)
      expect(contexts[0].filter).toBe('none')
      expect(requests.map(request => request.operation)).toEqual(['ping', 'ocr-layout'])
      expect(result.regions).toMatchObject([{ kind: 'free-text', translatedText: '안녕하세요',
        bounds: { x: 0, y: 50, width: 150, height: 25 } }])
    } finally {
      runner.dispose()
    }
  })

  it('keeps the chosen Chinese script for batch OCR but uses zh for translation', async () => {
    mockImage()
    const { requests } = mockNativeHost(request => ({
      type: 'result', value: request.operation === 'ping' ? 'ocr-language' : [
        { text: '入口', confidence: 1, x: 0, y: 0, width: 0.5, height: 0.5, rotation: 0 },
      ],
    }))
    const create = vi.fn(async () => ({ translate: async () => '입구', destroy: vi.fn() }))
    vi.stubGlobal('Translator', { availability: async () => 'available', create })
    const runner = new ImageTranslationRunner('chrome', 'low-latency', 'apple-vision', false, 'zh-Hans')
    try {
      const result = await runner.translate(new File([], 'sign.png'), 'sign', {
        signal: new AbortController().signal, onProgress: vi.fn(), waitForTranslationStart: vi.fn(),
      })
      expect(requests[1]).toMatchObject({ operation: 'ocr-layout', sourceLanguage: 'zh-Hans' })
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ sourceLanguage: 'zh', targetLanguage: 'ko' }))
      expect(result.regions[0].translatedText).toBe('입구')
    } finally {
      runner.dispose()
    }
  })

  it('preserves region geometry, maps crop coordinates and ignores empty recognition results', async () => {
    const { bitmap } = mockImage()
    const { requests, ports } = mockNativeHost(() => ({ type: 'result', value: [' Hello\nworld ', ' '] }))
    const progress = vi.fn()
    const result = await recognizeAppleRegions(new File([], 'test.png'), [candidate, { ...candidate, id: 'empty' }], progress, new AbortController().signal)
    expect(result).toEqual([{
      id: candidate.id, kind: 'bubble', bounds: candidate.bounds, detectionScore: 0.9, sourceText: 'Hello\nworld',
    }])
    expect(requests[0]).toMatchObject({ operation: 'ocr', ocr: {
      image: btoa('test-image'), crops: [{ x: 0.2, y: 0.1, width: 0.6, height: 0.8 }, { x: 0.2, y: 0.1, width: 0.6, height: 0.8 }],
    } })
    expect(progress).toHaveBeenCalledWith(expect.objectContaining({ phase: 'recognizing', completed: 1, total: 2 }))
    expect(bitmap.close).toHaveBeenCalledOnce()
    expect(ports[0].disconnect).toHaveBeenCalledOnce()
  })

  it('skips native OCR for empty detections and respects cancellation before decoding', async () => {
    const { requests } = mockNativeHost(() => undefined)
    expect(await recognizeAppleRegions(new File([], 'empty.png'), [], vi.fn(), new AbortController().signal)).toEqual([])
    const controller = new AbortController()
    controller.abort()
    await expect(recognizeAppleRegions(new File([], 'test.png'), [candidate], vi.fn(), controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(requests).toEqual([])
  })

  it('rejects mismatched results instead of assigning text to the wrong region', async () => {
    mockImage()
    mockNativeHost(() => ({ type: 'result', value: [] }))
    await expect(recognizeAppleRegions(new File([], 'test.png'), [candidate], vi.fn(), new AbortController().signal)).rejects.toThrow('영역과 일치')
  })
  it('disconnects native OCR when cancelled', async () => {
    mockImage()
    const { requests, ports } = mockNativeHost(() => undefined)
    const controller = new AbortController()
    const result = recognizeAppleRegions(new File([], 'test.png'), [candidate], vi.fn(), controller.signal)
    const assertion = expect(result).rejects.toMatchObject({ name: 'AbortError' })
    await vi.waitFor(() => expect(requests).toHaveLength(1))
    controller.abort()
    await assertion
    expect(ports[0].disconnect).toHaveBeenCalledOnce()
  })

  it('shrinks oversized payloads before sending them to native messaging', async () => {
    const { convert } = mockImage()
    convert.mockResolvedValueOnce(new Blob([new Uint8Array(12 * 1024 * 1024 + 1)]))
    mockNativeHost(() => ({ type: 'result', value: ['Hello'] }))
    await recognizeAppleRegions(new File([], 'test.png'), [candidate], vi.fn(), new AbortController().signal)
    expect(convert).toHaveBeenCalledTimes(2)
  })

  it('combines native OCR with Chrome translation in the batch runner', async () => {
    const { draw } = mockImage()
    vi.stubGlobal('LanguageDetector', undefined)
    const translate = vi.fn(async () => '안녕하세요')
    vi.stubGlobal('Translator', {
      availability: vi.fn(async () => 'available'),
      create: vi.fn(async () => ({ translate, destroy: vi.fn() })),
    })
    const messages: Array<{ type: string; ocrEngine: string }> = []
    vi.stubGlobal('Worker', class {
      listener?: (event: { data: unknown }) => void
      addEventListener(type: string, listener: (event: { data: unknown }) => void): void {
        if (type === 'message') this.listener = listener
      }
      postMessage(message: { type: string; requestId: number; ocrEngine: string }): void {
        messages.push(message)
        if (message.type === 'analyze-image') queueMicrotask(() => this.listener?.({ data: {
          type: 'detection-result', requestId: message.requestId, imageWidth: 200, imageHeight: 100, candidates: [candidate],
        } }))
      }
      terminate(): void { /* No real worker in this integration test. */ }
    })
    const { requests } = mockNativeHost((request) => ({ type: 'result', value: request.operation === 'ping' ? 'websee-translation-v3' : ['Hello'] }))
    const runner = new ImageTranslationRunner('chrome', 'low-latency', 'apple-vision', true)
    try {
      const result = await runner.translate(new File([], 'test.png'), 'image-1', {
        signal: new AbortController().signal, onProgress: vi.fn(), waitForTranslationStart: vi.fn(),
      })
      expect(messages[0]).toMatchObject({ type: 'analyze-image', ocrEngine: 'apple-vision', useBubbleRegions: true })
      expect(requests.map(({ operation }) => operation)).toEqual(['ping', 'ocr'])
      expect(draw).toHaveBeenCalledWith(expect.anything(), 0, 0, 200, 100)
      expect(translate).toHaveBeenCalledWith('Hello', expect.any(Object))
      expect(result.regions[0]).toMatchObject({ id: candidate.id, bounds: candidate.bounds, sourceText: 'Hello', translatedText: '안녕하세요' })
    } finally {
      runner.dispose()
    }
  })
})

describe('manual region text extraction', () => {
  it('sends only the selected pixels to Vision and returns the original line breaks', async () => {
    const { draw, closeCrop } = mockImage()
    const { requests } = mockNativeHost(request => ({
      type: 'result', value: request.operation === 'ping' ? 'websee-translation-v3' : [' First line\nSecond line '],
    }))
    const result = await extractRegionText(new File([], 'page.png'), { x: 9.5, y: 60, width: 40, height: 70 },
      'apple-vision', new AbortController().signal, vi.fn())
    expect(result).toBe('First line\nSecond line')
    expect(draw).toHaveBeenNthCalledWith(1, expect.anything(), 9, 60, 41, 40, 0, 0, 41, 40)
    expect(draw).toHaveBeenNthCalledWith(2, expect.anything(), 0, 0, 41, 40)
    expect(requests.map(request => request.operation)).toEqual(['ping', 'ocr'])
    expect(requests[1].ocr).toMatchObject({ crops: [{ x: 0, y: 0, width: 1, height: 1 }] })
    expect(closeCrop).toHaveBeenCalledOnce()
  })

  it('rejects a selection outside the image before starting Baberu', async () => {
    const { draw } = mockImage()
    const worker = vi.fn()
    vi.stubGlobal('Worker', worker)
    await expect(extractRegionText(new File([], 'page.png'), { x: 200, y: 0, width: 2, height: 20 },
      'baberu', new AbortController().signal)).rejects.toThrow('영역을 선택')
    expect(draw).not.toHaveBeenCalled()
    expect(worker).not.toHaveBeenCalled()
  })

  it('terminates a pending manual Baberu extraction on cancellation', async () => {
    const { closeCrop } = mockImage()
    const post = vi.fn()
    const terminate = vi.fn()
    vi.stubGlobal('Worker', class { postMessage = post; terminate = terminate })
    const controller = new AbortController()
    const result = extractRegionText(new File([], 'page.png'), candidate.cropBounds, 'baberu', controller.signal)
    await vi.waitFor(() => expect(post).toHaveBeenCalledOnce())
    expect(post.mock.calls[0][0]).toMatchObject({ type: 'recognize-selection', bitmap: { width: 120, height: 80 } })
    controller.abort()
    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
    expect(terminate).toHaveBeenCalledOnce()
    expect(closeCrop).toHaveBeenCalledOnce()
  })
})
