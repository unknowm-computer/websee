import type { AnalyzeImageRequest, ImageTranslationSelection, ImageTranslationWorkerResponse } from '@/types/imageTranslation'
import { recognizeAppleImage } from './appleOcr'

async function analyzeSelection(
  { file, ocrEngine, visionOcrLanguage, requestId }: AnalyzeImageRequest,
  { bounds, imageWidth, imageHeight }: ImageTranslationSelection,
  onMessage: (message: ImageTranslationWorkerResponse) => void,
  signal: AbortSignal,
): Promise<void> {
  try {
    const { extractRegionText } = await import('./extractRegionText')
    if (signal.aborted) return
    const text = await extractRegionText(file, bounds, ocrEngine, signal, progress => {
      if (!signal.aborted) onMessage({ type: 'progress', requestId, progress })
    }, visionOcrLanguage)
    if (signal.aborted) return
    // 선택 안의 여러 줄은 하나의 문맥으로 번역하고 원본의 사각형에 표시한다.
    onMessage({
      type: 'result', requestId, imageWidth, imageHeight,
      regions: text.trim() ? [{
        id: 'selection', kind: 'free-text', bounds, sourceText: text.trim(), detectionScore: 1,
      }] : [],
    })
  } catch (error) {
    if (!signal.aborted) onMessage({
      type: 'error', requestId, message: error instanceof Error ? error.message : '선택한 영역의 글자를 인식하지 못했습니다.',
    })
  }
}

export function startImageAnalysis(
  request: AnalyzeImageRequest,
  getWorker: () => Worker,
  onMessage: (message: ImageTranslationWorkerResponse) => void,
  signal: AbortSignal,
  selection?: ImageTranslationSelection,
): void {
  if (selection) {
    void analyzeSelection(request, selection, onMessage, signal)
    return
  }
  if (request.ocrEngine !== 'apple-vision' || request.useBubbleRegions) {
    getWorker().postMessage(request)
    return
  }

  const { file, requestId } = request
  onMessage({ type: 'progress', requestId, progress: {
    phase: 'recognizing', message: 'macOS Vision으로 전체 이미지의 글자 위치를 읽는 중입니다.',
  } })
  void recognizeAppleImage(file, signal, request.visionOcrLanguage).then(result => {
    if (!signal.aborted) onMessage({ type: 'result', requestId, ...result })
  }, error => {
    if (!signal.aborted) onMessage({
      type: 'error', requestId, message: error instanceof Error ? error.message : '이미지의 글자를 인식하지 못했습니다.',
    })
  })
}
