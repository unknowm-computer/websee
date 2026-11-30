import { describe, expect, it, vi } from 'vitest'

import { loadDirectoryHandle, loadDirectoryLevel, loadSelectedFiles, loadUnsupportedFiles, readNewFolderChildren } from '@/services/mediaSources'
import { isCheckableItem } from '@/utils/media'

interface FakeEntry {
  kind: 'file' | 'directory'
  getFile?: ReturnType<typeof vi.fn>
  entries?: () => AsyncGenerator<[string, FakeEntry]>
}

function createFileHandle(name: string): FakeEntry {
  return {
    kind: 'file',
    getFile: vi.fn(async () => new File(['image'], name, { type: 'image/jpeg' })),
  }
}

function createDirectoryHandle(entries: Array<[string, FakeEntry]>): FakeEntry {
  return {
    kind: 'directory',
    entries: async function* () {
      yield* entries
    },
  }
}

function asDirectoryHandle(entry: FakeEntry): FileSystemDirectoryHandle {
  return entry as unknown as FileSystemDirectoryHandle
}

describe('directory lazy loading', () => {
  it('loads only the root level when opening a directory', async () => {
    const nestedImage = createFileHandle('nested.jpg')
    const childDirectory = createDirectoryHandle([['nested.jpg', nestedImage]])
    const rootImage = createFileHandle('root.jpg')
    const rootDirectory = createDirectoryHandle([
      ['child', childDirectory],
      ['root.jpg', rootImage],
    ])

    const loaded = await loadDirectoryHandle(asDirectoryHandle(rootDirectory))

    expect(loaded.collection.items.map((item) => item.path)).toEqual(['root.jpg'])
    expect(loaded.collection.tree.children.map((node) => node.path)).toEqual(['child'])
    expect(loaded.collection.tree.children[0].loaded).toBe(false)
    expect(nestedImage.getFile).not.toHaveBeenCalled()
  })

  it('loads a child directory only when that level is requested', async () => {
    const nestedImage = createFileHandle('nested.jpg')
    const grandchild = createDirectoryHandle([])
    const childDirectory = createDirectoryHandle([
      ['grandchild', grandchild],
      ['nested.jpg', nestedImage],
    ])

    const level = await loadDirectoryLevel(asDirectoryHandle(childDirectory), 'child')

    expect(level.items.map((item) => item.path)).toEqual(['child/nested.jpg'])
    expect(level.items[0].fileHandle).toBe(nestedImage)
    expect(level.children.map((node) => node.path)).toEqual(['child/grandchild'])
    expect(nestedImage.getFile).toHaveBeenCalledOnce()
  })

  it('reads unsupported entries from the selected directory only when requested', async () => {
    const document = createFileHandle('manual.docx')
    const removed: FakeEntry = {
      kind: 'file',
      getFile: vi.fn().mockRejectedValue(new DOMException('', 'NotFoundError')),
    }
    const split = createFileHandle('backup.7z.001')
    const image = createFileHandle('cover.jpg')
    const child = createDirectoryHandle([['child.docx', createFileHandle('child.docx')]])
    const root = createDirectoryHandle([
      ['manual.docx', document],
      ['guide.PDF', createFileHandle('guide.PDF')],
      ['removed.bin', removed],
      ['backup.7z.001', split],
      ['cover.jpg', image],
      ['child', child],
    ])
    const { collection } = await loadDirectoryHandle(asDirectoryHandle(root))
    expect(collection.items.map(item => [item.name, item.kind])).toEqual([['guide.PDF', 'pdf'], ['cover.jpg', 'image']])
    expect(collection.items.filter(isCheckableItem).map(item => item.name)).toEqual(['cover.jpg'])
    expect(collection.tree.children.map(node => node.name)).toEqual(['child'])
    expect(document.getFile).not.toHaveBeenCalled()
    expect(split.getFile).not.toHaveBeenCalled()
    const items = await loadUnsupportedFiles(collection.tree.unsupportedFileHandles!, '')
    expect(items.map(item => [item.path, item.kind, item.format])).toEqual([
      ['manual.docx', 'unsupported', 'DOCX'],
      ['backup.7z.001', 'unsupported', '001'],
    ])
    expect(items.every(item => !isCheckableItem(item))).toBe(true)
    expect(image.getFile).toHaveBeenCalledOnce()
  })

  it('retains unsupported files from a folder input without accepting loose unsupported files', () => {
    const files = ['README', '.gitignore', 'nested/report.docx', '.websee/private.json'].map(path => {
      const file = new File(['sample'], path.split('/').at(-1)!, { lastModified: 100 })
      Object.defineProperty(file, 'webkitRelativePath', { value: `folder/${path}` })
      return file
    })
    const selected = loadSelectedFiles(files)
    expect(selected.kind).toBe('folder')
    expect(selected.name).toBe('folder')
    expect(selected.items.map(item => [item.path, item.format, item.kind])).toEqual([
      ['README', '확장자 없음', 'unsupported'],
      ['.gitignore', '확장자 없음', 'unsupported'],
      ['nested/report.docx', 'DOCX', 'unsupported'],
    ])
    expect(selected.tree.children.map(node => node.name)).toEqual(['nested'])
    expect(loadSelectedFiles([new File([], 'loose.docx')]).items).toEqual([])
  })

  it('hides the internal translation sidecar directory', async () => {
    const sidecarDirectory = createDirectoryHandle([])
    const image = createFileHandle('root.jpg')
    const rootDirectory = createDirectoryHandle([
      ['.websee', sidecarDirectory],
      ['root.jpg', image],
    ])

    const loaded = await loadDirectoryHandle(asDirectoryHandle(rootDirectory))

    expect(loaded.collection.tree.children).toEqual([])
    expect(loaded.handles.has('.websee')).toBe(false)
    expect(loaded.collection.items.map((item) => item.name)).toEqual(['root.jpg'])
  })

  it('adds newly extracted folders without rescanning siblings or reopening a missing output', async () => {
    const previous = createDirectoryHandle([])
    const output = createDirectoryHandle([])
    const parent = Object.assign(createDirectoryHandle([['existing', previous]]), {
      getDirectoryHandle: vi.fn(async (name: string) => {
        if (name === 'removed') throw new DOMException('', 'NotFoundError')
        return output
      }),
    })
    const handle = asDirectoryHandle(parent)
    const { collection } = await loadDirectoryHandle(handle)
    const folders = await readNewFolderChildren(collection.tree, handle, ['existing', '.websee', 'removed', 'photos', 'photos'])
    expect(parent.getDirectoryHandle.mock.calls).toEqual([['removed'], ['photos']])
    expect(folders).toEqual([{ node: expect.objectContaining({ path: 'photos', loaded: false }), handle: output }])
  })
})
