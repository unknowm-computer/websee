import { requestAppleTranslation } from './appleTranslator'
import type { ImageAnalysisResultResponse, ImageBounds, ImageTranslationProgress, RecognizedTextRegion, TextRegionCandidate } from '@/types/imageTranslation'
import type { VisionOcrLanguage } from '@/types/translationEngine'

// Base64와 JSON을 포함해 도우미의 24 MiB 요청 제한 안에 들어가도록 합니다.
const MAX_IMAGE_BYTES = 12 * 1024 * 1024
const MAX_IMAGE_EDGE = 16_384
const MAX_IMAGE_PIXELS = 32_000_000

function assertActive(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('글자 인식이 취소되었습니다.', 'AbortError')
}

export async function checkAppleOcr(
  signal?: AbortSignal, requireLayout = false, language: VisionOcrLanguage = 'auto',
): Promise<void> {
  if (language !== 'auto') {
    // 이전 도우미는 원문 언어를 무시하므로 영역·전체 인식을 모두 지원하는 버전인지 확인한다.
    const capability = await requestAppleTranslation({ operation: 'ping', capability: 'ocr-language' }, signal)
    if (capability !== 'ocr-language') {
      throw new Error('원문 언어를 지정하려면 옵션 → OCR에서 macOS 도우미를 업데이트해주세요. 기존 도우미에서는 자동 감지를 사용할 수 있습니다.')
    }
    return
  }
  if (requireLayout) {
    const capability = await requestAppleTranslation({ operation: 'ping', capability: 'ocr-layout' }, signal)
    if (capability !== 'ocr-layout') {
      throw new Error('이미지 전체의 글자 위치를 읽으려면 macOS 도우미를 업데이트해주세요. 옵션 → OCR에서 설치 명령을 확인할 수 있습니다.')
    }
    return
  }
  const result = await requestAppleTranslation({ operation: 'ping' }, signal)
  if (result !== 'websee-translation-v3') {
    throw new Error('설치된 macOS 도우미는 OCR을 지원하지 않습니다. 설치 안내의 명령을 다시 실행해 도우미를 업데이트해주세요.')
  }
}

async function encodeImage(
  source: File | ImageBitmap, signal: AbortSignal,
): Promise<{ image: string; width: number; height: number }> {
  assertActive(signal)
  const bitmap = source instanceof File ? await createImageBitmap(source) : source
  try {
    assertActive(signal)
    const { width, height } = bitmap
    // 도우미의 크기 제한을 넘을 때만 축소하고, 좌표 변환에는 원본 크기를 사용한다.
    let scale = Math.min(1, MAX_IMAGE_EDGE / width, MAX_IMAGE_EDGE / height, Math.sqrt(MAX_IMAGE_PIXELS / (width * height)))
    let blob: Blob | undefined
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const canvas = new OffscreenCanvas(Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale)))
      const context = canvas.getContext('2d')
      if (!context) throw new Error('macOS OCR에 전달할 이미지를 준비하지 못했습니다.')
      // Canvas를 거쳐 EXIF 회전을 실제 픽셀에 반영하고 감지 좌표와 일치시킵니다.
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 })
      assertActive(signal)
      if (blob.size <= MAX_IMAGE_BYTES) break
      scale *= 0.7
    }
    if (!blob || blob.size > MAX_IMAGE_BYTES) throw new Error('macOS OCR에 전달할 이미지가 너무 큽니다.')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    assertActive(signal)
    const chunks: string[] = []
    for (let offset = 0; offset < bytes.length; offset += 32_768) {
      chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 32_768)))
    }
    return { image: btoa(chunks.join('')), width, height }
  } finally {
    if (source instanceof File) bitmap.close()
  }
}

export async function recognizeAppleText(
  source: File | ImageBitmap,
  crops: readonly ImageBounds[],
  onProgress: (progress: ImageTranslationProgress) => void,
  signal: AbortSignal,
  language: VisionOcrLanguage = 'auto',
): Promise<string[]> {
  assertActive(signal)
  if (!crops.length) return []
  const message = 'macOS Vision으로 글자를 인식하는 중입니다.'
  onProgress({ phase: 'recognizing', message, completed: 0, total: crops.length })
  const { image, width, height } = await encodeImage(source, signal)
  const texts = await requestAppleTranslation({
    operation: 'ocr',
    ...(language === 'auto' ? {} : { sourceLanguage: language }),
    ocr: {
      image,
      crops: crops.map((bounds) => ({
        x: bounds.x / width, y: bounds.y / height,
        width: bounds.width / width, height: bounds.height / height,
      })),
    },
  }, signal, (completed, total) => onProgress({
    phase: 'recognizing', message: `${message} (${completed}/${total})`, completed, total,
  }))
  assertActive(signal)
  if (!Array.isArray(texts) || texts.length !== crops.length || !texts.every((text): text is string => typeof text === 'string')) {
    throw new Error('macOS OCR 결과가 감지한 텍스트 영역과 일치하지 않습니다.')
  }
  return texts.map(text => text.trim())
}

export async function recognizeAppleRegions(
  file: File,
  candidates: readonly TextRegionCandidate[],
  onProgress: (progress: ImageTranslationProgress) => void,
  signal: AbortSignal,
  language: VisionOcrLanguage = 'auto',
): Promise<RecognizedTextRegion[]> {
  const texts = await recognizeAppleText(file, candidates.map(candidate => candidate.cropBounds), onProgress, signal, language)
  return candidates.flatMap(({ id, kind, bounds, detectionScore }, index) => {
    const sourceText = texts[index]
    return sourceText ? [{ id, kind, bounds, detectionScore, sourceText }] : []
  })
}

interface VisionLine extends ImageBounds {
  text: string
  confidence: number
  rotation: number
}

function isVisionLine(value: unknown): value is VisionLine {
  if (!value || typeof value !== 'object') return false
  const line = value as Partial<VisionLine>
  const normalized = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1
  return typeof line.text === 'string' && normalized(line.confidence)
    && typeof line.x === 'number' && typeof line.y === 'number'
    && typeof line.width === 'number' && line.width > 0 && typeof line.height === 'number' && line.height > 0
    && normalized(line.x + line.width / 2) && normalized(line.y + line.height / 2)
    && typeof line.rotation === 'number' && Math.abs(line.rotation) <= 180
}

export async function recognizeAppleImage(
  file: File,
  signal: AbortSignal,
  language: VisionOcrLanguage = 'auto',
): Promise<Pick<ImageAnalysisResultResponse, 'imageWidth' | 'imageHeight' | 'regions'>> {
  const { image, width, height } = await encodeImage(file, signal)
  const lines = await requestAppleTranslation({
    operation: 'ocr-layout', image,
    ...(language === 'auto' ? {} : { sourceLanguage: language }),
  }, signal)
  assertActive(signal)
  if (!Array.isArray(lines) || !lines.every(isVisionLine)) {
    throw new Error('macOS Vision의 글자 위치를 읽지 못했습니다.')
  }
  return {
    imageWidth: width,
    imageHeight: height,
    regions: lines.map((line, index) => ({
      id: `vision-${index}`,
      kind: 'free-text',
      sourceText: line.text,
      rotation: line.rotation,
      detectionScore: line.confidence,
      bounds: { x: line.x * width, y: line.y * height, width: line.width * width, height: line.height * height },
    })),
  }
}
