import { isAnimatedGif } from '@/services/imageEnhancement'
import { getExtension } from '@/utils/media'

export type ImageOutputFormat = 'jpeg' | 'png' | 'webp'
export type ImageSourceFormat = ImageOutputFormat | 'gif' | 'bmp'

export type ImageResize =
  | { mode: 'original' }
  | { mode: 'percent'; percent: number }
  | { mode: 'pixels'; width?: number; height?: number; withoutEnlargement: boolean }

export interface ImageConversionOptions {
  format: ImageOutputFormat | 'original'
  resize: ImageResize
  quality: number
  background: string
}

interface ImageSize {
  width: number
  height: number
}

export interface ImageConversionResult extends ImageSize {
  blob: Blob
  format: ImageOutputFormat
  originalWidth: number
  originalHeight: number
}

export class ImageConversionSkipError extends Error {}

const convertibleExtensions = new Set(['bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp'])
const maxOutputPixels = 100_000_000

export function isConvertibleImageName(name: string): boolean {
  return convertibleExtensions.has(getExtension(name))
}

function fourCC(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4))
}

async function isAnimatedPng(file: Blob): Promise<boolean> {
  // The animation control chunk must precede the first IDAT. Skip ancillary
  // payloads (which can include large profiles) without reading them into memory.
  let offset = 8
  while (offset + 12 <= file.size) {
    const header = await file.slice(offset, offset + 8).arrayBuffer()
    const length = new DataView(header).getUint32(0)
    const type = fourCC(new Uint8Array(header), 4)
    const nextOffset = offset + 12 + length
    if (nextOffset > file.size) break
    if (type === 'acTL') return true
    if (type === 'IDAT') return false
    offset = nextOffset
  }
  throw new Error('PNG 파일의 이미지 데이터를 읽을 수 없습니다.')
}

export async function inspectConversionSource(file: Blob): Promise<{ format: ImageSourceFormat; animated: boolean }> {
  const bytes = new Uint8Array(await file.slice(0, 32).arrayBuffer())
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { format: 'jpeg', animated: false }
  }
  if (fourCC(bytes, 0) === '\x89PNG' && fourCC(bytes, 4) === '\r\n\x1a\n') {
    return { format: 'png', animated: await isAnimatedPng(file) }
  }
  if (fourCC(bytes, 0) === 'RIFF' && fourCC(bytes, 8) === 'WEBP') {
    const chunk = fourCC(bytes, 12)
    if (chunk === 'VP8 ' || chunk === 'VP8L') return { format: 'webp', animated: false }
    if (chunk !== 'VP8X' || bytes.length < 30) throw new Error('WebP 헤더를 읽을 수 없습니다.')
    return { format: 'webp', animated: (bytes[20] & 0x02) !== 0 }
  }
  if (fourCC(bytes, 0) === 'GIF8') {
    return { format: 'gif', animated: isAnimatedGif(await file.arrayBuffer()) }
  }
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return { format: 'bmp', animated: false }
  throw new ImageConversionSkipError('지원하지 않는 이미지 형식입니다.')
}

export function getImageConversionSize(width: number, height: number, resize: ImageResize): ImageSize {
  if (![width, height].every((side) => Number.isSafeInteger(side) && side > 0)) {
    throw new Error('원본 이미지의 크기를 확인할 수 없습니다.')
  }
  let scale = 1
  if (resize.mode === 'percent') {
    if (!Number.isFinite(resize.percent) || resize.percent <= 0) throw new Error('0보다 큰 비율을 입력하세요.')
    scale = resize.percent / 100
  } else if (resize.mode === 'pixels') {
    const bounds = [resize.width, resize.height].filter((side) => side !== undefined)
    if (!bounds.length || !bounds.every((side) => Number.isSafeInteger(side) && side > 0)) {
      throw new Error('가로나 세로에 1픽셀 이상의 정수를 입력하세요.')
    }
    scale = Math.min((resize.width ?? Infinity) / width, (resize.height ?? Infinity) / height)
    if (resize.withoutEnlargement) scale = Math.min(1, scale)
  }
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

export async function renderImageConversion(
  image: HTMLImageElement | ImageBitmap, originalWidth: number, originalHeight: number,
  format: ImageOutputFormat, options: ImageConversionOptions,
): Promise<ImageConversionResult> {
  if (format !== 'png' && (!Number.isFinite(options.quality) || options.quality < 0 || options.quality > 1)) {
    throw new Error('화질 설정이 올바르지 않습니다.')
  }
  if (format === 'jpeg' && !/^#[0-9a-f]{6}$/i.test(options.background)) {
    throw new Error('JPEG 배경색을 선택하세요.')
  }

  const { width, height } = getImageConversionSize(originalWidth, originalHeight, options.resize)
  if (width * height > maxOutputPixels) throw new Error('출력 이미지가 너무 큽니다. 크기를 줄여주세요.')
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d', { alpha: format !== 'jpeg' })
  if (!context) throw new Error('이미지 변환을 시작할 수 없습니다.')
  if (format === 'jpeg') {
    context.fillStyle = options.background
    context.fillRect(0, 0, width, height)
  }
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, width, height)
  const mime = `image/${format}`
  const blob = await canvas.convertToBlob({ type: mime, quality: options.quality })
  if (blob.type !== mime || !blob.size) throw new Error('선택한 형식으로 인코딩할 수 없습니다.')
  return { blob, format, originalWidth, originalHeight, width, height }
}

export async function convertImage(file: Blob, options: ImageConversionOptions): Promise<ImageConversionResult> {
  const source = await inspectConversionSource(file)
  if (source.animated) throw new ImageConversionSkipError('움직이는 이미지는 건너뜁니다.')
  const format = options.format === 'original' ? source.format : options.format
  if (format === 'gif' || format === 'bmp') {
    throw new ImageConversionSkipError('출력 형식을 JPEG, PNG 또는 WebP로 선택하세요.')
  }
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    return await renderImageConversion(bitmap, bitmap.width, bitmap.height, format, options)
  } finally {
    bitmap.close()
  }
}
