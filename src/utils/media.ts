import type { MediaDirectoryNode, MediaItem, MediaSortKey, PlayableItem } from '@/types/media'

const TEXT_EXTENSIONS = new Set([
  'txt', 'text', 'md', 'markdown', 'log',
  'csv', 'tsv', 'json', 'jsonl', 'ndjson', 'xml',
  'ini', 'conf', 'toml', 'yaml', 'yml',
  'html', 'htm', 'css',
  'srt', 'smi', 'sami', 'vtt', 'ass', 'ssa', 'lrc',
])

const mimeTypes = new Map(Object.entries({
  avif: 'image/avif',
  bmp: 'image/bmp',
  gif: 'image/gif',
  ico: 'image/x-icon',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  webp: 'image/webp',
  aac: 'audio/aac',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  oga: 'audio/ogg',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  weba: 'audio/webm',
  m4v: 'video/mp4',
  mkv: 'video/x-matroska',
  mov: 'video/quicktime',
  mp4: 'video/mp4',
  ogv: 'video/ogg',
  webm: 'video/webm',
}))

const archiveMimeTypes = new Map(Object.entries({
  zip: 'application/zip',
  cbz: 'application/zip',
  rar: 'application/vnd.rar',
  cbr: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
}))

const supportedExtensions = [...mimeTypes.keys(), ...TEXT_EXTENSIONS, ...archiveMimeTypes.keys()]
export const SUPPORTED_FILE_ACCEPT = [
  ...supportedExtensions.map(extension => `.${extension}`),
  ...new Set(archiveMimeTypes.values()),
].join(',')

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
})

function normalizePath(path: string): string {
  return path.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')
}

export function getExtension(fileName: string): string {
  const lastDot = fileName.lastIndexOf('.')
  return lastDot < 0 ? '' : fileName.slice(lastDot + 1).toLowerCase()
}

export function getFileFormat(fileName: string): string {
  const extension = getExtension(fileName)
  return extension === 'jpg' ? 'JPEG' : extension.toUpperCase() || 'UNKNOWN'
}

export function getMediaMimeType(fileName: string): string {
  if (isTextFileName(fileName)) return 'text/plain'
  return mimeTypes.get(getExtension(fileName)) ?? 'application/octet-stream'
}

export function isImageFileName(fileName: string): boolean {
  return mimeTypes.get(getExtension(fileName))?.startsWith('image/') ?? false
}

export function isTextFileName(fileName: string): boolean {
  return TEXT_EXTENSIONS.has(getExtension(fileName))
}

export function getContentFileKind(fileName: string): 'image' | 'text' | 'audio' | 'video' | 'pdf' | undefined {
  const mime = getMediaMimeType(fileName)
  if (mime === 'application/pdf') return 'pdf'
  const type = mime.split('/')[0]
  if (type === 'image' || type === 'text' || type === 'audio' || type === 'video') return type
}

export function isPlayableItem(item: MediaItem): item is PlayableItem {
  return item.kind === 'audio' || item.kind === 'video'
}

export function isCheckableItem(item: MediaItem): boolean {
  return item.kind !== 'pdf' && item.kind !== 'unsupported' && item.kind !== 'folder-parent' && item.kind !== 'archive-parent'
}

export function setMediaDuration(item: PlayableItem, seconds: number | undefined): void {
  if (seconds !== undefined && Number.isFinite(seconds) && seconds >= 0) {
    item.duration = seconds
  }
}

export function formatDuration(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '—'
  const wholeSeconds = Math.floor(seconds)
  const minutes = Math.floor(wholeSeconds / 60)
  const pad = (value: number): string => String(value).padStart(2, '0')
  const prefix = minutes >= 60 ? `${Math.floor(minutes / 60)}:${pad(minutes % 60)}` : String(minutes)
  return `${prefix}:${pad(wholeSeconds % 60)}`
}

export function isArchiveFileName(fileName: string): boolean {
  return archiveMimeTypes.has(getExtension(fileName))
}

export function isZipArchiveFileName(fileName: string): boolean {
  return archiveMimeTypes.get(getExtension(fileName)) === 'application/zip'
}

export function isRarArchiveFileName(fileName: string): boolean {
  return archiveMimeTypes.get(getExtension(fileName)) === 'application/vnd.rar'
}

export function isSupportedMediaFileName(fileName: string): boolean {
  return getContentFileKind(fileName) !== undefined || isArchiveFileName(fileName)
}

export function isImageMediaItem(item: MediaItem): boolean {
  return item.kind === 'image'
}

export function isTextMediaItem(item: MediaItem): boolean {
  return item.kind === 'text'
}

export function isArchiveMediaItem(item: MediaItem): boolean {
  return item.kind === 'archive'
}

export function getDirectoryPath(path: string): string {
  const normalized = normalizePath(path)
  const lastSlash = normalized.lastIndexOf('/')
  return lastSlash < 0 ? '' : normalized.slice(0, lastSlash)
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`

  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unitIndex = 0

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }

  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(digits)} ${units[unitIndex]}`
}

export function naturalCompare(left: string, right: string): number {
  return collator.compare(left, right)
}

export function compareDirectoryNodes(left: MediaDirectoryNode, right: MediaDirectoryNode): number {
  if (left.kind !== right.kind) return left.kind === 'folder' ? -1 : 1
  return naturalCompare(left.name, right.name)
}

export function sortMediaItems(
  items: readonly MediaItem[],
  sortKey: MediaSortKey,
  ascending: boolean,
): MediaItem[] {
  const direction = ascending ? 1 : -1

  return [...items].sort((left, right) => {
    const leftIsFolder = left.kind === 'folder'
    const rightIsFolder = right.kind === 'folder'
    if (leftIsFolder !== rightIsFolder) return leftIsFolder ? -1 : 1

    let result = 0

    if (sortKey === 'name') result = naturalCompare(left.name, right.name)
    if (sortKey === 'size') result = left.size - right.size
    if (sortKey === 'format') result = naturalCompare(left.format, right.format)
    if (sortKey === 'modified') result = left.lastModified - right.lastModified

    return (result || naturalCompare(left.name, right.name)) * direction
  })
}

export function buildDirectoryTree(
  collectionName: string,
  items: readonly MediaItem[],
): MediaDirectoryNode {
  const root: MediaDirectoryNode = {
    id: 'folder:',
    kind: 'folder',
    name: collectionName,
    path: '',
    directCount: 0,
    children: [],
  }

  const nodes = new Map<string, MediaDirectoryNode>([['', root]])

  for (const item of items) {
    const parts = item.directoryPath.split('/').filter(Boolean)
    let current = root
    let currentPath = ''

    for (const part of parts) {
      currentPath = currentPath ? `${currentPath}/${part}` : part
      let child = nodes.get(currentPath)

      if (!child) {
        child = {
          id: `folder:${currentPath}`,
          kind: 'folder',
          name: part,
          path: currentPath,
          directCount: 0,
          children: [],
        }
        current.children.push(child)
        nodes.set(currentPath, child)
      }

      current = child
    }

    current.directCount += 1
  }

  for (const item of items) {
    if (item.kind !== 'archive') continue
    const parent = nodes.get(item.directoryPath)
    if (!parent) continue

    parent.children.push({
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

  for (const node of nodes.values()) {
    node.children.sort(compareDirectoryNodes)
  }

  return root
}

export function createMediaItem(
  file: File,
  path = file.name,
  idPrefix = '',
  fileHandle?: FileSystemFileHandle,
): MediaItem {
  const kind = isArchiveFileName(file.name) ? 'archive' : getContentFileKind(file.name) ?? 'unsupported'
  const extensionless = file.name.lastIndexOf('.') < 1 || file.name.endsWith('.')
  const normalizedPath = normalizePath(path) || file.name
  const prefix = idPrefix ? `${idPrefix}:` : ''

  return {
    id: `${prefix}${normalizedPath}:${file.size}:${file.lastModified}`,
    kind,
    name: normalizedPath.split('/').at(-1) ?? file.name,
    path: normalizedPath,
    directoryPath: getDirectoryPath(normalizedPath),
    file,
    fileHandle,
    size: file.size,
    format: kind === 'unsupported' && extensionless ? '확장자 없음' : getFileFormat(file.name),
    lastModified: file.lastModified,
  }
}
