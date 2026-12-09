import type { AnalyzeImageRequest, ImageTranslationWorkerResponse } from '@/types/imageTranslation'
import { recognizeAppleImage } from './appleOcr'

export function startImageAnalysis(
  request: AnalyzeImageRequest,
  getWorker: () => Worker,
  onMessage: (message: ImageTranslationWorkerResponse) => void,
  signal: AbortSignal,
): void {
  if (request.ocrEngine !== 'apple-vision' || request.useBubbleRegions) {
    getWorker().postMessage(request)
    return
  }

  const { file, requestId } = request
  onMessage({ type: 'progress', requestId, progress: {
    phase: 'recognizing', message: 'macOS Vision으로 전체 이미지의 글자 위치를 읽는 중입니다.',
  } })
  void recognizeAppleImage(file, signal).then(result => {
    if (!signal.aborted) onMessage({ type: 'result', requestId, ...result })
  }, error => {
    if (!signal.aborted) onMessage({
      type: 'error', requestId, message: error instanceof Error ? error.message : '이미지의 글자를 인식하지 못했습니다.',
    })
  })
}
