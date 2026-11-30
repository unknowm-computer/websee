import { onScopeDispose, ref, watch } from 'vue'

import { createFileDetailsWorker, type FileDetails, type FileDetailsRequest } from '@/services/fileDetails'
import type { MediaItem, PlayableItem } from '@/types/media'
import { isPlayableItem, setMediaDuration } from '@/utils/media'

export function useVideoDimensions(
  visibleItems: () => readonly MediaItem[],
  loadFile: (item: MediaItem) => Promise<File>,
  maxArchiveEntrySize: number,
): void {
  useMediaInspection(visibleItems, loadFile, item =>
    item.kind === 'video' && !(item.width && item.height)
    && (item.archiveEntryPath === undefined || item.size <= maxArchiveEntrySize))
}

export function useMediaDurations(items: () => readonly PlayableItem[], loadFile: (item: MediaItem) => Promise<File>) {
  return useMediaInspection(items, loadFile, item => item.duration === undefined)
}

function useMediaInspection(
  getItems: () => readonly MediaItem[],
  loadFile: (item: MediaItem) => Promise<File>,
  needsInspection: (item: PlayableItem) => boolean,
) {
  const inspected = new WeakSet<MediaItem>()
  const busy = ref(false)
  let worker: Worker | undefined
  let pending: PlayableItem[] = []
  let current = new Set<MediaItem>()
  let disposed = false

  function releaseWorker(): void {
    worker?.terminate()
    worker = undefined
  }

  async function inspectNext(): Promise<void> {
    if (busy.value || disposed) return
    let candidate = pending.pop()
    while (candidate && (inspected.has(candidate) || !needsInspection(candidate))) candidate = pending.pop()
    const item = candidate
    if (!item) {
      releaseWorker()
      return
    }
    busy.value = true

    const finish = (details: FileDetails | null): void => {
      if (disposed) return
      if (item.duration === undefined) setMediaDuration(item, details?.duration)
      if (details?.width && details.height && !(item.width && item.height)) {
        item.width = details.width
        item.height = details.height
      }
      inspected.add(item)
      busy.value = false
      void inspectNext()
    }
    try {
      const file = await loadFile(item)
      if (disposed) return
      if (!current.has(item)) {
        busy.value = false
        void inspectNext()
        return
      }
      worker ??= createFileDetailsWorker()
      worker.onmessage = ({ data }: MessageEvent<FileDetails | null>) => finish(data)
      worker.onerror = worker.onmessageerror = () => {
        releaseWorker()
        finish(null)
      }
      worker.postMessage({ file, kind: item.kind } satisfies FileDetailsRequest)
    } catch {
      finish(null)
    }
  }

  watch(getItems, items => {
    current = new Set(items)
    pending = items.filter(isPlayableItem).filter(needsInspection).reverse()
    void inspectNext()
  }, { immediate: true, flush: 'post' })
  onScopeDispose(() => {
    disposed = true
    releaseWorker()
  })
  return busy
}
