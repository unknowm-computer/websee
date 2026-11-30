import type { ImageConversionJob, ImageConversionResponse } from '@/types/imageConversion'
import { getExtension } from '@/utils/media'

type ReadyImage = Extract<ImageConversionResponse, { status: 'ready' }>

export function imageOutputName(name: string, job: ImageConversionJob, output: ReadyImage): string {
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const extension = output.format === 'jpeg' ? 'jpg' : output.format
  if (job.mode === 'optimize') {
    const originalExtension = getExtension(name)
    const suffix = originalExtension === output.format ? originalExtension : extension
    return `${stem}.optimized.${suffix}`
  }
  if (output.width !== output.originalWidth || output.height !== output.originalHeight) {
    return `${stem}_${output.width}x${output.height}.${extension}`
  }
  const source = getExtension(name)
  const sameFormat = source === extension || source === output.format
  return `${stem}${sameFormat ? '.converted' : ''}.${extension}`
}

async function writeBlob(handle: FileSystemFileHandle, blob: Blob): Promise<void> {
  const writable = await handle.createWritable()
  try {
    await writable.write(blob)
    await writable.close()
  } catch (error) {
    await writable.abort().catch(() => {})
    throw error
  }
}

export async function saveSingleImage(
  name: string, blob: Blob, source: { name: string; fileHandle?: FileSystemFileHandle }, signal: AbortSignal,
): Promise<FileSystemFileHandle> {
  if (!window.showSaveFilePicker) throw new Error('이 브라우저에서는 다른 이름으로 저장할 수 없습니다.')
  const handle = await window.showSaveFilePicker({
    suggestedName: name,
    types: [{ description: '이미지', accept: { [blob.type]: blob.type === 'image/jpeg' ? ['.jpg', '.jpeg'] : [`.${getExtension(name)}`] } }],
  })
  signal.throwIfAborted()
  const sameSource = source.fileHandle
    ? await handle.isSameEntry(source.fileHandle)
    : handle.name.normalize().toLowerCase() === source.name.normalize().toLowerCase()
  if (sameSource) throw new Error('원본을 보존하려면 다른 파일명을 선택해주세요.')
  signal.throwIfAborted()
  await writeBlob(handle, blob)
  return handle
}

export function saveImageInDirectory(directory: FileSystemDirectoryHandle, name: string, blob: Blob, signal: AbortSignal): Promise<FileSystemFileHandle> {
  // Two WebSee tabs may save the same proposed filename to one folder.
  return navigator.locks.request('websee-image-conversion-save', { signal }, async () => {
    const dot = name.lastIndexOf('.')
    for (let suffix = 0; ; suffix++) {
      signal.throwIfAborted()
      const candidate = suffix ? `${name.slice(0, dot)} (${suffix})${name.slice(dot)}` : name
      try {
        await directory.getFileHandle(candidate)
      } catch (error) {
        if (!(error instanceof DOMException)) throw error
        if (error.name === 'TypeMismatchError') continue // A folder also occupies the name.
        if (error.name !== 'NotFoundError') throw error
        const handle = await directory.getFileHandle(candidate, { create: true })
        try {
          await writeBlob(handle, blob)
        } catch (writeError) {
          // A failed write can leave the newly created empty placeholder behind.
          const current = await directory.getFileHandle(candidate).catch(() => undefined)
          if (current && await current.isSameEntry(handle) && (await current.getFile()).size === 0) {
            await directory.removeEntry(candidate).catch(() => {})
          }
          throw writeError
        }
        return handle
      }
    }
  })
}
