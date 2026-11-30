<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import AppDialog from '@/components/common/AppDialog.vue'
import SvgIcon from '@/components/common/SvgIcon.vue'
import { ArchiveExtractionError, extractArchiveToDirectory, type ArchiveExtractionProgress } from '@/services/archiveExtraction'
import type { MediaItem } from '@/types/media'

interface Props {
  items: readonly MediaItem[]
  destination: FileSystemDirectoryHandle
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (event: 'close'): void
  (event: 'folders-created', destination: FileSystemDirectoryHandle, names: string[]): void
}>()

const controller = new AbortController()
const phase = ref<'running' | 'stopping' | 'finished' | 'stopped'>('running')
const busy = computed(() => phase.value === 'running' || phase.value === 'stopping')
const archiveName = ref('')
const progress = ref<ArchiveExtractionProgress>()
const results = ref<{ name: string; message: string; success: boolean }[]>([])
const completed = computed(() => results.value.filter(row => row.success).length)

function stop(): void {
  phase.value = 'stopping'
  controller.abort()
}

async function extract(): Promise<void> {
  const { signal } = controller
  const createdFolders: string[] = []
  try {
    for (const item of props.items) {
      if (signal.aborted) break
      archiveName.value = item.name
      progress.value = undefined
      try {
        const file = item.fileHandle ? await item.fileHandle.getFile() : item.file
        const { folderName, files } = await extractArchiveToDirectory(file, props.destination, signal, value => {
          progress.value = value
        })
        createdFolders.push(folderName)
        results.value.push({ name: item.name, message: `${folderName}/ · 파일 ${files}개 저장`, success: true })
      } catch (error) {
        if (error instanceof ArchiveExtractionError) createdFolders.push(error.folderName)
        if (signal.aborted && error === signal.reason) break
        const message = error instanceof Error ? error.message : '압축을 풀지 못했습니다.'
        results.value.push({ name: item.name, message, success: false })
      }
    }
  } finally {
    phase.value = signal.aborted ? 'stopped' : 'finished'
    if (createdFolders.length) emit('folders-created', props.destination, createdFolders)
  }
}

onMounted(extract)
onBeforeUnmount(() => controller.abort())
</script>

<template>
  <AppDialog title="압축 풀기" panel-class="archive-extraction-dialog" :busy="busy"
    :close-on-backdrop-click="false" @close="emit('close')">
    <template #title-icon><SvgIcon name="folder-zip" :size="18" /></template>
    <div class="archive-extraction-dialog__body">
      <p>저장 위치 · <strong>{{ destination.name }}</strong></p>
      <p role="status">
        <template v-if="phase === 'running'">{{ archiveName }} 압축 푸는 중 ({{ results.length + 1 }}/{{ items.length }})</template>
        <template v-else-if="phase === 'stopping'">압축 풀기를 중지하는 중입니다.</template>
        <template v-else-if="phase === 'stopped'">압축 풀기를 중지했습니다.</template>
        <template v-else>압축파일 {{ completed }}개 완료 · {{ results.length - completed }}개 실패</template>
      </p>
      <template v-if="busy">
        <progress :value="progress?.completed" :max="progress?.total || 1" aria-label="현재 압축파일 진행률" />
        <span v-if="progress">{{ progress.completed }} / {{ progress.total }} 항목 · {{ progress.path }}</span>
      </template>
      <ul v-if="results.length" aria-label="압축 풀기 결과">
        <li v-for="(row, index) in results" :key="index">
          <strong>{{ row.name }}</strong>
          <span :class="{ 'archive-extraction-dialog__error': !row.success }">{{ row.message }}</span>
        </li>
      </ul>
    </div>
    <template #actions="{ close }">
      <button v-if="busy" type="button" class="action-button" :disabled="phase === 'stopping'" @click="stop">중지</button>
      <button v-else type="button" class="action-button" @click="close">닫기</button>
    </template>
  </AppDialog>
</template>

<style lang="scss">
.archive-extraction-dialog {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  width: min(450px, 100%);
  max-height: 100%;

  &__body {
    display: grid;
    gap: 8px;
    min-height: 0;
    padding: 12px;
    overflow: auto;
    overflow-wrap: anywhere;

    p { margin: 0; }
    progress { width: 100%; }
    ul {
      display: grid;
      gap: 8px;
      margin: 0;
      padding: 8px;
      list-style: none;
      background: var(--color-light);
      border: 1px solid var(--color-shadow);
    }
    li { display: grid; }
  }

  &__error { color: var(--color-error); }
}
</style>
