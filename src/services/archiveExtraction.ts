import { openArchiveForExtraction } from './archiveExtractionReader'

export interface ArchiveExtractionProgress {
  completed: number
  total: number
  path: string
}

interface ExtractionResult {
  folderName: string
  files: number
}

export class ArchiveExtractionError extends Error {
  constructor(message: string, readonly folderName: string, readonly files: number, cancelled: boolean) {
    super(`${message} ‘${folderName}’ 폴더에 파일 ${files}개를 저장했습니다.`)
    this.name = cancelled ? 'AbortError' : 'ArchiveExtractionError'
  }
}

function planPaths(entries: readonly { path: string; directory: boolean }[]): string[][] {
  const kinds = new Map<string, 'directory' | 'file'>()
  return entries.map(({ path, directory }) => {
    const relative = path.replaceAll('\\', '/')
    const segments = relative.split('/')
    if (!relative || relative.startsWith('/') || relative.includes('\0') ||
        segments.includes('..') || segments.some(segment => /^[a-z]:/i.test(segment)) ||
        (!directory && (!segments.at(-1) || segments.at(-1) === '.'))) {
      throw new Error(`‘${path}’ 경로에 저장할 수 없습니다.`)
    }
    const parts = segments.filter(part => part && part !== '.')
    let prefix = ''
    for (const [index, part] of parts.entries()) {
      prefix = prefix ? `${prefix}/${part}` : part
      const isDirectory = directory || index < parts.length - 1
      const previous = kinds.get(prefix)
      if (previous && (!isDirectory || previous === 'file')) {
        throw new Error(`압축파일에서 ‘${prefix}’ 이름이 겹칩니다.`)
      }
      if (!previous) kinds.set(prefix, isDirectory ? 'directory' : 'file')
    }
    return parts
  })
}

async function entryExists(parent: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  try {
    await parent.getFileHandle(name)
    return true
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return false
    if (error instanceof DOMException && error.name === 'TypeMismatchError') return true
    throw error
  }
}

async function newOutputFolder(parent: FileSystemDirectoryHandle, name: string, signal: AbortSignal): Promise<FileSystemDirectoryHandle> {
  const stem = name.replace(/\.[^.]+$/, '')
  const base = !stem || stem === '.' || stem === '..' ? '압축 해제' : stem
  // Reserve a new folder name across WebSee tabs before writing any entries.
  return navigator.locks.request('websee-archive-output-folder', { signal }, async () => {
    for (let suffix = 0; ; suffix++) {
      signal.throwIfAborted()
      const candidate = suffix ? `${base} (${suffix})` : base
      if (!await entryExists(parent, candidate)) {
        return parent.getDirectoryHandle(candidate, { create: true })
      }
    }
  })
}

async function writeNewFile(parent: FileSystemDirectoryHandle, name: string, blob: Blob, signal: AbortSignal): Promise<void> {
  if (await entryExists(parent, name)) throw new Error(`‘${name}’ 항목이 이미 있습니다.`)
  signal.throwIfAborted()
  const handle = await parent.getFileHandle(name, { create: true })
  try {
    // Also check the handle we actually received if the directory changed during creation.
    if ((await handle.getFile()).size) throw new Error(`‘${name}’ 파일이 이미 있습니다.`)
    signal.throwIfAborted()
    await blob.stream().pipeTo(await handle.createWritable(), { signal })
  } catch (error) {
    const current = await parent.getFileHandle(name).catch(() => undefined)
    if (current && await handle.isSameEntry(current) && (await current.getFile()).size === 0) {
      await parent.removeEntry(name).catch(() => {})
    }
    throw error
  }
}

function describeFailure(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return '선택한 폴더에 쓸 권한이 없습니다.'
    if (error.name === 'QuotaExceededError') return '저장 공간이 부족합니다.'
  }
  if (!(error instanceof Error)) return '압축을 풀지 못했습니다.'
  if (/encrypted|password/i.test(error.message)) return '암호화된 압축파일은 지원하지 않습니다.'
  if (/multi-volume|volume archive|multi-part/i.test(error.message)) return '분할 압축파일은 지원하지 않습니다.'
  if (/memory/i.test(error.message)) return '압축을 풀 메모리가 부족하거나 디코더의 크기 제한을 넘었습니다.'
  return error.message
}

export async function extractArchiveToDirectory(
  file: File, destination: FileSystemDirectoryHandle, signal: AbortSignal,
  onProgress: (progress: ArchiveExtractionProgress) => void,
): Promise<ExtractionResult> {
  signal.throwIfAborted()
  let archive: Awaited<ReturnType<typeof openArchiveForExtraction>> | undefined
  let output: FileSystemDirectoryHandle | undefined
  let files = 0
  try {
    archive = await openArchiveForExtraction(file, signal)
    signal.throwIfAborted()
    const paths = planPaths(archive.entries)
    output = await newOutputFolder(destination, file.name, signal)
    const directories = new Map<string, FileSystemDirectoryHandle>()
    const total = paths.length
    for (const [index, parts] of paths.entries()) {
      signal.throwIfAborted()
      const entry = archive.entries[index]
      onProgress({ completed: index, total, path: entry.path })
      let parent = output
      let prefix = ''
      const folders = entry.directory ? parts : parts.slice(0, -1)
      for (const part of folders) {
        prefix = prefix ? `${prefix}/${part}` : part
        let child = directories.get(prefix)
        if (!child) {
          signal.throwIfAborted()
          if (await entryExists(parent, part)) throw new Error(`‘${prefix}’ 항목이 이미 있습니다.`)
          child = await parent.getDirectoryHandle(part, { create: true })
          directories.set(prefix, child)
        }
        parent = child
      }
      if (!entry.directory) {
        const blob = await archive.read(index)
        signal.throwIfAborted()
        if (blob.size !== entry.size) throw new Error(`‘${entry.path}’ 파일의 크기가 압축파일에 기록된 크기와 다릅니다.`)
        await writeNewFile(parent, parts[parts.length - 1], blob, signal)
        files++
      }
    }
    onProgress({ completed: total, total, path: '' })
    return { folderName: output.name, files }
  } catch (error) {
    const message = signal.aborted ? '압축 풀기를 중지했습니다.' : describeFailure(error)
    if (output) throw new ArchiveExtractionError(message, output.name, files, signal.aborted)
    signal.throwIfAborted()
    throw new Error(message, { cause: error })
  } finally {
    archive?.close()
  }
}
