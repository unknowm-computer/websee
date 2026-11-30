import { convertImage, ImageConversionSkipError, inspectConversionSource } from './imageConversion'
import type { ImageConversionRequest, ImageConversionResponse } from '@/types/imageConversion'

async function processImage({ file, job, width, height }: ImageConversionRequest): Promise<ImageConversionResponse> {
  if (job.mode === 'convert') {
    return { status: 'ready', ...await convertImage(file, job.options) }
  }

  const { format, animated } = await inspectConversionSource(file)
  if (animated) return { status: 'skipped', note: '움직이는 이미지입니다.' }
  if (format !== 'png' && format !== 'jpeg') {
    return { status: 'skipped', note: '무손실 최적화는 JPEG와 PNG를 지원합니다.' }
  }

  const { optimizeImageLosslessly } = await import('./imageOptimization')
  const blob = await optimizeImageLosslessly(file, format)
  if (blob.size >= file.size) {
    return { status: 'skipped', note: '최적화해도 용량이 줄지 않습니다.' }
  }
  if (!width || !height) {
    const bitmap = await createImageBitmap(file)
    width = bitmap.width
    height = bitmap.height
    bitmap.close()
  }
  return { status: 'ready', blob, format, width, height, originalWidth: width, originalHeight: height }
}

self.onmessage = async ({ data }: MessageEvent<ImageConversionRequest>): Promise<void> => {
  let response: ImageConversionResponse
  try {
    response = await processImage(data)
  } catch (error) {
    response = {
      status: error instanceof ImageConversionSkipError ? 'skipped' : 'failed',
      note: error instanceof Error ? error.message : '이미지를 처리하지 못했습니다.',
    }
  }
  self.postMessage(response)
}
