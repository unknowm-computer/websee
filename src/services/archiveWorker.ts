interface WorkerEntry {
  index: number
  path: string
  size: number
  directory: boolean
}

type Result = WorkerEntry[] | Uint8Array<ArrayBuffer>

interface WorkerArchive {
  entries: WorkerEntry[]
  readEntry(index: number): Promise<Uint8Array<ArrayBuffer>>
  release(): void
}

interface ArchiveWorkerOptions {
  includeDirectories?: boolean
  forwardOnly?: boolean
  signal?: AbortSignal
}

export async function openArchiveWorker(
  file: File, createWorker: () => Worker, { includeDirectories, signal, forwardOnly }: ArchiveWorkerOptions = {},
): Promise<WorkerArchive> {
  signal?.throwIfAborted()
  let worker: Worker | undefined
  let idleTimer: ReturnType<typeof setTimeout> | undefined
  let queue: Promise<void> = Promise.resolve()
  let cancelRequest: ((error: Error) => void) | undefined
  let generation = 0
  let lastIndex = -1

  function stopWorker(): void {
    clearTimeout(idleTimer)
    worker?.terminate()
    worker = undefined
  }
  function request(index?: number): Promise<Result> {
    const requestGeneration = generation
    const result = queue.then(() => new Promise<Result>((resolve, reject) => {
      if (requestGeneration !== generation) throw new DOMException('Archive released', 'AbortError')
      clearTimeout(idleTimer)
      if (index !== undefined) {
        if (forwardOnly && index <= lastIndex) stopWorker()
        lastIndex = index
      }
      worker ??= createWorker()
      cancelRequest = reject
      worker.onmessage = ({ data }: MessageEvent<Result | { error: string }>) => {
        if ('error' in data) reject(new Error(data.error))
        else resolve(data)
      }
      worker.onerror = event => reject(new Error(event.message || '압축 해제 도구를 실행하지 못했습니다.'))
      worker.onmessageerror = () => reject(new Error('압축 해제 도구의 응답을 읽을 수 없습니다.'))
      worker.postMessage({ file, index, includeDirectories })
    }))
    queue = result.then(() => {
      cancelRequest = undefined
      // An inactive batch or browser can reopen its cursor on the next request.
      idleTimer = setTimeout(stopWorker, 30_000)
    }, () => {
      cancelRequest = undefined
      stopWorker()
    })
    return result
  }
  function release(): void {
    signal?.removeEventListener('abort', release)
    generation++
    stopWorker()
    cancelRequest?.(new DOMException('Archive released', 'AbortError'))
  }
  signal?.addEventListener('abort', release, { once: true })
  const entries = await request().catch(error => {
    release()
    throw error
  })
  if (!Array.isArray(entries)) {
    release()
    throw new Error('압축파일 목록을 읽을 수 없습니다.')
  }
  return {
    entries,
    async readEntry(index: number): Promise<Uint8Array<ArrayBuffer>> {
      const bytes = await request(index)
      if (!(bytes instanceof Uint8Array)) throw new Error('압축 항목을 읽을 수 없습니다.')
      return bytes
    },
    release,
  }
}
