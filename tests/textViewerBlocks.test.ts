import { describe, expect, it } from 'vitest'

import { getTextSearchLocation } from '@/services/textFileSearch'
import { splitTextBlocks } from '@/services/textViewerBlocks'

describe('large text viewer blocks', () => {
  it('preserves blank lines, Unicode and search offsets across block boundaries', () => {
    const prefix = '한글 🍀\n\n'.repeat(48)
    const text = prefix + '다음 줄의 검색어\n마지막 줄'
    const blocks = splitTextBlocks(text)
    expect(blocks.map(block => block.text).join('')).toBe(text)
    expect(blocks[0]).toEqual({ start: 0, text: prefix, lines: 96 })
    expect(blocks[1]).toMatchObject({ start: prefix.length, lines: 2 })
    const location = getTextSearchLocation(text, 97, '검색어')!
    const { start, text: block } = blocks[1]
    expect(block.slice(location.from - start, location.to - start)).toBe('검색어')
  })

  it('keeps long lines intact and does not add a blank block after a trailing newline', () => {
    const line = 'x'.repeat(12_000) + '\n'
    expect(splitTextBlocks(line + line)).toEqual([
      { start: 0, text: line, lines: 1 },
      { start: line.length, text: line, lines: 1 },
    ])
  })
})
