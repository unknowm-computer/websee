import { describe, expect, it } from 'vitest'

import { parseTextTable } from '@/services/textTable'

describe('text table preview', () => {
  it('keeps CSV fields as text and handles quoted commas, quotes and line breaks', () => {
    const text = '\uFEFF코드,이름,메모\r\n00123,"김, 철수","첫째 줄\r\n""둘째 줄"""\r\n'
    expect(parseTextTable(text, ',')).toEqual({
      header: ['코드', '이름', '메모'],
      rows: [['00123', '김, 철수', '첫째 줄\r\n"둘째 줄"']],
      columnCount: 3,
      hasErrors: false,
    })
  })

  it('uses tabs for TSV and preserves empty fields and quoted tabs', () => {
    const text = '이름\t수량\t비고\n포도, 사과\t\t"탭\t유지"\n'
    expect(parseTextTable(text, '\t').rows).toEqual([['포도, 사과', '', '탭\t유지']])
  })

  it('preserves duplicate headings, blank records and additional columns', () => {
    expect(parseTextTable('A,A\n1,2,3\n\n4,\n', ',')).toEqual({
      header: ['A', 'A'],
      rows: [['1', '2', '3'], [''], ['4', '']],
      columnCount: 3,
      hasErrors: false,
    })
  })

  it('handles empty files and header-only tables without adding a data row', () => {
    expect(parseTextTable('', ',')).toMatchObject({ header: [], rows: [], columnCount: 0 })
    expect(parseTextTable('A,B\n', ',')).toMatchObject({ header: ['A', 'B'], rows: [] })
  })

  it('flags incomplete quoted fields without discarding the parsed value', () => {
    expect(parseTextTable('A,B\n1,"incomplete', ',')).toMatchObject({
      rows: [['1', 'incomplete']],
      hasErrors: true,
    })
  })
})
