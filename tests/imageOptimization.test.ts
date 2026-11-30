import { describe, expect, it } from 'vitest'
import { ImageConversionSkipError } from '@/services/imageConversion'
import { optimizeImageLosslessly } from '@/services/imageOptimization'

describe('lossless JPEG optimization', () => {
  const start = [0xff, 0xd8]
  const end = [0xff, 0xd9]

  it.each([
    ['motion photo with video after EOI', [...start, ...end, 0, 0, 0, 24, 102, 116, 121, 112]],
    ['MPO with an MPF APP2 segment', [...start, 0xff, 0xe2, 0, 6, 77, 80, 70, 0, ...end]],
    ['JFIF with a 1×1 RGB thumbnail', [
      ...start, 0xff, 0xe0, 0, 19, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 1, 1, 255, 0, 0, ...end,
    ]],
  ] as const)('skips %s to preserve its auxiliary data', async (_name, bytes) => {
    const image = new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' })
    await expect(optimizeImageLosslessly(image, 'jpeg')).rejects.toBeInstanceOf(ImageConversionSkipError)
  })
})
