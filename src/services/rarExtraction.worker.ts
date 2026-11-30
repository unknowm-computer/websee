import { createRarExtractionCursor, listRarEntries } from './rarArchive'

let data: ArrayBuffer | undefined
let read: Awaited<ReturnType<typeof createRarExtractionCursor>> | undefined
self.onmessage = async ({ data: request }: MessageEvent<{ file: File; index?: number }>): Promise<void> => {
  try {
    data ??= await request.file.arrayBuffer()
    if (request.index === undefined) {
      const entries = await listRarEntries(data, undefined, true)
      self.postMessage(entries.map((entry, index) => ({ ...entry, index })))
      return
    }
    read ??= await createRarExtractionCursor(data)
    const bytes = read(request.index)
    // Detach unrar's output buffer: a solid archive can then be read in order without retaining prior files.
    self.postMessage(bytes, { transfer: [bytes.buffer] })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'RAR 항목을 읽을 수 없습니다.' })
  }
}
