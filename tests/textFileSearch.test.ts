import { describe, expect, it } from 'vitest'

import { findMatchingTextLines, getTextSearchLocation } from '@/services/textFileSearch'

describe('search across selected text files', () => {
  it('counts matching lines once across CRLF, CR and LF, ignoring case and treating punctuation literally', () => {
    const text = 'no\r\n\r[A.B] and [a.b]\naZb\r[a.b]'
    const result = findMatchingTextLines(text, '[a.b]', 10)
    expect(result.total).toBe(2)
    expect(result.lines.map(({ line, match }) => [line, match])).toEqual([[3, '[A.B]'], [5, '[a.b]']])
    const location = getTextSearchLocation(text, 5, '[A.B]')!
    expect(text.slice(location.from, location.to)).toBe('[a.b]')
  })

  it('clips long JSON lines around the match and counts results after the display limit', () => {
    const text = 'x'.repeat(20_000) + 'WORD' + 'y'.repeat(1_000) + '\nword\nword'
    const { total, lines } = findMatchingTextLines(text, 'word', 1)
    expect(total).toBe(3)
    expect(lines).toHaveLength(1)
    expect(lines[0].before).toMatch(/^…x{45}$/)
    expect(lines[0].after).toMatch(/^y{70}…$/)
    expect(findMatchingTextLines(text, 'word', 1, 2).lines.map(hit => hit.line)).toEqual([3])
    expect(getTextSearchLocation(text, 1, 'word')).toEqual({ from: 20_000, to: 20_004, column: 20_000 })
    expect(getTextSearchLocation(text, 4, 'word')).toBeUndefined()
  })
})
