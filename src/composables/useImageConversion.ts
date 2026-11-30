import { onScopeDispose, ref } from 'vue'

import { ImageConversionSkipError } from '@/services/imageConversion'
import { imageOutputName, saveImageInDirectory, saveSingleImage } from '@/services/imageConversionSave'
import { convertSvgImage } from '@/services/svgImageConversion'
import type { ImageConversionJob, ImageConversionRequest, ImageConversionResponse, ImageConversionRow } from '@/types/imageConversion'
import type { MediaItem } from '@/types/media'
import { getExtension } from '@/utils/media'

interface SavedImages {
  files: FileSystemFileHandle[]
  directory?: FileSystemDirectoryHandle
}

function requestImage(worker: Worker, request: ImageConversionRequest, signal: AbortSignal): Promise<ImageConversionResponse> {
  signal.throwIfAborted()
  return new Promise<ImageConversionResponse>((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    worker.onmessage = ({ data }: MessageEvent<ImageConversionResponse>) => {
      signal.removeEventListener('abort', abort)
      resolve(data)
    }
    worker.onerror = worker.onmessageerror = () => {
      signal.removeEventListener('abort', abort)
      reject(new Error('이미지 처리기를 실행하지 못했습니다.'))
    }
    try {
      worker.postMessage(request)
    } catch (error) {
      signal.removeEventListener('abort', abort)
      reject(error)
    }
  })
}

function errorText(error: unknown, fallback: string): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return '폴더 또는 파일에 접근할 권한이 없습니다.'
    if (error.name === 'NotReadableError') return '원본 파일을 다시 열어주세요.'
  }
  return error instanceof Error ? error.message : fallback
}

export function useImageConversion(getItems: () => readonly MediaItem[]) {
  const phase = ref<'idle' | 'processing' | 'saving'>('idle')
  const results = ref<ImageConversionRow[]>([])
  const message = ref('')
  let controller: AbortController | undefined

  function reset(): void {
    if (phase.value !== 'idle') return
    results.value = []
    message.value = ''
  }

  function cancel(): void {
    controller?.abort()
  }

  onScopeDispose(cancel)

  async function run(job: ImageConversionJob): Promise<void> {
    if (phase.value !== 'idle') return
    reset()
    phase.value = 'processing'
    controller = new AbortController()
    const { signal } = controller
    let worker: Worker | undefined
    try {
      for (const item of getItems()) {
        if (signal.aborted) break
        const row: ImageConversionRow = { id: item.id, name: item.name, originalBytes: item.size, status: 'failed' }
        try {
          const file = item.fileHandle ? await item.fileHandle.getFile() : item.file
          signal.throwIfAborted()
          row.originalBytes = file.size
          let output: ImageConversionResponse
          if (getExtension(item.name) === 'svg') {
            if (job.mode === 'optimize') throw new ImageConversionSkipError('무손실 최적화는 JPEG와 PNG를 지원합니다.')
            output = { status: 'ready', ...await convertSvgImage(file, job.options, signal) }
          } else {
            worker ??= new Worker(new URL('../services/imageConversion.worker.ts', import.meta.url), { type: 'module' })
            const sameFile = file.lastModified === item.lastModified && file.size === item.size
            output = await requestImage(worker, {
              file, job, width: sameFile ? item.width : undefined, height: sameFile ? item.height : undefined,
            }, signal)
          }
          signal.throwIfAborted()
          if (output.status === 'ready') {
            const { blob, width, height, originalWidth, originalHeight } = output
            Object.assign(row, { status: 'ready', width, height, originalWidth, originalHeight })
            row.outputName = imageOutputName(item.name, job, output)
            row.images = { original: file, output: blob }
          } else {
            row.status = output.status
            row.note = output.note
          }
        } catch (error) {
          if (signal.aborted) break
          if (error instanceof ImageConversionSkipError) row.status = 'skipped'
          row.note = errorText(error, '이미지를 처리하지 못했습니다.')
          worker?.terminate()
          worker = undefined
        }
        results.value.push(row)
      }
      if (signal.aborted) message.value = '처리를 취소했습니다.'
    } finally {
      worker?.terminate()
      controller = undefined
      phase.value = 'idle'
    }
  }

  async function save(): Promise<SavedImages> {
    const saved: SavedImages = { files: [] }
    if (phase.value !== 'idle') return saved
    const pending = results.value.filter(row => row.status === 'ready')
    if (!pending.length) return saved
    const items = getItems()
    phase.value = 'saving'
    message.value = ''
    controller = new AbortController()
    const { signal } = controller
    try {
      if (items.length > 1) {
        if (!window.showDirectoryPicker) throw new Error('이 브라우저에서는 저장 폴더를 선택할 수 없습니다.')
        saved.directory = await window.showDirectoryPicker({ id: 'websee-image-output', mode: 'readwrite' })
      }
      let failed = 0
      for (const row of pending) {
        if (signal.aborted) break
        const blob = row.images?.output
        if (!blob || !row.outputName) continue
        try {
          const handle = saved.directory
            ? await saveImageInDirectory(saved.directory, row.outputName, blob, signal)
            : await saveSingleImage(row.outputName, blob, items[0], signal)
          saved.files.push(handle)
          row.outputName = handle.name
          row.status = 'saved'
          row.note = undefined
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') {
            cancel()
            break
          }
          row.note = errorText(error, '저장하지 못했습니다.')
          failed++
        }
      }
      if (signal.aborted) message.value = '저장을 중지했습니다.'
      else if (failed) message.value = `${failed}개를 저장하지 못했습니다. 다시 저장할 수 있습니다.`
    } catch (error) {
      message.value = error instanceof DOMException && error.name === 'AbortError'
        ? '저장을 취소했습니다.' : errorText(error, '저장 위치를 열 수 없습니다.')
    } finally {
      controller = undefined
      phase.value = 'idle'
    }
    return saved
  }

  return { phase, results, message, reset, run, save, cancel }
}
