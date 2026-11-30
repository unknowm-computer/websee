export interface TextLineMatch {
  line: number
  before: string
  match: string
  after: string
}

export const TEXT_SEARCH_PAGE_SIZE = 100

function literalPattern(query: string): RegExp {
  return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu')
}

export function findMatchingTextLines(text: string, query: string, limit: number, skip = 0): { total: number; lines: TextLineMatch[] } {
  const lines: TextLineMatch[] = []
  if (!query || /[\r\n]/.test(query)) return { total: 0, lines }

  const pattern = literalPattern(query)
  const breaks = /\r\n|[\r\n]/g
  let line = 1
  let lineStart = 0
  let total = 0
  let hit: RegExpExecArray | null
  while ((hit = pattern.exec(text)) !== null) {
    let nextBreak = breaks.exec(text)
    while (nextBreak && nextBreak.index < hit.index) {
      lineStart = breaks.lastIndex
      line++
      nextBreak = breaks.exec(text)
    }
    total++
    if (total > skip && lines.length < limit) {
      const matchEnd = hit.index + hit[0].length
      const lineEnd = nextBreak?.index ?? text.length
      const from = Math.max(lineStart, hit.index - 45)
      const to = Math.min(lineEnd, matchEnd + 70)
      lines.push({
        line,
        before: (from > lineStart ? '…' : '') + text.slice(from, hit.index),
        match: hit[0].length > 100 ? hit[0].slice(0, 100) + '…' : hit[0],
        after: text.slice(matchEnd, to) + (to < lineEnd ? '…' : ''),
      })
    }
    if (!nextBreak) break
    // List each matching line once, even when the word occurs repeatedly.
    lineStart = breaks.lastIndex
    line++
    pattern.lastIndex = lineStart
  }
  return { total, lines }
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
