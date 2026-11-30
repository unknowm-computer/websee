<script setup lang="ts">
import { onMounted, ref } from 'vue'
import SvgIcon from '@/components/common/SvgIcon.vue'
import type { RegionOcrPanelState } from '@/composables/useRegionOcr'

interface Props {
  state: RegionOcrPanelState
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (event: 'close'): void
  (event: 'reselect'): void
}>()

const panel = ref<HTMLElement>()
const textArea = ref<HTMLTextAreaElement>()
const copyMessage = ref('')

onMounted(() => panel.value?.focus({ preventScroll: true }))

async function copyText(): Promise<void> {
  if (props.state.phase !== 'result' || !props.state.text) return
  try {
    await navigator.clipboard.writeText(props.state.text)
    copyMessage.value = '복사했습니다.'
  } catch {
    textArea.value?.focus()
    textArea.value?.select()
    copyMessage.value = '텍스트를 선택했습니다. 복사 단축키를 눌러 주세요.'
  }
}
</script>

<template>
  <aside ref="panel" class="image-ocr-result" tabindex="-1" aria-label="텍스트 추출 결과"
    @pointerdown.stop @dblclick.stop @wheel.stop @keydown.stop>
    <header class="image-ocr-result__header">
      <strong>텍스트 추출 결과</strong>
      <button type="button" class="action-button image-ocr-result__close" aria-label="닫기" title="닫기 (Esc)"
        @click="emit('close')">
        <SvgIcon name="close" :size="16" />
      </button>
    </header>
    <p role="status" :class="{ 'visually-hidden': state.phase === 'result' && state.text }">
      {{ state.phase === 'result' ? (state.text ? '텍스트를 추출했습니다.' : '선택한 영역에서 글자를 찾지 못했습니다.') : state.message }}
    </p>
    <textarea v-if="state.phase === 'result' && state.text" ref="textArea" aria-label="추출한 텍스트"
      dir="auto" rows="2" readonly :value="state.text" />
    <div v-if="state.phase !== 'recognizing'" class="image-ocr-result__actions">
      <span role="status">{{ copyMessage }}</span>
      <button type="button" class="action-button" @click="emit('reselect')">다시 선택</button>
      <button v-if="state.phase === 'result' && state.text" type="button" class="action-button"
        @click="copyText">전체 복사</button>
    </div>
  </aside>
</template>

<style lang="scss">
@use '../../styles/surfaces';

.image-ocr-result {
  position: absolute;
  z-index: 2;
  right: 12px;
  bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(360px, calc(100% - 24px));
  max-height: calc(100% - 24px);
  padding: 9px 10px;
  overflow: auto;
  cursor: auto;
  user-select: text;
  @include surfaces.raised-panel;

  &__header,
  &__actions {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  &__header { justify-content: space-between; }

  &__close.action-button {
    display: grid;
    place-items: center;
    width: 24px;
    min-height: 24px;
    padding: 0;
  }

  p { margin: 0; }

  textarea {
    width: 100%;
    min-height: 3.5em;
    max-height: min(14em, 32vh);
    padding: 5px 7px;
    font: inherit;
    line-height: 1.4;
    resize: none;
    field-sizing: content;
  }

  &__actions {
    justify-content: flex-end;

    span {
      flex: 1;
      color: var(--color-muted);
    }

    button { flex-shrink: 0; }
  }
}
</style>
