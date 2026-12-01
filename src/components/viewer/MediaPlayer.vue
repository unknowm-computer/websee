<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import AppDialog from '@/components/common/AppDialog.vue'
import SvgIcon from '@/components/common/SvgIcon.vue'
import type { PlayableItem } from '@/types/media'
import { formatBytes, getMediaMimeType } from '@/utils/media'

interface Props {
  item: PlayableItem
  queue?: readonly PlayableItem[]
  continuous: boolean
  expanded: boolean
  deferPreview: boolean
  loadFile: (item: PlayableItem) => Promise<File>
}

const props = withDefaults(defineProps<Props>(), { queue: () => [] })
const emit = defineEmits<{
  (event: 'close'): void
  (event: 'play-item', item: PlayableItem): void
  (event: 'metadata', item: PlayableItem, media: HTMLMediaElement): void
}>()

const player = ref<HTMLMediaElement>()
const source = ref('')
const error = ref('')
const requested = ref(false)
const maximized = ref(false)
const repeatEnabled = ref(false)
const queueIndex = computed(() => props.expanded ? props.queue.findIndex(item => item.id === props.item.id) : -1)
const hasQueue = computed(() => queueIndex.value >= 0 && props.queue.length > 1)
const repeatLabel = computed(() => props.continuous ? '목록 반복 재생' : '한 파일 반복 재생')
const repeatQueue = computed(() => props.continuous && repeatEnabled.value)
const canLoad = computed(() => !props.deferPreview || requested.value)
const frameProps = computed(() => props.expanded
  ? {
      title: props.item.name,
      panelClass: `media-player media-player--${props.item.kind}${maximized.value && props.item.kind === 'video' ? ' media-player--maximized' : ''}`,
      closeLabel: '플레이어 닫기',
      closeOnBackdropClick: false,
    }
  : { class: 'media-player-preview' })
let position = 0

function stopPlayer(): void {
  const media = player.value
  if (!media) return
  media.pause()
  media.removeAttribute('src')
  media.load()
}

watch(() => props.expanded, (expanded) => {
  if (expanded) requested.value = true
  else {
    maximized.value = false
    repeatEnabled.value = false
  }
  if (player.value) {
    position = player.value.ended ? 0 : player.value.currentTime
    stopPlayer()
  }
}, { immediate: true })

watch(() => props.item.id, () => { requested.value = props.expanded })

watch([() => props.item, canLoad], ([item, allowed], _, onCleanup) => {
  position = 0
  error.value = ''
  source.value = ''
  if (!allowed) return

  let active = true
  let url = ''
  async function load(): Promise<void> {
    try {
      const file = await props.loadFile(item)
      if (!active) return
      const type = getMediaMimeType(file.name)
      url = URL.createObjectURL(file.type === type ? file : file.slice(0, file.size, type))
      source.value = url
    } catch {
      if (active) error.value = '파일을 읽을 수 없습니다. 파일을 다시 열어주세요.'
    }
  }

  // Allow keyboard navigation past an archive entry without extracting every file.
  const timer = item.archiveEntryPath && !props.expanded
    ? window.setTimeout(load, 160)
    : undefined
  if (timer === undefined) void load()
  onCleanup(() => {
    active = false
    window.clearTimeout(timer)
    if (url && player.value?.src === url) stopPlayer()
    if (url) URL.revokeObjectURL(url)
  })
}, { immediate: true })

function currentMedia(event: Event): HTMLMediaElement | undefined {
  const media = event.currentTarget
  if (media === player.value && media instanceof HTMLMediaElement && source.value === media.currentSrc) return media
}

function handleMetadata(event: Event): void {
  const media = currentMedia(event)
  if (!media) return
  emit('metadata', props.item, media)
  if (position > 0 && position < media.duration) media.currentTime = position
  if (props.expanded && media.closest('dialog')?.contains(document.activeElement) &&
      !document.activeElement?.closest('.media-player__queue')) media.focus()
}

function moveInQueue(offset: -1 | 1): void {
  if (!hasQueue.value) return
  const index = queueIndex.value + offset
  const length = props.queue.length
  const next = props.queue[repeatQueue.value ? (index + length) % length : index]
  if (next) emit('play-item', next)
}

function handleDurationChange(event: Event): void {
  const media = currentMedia(event)
  if (media) emit('metadata', props.item, media)
}

function handleError(event: Event): void {
  if (event.currentTarget === player.value && source.value && player.value?.error) {
    error.value = '이 파일을 재생할 수 없습니다. 지원하지 않는 코덱이거나 파일이 손상되었을 수 있습니다.'
  }
}

onBeforeUnmount(stopPlayer)
</script>

<template>
  <component :is="expanded ? AppDialog : 'div'" v-bind="frameProps" @close="emit('close')">
    <template #title-actions>
      <button
        v-if="item.kind === 'video'"
        type="button"
        class="action-button"
        aria-label="팝업 최대화"
        :aria-pressed="maximized"
        :title="maximized ? '원래 크기로 복원' : '팝업 최대화'"
        @click="maximized = !maximized"
      >
        <SvgIcon :name="maximized ? 'fullscreen-exit' : 'fullscreen'" :size="16" />
      </button>
    </template>
    <button v-if="!canLoad" type="button" class="action-button" @click="requested = true">
      미리보기 불러오기
    </button>
    <p v-else-if="error" class="media-player__message" role="alert">{{ error }}</p>
    <component
      :is="item.kind"
      v-else-if="source"
      ref="player"
      class="media-player__controls"
      :src="source"
      :aria-label="item.name"
      controls
      :autoplay="expanded"
      :loop="expanded && repeatEnabled && !continuous"
      :preload="expanded || item.kind === 'video' ? 'auto' : 'metadata'"
      playsinline
      tabindex="0"
      @loadedmetadata="handleMetadata"
      @durationchange="handleDurationChange"
      @ended="continuous && currentMedia($event) && moveInQueue(1)"
      @error="handleError"
    />
    <p v-else class="media-player__message" role="status">파일을 여는 중입니다…</p>
    <template #actions>
      <span>{{ item.format }} · {{ formatBytes(item.size) }}</span>
      <div class="media-player__queue" role="group" :aria-label="continuous ? '연속 재생' : '재생 옵션'">
        <button type="button" class="action-button" :aria-label="repeatLabel" :aria-pressed="repeatEnabled"
          :title="`${repeatLabel} ${repeatEnabled ? '끄기' : '켜기'}`" @click="repeatEnabled = !repeatEnabled">
          <SvgIcon name="autorenew" :size="18" />
        </button>
        <button type="button" class="action-button" aria-label="이전 파일" title="이전 파일"
          :disabled="!hasQueue || (queueIndex === 0 && !repeatQueue)" @click="moveInQueue(-1)">
          <SvgIcon name="arrow-left" :size="20" />
        </button>
        <span v-if="hasQueue" role="status">{{ queueIndex + 1 }} / {{ queue.length }}</span>
        <button type="button" class="action-button" aria-label="다음 파일" title="다음 파일"
          :disabled="!hasQueue || (queueIndex === queue.length - 1 && !repeatQueue)" @click="moveInQueue(1)">
          <SvgIcon name="arrow-right" :size="20" />
        </button>
      </div>
    </template>
  </component>
</template>

<style lang="scss">
.media-player-preview {
  display: grid;
  place-items: center;
  min-width: 0;
  min-height: 0;
  overflow: auto;

  > video {
    width: 100%;
    height: 100%;
    min-height: 0;
    object-fit: contain;
    background: #000;
  }

  > audio {
    width: 100%;
  }
}

.media-player {
  width: min(850px, 100%);
  min-width: 0;

  &--audio {
    width: min(420px, 100%);
  }

  .app-dialog__title {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .app-dialog__footer {
    justify-content: flex-start;
    flex-wrap: wrap;
    align-items: center;
    color: var(--color-muted);
    font-size: 12px;
  }

  &__queue {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-inline-start: auto;
    font-variant-numeric: tabular-nums;

    > button {
      display: grid;
      place-items: center;
      min-width: 30px;
      padding: 3px;
    }

    > [aria-pressed='true'] {
      --button-background: var(--color-pressed);
      --button-color: var(--color-selection);
      border-color: var(--border-pressed);
    }
  }

  &__controls {
    display: block;
  }

  > video,
  > audio {
    width: 100%;
    max-height: 75dvh;
  }

  > video {
    background: #000;
  }

  > audio {
    padding: 0 8px;
    margin-top: 8px;
  }

  &__message {
    margin: 8px;
  }

  &--maximized {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    width: 100%;
    height: 100%;

    > video {
      min-height: 0;
      height: 100%;
      max-height: none;
      object-fit: contain;
    }
  }
}
</style>
