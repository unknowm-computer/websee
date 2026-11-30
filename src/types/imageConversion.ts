import type { ImageConversionOptions, ImageOutputFormat } from '@/services/imageConversion'

export type ImageConversionJob =
  | { mode: 'convert'; options: ImageConversionOptions }
  | { mode: 'optimize' }

export interface ImageConversionRow {
  id: string
  name: string
  originalBytes: number
  originalWidth?: number
  originalHeight?: number
  width?: number
  height?: number
  images?: { original: File; output: Blob }
  outputName?: string
  status: 'ready' | 'skipped' | 'failed' | 'saved'
  note?: string
}

export interface ImageConversionRequest {
  file: File
  job: ImageConversionJob
  width?: number
  height?: number
}

export type ImageConversionResponse =
  | { status: 'ready'; blob: Blob; format: ImageOutputFormat; originalWidth: number; originalHeight: number; width: number; height: number }
  | { status: 'skipped' | 'failed'; note: string }
