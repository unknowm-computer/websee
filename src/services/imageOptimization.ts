import oxipngWasmUrl from '@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm?url'
import { ImageConversionSkipError } from './imageConversion'

// jpegtran only writes the primary JPEG. Rewriting an MPO or a motion photo
// would either discard its appended data or invalidate its MPF image offsets.
function checkSingleJpeg(data: Uint8Array): void {
  if (data[0] !== 0xff || data[1] !== 0xd8) throw new Error('JPEG 파일을 읽을 수 없습니다.')
  let offset = 2
  while (offset < data.length) {
    offset = data.indexOf(0xff, offset)
    if (offset === -1) break
    while (data[offset] === 0xff) offset++
    const marker = data[offset++]
    if (marker === 0 || marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (marker === 0xd9) {
      if (offset !== data.length) throw new ImageConversionSkipError('추가 데이터가 포함된 JPEG는 건너뜁니다.')
      return
    }
    const length = (data[offset] << 8) | data[offset + 1]
    if (length < 2 || offset + length > data.length) break
    if (marker === 0xe2 && String.fromCharCode(...data.subarray(offset + 2, offset + 6)) === 'MPF\0') {
      throw new ImageConversionSkipError('여러 이미지가 포함된 JPEG는 건너뜁니다.')
    }
    // libjpeg regenerates JFIF's APP0 even with -copy all, dropping its optional thumbnail.
    if (marker === 0xe0 && length > 16 &&
        String.fromCharCode(...data.subarray(offset + 2, offset + 7)) === 'JFIF\0') {
      throw new ImageConversionSkipError('내장 JFIF 미리보기를 보존하기 위해 건너뜁니다.')
    }
    offset += length
  }
  throw new Error('JPEG 파일이 손상되어 최적화할 수 없습니다.')
}

export async function optimizeImageLosslessly(file: Blob, format: 'jpeg' | 'png'): Promise<Blob> {
  const data = new Uint8Array(await file.arrayBuffer())
  let output: Uint8Array
  if (format === 'jpeg') {
    checkSingleJpeg(data)
    const { default: jpegtran } = await import('js-mozjpeg/src/jpegtran.min.js')
    const result = jpegtran(data, ['-copy', 'all', '-optimize'])
    // The Emscripten CLI wrapper reports its successful exit on stderr as well.
    if (result instanceof Error || !result.data.length ||
        !result.stderr.trim().split('\n').every((line) => line === '' || line.startsWith('exit(0) called,'))) {
      throw new Error('JPEG 무손실 최적화에 실패했습니다.')
    }
    output = result.data
  } else {
    const { default: init, optimise } = await import('@jsquash/oxipng/codec/pkg/squoosh_oxipng.js')
    await init(oxipngWasmUrl)
    // IHDR's interlace byte is at offset 28. Keep it and the RGB of transparent pixels.
    output = optimise(data, 2, data[28] === 1, false)
  }
  return output.byteLength < file.size
    ? new Blob([new Uint8Array(output)], { type: `image/${format}` })
    : file
}
