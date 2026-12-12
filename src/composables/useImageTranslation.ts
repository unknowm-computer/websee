import { computed, onBeforeUnmount, ref, shallowReactive, shallowRef } from 'vue'

import {
  isTranslationImmediatelyAvailable,
  isTranslationUnavailable,
  type LanguageDetectorInstance,
  type SupportedSourceLanguage,
} from '@/services/imageTranslation/chromeTranslator'
import { createTranslationEngine } from '@/services/imageTranslation/translationEngine'
import { mergeRegionTranslation } from '@/services/imageTranslation/mergeRegionTranslation'
import { startImageAnalysis } from '@/services/imageTranslation/startImageAnalysis'
import { checkAppleOcr, recognizeAppleRegions } from '@/services/imageTranslation/appleOcr'
import type {
  AppleTranslationModel, OcrEngineId, TranslationEngineId, VisionOcrLanguage,
} from '@/types/translationEngine'
import type {
  ImageTranslationProgress,
  ImageTranslationResult,
  ImageTranslationSelection,
  ImageTranslationWorkerRequest,
  ImageTranslationWorkerResponse,
  RecognizedTextRegion,
} from '@/types/imageTranslation'
import type { MediaItem } from '@/types/media'

const RESULT_CACHE_LIMIT = 8
const WORKER_IDLE_TERMINATE_MS = 120_000
const NOTICE_DURATION_MS = 4500

interface CachedTranslation {
  result: ImageTranslationResult
  saved: boolean
}

interface TranslationRequest {
  bubbleRegionsOverride?: boolean
  selection?: ImageTranslationSelection
}

interface PendingTranslation {
  imageHeight: number
  imageWidth: number
  item: MediaItem
  itemId: string
  persistResult: boolean
  regions: RecognizedTextRegion[]
  requestId: number
  sourceLanguage: SupportedSourceLanguage
}

interface UseImageTranslationOptions {
  getEngine?: () => TranslationEngineId
  getAppleModel?: () => AppleTranslationModel
  getOcrEngine?: () => OcrEngineId
  getVisionOcrLanguage?: () => VisionOcrLanguage
  getUseBubbleRegions?: () => boolean
  deleteSavedResult?: (item: MediaItem) => Promise<boolean>
  initialOverlayVisible?: boolean
  loadSavedResult?: (item: MediaItem) => Promise<ImageTranslationResult | undefined>
  onOverlayVisibilityChange?: (visible: boolean) => void
  prepareResultPersistence?: (item: MediaItem) => Promise<boolean>
  saveResult?: (item: MediaItem, result: ImageTranslationResult) => Promise<void>
}

export function useImageTranslation(options: UseImageTranslationOptions = {}) {
  const progress = ref<ImageTranslationProgress>({
    phase: 'idle',
    message: '',
  })
  const currentResult = shallowRef<CachedTranslation>()
  const result = computed(() => currentResult.value?.result)
  const hasSavedResult = computed(() => currentResult.value?.saved ?? false)
  const overlayVisible = ref(false)
  const statusVisible = ref(false)
  const notice = ref('')
  const resultCache = new Map<string, CachedTranslation>()
  const resultCacheOrder: string[] = []
  const destroyedLanguageDetectors = new WeakSet<LanguageDetectorInstance>()
  let worker: Worker | undefined
  let workerIdleTimer: number | undefined
  let currentItemId: string | undefined
  let requestSequence = 0
  let restoreSequence = 0
  let startSequence = 0
  let lastRequest: TranslationRequest = {}
  let activeRequestId: number | undefined
  let activeRequestItem: MediaItem | undefined
  let activeRequestPersistsResult = false
  let translationController: AbortController | undefined
  let languageDetectorPromise: Promise<LanguageDetectorInstance | undefined> | undefined
  let pendingTranslation: PendingTranslation | undefined
  let noticeTimer: number | undefined
  let overlayPreferredVisible = options.initialOverlayVisible ?? true
  let engine = createTranslationEngine(options.getEngine?.() ?? 'chrome', options.getAppleModel?.())
  let ocrEngine: OcrEngineId = 'baberu'
  let visionOcrLanguage: VisionOcrLanguage = 'auto'

  const processing = computed(() =>
    progress.value.phase === 'preparing'
    || progress.value.phase === 'detecting'
    || progress.value.phase === 'recognizing'
    || progress.value.phase === 'translating',
  )

  function syncOverlayVisibility(
    translationResult: ImageTranslationResult | undefined = result.value,
  ): void {
    overlayVisible.value = overlayPreferredVisible
      && Boolean(translationResult?.regions.length)
  }

  function clearWorkerIdleTimer(): void {
    if (workerIdleTimer !== undefined) window.clearTimeout(workerIdleTimer)
    workerIdleTimer = undefined
  }

  function dismissNotice(): void {
    if (noticeTimer !== undefined) window.clearTimeout(noticeTimer)
    noticeTimer = undefined
    notice.value = ''
  }

  function showNotice(message: string): void {
    dismissNotice()
    notice.value = message
    noticeTimer = window.setTimeout(dismissNotice, NOTICE_DURATION_MS)
  }

  function terminateWorker(): void {
    clearWorkerIdleTimer()
    if (!worker) return
    const message: ImageTranslationWorkerRequest = { type: 'dispose' }
    worker.postMessage(message)
    worker.terminate()
    worker = undefined
  }

  function scheduleWorkerTermination(): void {
    clearWorkerIdleTimer()
    if (!worker) return
    workerIdleTimer = window.setTimeout(terminateWorker, WORKER_IDLE_TERMINATE_MS)
  }

  function getWorker(): Worker {
    clearWorkerIdleTimer()
    if (worker) return worker
    worker = new Worker(
      new URL('../services/imageTranslation/imageTranslation.worker.ts', import.meta.url),
      { type: 'module' },
    )
    worker.addEventListener('message', (event: MessageEvent<ImageTranslationWorkerResponse>) => handleAnalysisMessage(event.data))
    worker.addEventListener('error', (event) => {
      if (activeRequestId === undefined) return
      fail(event.message || '이미지 번역 Worker를 시작하지 못했습니다.')
    })
    return worker
  }

  function cacheResult(nextResult: ImageTranslationResult): CachedTranslation {
    const entry = resultCache.get(nextResult.itemId) ?? shallowReactive({ result: nextResult, saved: false })
    entry.result = nextResult
    resultCache.set(nextResult.itemId, entry)
    const previousIndex = resultCacheOrder.indexOf(nextResult.itemId)
    if (previousIndex >= 0) resultCacheOrder.splice(previousIndex, 1)
    resultCacheOrder.push(nextResult.itemId)

    while (resultCacheOrder.length > RESULT_CACHE_LIMIT) {
      const oldestId = resultCacheOrder.shift()
      if (oldestId) resultCache.delete(oldestId)
    }
    return entry
  }

  function removeCachedResult(itemId: string): void {
    resultCache.delete(itemId)
    const index = resultCacheOrder.indexOf(itemId)
    if (index >= 0) resultCacheOrder.splice(index, 1)
  }

  function finishRequest(): void {
    activeRequestId = undefined
    activeRequestItem = undefined
    activeRequestPersistsResult = false
    translationController = undefined
    pendingTranslation = undefined
  }

  function destroyLanguageDetector(detector: LanguageDetectorInstance | undefined): void {
    if (!detector || destroyedLanguageDetectors.has(detector)) return
    destroyedLanguageDetectors.add(detector)
    detector.destroy()
  }

  function releaseLanguageDetector(): void {
    const detectorPromise = languageDetectorPromise
    languageDetectorPromise = undefined
    void detectorPromise?.then(destroyLanguageDetector)
  }

  function fail(message: string): void {
    translationController?.abort()
    releaseLanguageDetector()
    pendingTranslation = undefined
    finishRequest()
    if (lastRequest.selection) syncOverlayVisibility()
    else overlayVisible.value = false
    statusVisible.value = true
    progress.value = { phase: 'error', message }
    scheduleWorkerTermination()
  }

  async function finishPendingTranslation(pending: PendingTranslation): Promise<void> {
    try {
      const regions = await engine.translate(
        pending.regions,
        pending.sourceLanguage,
        (nextProgress) => {
          if (pending.requestId === activeRequestId) progress.value = nextProgress
        },
        translationController?.signal ?? new AbortController().signal,
      )
      if (pending.requestId !== activeRequestId || currentItemId !== pending.itemId) return

      const translated: ImageTranslationResult = {
        itemId: pending.itemId,
        imageWidth: pending.imageWidth,
        imageHeight: pending.imageHeight,
        regions,
      }
      const nextResult = lastRequest.selection
        ? mergeRegionTranslation(result.value, translated)
        : translated
      let message = regions.length
        ? `${regions.length}개 영역의 번역을 마쳤습니다.`
        : '인식 가능한 텍스트를 찾지 못했습니다.'
      if (lastRequest.selection) {
        message = '선택한 영역의 번역을 마쳤습니다.'
        if (!overlayPreferredVisible) message += ' T를 눌러 번역문을 표시하세요.'
      }
      const entry = cacheResult(nextResult)
      currentResult.value = entry
      syncOverlayVisibility(nextResult)
      statusVisible.value = false
      progress.value = {
        phase: 'complete',
        message,
        completed: regions.length,
        total: regions.length,
      }
      showNotice(progress.value.message)
      finishRequest()
      scheduleWorkerTermination()

      if (pending.persistResult && options.saveResult) {
        try {
          await options.saveResult(pending.item, nextResult)
          entry.saved = true
          if (currentResult.value === entry && entry.result === nextResult) {
            showNotice(`${progress.value.message} 번역 결과를 원본 폴더에 저장했습니다.`)
          }
        } catch {
          if (currentResult.value === entry && entry.result === nextResult) {
            showNotice(`${progress.value.message} 번역 결과는 저장하지 못했습니다.`)
          }
        }
      } else if (options.prepareResultPersistence && currentItemId === pending.itemId) {
        showNotice(`${progress.value.message} 번역 결과는 이번 실행 중에만 유지됩니다.`)
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      if (pending.requestId !== activeRequestId) return
      fail(error instanceof Error ? error.message : '텍스트를 번역하지 못했습니다.')
    }
  }

  function continueTranslation(): void {
    const pending = pendingTranslation
    if (!pending || pending.requestId !== activeRequestId) return
    pendingTranslation = undefined
    progress.value = {
      phase: 'translating',
      message: `${engine.name} 기능을 시작하는 중입니다.`,
    }
    void finishPendingTranslation(pending)
  }

  async function handleAnalysisResult(
    message: Extract<ImageTranslationWorkerResponse, { type: 'result' | 'detection-result' }>,
  ): Promise<void> {
    const requestItem = activeRequestItem
    if (message.requestId !== activeRequestId || !currentItemId || !requestItem) return

    try {
      const controller = translationController
      if (!controller) return
      const regions = message.type === 'detection-result'
        ? await recognizeAppleRegions(requestItem.file, message.candidates, (nextProgress) => {
          if (message.requestId === activeRequestId) progress.value = nextProgress
        }, controller.signal, visionOcrLanguage)
        : message.regions
      if (message.requestId !== activeRequestId || !currentItemId) return
      if (!regions.length) {
        if (lastRequest.selection) {
          cancel()
          showNotice('선택한 영역에서 글자를 찾지 못했습니다.')
          return
        }
        const detector = await languageDetectorPromise
        destroyLanguageDetector(detector)
        if (message.requestId !== activeRequestId || !currentItemId) return
        languageDetectorPromise = undefined
        pendingTranslation = {
          requestId: message.requestId,
          item: requestItem,
          itemId: currentItemId,
          persistResult: activeRequestPersistsResult,
          imageWidth: message.imageWidth,
          imageHeight: message.imageHeight,
          regions: [],
          sourceLanguage: 'ja',
        }
        await finishPendingTranslation(pendingTranslation)
        return
      }

      progress.value = {
        phase: 'translating',
        message: visionOcrLanguage === 'auto' ? '원문 언어를 확인하는 중입니다.' : '번역을 준비하는 중입니다.',
      }
      const detector = await languageDetectorPromise
      if (message.requestId !== activeRequestId || !currentItemId) {
        destroyLanguageDetector(detector)
        return
      }
      languageDetectorPromise = undefined
      const sourceLanguage = await engine.detectSourceLanguage(
        regions,
        detector,
        translationController?.signal,
      )
      if (message.requestId !== activeRequestId || !currentItemId) return

      const availability = await engine.getAvailability(sourceLanguage, translationController?.signal)
      if (message.requestId !== activeRequestId || !currentItemId) return
      if (isTranslationUnavailable(availability)) {
        throw new Error(engine.unavailableMessage)
      }

      pendingTranslation = {
        requestId: message.requestId,
        item: requestItem,
        itemId: currentItemId,
        persistResult: activeRequestPersistsResult,
        imageWidth: message.imageWidth,
        imageHeight: message.imageHeight,
        regions,
        sourceLanguage,
      }

      if (isTranslationImmediatelyAvailable(availability)) {
        await finishPendingTranslation(pendingTranslation)
        return
      }

      statusVisible.value = true
      progress.value = {
        phase: 'awaiting-translation',
        message: engine.downloadMessage,
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      if (message.requestId !== activeRequestId) return
      fail(error instanceof Error ? error.message : '번역을 준비하지 못했습니다.')
    }
  }

  function handleAnalysisMessage(message: ImageTranslationWorkerResponse): void {
    if (message.requestId !== activeRequestId) return

    if (message.type === 'progress') {
      progress.value = message.progress
      return
    }
    if (message.type === 'error') {
      fail(message.message)
      return
    }
    scheduleWorkerTermination()
    void handleAnalysisResult(message)
  }

  function cancel(): void {
    startSequence += 1
    restoreSequence += 1
    const requestId = activeRequestId
    if (requestId === undefined) {
      if (progress.value.phase !== 'preparing') return
      statusVisible.value = false
      const cached = currentItemId ? resultCache.get(currentItemId) : undefined
      currentResult.value = cached
      syncOverlayVisibility()
      progress.value = cached
        ? { phase: 'complete', message: `${cached.result.regions.length}개 영역의 번역 결과` }
        : { phase: 'idle', message: '' }
      return
    }
    const message: ImageTranslationWorkerRequest = { type: 'cancel', requestId }
    worker?.postMessage(message)
    translationController?.abort()
    releaseLanguageDetector()
    pendingTranslation = undefined
    finishRequest()
    terminateWorker()
    statusVisible.value = false
    const cached = currentItemId ? resultCache.get(currentItemId) : undefined
    currentResult.value = cached
    syncOverlayVisibility()
    progress.value = cached
      ? { phase: 'complete', message: `${cached.result.regions.length}개 영역의 번역 결과` }
      : { phase: 'idle', message: '' }
  }

  async function restoreSavedResult(item: MediaItem, sequence: number): Promise<void> {
    if (!options.loadSavedResult) return
    try {
      const savedResult = await options.loadSavedResult(item)
      if (!savedResult || sequence !== restoreSequence || currentItemId !== item.id) return
      applySavedResult(savedResult)
    } catch {
      // 손상되었거나 읽을 수 없는 sidecar는 번역 기능 자체를 막지 않습니다.
    }
  }

  function applySavedResult(savedResult: ImageTranslationResult, forMerge = false): void {
    const entry = cacheResult(savedResult)
    entry.saved = true
    currentResult.value = entry
    syncOverlayVisibility(savedResult)
    if (forMerge) return
    statusVisible.value = false
    progress.value = {
      phase: 'complete',
      message: `${savedResult.regions.length}개 영역의 저장된 번역 결과`,
      completed: savedResult.regions.length,
      total: savedResult.regions.length,
    }
    showNotice('원본 폴더에 저장된 번역 결과를 불러왔습니다.')
  }

  function selectItem(item: MediaItem | undefined, refresh = false): void {
    const itemId = item?.id
    if (itemId === currentItemId && !refresh) return
    if (refresh && itemId) removeCachedResult(itemId)
    cancel()
    currentItemId = itemId
    dismissNotice()
    const cached = itemId ? resultCache.get(itemId) : undefined
    currentResult.value = cached
    syncOverlayVisibility()
    statusVisible.value = false
    progress.value = cached
      ? { phase: 'complete', message: `${cached.result.regions.length}개 영역의 번역 결과` }
      : { phase: 'idle', message: '' }

    if (!cached && item) {
      const sequence = ++restoreSequence
      void restoreSavedResult(item, sequence)
    }
  }

  function startAnalysis(item: MediaItem, persistResult: boolean, useBubbleRegions: boolean): void {
    cancel()
    dismissNotice()
    currentItemId = item.id

    const requestId = ++requestSequence
    clearWorkerIdleTimer()
    activeRequestId = requestId
    activeRequestItem = item
    activeRequestPersistsResult = persistResult
    translationController = new AbortController()
    languageDetectorPromise = engine.prepareLanguageDetector(
      (nextProgress) => {
        if (requestId === activeRequestId) progress.value = nextProgress
      },
      translationController.signal,
    )
    if (!lastRequest.selection) overlayVisible.value = false
    statusVisible.value = true
    progress.value = {
      phase: 'preparing',
      message: '이미지 번역을 준비하는 중입니다.',
    }
    const message: ImageTranslationWorkerRequest = {
      type: 'analyze-image',
      requestId,
      file: item.file,
      ocrEngine,
      visionOcrLanguage,
      useBubbleRegions,
    }
    startImageAnalysis(message, getWorker, handleAnalysisMessage, translationController.signal, lastRequest.selection)
  }

  function start(item: MediaItem, bubbleRegionsOverride?: boolean): Promise<void> {
    return beginTranslation(item, { bubbleRegionsOverride })
  }

  function startRegion(item: MediaItem, selection: ImageTranslationSelection): Promise<void> {
    return beginTranslation(item, { selection })
  }

  async function beginTranslation(item: MediaItem, request: TranslationRequest): Promise<void> {
    cancel()
    dismissNotice()
    currentItemId = item.id
    lastRequest = request
    const { bubbleRegionsOverride, selection } = request
    const useBubbleRegions = bubbleRegionsOverride ?? options.getUseBubbleRegions?.() ?? true
    ocrEngine = options.getOcrEngine?.() ?? 'baberu'
    visionOcrLanguage = ocrEngine === 'apple-vision' ? options.getVisionOcrLanguage?.() ?? 'auto' : 'auto'
    engine = createTranslationEngine(
      options.getEngine?.() ?? 'chrome', options.getAppleModel?.(), useBubbleRegions, visionOcrLanguage,
    )

    const sequence = ++startSequence
    statusVisible.value = true
    progress.value = {
      phase: 'preparing',
      message: options.prepareResultPersistence
        ? '번역 결과를 저장할 폴더 권한을 확인하는 중입니다.'
        : '이미지 번역을 준비하는 중입니다.',
    }

    let persistResult = false
    try {
      persistResult = await options.prepareResultPersistence?.(item) ?? false
    } catch {
      persistResult = false
    }
    if (sequence !== startSequence || currentItemId !== item.id) return

    const hasCurrentResult = result.value?.itemId === item.id
    const checkBeforeMerge = selection && persistResult && !hasSavedResult.value
    if (bubbleRegionsOverride === undefined && (!hasCurrentResult || checkBeforeMerge) && options.loadSavedResult) {
      try {
        const savedResult = await options.loadSavedResult(item)
        if (sequence !== startSequence || currentItemId !== item.id) return
        if (savedResult && hasCurrentResult) {
          // 폴더 권한을 뒤늦게 받아 별도의 저장본을 발견하면 두 결과를 모두 보호한다.
          if (!hasSavedResult.value) persistResult = false
        } else if (savedResult) {
          applySavedResult(savedResult, Boolean(selection))
          if (!selection) return
        }
      } catch {
        if (sequence !== startSequence || currentItemId !== item.id) return
        // 읽지 못한 기존 번역 파일을 일부 영역만으로 덮어쓰지 않는다.
        if (selection) persistResult = false
      }
    }

    try {
      await engine.assertReady()
      if (sequence !== startSequence || currentItemId !== item.id) return
      if (!selection && ocrEngine === 'apple-vision') await checkAppleOcr(undefined, !useBubbleRegions, visionOcrLanguage)
    } catch (error) {
      if (sequence !== startSequence || currentItemId !== item.id) return
      statusVisible.value = true
      progress.value = {
        phase: 'error',
        message: error instanceof Error ? error.message : '번역기를 준비하지 못했습니다.',
      }
      return
    }
    if (sequence !== startSequence || currentItemId !== item.id) return

    startAnalysis(item, persistResult, useBubbleRegions)
  }

  async function retry(item: MediaItem): Promise<void> {
    if (item.id === currentItemId && progress.value.phase === 'error') {
      await beginTranslation(item, lastRequest)
    }
  }

  function toggleOverlay(): void {
    if (!result.value?.regions.length) return
    overlayPreferredVisible = !overlayPreferredVisible
    syncOverlayVisibility()
    options.onOverlayVisibilityChange?.(overlayPreferredVisible)
  }

  async function deleteResult(item: MediaItem): Promise<void> {
    cancel()
    dismissNotice()
    currentItemId = item.id

    try {
      const deletedSavedResult = await options.deleteSavedResult?.(item) ?? false
      removeCachedResult(item.id)
      if (currentItemId !== item.id) return

      currentResult.value = undefined
      overlayVisible.value = false
      statusVisible.value = false
      progress.value = { phase: 'idle', message: '' }
      showNotice(
        deletedSavedResult
          ? '현재 이미지의 저장된 번역 결과를 삭제했습니다.'
          : '현재 이미지의 번역 결과를 삭제했습니다.',
      )
    } catch {
      if (currentItemId === item.id) {
        showNotice('현재 이미지의 저장된 번역 결과를 삭제하지 못했습니다.')
      }
    }
  }

  function dismissStatus(): void {
    statusVisible.value = false
  }

  function dispose(): void {
    cancel()
    dismissNotice()
    terminateWorker()
    currentResult.value = undefined
    resultCache.clear()
    resultCacheOrder.length = 0
  }

  onBeforeUnmount(dispose)

  return {
    cancel,
    continueTranslation,
    deleteResult,
    dismissNotice,
    dismissStatus,
    hasSavedResult,
    notice,
    overlayVisible,
    processing,
    progress,
    result,
    retry,
    selectItem,
    start,
    startRegion,
    statusVisible,
    toggleOverlay,
  }
}
