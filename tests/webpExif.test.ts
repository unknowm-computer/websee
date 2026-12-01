import { describe, expect, it, vi } from 'vitest'

import { readWebpExif } from '@/services/webpExif'

function uint32(value: number): ArrayBuffer {
  const bytes = new ArrayBuffer(4)
  new DataView(bytes).setUint32(0, value, true)
  return bytes
}

function chunk(name: string, payload: Blob): Blob {
  return new Blob([name, uint32(payload.size), payload, new Uint8Array(payload.size % 2)])
}

function webp(chunks: BlobPart[], flags = 0x08): Blob {
  const extended = chunk('VP8X', new Blob([new Uint8Array([flags]), new Uint8Array(9)]))
  const body = new Blob(['WEBP', extended, ...chunks])
  return new Blob(['RIFF', uint32(body.size), body])
}

describe('WebP EXIF chunk', () => {
  it.each([
    ['', 'II*\0\x08\0\0\0'],
    ['Exif\0\0', 'MM\0*\0\0\0\x08'],
  ])('returns only the TIFF data after an odd-sized image chunk (%j)', async (prefix, tiff) => {
    const image = chunk('VP8 ', new Blob([new Uint8Array(131073)]))
    const tiffPayload = new Blob([tiff, new Uint8Array(6)])
    const file = webp([image, chunk('EXIF', new Blob([prefix, tiffPayload]))])
    const slice = vi.spyOn(file, 'slice')
    const result = await readWebpExif(file)
    expect(await result?.arrayBuffer()).toEqual(await tiffPayload.arrayBuffer())
    expect(slice.mock.calls.every(([from = 0, to = file.size]) => to - from <= 30)).toBe(true)
  })

  it('skips chunk traversal when VP8X does not advertise EXIF', async () => {
    const file = webp([chunk('VP8 ', new Blob(['data']))], 0)
    const slice = vi.spyOn(file, 'slice')
    expect(await readWebpExif(file)).toBeUndefined()
    expect(slice).toHaveBeenCalledTimes(1)
  })

  it('finds EXIF after thousands of animation frames without a Blob read for every frame', async () => {
    const image = new Uint8Array([0x2f, 0, 0, 0, 0, 7, 0xd0, 0xff, 0xfe, 0xf7, 0xbf, 0xff, 0x81, 0x88, 0xe8, 0x7f, 0])
    const frame = chunk('ANMF', new Blob([new Uint8Array(16), chunk('VP8L', new Blob([image]))]))
    const tiff = new Blob(['II*\0\x08\0\0\0', new Uint8Array(6)])
    const file = webp([
      chunk('ANIM', new Blob([new Uint8Array(6)])),
      ...Array<Blob>(4100).fill(frame),
      chunk('EXIF', tiff),
    ], 0x0a)
    const slice = vi.spyOn(file, 'slice')
    expect(await (await readWebpExif(file))?.arrayBuffer()).toEqual(await tiff.arrayBuffer())
    expect(slice.mock.calls.length).toBeLessThan(100)
  })

  it('rejects an invalid TIFF signature, an oversized chunk and truncated RIFF data', async () => {
    const invalid = webp([chunk('EXIF', new Blob(['unrelated text']))])
    const oversized = webp(['EXIF', uint32(2048), 'II*\0\x08\0\0\0'])
    expect(await readWebpExif(invalid)).toBeUndefined()
    expect(await readWebpExif(oversized)).toBeUndefined()
    expect(await readWebpExif(invalid.slice(0, -1))).toBeUndefined()
  })
})
