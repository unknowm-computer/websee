import { afterEach, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { useImageConversion } from '@/composables/useImageConversion'
import { saveImageInDirectory, saveSingleImage } from '@/services/imageConversionSave'
import { createMediaItem } from '@/utils/media'

afterEach(() => vi.unstubAllGlobals())
const blob = new Blob(['result'], { type: 'image/png' })

it('returns the file chosen by the user after committing a single save', async () => {
  const close = vi.fn(async () => {})
  const output = { name: 'renamed.png', createWritable: async () => ({ write: async () => {}, close }) }
  vi.stubGlobal('window', { showSaveFilePicker: async () => output })
  const handle = await saveSingleImage('photo.converted.png', blob, { name: 'photo.png' }, new AbortController().signal)
  expect(close).toHaveBeenCalledOnce()
  expect(handle).toBe(output)
})

it('protects the selected original, including files opened without a handle', async () => {
  const handle = { name: 'photo.PNG', createWritable: vi.fn(), isSameEntry: vi.fn(async () => true) }
  vi.stubGlobal('window', { showSaveFilePicker: async () => handle })
  const signal = new AbortController().signal
  const save = (fileHandle?: FileSystemFileHandle) =>
    saveSingleImage('photo.converted.png', blob, { name: 'photo.png', fileHandle }, signal)
  await expect(save(handle as unknown as FileSystemFileHandle)).rejects.toThrow('원본')
  await expect(save()).rejects.toThrow('원본')
  expect(handle.createWritable).not.toHaveBeenCalled()
})

it('never opens existing files or folders for writing when numbering a batch output', async () => {
  vi.stubGlobal('navigator', { locks: { request: (_name: string, _options: object, write: () => Promise<FileSystemFileHandle>) => write() } })
  const write = vi.fn()
  const output = { name: 'photo (2).webp', createWritable: async () => ({ write, close: async () => {} }) }
  const directory = {
    getFileHandle: vi.fn(async (name: string, options?: FileSystemGetFileOptions) => {
      if (name === 'photo.webp') return { name }
      if (name === 'photo (1).webp') throw new DOMException('', 'TypeMismatchError')
      if (!options?.create) throw new DOMException('', 'NotFoundError')
      return output
    }),
  }
  const handle = await saveImageInDirectory(directory as unknown as FileSystemDirectoryHandle, 'photo.webp', blob, new AbortController().signal)
  expect(handle).toBe(output)
  expect(directory.getFileHandle.mock.calls.filter(([, options]) => options?.create)).toEqual([['photo (2).webp', { create: true }]])
  expect(write).toHaveBeenCalledWith(blob)
})

it('reports only committed files for each batch save and retry', async () => {
  let allowSecond = false
  const directory = {
    getFileHandle: async (name: string, options?: FileSystemGetFileOptions) => {
      if (!options?.create) throw new DOMException('', 'NotFoundError')
      if (name === 'second.webp' && !allowSecond) throw new DOMException('', 'NotAllowedError')
      return { name, createWritable: async () => ({ write: async () => {}, close: async () => {} }) }
    },
  }
  vi.stubGlobal('window', { showDirectoryPicker: async () => directory })
  vi.stubGlobal('navigator', { locks: { request: (_name: string, _options: object, write: () => Promise<FileSystemFileHandle>) => write() } })
  const items = ['first.png', 'second.png'].map(name => createMediaItem(new File(['source'], name)))
  const scope = effectScope()
  const conversion = scope.run(() => useImageConversion(() => items))!
  try {
    conversion.results.value = items.map(item => ({
      id: item.id, name: item.name, originalBytes: item.size, status: 'ready',
      outputName: item.name.replace('.png', '.webp'), images: { original: item.file, output: blob },
    }))
    const first = await conversion.save()
    expect(first.directory).toBe(directory)
    expect(first.files.map(file => file.name)).toEqual(['first.webp'])
    allowSecond = true
    const retry = await conversion.save()
    expect(retry.files.map(file => file.name)).toEqual(['second.webp'])
  } finally {
    scope.stop()
  }
})
