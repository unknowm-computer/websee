const HEADER_WINDOW_BYTES = 4096

function signature(buffer: ArrayBuffer, offset: number, length = 4): string {
  return String.fromCharCode(...new Uint8Array(buffer, offset, length))
}

export async function readWebpExif(file: Blob): Promise<Blob | undefined> {
  if (file.size < 30) return
  try {
    const header = await file.slice(0, 30).arrayBuffer()
    if (signature(header, 0) !== 'RIFF' || signature(header, 8) !== 'WEBP' || signature(header, 12) !== 'VP8X') return
    const view = new DataView(header)
    const end = 8 + view.getUint32(4, true)
    const extendedSize = view.getUint32(16, true)
    if (end > file.size || extendedSize < 10 || !(view.getUint8(20) & 0x08)) return

    let offset = 20 + extendedSize + (extendedSize % 2)
    let bufferStart = 0
    let buffer = view
    let readLength = 8
    while (offset + 8 <= end) {
      if (offset + 8 > bufferStart + buffer.byteLength) {
        bufferStart = offset
        buffer = new DataView(await file.slice(offset, Math.min(end, offset + readLength)).arrayBuffer())
      }
      const chunkOffset = offset - bufferStart
      const size = buffer.getUint32(chunkOffset + 4, true)
      const start = offset + 8
      offset = start + size + (size % 2)
      if (offset > end) return
      // Batch nearby headers while jumping directly over large image/frame payloads.
      readLength = size < HEADER_WINDOW_BYTES ? HEADER_WINDOW_BYTES : 8
      if (signature(buffer.buffer, chunkOffset) !== 'EXIF') continue

      const prefix = await file.slice(start, start + Math.min(size, 14)).arrayBuffer()
      const tiff = size >= 6 && signature(prefix, 0, 6) === 'Exif\0\0' ? 6 : 0
      if (size - tiff < 8) return
      const magic = signature(prefix, tiff)
      if (magic === 'II*\0' || magic === 'MM\0*') return file.slice(start + tiff, start + size)
      return
    }
  } catch {
    // Metadata is optional when the local file becomes unreadable.
    return
  }
}
