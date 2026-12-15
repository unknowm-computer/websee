import { describe, expect, it, vi } from 'vitest'

import { encodeTextFile } from '@/services/textFile'
import { getTextSearchLocation, searchTextFile } from '@/services/textFileSearch'

function chunkedFile(bytes: Uint8Array<ArrayBuffer>, chunkSize: number): File {
  const file = new File([bytes], 'split.txt')
  vi.spyOn(file, 'stream').mockImplementation(() => {
    let offset = 0
    return new ReadableStream({
      pull(controller) {
        if (offset >= bytes.length) return controller.close()
        controller.enqueue(bytes.subarray(offset, offset + chunkSize))
        offset += chunkSize
      },
    })
  })
  return file
}

describe('search across selected text files', () => {
  it('counts matching lines once across CRLF, CR and LF, ignoring case and treating punctuation literally', async () => {
    const text = 'no\r\n\r[A.B] and [a.b]\naZb\r[a.b]'
    const result = await searchTextFile(chunkedFile(new TextEncoder().encode(text), 1), '[a.b]', { limit: 10 })
    expect(result.total).toBe(2)
    expect(result.lines.map(({ line, match }) => [line, match])).toEqual([[3, '[A.B]'], [5, '[a.b]']])
    const location = getTextSearchLocation(text, 5, '[A.B]')!
    expect(text.slice(location.from, location.to)).toBe('[a.b]')
  })

  it('clips long JSON lines around a split match and counts results after the display limit', async () => {
    const text = 'x'.repeat(20_000) + 'WORD' + 'y'.repeat(1_000) + 'word\nword\nword'
    const file = chunkedFile(new TextEncoder().encode(text), 101)
    const { total, lines, encoding } = await searchTextFile(file, 'word', { limit: 1 })
    expect(total).toBe(3)
    expect(lines).toHaveLength(1)
    expect(lines[0].before).toMatch(/^…x{45}$/)
    expect(lines[0].after).toMatch(/^y{70}…$/)
    const page = await searchTextFile(file, 'word', { limit: 1, skip: 2, pageEncoding: encoding })
    expect(page.lines.map(hit => hit.line)).toEqual([3])
    expect(getTextSearchLocation(text, 1, 'word')).toEqual({ from: 20_000, to: 20_004, column: 20_000 })
    expect(getTextSearchLocation(text, 4, 'word')).toBeUndefined()
  })

  it('streams to the end beyond both the old search cap and the viewer warning', async () => {
    const file = new File(['x'.repeat(11 * 1024 * 1024), '끝단어\r\n끝단어'], 'big.txt')
    const slice = vi.spyOn(file, 'slice')
    const result = await searchTextFile(file, '끝단어', { limit: 2 })
    expect(result.lines.map(hit => hit.line)).toEqual([1, 2])
    expect(result.lines[0].before).toBe('…' + 'x'.repeat(45))
    expect(slice.mock.calls.every(([start = 0, end = file.size]) => end - start <= 64 * 1024)).toBe(true)
  })

  it.each(['UTF-8', 'UTF-16 LE', 'UTF-16 BE', 'CP949', 'Shift-JIS', 'EUC-JP'] as const)(
    'decodes %s across single-byte chunks and keeps snippets and line numbers intact',
    async encoding => {
      const word = encoding === 'CP949' ? '한글 메모입니다' : 'あいうえお'
      const { bytes } = await encodeTextFile('head\r\nleft ' + word + ' right\r' + word, encoding)
      const result = await searchTextFile(chunkedFile(bytes, 1), word, { limit: 2 })
      expect(result.encoding).toBe(encoding)
      expect(result.lines).toEqual([
        { line: 2, before: 'left ', match: word, after: ' right' },
        { line: 3, before: '', match: word, after: '' },
      ])
    },
  )

  it('restarts decoding after a long ASCII header without counting previous hits twice', async () => {
    const { bytes } = await encodeTextFile('한글 메모입니다', 'CP949')
    const file = new File(['hit\n', 'a'.repeat(1_000_000), '\nhit ', bytes], 'legacy.txt')
    const result = await searchTextFile(file, 'hit', { limit: 2 })
    expect(result.total).toBe(2)
    expect(result.lines[1]).toMatchObject({ line: 3, after: ' 한글 메모입니다' })
  })

  it('counts files beyond the first page and stops paging once the requested lines arrive', async () => {
    const file = new File(['hit\nhit\nhit\n'], 'page.txt')
    const result = await searchTextFile(file, 'hit', { limit: 0 })
    expect(result.total).toBe(3)
    expect(result.lines).toEqual([])

    const cancel = vi.fn()
    vi.spyOn(file, 'stream').mockImplementation(() => new ReadableStream({
      start(controller) { controller.enqueue(new TextEncoder().encode('hit\nhit\n')) },
      cancel,
    }))
    const page = await searchTextFile(file, 'hit', { limit: 1, skip: 1, pageEncoding: result.encoding })
    expect(page.lines.map(hit => hit.line)).toEqual([2])
    expect(cancel).toHaveBeenCalledOnce()
  })

  it('cancels the current reader even while waiting for the next chunk', async () => {
    const file = new File(['waiting'], 'slow.txt')
    const controller = new AbortController()
    const cancel = vi.fn()
    vi.spyOn(file, 'stream').mockImplementation(() => new ReadableStream({
      pull() { controller.abort() },
      cancel,
    }))
    await expect(searchTextFile(file, 'text', { limit: 1, signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    })
    expect(cancel).toHaveBeenCalledOnce()
  })
})
