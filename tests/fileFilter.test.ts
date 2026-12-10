import { computed } from 'vue'
import { expect, it } from 'vitest'

import { useFileFilter } from '@/composables/useFileFilter'
import type { MediaItem } from '@/types/media'
import { createMediaItem } from '@/utils/media'

function item(name: string): MediaItem {
  return createMediaItem(new File([], name))
}

it('matches any selected type and applies the filename query to those matches', () => {
  const items = ['Trip.JPG', 'trip.mp4', 'trip.txt', 'other.png', 'trip.bin'].map(item)
  const filter = useFileFilter(computed(() => items))
  filter.selectedTypes.value = ['image', 'video']
  filter.query.value = ' TRIP '
  expect(filter.filteredItems.value.map(file => file.name)).toEqual(['Trip.JPG', 'trip.mp4'])

  filter.selectedTypes.value = []
  expect(filter.filteredItems.value.map(file => file.name)).toEqual(['Trip.JPG', 'trip.mp4', 'trip.txt', 'trip.bin'])
  filter.reset()
  expect(filter.active.value).toBe(false)
  expect(filter.filteredItems.value).toBe(items)
})

it('groups archive contents by their own type and includes PDFs and subtitles in documents', () => {
  const items: MediaItem[] = [
    { ...item('..'), kind: 'archive-parent' },
    { ...item('cover.png'), kind: 'archive-entry' },
    { ...item('subtitles.srt'), kind: 'archive-text-entry' },
    item('book.pdf'),
    item('book.zip'),
  ]
  const filter = useFileFilter(computed(() => items))
  filter.selectedTypes.value = ['document']
  expect(filter.filteredItems.value.map(file => file.name)).toEqual(['subtitles.srt', 'book.pdf'])
  filter.selectedTypes.value = ['image', 'archive']
  expect(filter.filteredItems.value.map(file => file.name)).toEqual(['cover.png', 'book.zip'])
})
