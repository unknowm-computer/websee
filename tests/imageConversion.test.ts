import { describe, expect, it } from 'vitest'
import {
  convertImage,
  getImageConversionSize,
  ImageConversionSkipError,
  inspectConversionSource,
  type ImageConversionOptions,
} from '@/services/imageConversion'

const conversion: ImageConversionOptions = {
  format: 'png', resize: { mode: 'original' }, quality: 0.9, background: '#ffffff',
}

function pngChunk(type: string, payload = new Uint8Array(0)): Blob {
  const length = new ArrayBuffer(4)
  new DataView(length).setUint32(0, payload.byteLength)
  return new Blob([length, type, payload, new Uint8Array(4)])
}

describe('static image conversion', () => {
  const pngSignature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
  const pngHeader = pngChunk('IHDR', new Uint8Array(13))

  it('skips APNG before decoding, including when ancillary chunks precede acTL', async () => {
    const apng = new Blob([
      pngSignature, pngHeader, pngChunk('pHYs', new Uint8Array(9)),
      pngChunk('acTL', new Uint8Array([0, 0, 0, 2, 0, 0, 0, 0])), pngChunk('IDAT'),
    ])
    await expect(convertImage(apng, conversion)).rejects.toBeInstanceOf(ImageConversionSkipError)
  })

  it('does not interpret acTL text inside a PNG metadata chunk as animation', async () => {
    const still = new Blob([pngSignature, pngHeader, pngChunk('tEXt', new TextEncoder().encode('acTL')), pngChunk('IDAT')])
    await expect(inspectConversionSource(still)).resolves.toEqual({ format: 'png', animated: false })
  })

  it('distinguishes the WebP animation flag from the alpha flag', async () => {
    function webpWithFlags(flags: number): Blob {
      return new Blob(['RIFF', new Uint8Array([22, 0, 0, 0]), 'WEBPVP8X', new Uint8Array([10, 0, 0, 0, flags]), new Uint8Array(9)])
    }
    await expect(convertImage(webpWithFlags(0x12), conversion)).rejects.toBeInstanceOf(ImageConversionSkipError)
    await expect(inspectConversionSource(webpWithFlags(0x10))).resolves.toEqual({ format: 'webp', animated: false })
  })
})

describe('image conversion dimensions', () => {
  it('fits portrait and landscape images inside the same batch size without enlarging smaller ones', () => {
    const bounds = { mode: 'pixels', width: 1920, height: 1080, withoutEnlargement: true } as const
    expect(getImageConversionSize(4000, 3000, bounds)).toEqual({ width: 1440, height: 1080 })
    expect(getImageConversionSize(3000, 4000, bounds)).toEqual({ width: 810, height: 1080 })
    expect(getImageConversionSize(800, 600, bounds)).toEqual({ width: 800, height: 600 })
  })

  it('preserves aspect ratio with one specified dimension or a percentage', () => {
    expect(getImageConversionSize(40, 20, { mode: 'pixels', height: 50, withoutEnlargement: false })).toEqual({ width: 100, height: 50 })
    expect(getImageConversionSize(40, 20, { mode: 'percent', percent: 50 })).toEqual({ width: 20, height: 10 })
    expect(getImageConversionSize(20, 1, { mode: 'percent', percent: 10 })).toEqual({ width: 2, height: 1 })
  })
})
