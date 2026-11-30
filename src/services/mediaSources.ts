import { unzip } from 'fflate'

import { extractRarEntry, listRarEntries } from '@/services/rarArchive'
import { isMacosArchiveMetadata, readZipEntryNames } from '@/services/zipFileNames'
import type { ArchiveIndex, ArchiveStorage, MediaCollection, MediaDirectoryNode, MediaItem, MediaItemKind } from '@/types/media'
import {
  buildDirectoryTree,
  compareDirectoryNodes,
  createMediaItem,
  getContentFileKind,
  getDirectoryPath,
  getFileFormat,
  getExtension,
  getMediaMimeType,
  isArchiveFileName,
  isRarArchiveFileName,
  isSupportedMediaFileName,
} from '@/utils/media'

const SCAN_YIELD_INTERVAL = 80
const FILE_METADATA_CONCURRENCY = 12
const INTERNAL_DIRECTORY_NAMES = new Set(['.websee'])

export interface DirectoryLevelResult {
  items: MediaItem[]
  children: MediaDirectoryNode[]
  handles: Map<string, FileSystemDirectoryHandle>
  unsupportedFileHandles: FileSystemFileHandle[]
}

export interface LoadedDirectoryCollection {
  collection: MediaCollection
  handles: Map<string, FileSystemDirectoryHandle>
}

export function getFileHandleLookupKey(
  file: Pick<File, 'lastModified' | 'name' | 'size'>,
): string {
  return `${file.name}:${file.size}:${file.lastModified}`
}

function createCollection(
  name: string,
  kind: MediaCollection['kind'],
  items: MediaItem[],
): MediaCollection {
  return {
    name,
    kind,
    items,
    tree: buildDirectoryTree(name, items),
  }
}

async function yieldToBrowser(): Promise<void> {
  await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
}

function createFolderNode(name: string, path: string): MediaDirectoryNode {
  return { id: `folder:${path}`, kind: 'folder', name, path, directCount: 0, children: [], loaded: false, expandable: true }
}

export async function readNewFolderChildren(
  parent: MediaDirectoryNode, handle: FileSystemDirectoryHandle, names: readonly string[],
): Promise<{ node: MediaDirectoryNode; handle: FileSystemDirectoryHandle }[]> {
  const known = new Set(parent.children.filter(child => child.kind === 'folder').map(child => child.name))
  const folders: { node: MediaDirectoryNode; handle: FileSystemDirectoryHandle }[] = []
  for (const name of new Set(names)) {
    if (known.has(name) || INTERNAL_DIRECTORY_NAMES.has(name)) continue
    try {
      const child = await handle.getDirectoryHandle(name)
      folders.push({ node: createFolderNode(name, parent.path ? `${parent.path}/${name}` : name), handle: child })
    } catch (error) {
      // Another app may move or replace one output folder before the batch finishes.
      if (!(error instanceof DOMException && (error.name === 'NotFoundError' || error.name === 'TypeMismatchError'))) throw error
    }
  }
  return folders
}

async function readDirectoryFiles(
  handles: readonly FileSystemFileHandle[], relativePath: string, skipUnavailable: boolean,
): Promise<MediaItem[]> {
  const items = new Array<MediaItem | undefined>(handles.length)
  let nextIndex = 0
  const workers = Array.from({ length: Math.min(FILE_METADATA_CONCURRENCY, handles.length) }, async () => {
    while (nextIndex < handles.length) {
      const index = nextIndex++
      const handle = handles[index]
      try {
        const file = await handle.getFile()
        const path = relativePath ? `${relativePath}/${file.name}` : file.name
        items[index] = createMediaItem(file, path, '', handle)
      } catch (error) {
        if (skipUnavailable && error instanceof DOMException
          && ['NotFoundError', 'NotAllowedError', 'NotReadableError', 'SecurityError'].includes(error.name)) continue
        throw error
      }
    }
  })
  await Promise.all(workers)
  return items.filter((item): item is MediaItem => item !== undefined)
}

export function loadUnsupportedFiles(handles: readonly FileSystemFileHandle[], directoryPath: string): Promise<MediaItem[]> {
  // These handles may have been collected well before the user enabled the option.
  return readDirectoryFiles(handles, directoryPath, true)
}

export async function loadDirectoryLevel(
  handle: FileSystemDirectoryHandle,
  relativePath: string,
): Promise<DirectoryLevelResult> {
  const fileHandles: FileSystemFileHandle[] = []
  const unsupportedFileHandles: FileSystemFileHandle[] = []
  const children: MediaDirectoryNode[] = []
  const handles = new Map<string, FileSystemDirectoryHandle>()
  let processed = 0

  for await (const [name, entry] of handle.entries()) {
    if (entry.kind === 'directory' && INTERNAL_DIRECTORY_NAMES.has(name)) continue
    if (entry.kind === 'directory') {
      const path = relativePath ? `${relativePath}/${name}` : name
      handles.set(path, entry)
      children.push(createFolderNode(name, path))
    } else if (isSupportedMediaFileName(name)) {
      fileHandles.push(entry)
    } else {
      unsupportedFileHandles.push(entry)
    }

    processed += 1
    if (processed % SCAN_YIELD_INTERVAL === 0) await yieldToBrowser()
  }

  const items = await readDirectoryFiles(fileHandles, relativePath, false)

  for (const item of items) {
    if (item.kind !== 'archive') continue
    children.push({
      id: `archive:${item.id}`,
      kind: 'archive',
      name: item.name,
      path: item.path,
      directCount: 0,
      children: [],
      archiveItemId: item.id,
      indexed: false,
    })
  }

  children.sort(compareDirectoryNodes)

  return { items, children, handles, unsupportedFileHandles }
}

export async function loadDirectoryHandle(
  handle: FileSystemDirectoryHandle,
): Promise<LoadedDirectoryCollection> {
  const level = await loadDirectoryLevel(handle, '')
  const tree: MediaDirectoryNode = {
    id: 'folder:',
    kind: 'folder',
    name: handle.name,
    path: '',
    directCount: level.items.length,
    children: level.children,
    loaded: true,
    expandable: level.children.length > 0,
    unsupportedFileHandles: level.unsupportedFileHandles,
  }
  const handles = new Map<string, FileSystemDirectoryHandle>([['', handle]])
  for (const [path, childHandle] of level.handles) handles.set(path, childHandle)

  return {
    collection: { name: handle.name, kind: 'folder', items: level.items, tree },
    handles,
  }
}

export function loadSelectedFiles(
  files: readonly File[],
  fileHandles: ReadonlyMap<string, FileSystemFileHandle> = new Map(),
): MediaCollection {
  const firstRelativePath = files.find(file => file.webkitRelativePath)?.webkitRelativePath ?? ''
  const rootName = firstRelativePath.split('/')[0] || '선택한 파일'
  const items: MediaItem[] = []
  for (const file of files) {
    const relativePath = file.webkitRelativePath ?? ''
    if (!relativePath && !isSupportedMediaFileName(file.name)) continue
    const path = relativePath.startsWith(`${rootName}/`) ? relativePath.slice(rootName.length + 1) : relativePath || file.name
    if (relativePath && path.split('/').slice(0, -1).some(name => INTERNAL_DIRECTORY_NAMES.has(name))) continue
    items.push(createMediaItem(file, path, '', fileHandles.get(getFileHandleLookupKey(file))))
  }

  return createCollection(rootName, firstRelativePath ? 'folder' : 'files', items)
}

export async function loadArchiveIndex(file: File): Promise<ArchiveIndex> {
  if (getExtension(file.name) === '7z') {
    const { openSevenZip } = await import('@/services/sevenZipArchive')
    const { entries, readEntry, release } = await openSevenZip(file)
    return indexArchiveEntries(file, entries, { format: '7z', readEntry, release })
  }
  const data = await file.arrayBuffer()
  if (isRarArchiveFileName(file.name)) {
    return indexArchiveEntries(file, await listRarEntries(data), { format: 'rar', data })
  }

  return loadZipArchiveIndex(file, data)
}

function getArchiveEntryKind(path: string): MediaItemKind | undefined {
  const kind = getContentFileKind(path)
  if (kind === 'image') return 'archive-entry'
  if (kind === 'text') return 'archive-text-entry'
  return kind
}

async function loadZipArchiveIndex(file: File, data: ArrayBuffer): Promise<ArchiveIndex> {
  const bytes = new Uint8Array(data)
  const archiveId = `archive-index:${file.name}:${file.size}:${file.lastModified}`
  const decodedEntryNames = readZipEntryNames(bytes)
  const items: MediaItem[] = []
  const nestedArchivePaths: string[] = []
  let entryIndex = 0

  await new Promise<void>((resolve, reject) => {
    unzip(
      bytes,
      {
        filter: (entry) => {
          const currentEntryIndex = entryIndex
          const decodedPath = decodedEntryNames[currentEntryIndex] ?? entry.name
          entryIndex += 1

          if (
            !decodedPath.endsWith('/')
            && !isMacosArchiveMetadata(decodedPath)
            && isArchiveFileName(decodedPath)
          ) {
            nestedArchivePaths.push(decodedPath)
          }

          const kind = getArchiveEntryKind(decodedPath)
          if (
            !decodedPath.endsWith('/')
            && !isMacosArchiveMetadata(decodedPath)
            && kind
          ) {
            const name = decodedPath.split('/').at(-1) ?? decodedPath
            items.push({
              id: `${archiveId}:${currentEntryIndex}:${decodedPath}:${entry.originalSize}`,
              kind,
              name,
              path: decodedPath,
              directoryPath: getDirectoryPath(decodedPath),
              file,
              size: entry.originalSize,
              format: getFileFormat(name),
              lastModified: file.lastModified,
              archiveEntryIndex: currentEntryIndex,
              archiveEntryPath: entry.name,
            })
          }
          return false
        },
      },
      (error) => {
        if (error) reject(error)
        else resolve()
      },
    )
  })

  return {
    archiveFile: file,
    format: 'zip',
    data,
    items,
    nestedArchivePaths,
    tree: buildDirectoryTree(file.name, items),
  }
}

function indexArchiveEntries(
  file: File,
  entries: { path: string; size: number; index?: number }[],
  storage: ArchiveStorage,
): ArchiveIndex {
  const archiveId = `archive-index:${file.name}:${file.size}:${file.lastModified}`
  const nestedArchivePaths = entries
    .map((entry) => entry.path.replaceAll('\\', '/'))
    .filter((path) => !isMacosArchiveMetadata(path) && isArchiveFileName(path))
  const items = entries
    .filter((entry) => !isMacosArchiveMetadata(entry.path))
    .flatMap<MediaItem>((entry, entryIndex) => {
      const kind = getArchiveEntryKind(entry.path)
      if (!kind) return []
      const name = entry.path.split(/[\\/]/).at(-1) ?? entry.path
      const normalizedPath = entry.path.replaceAll('\\', '/')

      return {
        id: `${archiveId}:${entryIndex}:${normalizedPath}:${entry.size}`,
        kind,
        name,
        path: normalizedPath,
        directoryPath: getDirectoryPath(normalizedPath),
        file,
        size: entry.size,
        format: getFileFormat(name),
        lastModified: file.lastModified,
        archiveEntryIndex: entry.index ?? entryIndex,
        archiveEntryPath: entry.path,
      }
    })

  return {
    archiveFile: file,
    ...storage,
    items,
    nestedArchivePaths,
    tree: buildDirectoryTree(file.name, items),
  }
}

export async function extractArchiveEntry(
  index: ArchiveIndex,
  item: MediaItem,
): Promise<File> {
  const entryPath = item.archiveEntryPath
  const selectedEntryIndex = item.archiveEntryIndex
  if (selectedEntryIndex === undefined && !entryPath) {
    throw new Error('Archive entry reference is missing.')
  }

  let extractedData: Uint8Array
  if (index.format === '7z') {
    if (selectedEntryIndex === undefined) throw new Error('7z entry index is missing.')
    extractedData = await index.readEntry(selectedEntryIndex)
  } else if (index.format === 'rar') {
    if (!entryPath) throw new Error('RAR entry path is missing.')
    extractedData = await extractRarEntry(index.data, entryPath)
  } else {
    let entryIndex = 0
    const extracted = await new Promise<Record<string, Uint8Array>>((resolve, reject) => {
      unzip(
        new Uint8Array(index.data),
        {
          filter: (entry) => {
            const currentEntryIndex = entryIndex
            entryIndex += 1
            return selectedEntryIndex === undefined
              ? entry.name === entryPath
              : currentEntryIndex === selectedEntryIndex
          },
        },
        (error, files) => {
          if (error) reject(error)
          else resolve(files)
        },
      )
    })
    const data = Object.values(extracted)[0]
    if (!data) throw new Error(`Archive entry not found: ${item.path}`)
    extractedData = data
  }

  return new File([extractedData], item.name, {
    type: getMediaMimeType(item.name),
    lastModified: index.archiveFile.lastModified,
  })
}
