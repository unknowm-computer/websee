import { openArchiveWorker } from './archiveWorker'

export function openSevenZip(file: File, includeDirectories = false, signal?: AbortSignal) {
  const createWorker = () => new Worker(new URL('./sevenZip.worker.ts', import.meta.url), { type: 'module' })
  return openArchiveWorker(file, createWorker, { includeDirectories, signal })
}
