import { checkAppleOcr, recognizeAppleText } from './appleOcr'
import type {
  ImageBounds, ImageTranslationProgress, ImageTranslationWorkerResponse, RecognizeSelectionRequest,
} from '@/types/imageTranslation'
import type { OcrEngineId, VisionOcrLanguage } from '@/types/translationEngine'

type ReportProgress = (progress: ImageTranslationProgress) => void

let idleWorker: Worker | undefined
let idleTimer: ReturnType<typeof setTimeout> | undefined
let sequence = 0

async function cropSelection(file: File, bounds: ImageBounds, signal: AbortSignal): Promise<ImageBitmap> {
  const image = new Image()
  const source = file.type !== 'image/svg+xml' && /\.svg$/i.test(file.name)
    ? new Blob([file], { type: 'image/svg+xml' }) : file
  const url = URL.createObjectURL(source)
  const stopDecoding = (): void => image.removeAttribute('src')
  signal.addEventListener('abort', stopDecoding, { once: true })
  try {
    image.src = url
    await image.decode()
    signal.throwIfAborted()
    const x = Math.max(0, Math.floor(bounds.x))
    const y = Math.max(0, Math.floor(bounds.y))
    const width = Math.min(image.naturalWidth, Math.ceil(bounds.x + bounds.width)) - x
    const height = Math.min(image.naturalHeight, Math.ceil(bounds.y + bounds.height)) - y
    if (!(bounds.width > 0 && bounds.height > 0 && width > 0 && height > 0)) {
      throw new Error('이미지 안에서 텍스트를 추출할 영역을 선택해주세요.')
    }
    // 이미지 뷰어와 같은 방향으로 디코딩한 원본에서 선택 영역만 래스터화합니다.
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('선택한 이미지 영역을 읽을 수 없습니다.')
    context.drawImage(image, x, y, width, height, 0, 0, width, height)
    return canvas.transferToImageBitmap()
  } catch (error) {
    signal.throwIfAborted()
    throw error
  } finally {
    signal.removeEventListener('abort', stopDecoding)
    URL.revokeObjectURL(url)
  }
}

async function recognizeBaberuSelection(bitmap: ImageBitmap, signal: AbortSignal, onProgress: ReportProgress): Promise<string> {
  clearTimeout(idleTimer)
  const worker = idleWorker ?? new Worker(new URL('./imageTranslation.worker.ts', import.meta.url), { type: 'module' })
  idleWorker = undefined
  const requestId = ++sequence
  let onAbort: (() => void) | undefined
  try {
    const text = await new Promise<string>((resolve, reject) => {
      onAbort = () => reject(signal.reason)
      signal.addEventListener('abort', onAbort, { once: true })
      worker.onmessage = ({ data }: MessageEvent<ImageTranslationWorkerResponse>): void => {
        if (data.requestId !== requestId) return
        if (data.type === 'progress') onProgress(data.progress)
        if (data.type === 'error') reject(new Error(data.message))
        if (data.type === 'result') resolve(data.regions.map(region => region.sourceText).join('\n'))
      }
      worker.onerror = event => reject(new Error(event.message || '글자 인식 도구를 시작하지 못했습니다.'))
      worker.onmessageerror = () => reject(new Error('글자 인식 결과를 읽을 수 없습니다.'))
      const request: RecognizeSelectionRequest = { type: 'recognize-selection', bitmap, requestId }
      worker.postMessage(request, [bitmap])
    })
    // 연속 추출 시 모델 초기화 비용을 줄이고, 사용하지 않는 Worker는 해제합니다.
    cacheIdleWorker(worker)
    return text
  } catch (error) {
    worker.terminate()
    throw error
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort)
    worker.onmessage = worker.onmessageerror = worker.onerror = null
  }
}

function cacheIdleWorker(worker: Worker): void {
  clearTimeout(idleTimer)
  idleWorker?.terminate()
  idleWorker = worker
  idleTimer = setTimeout(() => {
    worker.terminate()
    idleWorker = undefined
  }, 120_000)
}

export async function extractRegionText(
  file: File, bounds: ImageBounds, ocrEngine: OcrEngineId, signal: AbortSignal,
  onProgress: ReportProgress = () => undefined,
  visionOcrLanguage: VisionOcrLanguage = 'auto',
): Promise<string> {
  signal.throwIfAborted()
  onProgress({ phase: 'preparing', message: '선택한 이미지 영역을 준비하는 중입니다.' })
  if (ocrEngine === 'apple-vision') await checkAppleOcr(signal, false, visionOcrLanguage)
  signal.throwIfAborted()
  const bitmap = await cropSelection(file, bounds, signal)
  try {
    signal.throwIfAborted()
    if (ocrEngine === 'apple-vision') {
      const crop = { x: 0, y: 0, width: bitmap.width, height: bitmap.height }
      const [text] = await recognizeAppleText(bitmap, [crop], onProgress, signal, visionOcrLanguage)
      return text
    }
    return await recognizeBaberuSelection(bitmap, signal, onProgress)
  } finally {
    bitmap.close()
  }
}
