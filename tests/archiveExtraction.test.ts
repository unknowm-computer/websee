import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { extractArchiveToDirectory } from '@/services/archiveExtraction'
import { openArchiveForExtraction } from '@/services/archiveExtractionReader'

vi.mock('@/services/archiveExtractionReader', () => ({ openArchiveForExtraction: vi.fn() }))

class MemoryFile {
  data = new Blob()
  constructor(readonly name: string) {}
  async getFile(): Promise<Blob> { return this.data }
  async isSameEntry(other: unknown): Promise<boolean> { return other === this }
  async createWritable(): Promise<WritableStream<Uint8Array<ArrayBuffer>>> {
    const chunks: Uint8Array<ArrayBuffer>[] = []
    return new WritableStream({
      write: chunk => { chunks.push(chunk) },
      close: () => { this.data = new Blob(chunks) },
    })
  }
}

class MemoryDirectory {
  children = new Map<string, MemoryDirectory | MemoryFile>()
  constructor(readonly name: string, private key: (name: string) => string = name => name) {}
  async getFileHandle(name: string, options?: { create?: boolean }): Promise<MemoryFile> {
    const existing = this.children.get(this.key(name))
    if (existing instanceof MemoryFile) return existing
    if (existing) throw new DOMException('', 'TypeMismatchError')
    if (!options?.create) throw new DOMException('', 'NotFoundError')
    const handle = new MemoryFile(name)
    this.children.set(this.key(name), handle)
    return handle
  }
  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<MemoryDirectory> {
    const existing = this.children.get(this.key(name))
    if (existing instanceof MemoryDirectory) return existing
    if (existing) throw new DOMException('', 'TypeMismatchError')
    if (!options?.create) throw new DOMException('', 'NotFoundError')
    const handle = new MemoryDirectory(name, this.key)
    this.children.set(this.key(name), handle)
    return handle
  }
  async removeEntry(name: string): Promise<void> { this.children.delete(this.key(name)) }
}

function mockArchive(paths: string[]) {
  const reader = {
    entries: paths.map((path, index) => ({ path, directory: path.endsWith('/'), size: String(index).length })),
    read: vi.fn(async (index: number) => new Blob([String(index)])),
    close: vi.fn(),
  }
  vi.mocked(openArchiveForExtraction).mockResolvedValue(reader)
  return reader
}

const archive = new File([], 'photos.zip')
const progress = vi.fn()
let destination: MemoryDirectory
let controller: AbortController
const run = () => extractArchiveToDirectory(archive, destination as unknown as FileSystemDirectoryHandle, controller.signal, progress)

beforeEach(() => {
  destination = new MemoryDirectory('output')
  controller = new AbortController()
  vi.clearAllMocks()
  vi.stubGlobal('navigator', { locks: { request: (_name: string, _options: object, action: () => unknown) => action() } })
})
afterEach(() => vi.unstubAllGlobals())

it('keeps existing folders and files and extracts every entry under a fresh numbered folder', async () => {
  const existingFolder = await destination.getDirectoryHandle('photos', { create: true })
  const existingFile = await destination.getFileHandle('photos (1)', { create: true })
  const reader = mockArchive(['./pages/', 'pages/book.cbz', 'pages\\notes.bin', 'empty/'])
  await expect(run()).resolves.toEqual({ folderName: 'photos (2)', files: 2 })
  expect(existingFolder.children.size).toBe(0)
  expect(existingFile.data.size).toBe(0)
  const output = await destination.getDirectoryHandle('photos (2)')
  const pages = await output.getDirectoryHandle('pages')
  expect(await (await pages.getFileHandle('book.cbz')).data.text()).toBe('1')
  expect(await (await pages.getFileHandle('notes.bin')).data.text()).toBe('2')
  expect((await output.getDirectoryHandle('empty')).children.size).toBe(0)
  expect(progress).toHaveBeenLastCalledWith({ completed: 4, total: 4, path: '' })
  expect(reader.close).toHaveBeenCalledOnce()
})

it.each([
  ['../outside.bin'], ['/absolute/file'], ['D:\\outside'], ['\\\\host\\folder'], ['folder/../../outside.txt'],
  ['repeat.txt', 'repeat.txt'], ['file', 'file/child'],
])('rejects unsafe or conflicting paths before creating any output (%s)', async (...paths) => {
  const reader = mockArchive(paths)
  await expect(run()).rejects.toThrow(/경로|이름/)
  expect(destination.children.size).toBe(0)
  expect(reader.read).not.toHaveBeenCalled()
  expect(reader.close).toHaveBeenCalledOnce()
})

it('preserves names with different case or Unicode spelling on a destination that distinguishes them', async () => {
  const names = ['Page.txt', 'page.txt', 'é.txt', 'e\u0301.txt']
  mockArchive(names)
  await expect(run()).resolves.toEqual({ folderName: 'photos', files: 4 })
  const output = await destination.getDirectoryHandle('photos')
  expect([...output.children.keys()]).toEqual(names)
})

it.each([
  ['Page.txt', 'page.txt'], ['é.txt', 'e\u0301.txt'], ['Ch/a.txt', 'ch/b.txt'],
])('preserves the first entry when the destination aliases %s and %s', async (first, second) => {
  destination = new MemoryDirectory('output', name => name.normalize('NFC').toLowerCase())
  mockArchive([first, second])
  await expect(run()).rejects.toMatchObject({ folderName: 'photos', files: 1, message: expect.stringContaining('이미 있습니다') })
  const output = await destination.getDirectoryHandle('photos')
  const parts = first.split('/')
  const directory = parts.length === 1 ? output : await output.getDirectoryHandle(parts[0])
  expect(directory.children.size).toBe(1)
  expect(await (await directory.getFileHandle(parts.at(-1)!)).data.text()).toBe('0')
})

it('keeps finished files and reports their location when cancelled', async () => {
  const reader = mockArchive(['first.bin', 'second.bin'])
  reader.read.mockResolvedValueOnce(new Blob(['0'])).mockImplementationOnce(async () => {
    controller.abort()
    return new Blob(['1'])
  })
  await expect(run()).rejects.toMatchObject({ name: 'AbortError', folderName: 'photos', files: 1 })
  const output = await destination.getDirectoryHandle('photos')
  expect([...output.children.keys()]).toEqual(['first.bin'])
  expect(reader.close).toHaveBeenCalledOnce()
})

it('reports incomplete decoder output without creating a truncated file', async () => {
  mockArchive(['page.jpg']).read.mockResolvedValueOnce(new Blob())
  await expect(run()).rejects.toMatchObject({ folderName: 'photos', files: 0, message: expect.stringContaining('크기') })
  expect((await destination.getDirectoryHandle('photos')).children.size).toBe(0)
})

it('preserves a file added to the new folder while the archive was being decoded', async () => {
  mockArchive(['notes.txt']).read.mockImplementationOnce(async () => {
    const output = await destination.getDirectoryHandle('photos')
    const existing = await output.getFileHandle('notes.txt', { create: true })
    existing.data = new Blob(['user data'])
    return new Blob(['0'])
  })
  await expect(run()).rejects.toThrow('이미 있습니다')
  const output = await destination.getDirectoryHandle('photos')
  expect(await (await output.getFileHandle('notes.txt')).data.text()).toBe('user data')
})

it('removes its own empty placeholder on a failed write and reports the cause', async () => {
  const write = vi.spyOn(MemoryFile.prototype, 'createWritable').mockRejectedValueOnce(new DOMException('', 'QuotaExceededError'))
  try {
    mockArchive(['notes.txt'])
    await expect(run()).rejects.toThrow('저장 공간이 부족합니다')
    expect((await destination.getDirectoryHandle('photos')).children.size).toBe(0)
  } finally {
    write.mockRestore()
  }
})
