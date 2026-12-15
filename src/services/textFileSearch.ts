import { createTextDecoder, readEncodingHint, readLegacyEncoding, type TextFileEncoding } from './textFile'

export interface TextLineMatch {
  line: number
  before: string
  match: string
  after: string
}

export const TEXT_SEARCH_PAGE_SIZE = 100

function literalPattern(query: string): RegExp {
  return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu')
}

interface SearchOptions {
  limit: number
  skip?: number
  signal?: AbortSignal
  // Paging reuses the encoding and total from the first complete pass.
  pageEncoding?: TextFileEncoding
}

interface SearchResult {
  total: number
  lines: TextLineMatch[]
  encoding: TextFileEncoding
}

function createLineScanner(query: string, { limit, skip = 0 }: SearchOptions) {
  const pattern = literalPattern(query)
  const breaks = /\r\n|[\r\n]/g
  const before = 45
  const after = 70
  const overlap = before + query.length + after
  const lines: TextLineMatch[] = []
  let total = 0
  let line = 1
  let trailingCR = false
  let tail = ''
  let clipped = false
  let matched = false

  function inspect(part: string, complete: boolean): void {
    if (matched) return
    const text = tail + part
    const hit = pattern.exec(text)
    // For a line spanning chunks, retain only enough context for a split
    // match or an unfinished snippet, even if the file has no line breaks.
    if (!complete && (!hit || hit.index + hit[0].length + after >= text.length)) {
      clipped ||= text.length > overlap
      tail = text.slice(-overlap)
      return
    }
    if (!hit) return
    matched = true
    total++
    if (total <= skip || lines.length >= limit) return
    const end = hit.index + hit[0].length
    lines.push({
      line,
      before: (clipped || hit.index > before ? '…' : '') + text.slice(Math.max(0, hit.index - before), hit.index),
      match: hit[0].length > 100 ? hit[0].slice(0, 100) + '…' : hit[0],
      after: text.slice(end, end + after) + (end + after < text.length ? '…' : ''),
    })
  }

  function push(text: string, final: boolean): void {
    if (!text && !final) return
    let start = trailingCR && text.startsWith('\n') ? 1 : 0
    trailingCR = text.endsWith('\r')
    breaks.lastIndex = start
    let next: RegExpExecArray | null
    while ((next = breaks.exec(text))) {
      inspect(text.slice(start, next.index), true)
      start = breaks.lastIndex
      line++
      tail = ''
      clipped = false
      matched = false
    }
    inspect(text.slice(start), final)
  }

  return { push, lines, get total() { return total } }
}

export async function searchTextFile(file: File, query: string, options: SearchOptions): Promise<SearchResult> {
  const { signal, pageEncoding, limit } = options
  signal?.throwIfAborted()
  if (!query || /[\r\n]/.test(query)) return { total: 0, lines: [], encoding: 'UTF-8' }
  let encoding = pageEncoding ?? await readEncodingHint(file)

  // Validate unmarked UTF-8 while searching. If validation fails, restart
  // with the same legacy encoding the viewer would select for the full file.
  while (true) {
    signal?.throwIfAborted()
    const decoder = createTextDecoder(encoding ?? 'UTF-8', !encoding)
    const scanner = createLineScanner(query, options)
    const reader = file.stream().getReader()
    const cancel = () => { void reader.cancel() }
    signal?.addEventListener('abort', cancel, { once: true })
    let offset = 0
    let firstNonAscii = -1
    let lastYield = performance.now()
    try {
      while (true) {
        const { done, value } = await reader.read()
        signal?.throwIfAborted()
        if (!encoding && value && firstNonAscii < 0) {
          const index = value.findIndex(byte => byte >= 0x80)
          if (index !== -1) firstNonAscii = offset + index
          offset += value.byteLength
        }
        let text: string
        try {
          text = decoder.decode(value, { stream: !done })
        } catch (error) {
          if (encoding || firstNonAscii < 0 || !(error instanceof TypeError)) throw error
          encoding = await readLegacyEncoding(file, firstNonAscii)
          break
        }
        scanner.push(text, done)
        if (done || (pageEncoding && scanner.lines.length >= limit)) {
          return { total: scanner.total, lines: scanner.lines, encoding: encoding ?? 'UTF-8' }
        }
        // In-memory files may resolve every read without yielding to UI events.
        if (performance.now() - lastYield > 32) {
          await new Promise(resolve => setTimeout(resolve, 0))
          signal?.throwIfAborted()
          lastYield = performance.now()
        }
      }
    } finally {
      signal?.removeEventListener('abort', cancel)
      await reader.cancel()
    }
  }
}

export function getTextSearchLocation(text: string, line: number, query?: string): { from: number; to: number; column: number } | undefined {
  if (!Number.isSafeInteger(line) || line < 1) return
  const breaks = /\r\n|[\r\n]/g
  let from = 0
  for (let index = 1; index < line; index++) {
    if (!breaks.exec(text)) return
    from = breaks.lastIndex
  }
  const end = breaks.exec(text)?.index ?? text.length
  const found = query ? literalPattern(query).exec(text.slice(from, end)) : null
  const column = found?.index ?? 0
  return { from: from + column, to: found ? from + column + found[0].length : end, column }
}
