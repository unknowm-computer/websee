<script setup lang="ts">
import { computed } from 'vue'
import { useMediaDurations } from '@/composables/useVideoDimensions'
import type { MediaItem } from '@/types/media'
import { formatBytes, formatDuration, isPlayableItem } from '@/utils/media'

interface Props {
  items: readonly MediaItem[]
  loadFile: (item: MediaItem) => Promise<File>
}

const props = defineProps<Props>()
const files = computed(() => props.items.filter(item => item.kind !== 'folder'))
const folderCount = computed(() => props.items.length - files.value.length)
const totalBytes = computed(() => files.value.reduce((sum, item) => sum + item.size, 0))
const formats = computed(() => {
  const counts = new Map<string, number>()
  for (const { format } of files.value) counts.set(format, (counts.get(format) ?? 0) + 1)
  return [...counts].map(([format, count]) => `${format} ${count}개`).join(' · ')
})
const media = computed(() => props.items.every(isPlayableItem) ? props.items : [])
const reading = useMediaDurations(() => media.value, props.loadFile)
const durations = computed(() => media.value.flatMap(item => item.duration === undefined ? [] : [item.duration]))
const duration = computed(() => durations.value.length
  ? formatDuration(durations.value.reduce((sum, seconds) => sum + seconds, 0))
  : '—')
</script>

<template>
  <dl class="file-info-dialog__fields">
    <dt>선택 항목</dt>
    <dd>파일 {{ files.length }}개<template v-if="folderCount"> · 폴더 {{ folderCount }}개</template></dd>
    <dt>총 파일 크기</dt>
    <dd>{{ formatBytes(totalBytes) }}<template v-if="folderCount"> (하위 폴더 내용 제외)</template></dd>
    <template v-if="formats">
      <dt>형식별 개수</dt><dd>{{ formats }}</dd>
    </template>
    <template v-if="media.length">
      <dt>총 재생 시간</dt>
      <dd role="status">
        {{ duration }}
        <template v-if="reading"> · 확인 중 ({{ durations.length }}/{{ media.length }})</template>
        <template v-else-if="durations.length < media.length"> · {{ media.length - durations.length }}개 확인 불가</template>
      </dd>
    </template>
  </dl>
</template>
