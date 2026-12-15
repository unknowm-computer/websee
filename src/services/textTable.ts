import Papa from 'papaparse'

export type TableDelimiter = ',' | '\t'

export interface TextTable {
  header: string[]
  rows: string[][]
  columnCount: number
  hasErrors: boolean
}

export function parseTextTable(text: string, delimiter: TableDelimiter): TextTable {
  // Keep fields as strings and use array indexes so duplicate headings are preserved.
  const { data, errors } = Papa.parse<string[]>(text, { delimiter })
  const last = data.at(-1)
  if (/[\r\n]$/.test(text) && last?.length === 1 && last[0] === '') data.pop()

  const header = data.shift() ?? []
  const columnCount = data.reduce((width, row) => Math.max(width, row.length), header.length)
  return { header, rows: data, columnCount, hasErrors: errors.length > 0 }
}
