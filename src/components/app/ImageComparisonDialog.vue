<script setup lang="ts">
import { ref, watchEffect } from "vue";

import AppDialog from "@/components/common/AppDialog.vue";
import SvgIcon from "@/components/common/SvgIcon.vue";
import { useComparisonViewport } from "@/composables/useComparisonViewport";
import type { ImageConversionRow } from "@/types/imageConversion";
import { formatBytes, getMediaMimeType } from "@/utils/media";

interface Props {
  row: ImageConversionRow;
  original: Blob;
  output: Blob;
  sizeDelta: string;
}

const props = defineProps<Props>();
const emit = defineEmits<{
  (event: "close"): void;
}>();

const split = ref(50);
const originalUrl = ref("");
const outputUrl = ref("");
const imageError = ref("");
const stage = ref<HTMLElement>();
const splitSlider = ref<HTMLInputElement>();
const {
  mode,
  scale,
  canPan,
  imageStyle,
  changeZoom,
  setMode,
  handleWheel,
  panBy,
} = useComparisonViewport(stage, () => ({
  width: props.row.originalWidth ?? 1,
  height: props.row.originalHeight ?? 1,
}));
const dragPointerId = ref<number>();
let lastX = 0;
let lastY = 0;

function startPan(event: PointerEvent): void {
  if (event.button !== 0 || !event.isPrimary || !canPan.value || !stage.value)
    return;
  dragPointerId.value = event.pointerId;
  lastX = event.clientX;
  lastY = event.clientY;
  stage.value.setPointerCapture(event.pointerId);
  stage.value.focus({ preventScroll: true });
}

function movePan(event: PointerEvent): void {
  if (event.pointerId !== dragPointerId.value) return;
  panBy(event.clientX - lastX, event.clientY - lastY);
  lastX = event.clientX;
  lastY = event.clientY;
}

function endPan(event: PointerEvent): void {
  if (event.pointerId === dragPointerId.value) dragPointerId.value = undefined;
}

function fitToScreen(): void {
  setMode("fit");
  splitSlider.value?.focus({ preventScroll: true });
}

function handleZoomKey(event: KeyboardEvent): void {
  if (
    event.defaultPrevented ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    imageError.value
  )
    return;
  switch (event.key) {
    case "+":
    case "=":
      changeZoom(1.2);
      break;
    case "-":
      changeZoom(1 / 1.2);
      break;
    case "0":
      fitToScreen();
      break;
    case "1":
      setMode("actual");
      break;
    case "2":
      setMode("width");
      break;
    default:
      return;
  }
  event.preventDefault();
}

watchEffect((onCleanup) => {
  const type = getMediaMimeType(props.row.name);
  const source = props.original;
  const before = URL.createObjectURL(
    source.type === type ? source : source.slice(0, source.size, type),
  );
  const after = URL.createObjectURL(props.output);
  originalUrl.value = before;
  outputUrl.value = after;
  split.value = 50;
  imageError.value = "";
  onCleanup(() => {
    URL.revokeObjectURL(before);
    URL.revokeObjectURL(after);
  });
});
</script>

<template>
  <AppDialog
    title="이미지 변환 전후 비교"
    class="image-comparison-backdrop"
    panel-class="image-comparison"
    hide-footer
    @keydown="handleZoomKey"
    @close="emit('close')"
  >
    <div class="image-comparison__body">
      <div class="image-comparison__captions">
        <div>
          이전 <strong>{{ formatBytes(original.size) }}</strong>
          <span class="image-comparison__filename" :title="row.name">{{
            row.name
          }}</span>
          <small v-if="row.originalWidth && row.originalHeight"
            >{{ row.originalWidth }} × {{ row.originalHeight }} px</small
          >
        </div>
        <div>
          이후
          <strong
            >{{ formatBytes(output.size)
            }}<template v-if="sizeDelta"> ({{ sizeDelta }})</template></strong
          >
          <span class="image-comparison__filename" :title="row.outputName">{{
            row.outputName
          }}</span>
          <small v-if="row.width && row.height"
            >{{ row.width }} × {{ row.height }} px</small
          >
        </div>
      </div>
      <p v-if="imageError" role="status">{{ imageError }}</p>
      <div
        v-else
        ref="stage"
        class="image-comparison__stage"
        :class="{
          'is-pannable': canPan,
          'is-dragging': dragPointerId !== undefined,
        }"
        :style="{ '--split': split + '%' }"
        tabindex="-1"
        @wheel.prevent="handleWheel"
        @pointerdown="startPan"
        @pointermove="movePan"
        @pointerup="endPan"
        @pointercancel="endPan"
        @lostpointercapture="endPan"
      >
        <div class="image-comparison__layer image-comparison__layer--before">
          <img
            :src="originalUrl"
            :style="imageStyle"
            :alt="`변환 전 ${row.name}`"
            @error="imageError = '원본 이미지를 표시할 수 없습니다.'"
          />
        </div>
        <div class="image-comparison__layer image-comparison__layer--after">
          <img
            :src="outputUrl"
            :style="imageStyle"
            :alt="`변환 후 ${row.outputName ?? row.name}`"
            @error="imageError = '변환 이미지를 표시할 수 없습니다.'"
          />
        </div>
        <input
          ref="splitSlider"
          v-model.number="split"
          class="image-comparison__slider"
          type="range"
          min="0"
          max="100"
          autofocus
          aria-label="원본과 변환 이미지 비교 위치"
          :aria-valuetext="`원본 ${split}%, 변환본 ${100 - split}%`"
          @pointerdown.stop
        />
        <span class="image-comparison__divider" aria-hidden="true">
          <span class="image-comparison__handle">
            <SvgIcon name="arrow-left" :size="17" /><SvgIcon
              name="arrow-right"
              :size="17"
            />
          </span>
        </span>
        <div class="image-comparison__zoom" @pointerdown.stop>
          <span
            ><span class="visually-hidden">현재 배율 </span
            >{{ Math.round(scale * 100) }}%</span
          >
          <button
            v-if="mode !== 'fit'"
            type="button"
            aria-label="화면 맞춤"
            title="화면 맞춤 (0)"
            @click="fitToScreen"
          >
            <SvgIcon name="close" :size="18" />
          </button>
        </div>
      </div>
    </div>
  </AppDialog>
</template>

<style lang="scss">
.image-comparison {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  width: 100%;
  height: 100%;

  &__body {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    min-width: 0;
    min-height: 0;
    padding: clamp(4px, 1vw, 12px);
  }

  &__captions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    margin-bottom: 10px;
    text-align: center;
  }

  &__filename {
    display: block;
    margin-top: 3px;
    overflow: hidden;
    color: var(--color-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__stage {
    position: relative;
    min-height: 0;
    overflow: hidden;
    touch-action: none;
    user-select: none;
    background: repeating-conic-gradient(#eee 0 25%, var(--color-light) 0 50%) 0
      0 / 20px 20px;
    border: 1px solid;
    border-color: var(--border-recessed);

    &.is-pannable {
      cursor: grab;
    }
    &.is-dragging {
      cursor: grabbing;
    }
  }

  &__layer {
    position: absolute;
    inset: 0;
    pointer-events: none;

    img {
      position: absolute;
      top: 50%;
      left: 50%;
    }

    &--before {
      clip-path: inset(0 calc(100% - var(--split)) 0 0);
    }
    &--after {
      clip-path: inset(0 0 0 var(--split));
    }
  }

  &__slider {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    margin: 0;
    appearance: none;
    cursor: ew-resize;
    touch-action: none;
    opacity: 0;

    // A zero-width native thumb maps the limits to the exact edges of the image stage.
    &::-webkit-slider-thumb {
      width: 0;
      height: 1em;
      appearance: none;
    }
    &::-moz-range-thumb {
      width: 0;
      border: 0;
    }
  }

  // Keep the native slider draggable along the divider and leave the image available for panning.
  &__stage.is-pannable &__slider {
    clip-path: inset(
      0 calc(100% - var(--split) - 20px) 0 calc(var(--split) - 20px)
    );
  }

  &__divider {
    position: absolute;
    inset-block: 0;
    left: var(--split);
    width: 2px;
    background: var(--color-light);
    box-shadow: 0 0 3px var(--color-shadow-dark);
    transform: translateX(-50%);
    pointer-events: none;
  }

  &__handle {
    position: absolute;
    top: 50%;
    left: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    background: var(--color-light);
    border: 1px solid var(--color-shadow);
    border-radius: 50%;
    box-shadow: 0 1px 4px var(--color-shadow);
    transform: translate(-50%, -50%);
  }

  &__slider:focus-visible + &__divider &__handle {
    outline: 2px solid var(--color-selection);
    outline-offset: 1px;
  }

  &__zoom {
    position: absolute;
    inset-inline-end: 6px;
    inset-block-end: 6px;
    display: flex;
    align-items: center;
    min-height: 24px;
    color: var(--color-light);
    font-size: 13px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    background: rgb(0 0 0 / 60%);
    border-radius: 4px;
    cursor: default;

    > span {
      padding-inline: 7px;
    }

    button {
      display: grid;
      width: 24px;
      height: 24px;
      padding: 0;
      place-items: center;
      color: inherit;
      background: transparent;
      border: 0;
      border-radius: inherit;
      cursor: pointer;

      &:hover {
        background: rgb(255 255 255 / 18%);
      }
      &:focus-visible {
        outline: 2px solid currentColor;
      }
    }
  }
}
</style>
