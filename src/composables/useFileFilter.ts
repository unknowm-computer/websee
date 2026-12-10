import { computed, ref, type ComputedRef } from 'vue'
import type { MediaItem, MediaItemKind } from '@/types/media'

export const fileTypeFilters = {
  image: { label: '이미지', kinds: ['image', 'archive-entry'] },
  archive: { label: '압축파일', kinds: ['archive'] },
  video: { label: '동영상', kinds: ['video'] },
  audio: { label: '음악', kinds: ['audio'] },
  document: { label: '문서', kinds: ['text', 'archive-text-entry', 'pdf'] },
} as const satisfies Record<string, { label: string; kinds: readonly MediaItemKind[] }>

export type FileTypeFilter = keyof typeof fileTypeFilters

export function useFileFilter(items: ComputedRef<MediaItem[]>) {
  const query = ref('')
  const selectedTypes = ref<FileTypeFilter[]>([])
  const term = computed(() => query.value.trim().normalize().toLowerCase())
  const selectedKinds = computed(() => new Set(
    selectedTypes.value.flatMap<MediaItemKind>(type => fileTypeFilters[type].kinds),
  ))
  const active = computed(() => Boolean(term.value || selectedKinds.value.size))
  const filteredItems = computed(() => {
    if (!active.value) return items.value
    const kinds = selectedKinds.value
    const name = term.value
    return items.value.filter(item =>
      item.kind !== 'folder-parent' && item.kind !== 'archive-parent' &&
      (!kinds.size || kinds.has(item.kind)) &&
      (!name || item.name.normalize().toLowerCase().includes(name)),
    )
  })

  function reset(): void {
    query.value = ''
    selectedTypes.value = []
  }

  return { query, selectedTypes, active, filteredItems, reset }
}
