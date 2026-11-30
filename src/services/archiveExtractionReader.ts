import { openArchiveWorker } from './archiveWorker'
import { readZipFileDirectory, type ZipDirectoryEntry } from './zipFileNames'
import { getExtension, isRarArchiveFileName, isZipArchiveFileName } from '@/utils/media'

export interface ArchiveExtractionEntry {
  path: string
  directory: boolean
  size: number
}

export interface ArchiveExtractionReader {
  entries: ArchiveExtractionEntry[]
  read(index: number): Promise<Blob>
  close(): void
}

const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  return crc >>> 0
})

async function readZipPayload(file: File, entry: ZipDirectoryEntry, signal?: AbortSignal): Promise<Blob> {
  signal?.throwIfAborted()
  const local = new DataView(await file.slice(entry.offset, entry.offset + 30).arrayBuffer())
  if (local.byteLength !== 30 || local.getUint32(0, true) !== 0x04034b50
    || local.getUint16(8, true) !== entry.compression || (local.getUint16(6, true) & 1)) {
    throw new Error('ZIP 항목 헤더가 손상되었거나 암호화되어 있습니다.')
  }
  const start = entry.offset + 30 + local.getUint16(26, true) + local.getUint16(28, true)
  if (start + entry.packedSize > file.size) throw new Error('ZIP 항목 데이터가 잘렸습니다.')
  const payload = file.slice(start, start + entry.packedSize)
  if (entry.compression === 8) {
    // A gzip frame lets the native decoder verify ZIP's CRC and size as it inflates.
    const header = new Uint8Array([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff])
    const trailer = new DataView(new ArrayBuffer(8))
    trailer.setUint32(0, entry.crc, true)
    trailer.setUint32(4, entry.size, true)
    const stream = new Blob([header, payload, trailer.buffer]).stream().pipeThrough(new DecompressionStream('gzip'), { signal })
    let written = 0
    const bounded = stream.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        written += chunk.byteLength
        if (written > entry.size) throw new Error('ZIP 항목 크기가 일치하지 않습니다.')
        controller.enqueue(chunk)
      },
    }), { signal })
    try {
      const blob = await new Response(bounded).blob()
      if (blob.size !== entry.size) throw new Error('ZIP 항목 크기가 일치하지 않습니다.')
      return blob
    } catch (error) {
      signal?.throwIfAborted()
      throw new Error(`ZIP 항목 데이터를 풀 수 없습니다: ${entry.path}`, { cause: error })
    }
  }

  if (entry.packedSize !== entry.size) throw new Error('ZIP 항목 크기가 일치하지 않습니다.')
  let crc = 0xffffffff
  await payload.stream().pipeTo(new WritableStream<Uint8Array>({
    write(chunk) {
      for (const byte of chunk) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff]
    },
  }), { signal })
  if (((~crc) >>> 0) !== entry.crc) throw new Error(`ZIP 항목 데이터가 손상되었습니다: ${entry.path}`)
  return payload
}

async function openZip(file: File, signal?: AbortSignal): Promise<ArchiveExtractionReader> {
  const records = (await readZipFileDirectory(file)).filter(entry => {
    const type = entry.attributes >>> 28
    return type === 0 || type === 4 || type === 8 // directories and regular files only
  })
  const entries = records.map(entry => {
    if (entry.flags & 1) throw new Error('암호화된 ZIP 파일은 지원하지 않습니다.')
    const directory = /[\\/]$/u.test(entry.path) || (entry.attributes & 16) !== 0 || entry.attributes >>> 28 === 4
    if (!directory && entry.compression !== 0 && entry.compression !== 8) {
      throw new Error(`지원하지 않는 ZIP 압축 방식입니다 (${entry.compression}).`)
    }
    return { path: entry.path, size: entry.size, directory }
  })
  signal?.throwIfAborted()
  return { entries, read: index => readZipPayload(file, records[index], signal), close() {} }
}

export async function openArchiveForExtraction(file: File, signal?: AbortSignal): Promise<ArchiveExtractionReader> {
  signal?.throwIfAborted()
  if (isZipArchiveFileName(file.name)) return openZip(file, signal)
  const rar = isRarArchiveFileName(file.name)
  if (!rar && getExtension(file.name) !== '7z') throw new Error('지원하지 않는 압축파일 형식입니다.')
  const createWorker = rar
    ? () => new Worker(new URL('./rarExtraction.worker.ts', import.meta.url), { type: 'module' })
    : () => new Worker(new URL('./sevenZip.worker.ts', import.meta.url), { type: 'module' })
  const archive = await openArchiveWorker(file, createWorker, { includeDirectories: true, forwardOnly: rar, signal })
  return {
    entries: archive.entries,
    async read(index) {
      signal?.throwIfAborted()
      const entry = archive.entries[index]
      const bytes = await archive.readEntry(entry.index)
      if (bytes.byteLength !== entry.size) throw new Error('압축을 푼 항목의 크기가 일치하지 않습니다.')
      return new Blob([bytes])
    },
    close: archive.release,
  }
}
