const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50
const END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50
const UTF8_FLAG = 0x0800
const UNICODE_PATH_EXTRA_FIELD = 0x7075
const MAX_ZIP_COMMENT_LENGTH = 65_535

const utf8Decoder = new TextDecoder('utf-8', { fatal: true })
const legacyKoreanDecoder = createLegacyKoreanDecoder()

function createLegacyKoreanDecoder(): TextDecoder | undefined {
  try {
    return new TextDecoder('euc-kr', { fatal: true })
  } catch {
    return undefined
  }
}

function readUint16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8)
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset]
    | (bytes[offset + 1] << 8)
    | (bytes[offset + 2] << 16)
    | (bytes[offset + 3] << 24)
  ) >>> 0
}

function decode(decoder: TextDecoder | undefined, bytes: Uint8Array): string | undefined {
  if (!decoder) return undefined

  try {
    return decoder.decode(bytes)
  } catch {
    return undefined
  }
}

function decodeLatin1(bytes: Uint8Array): string {
  let result = ''
  for (const byte of bytes) result += String.fromCharCode(byte)
  return result
}

function containsKoreanOrCjk(value: string): boolean {
  return /[\u3130-\u318f\u3400-\u9fff\uac00-\ud7a3]/u.test(value)
}

function readUnicodePathExtraField(
  bytes: Uint8Array,
  offset: number,
  length: number,
): string | undefined {
  const end = offset + length
  let cursor = offset

  while (cursor + 4 <= end) {
    const fieldId = readUint16(bytes, cursor)
    const fieldLength = readUint16(bytes, cursor + 2)
    const dataStart = cursor + 4
    const dataEnd = dataStart + fieldLength
    if (dataEnd > end) return undefined

    if (fieldId === UNICODE_PATH_EXTRA_FIELD && fieldLength >= 5 && bytes[dataStart] === 1) {
      return decode(utf8Decoder, bytes.subarray(dataStart + 5, dataEnd))
    }

    cursor = dataEnd
  }

  return undefined
}

function decodeZipEntryName(
  rawName: Uint8Array,
  utf8Flagged: boolean,
  unicodePath: string | undefined,
): string {
  if (unicodePath) return unicodePath

  const utf8Name = decode(utf8Decoder, rawName)
  if (utf8Flagged || utf8Name) return utf8Name ?? decodeLatin1(rawName)

  const koreanName = decode(legacyKoreanDecoder, rawName)
  if (koreanName && containsKoreanOrCjk(koreanName)) return koreanName

  return decodeLatin1(rawName)
}

function findEndOfCentralDirectory(bytes: Uint8Array): number {
  const minimumOffset = Math.max(0, bytes.length - 22 - MAX_ZIP_COMMENT_LENGTH)
  let candidate = -1

  for (let offset = bytes.length - 22; offset >= minimumOffset; offset -= 1) {
    if (readUint32(bytes, offset) !== END_OF_CENTRAL_DIRECTORY_SIGNATURE) continue
    const end = offset + 22 + readUint16(bytes, offset + 20)
    if (end === bytes.length) return offset
    if (candidate < 0 && end < bytes.length) candidate = offset
  }

  return candidate
}

export interface ZipDirectoryEntry {
  path: string
  flags: number
  compression: number
  size: number
  packedSize: number
  crc: number
  attributes: number
  offset: number
}

function readUint64(bytes: Uint8Array, offset: number): number {
  const value = readUint32(bytes, offset) + readUint32(bytes, offset + 4) * 0x100000000
  if (offset + 8 > bytes.length || !Number.isSafeInteger(value)) throw new Error('ZIP64 크기 정보를 읽을 수 없습니다.')
  return value
}

function readZip64Fields(bytes: Uint8Array, start: number, end: number, entry: ZipDirectoryEntry): void {
  for (let cursor = start; cursor + 4 <= end;) {
    const field = readUint16(bytes, cursor)
    const fieldEnd = cursor + 4 + readUint16(bytes, cursor + 2)
    cursor += 4
    if (fieldEnd > end) break
    if (field === 1) {
      for (const key of ['size', 'packedSize', 'offset'] as const) {
        if (entry[key] !== 0xffffffff) continue
        if (cursor + 8 > fieldEnd) throw new Error('ZIP64 항목 정보가 손상되었습니다.')
        entry[key] = readUint64(bytes, cursor)
        cursor += 8
      }
      return
    }
    cursor = fieldEnd
  }
  throw new Error('ZIP64 항목 정보가 없습니다.')
}

function readZipDirectory(bytes: Uint8Array, base = 0): ZipDirectoryEntry[] {
  const endOffset = findEndOfCentralDirectory(bytes)
  if (endOffset < 0) throw new Error('ZIP 파일 목록을 읽을 수 없습니다.')
  if (readUint32(bytes, endOffset + 4) !== 0) throw new Error('분할 ZIP 파일은 지원하지 않습니다.')

  let entryCount = readUint16(bytes, endOffset + 10)
  let cursor = readUint32(bytes, endOffset + 16)
  if (endOffset >= 20 && readUint32(bytes, endOffset - 20) === 0x07064b50) {
    const zip64 = readUint64(bytes, endOffset - 12) - base
    if (zip64 < 0 || zip64 + 56 > endOffset || readUint32(bytes, zip64) !== 0x06064b50) throw new Error('ZIP64 파일 목록이 손상되었습니다.')
    if (readUint32(bytes, zip64 + 16) !== 0 || readUint32(bytes, zip64 + 20) !== 0) throw new Error('분할 ZIP 파일은 지원하지 않습니다.')
    entryCount = readUint64(bytes, zip64 + 32)
    cursor = readUint64(bytes, zip64 + 48)
  }
  cursor -= base
  if (cursor < 0 || cursor > endOffset) throw new Error('ZIP 파일 목록 위치가 올바르지 않습니다.')

  const entries: ZipDirectoryEntry[] = []

  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > bytes.length || readUint32(bytes, cursor) !== CENTRAL_DIRECTORY_SIGNATURE) {
      throw new Error('ZIP 항목 정보를 읽을 수 없습니다.')
    }

    const flags = readUint16(bytes, cursor + 8)
    const nameLength = readUint16(bytes, cursor + 28)
    const extraLength = readUint16(bytes, cursor + 30)
    const commentLength = readUint16(bytes, cursor + 32)
    const nameStart = cursor + 46
    const extraStart = nameStart + nameLength
    const nextCursor = extraStart + extraLength + commentLength
    if (nextCursor > endOffset) throw new Error('ZIP 파일명이 손상되었습니다.')

    const rawName = bytes.subarray(nameStart, extraStart)
    const unicodePath = readUnicodePathExtraField(bytes, extraStart, extraLength)
    const entry: ZipDirectoryEntry = {
      path: decodeZipEntryName(rawName, Boolean(flags & UTF8_FLAG), unicodePath),
      flags,
      compression: readUint16(bytes, cursor + 10),
      size: readUint32(bytes, cursor + 24),
      packedSize: readUint32(bytes, cursor + 20),
      crc: readUint32(bytes, cursor + 16),
      attributes: readUint32(bytes, cursor + 38),
      offset: readUint32(bytes, cursor + 42),
    }
    if (entry.size === 0xffffffff || entry.packedSize === 0xffffffff || entry.offset === 0xffffffff) {
      readZip64Fields(bytes, extraStart, extraStart + extraLength, entry)
    }
    entries.push(entry)
    cursor = nextCursor
  }

  return entries
}

export async function readZipFileDirectory(file: File): Promise<ZipDirectoryEntry[]> {
  // The listing and ZIP64 locator sit at the end; even a large stored video needn't be buffered to open a ZIP.
  const base = Math.max(0, file.size - MAX_ZIP_COMMENT_LENGTH - 22 - 20)
  const tail = new Uint8Array(await file.slice(base).arrayBuffer())
  const end = findEndOfCentralDirectory(tail)
  if (end < 0) throw new Error('ZIP 파일 목록을 읽을 수 없습니다.')
  let start = readUint32(tail, end + 16)
  if (end >= 20 && readUint32(tail, end - 20) === 0x07064b50) {
    const offset = readUint64(tail, end - 12)
    const header = new Uint8Array(await file.slice(offset, offset + 56).arrayBuffer())
    if (header.length !== 56 || readUint32(header, 0) !== 0x06064b50) throw new Error('ZIP64 파일 목록이 손상되었습니다.')
    start = readUint64(header, 48)
  }
  if (start >= base) return readZipDirectory(tail, base)
  return readZipDirectory(new Uint8Array(await file.slice(start).arrayBuffer()), start)
}

export function readZipEntryNames(bytes: Uint8Array): string[] {
  try {
    return readZipDirectory(bytes).map(entry => entry.path)
  } catch {
    // The viewer can still use the names from its own ZIP decoder.
    return []
  }
}

export function isMacosArchiveMetadata(path: string): boolean {
  const segments = path.replaceAll('\\', '/').split('/').filter(Boolean)
  const fileName = segments.at(-1) ?? ''

  return segments.some((segment) => {
    const normalizedSegment = segment.toLowerCase()
    return normalizedSegment === '__macosx' || normalizedSegment === '.appledouble'
  })
    || fileName.startsWith('._')
    || fileName.toLowerCase() === '.ds_store'
}
