import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'

import type { TextFileEncoding } from '@/services/textFile'
import { searchTextFile, TEXT_SEARCH_PAGE_SIZE, type TextLineMatch } from '@/services/textFileSearch'
import type { MediaItem } from '@/types/media'

export function useTextFileSearch(getItems: () => readonly MediaItem[], loadFile: (item: MediaItem) => Promise<File>) {
  const query = ref('')
  const phase = ref<'idle' | 'searching' | 'paging' | 'done' | 'stopped'>('idle')
  const processed = ref(0)
  const total = ref(0)
  const failedFiles = ref<string[]>([])
  const groups = shallowRef<{ item: MediaItem; lines: TextLineMatch[] }[]>([])
  const page = ref(0)
  const indexedFiles = new Map<MediaItem, { count: number; encoding: TextFileEncoding }>()
  const pageCount = computed(() => Math.ceil(total.value / TEXT_SEARCH_PAGE_SIZE))
  const running = computed(() => phase.value === 'searching' || phase.value === 'paging')
  let controller: AbortController | undefined

  const status = computed(() => {
    if (phase.value === 'idle') return `검색 대상 ${getItems().length}개`
    if (phase.value === 'paging') return '검색 결과를 불러오는 중입니다.'
    const progress = `${processed.value} / ${getItems().length}개 파일`
    if (phase.value === 'searching') return `검색 중 · ${progress}`
    const prefix = processed.value < getItems().length ? `검색 중지 · ${progress} · ` : ''
    return `${prefix}검색 결과 ${total.value.toLocaleString('ko-KR')}줄`
  })

  function stop(): void {
    controller?.abort()
    phase.value = 'stopped'
  }

  function clear(): void {
    controller?.abort()
    phase.value = 'idle'
    processed.value = 0
    total.value = 0
    failedFiles.value = []
    groups.value = []
    page.value = 0
    indexedFiles.clear()
  }

  watch(query, clear, { flush: 'sync' })
  watch(getItems, () => {
    const repeat = phase.value !== 'idle'
    clear()
    if (repeat) void search()
  })
  onScopeDispose(stop)

  async function search(): Promise<void> {
    if (!query.value.trim() || running.value) return
    clear()
    controller = new AbortController()
    const { signal } = controller
    phase.value = 'searching'
    let remaining = TEXT_SEARCH_PAGE_SIZE
    for (const item of getItems()) {
      try {
        const file = await loadFile(item)
        const result = await searchTextFile(file, query.value, { limit: remaining, signal })
        if (signal.aborted) return
        total.value += result.total
        if (result.total) indexedFiles.set(item, { count: result.total, encoding: result.encoding })
        if (result.lines.length) {
          groups.value = [...groups.value, { item, lines: result.lines }]
          remaining -= result.lines.length
        }
      } catch {
        if (signal.aborted) return
        failedFiles.value.push(item.name)
      }
      processed.value++
    }
    phase.value = 'done'
  }

  async function showPage(next: number): Promise<void> {
    if (running.value || next < 0 || next >= pageCount.value) return
    controller = new AbortController()
    const { signal } = controller
    phase.value = 'paging'
    let skip = next * TEXT_SEARCH_PAGE_SIZE
    let remaining = TEXT_SEARCH_PAGE_SIZE
    const nextGroups: typeof groups.value = []
    // Keep just one page of snippets. Only reopen files that contain this page.
    for (const [item, { count, encoding }] of indexedFiles) {
      if (skip >= count) {
        skip -= count
        continue
      }
      try {
        const file = await loadFile(item)
        const result = await searchTextFile(file, query.value, { limit: remaining, skip, pageEncoding: encoding, signal })
        if (signal.aborted) return
        if (result.lines.length) nextGroups.push({ item, lines: result.lines })
        remaining -= result.lines.length
      } catch {
        if (signal.aborted) return
        if (!failedFiles.value.includes(item.name)) failedFiles.value.push(item.name)
      }
      skip = 0
      if (!remaining) break
    }
    groups.value = nextGroups
    page.value = next
    phase.value = 'done'
  }

  return { query, running, status, failedFiles, groups, page, pageCount, search, showPage, stop }
}
