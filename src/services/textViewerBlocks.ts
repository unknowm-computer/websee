interface TextBlock {
  start: number
  text: string
  lines: number
}

// Split only after existing newlines so wrapping, copying and search offsets
// still refer to the same text.
export function splitTextBlocks(text: string): TextBlock[] {
  const blocks: TextBlock[] = []
  let start = 0
  let lines = 0
  let cursor = 0
  while (cursor < text.length) {
    const newline = text.indexOf('\n', cursor)
    cursor = newline < 0 ? text.length : newline + 1
    lines++
    if (lines >= 96 || cursor - start >= 8192 || cursor === text.length) {
      blocks.push({ start, text: text.slice(start, cursor), lines })
      start = cursor
      lines = 0
    }
  }
  return blocks
}
