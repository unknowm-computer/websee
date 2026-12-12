<script setup lang="ts">
import { computed, onMounted, ref, useId, type CSSProperties } from "vue";

import type { RegionOcrMode } from "@/composables/useRegionOcr";
import type { ImageBounds } from "@/types/imageTranslation";
import {
  getOcrSelectionBounds,
  selectionRectangle,
} from "@/utils/ocrSelectionGeometry";
import type { ViewerPoint } from "@/utils/viewerGeometry";

interface Props {
  mode?: RegionOcrMode;
  pageElement: HTMLElement;
  pageLeft: number;
  pageWidth: number;
  imageWidth: number;
  imageHeight: number;
  rotation: number;
}

const props = withDefaults(defineProps<Props>(), { mode: "extract" });
const emit = defineEmits<{
  (event: "select", bounds: ImageBounds): void;
  (event: "cancel"): void;
}>();

const surface = ref<HTMLElement>();
const actionLabel = computed(() => props.mode === "translate" ? "번역" : "추출");
const hintId = useId();
const anchor = ref<ViewerPoint>();
const cursor = ref<ViewerPoint>();
let pointerId: number | undefined;
const usingKeyboard = ref(false);
const rectangle = computed(() =>
  anchor.value && cursor.value
    ? selectionRectangle(anchor.value, cursor.value)
    : undefined,
);
const rectangleStyle = computed<CSSProperties | undefined>(() => {
  const rect = rectangle.value;
  if (!rect) return;
  return {
    left: rect.x + "px",
    top: rect.y + "px",
    width: rect.width + "px",
    height: rect.height + "px",
  };
});

function displayedPage(): ImageBounds {
  const stage = surface.value!.getBoundingClientRect();
  const page = props.pageElement.getBoundingClientRect();
  return {
    x: page.left - stage.left,
    y: page.top - stage.top,
    width: page.width,
    height: page.height,
  };
}

function clampToVisiblePage(point: ViewerPoint): ViewerPoint {
  const page = displayedPage();
  const left = Math.max(0, page.x);
  const top = Math.max(0, page.y);
  const right = Math.min(surface.value!.clientWidth, page.x + page.width);
  const bottom = Math.min(surface.value!.clientHeight, page.y + page.height);
  return {
    x: Math.max(left, Math.min(right, point.x)),
    y: Math.max(top, Math.min(bottom, point.y)),
  };
}

function pointerPosition(event: PointerEvent): ViewerPoint {
  const rect = surface.value!.getBoundingClientRect();
  return clampToVisiblePage({
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  });
}

function submitSelection(): void {
  if (!rectangle.value) return;
  const bounds = getOcrSelectionBounds(
    rectangle.value,
    displayedPage(),
    {
      x: props.pageLeft,
      y: 0,
      width: props.pageWidth,
      height: props.imageHeight,
    },
    props.rotation,
  );
  if (bounds) emit("select", bounds);
}

function selectAll(): void {
  emit("select", {
    x: 0,
    y: 0,
    width: props.imageWidth,
    height: props.imageHeight,
  });
}

function startDrag(event: PointerEvent): void {
  if (!event.isPrimary || event.button !== 0 || pointerId !== undefined) return;
  usingKeyboard.value = false;
  pointerId = event.pointerId;
  surface.value?.focus({ preventScroll: true });
  surface.value?.setPointerCapture(pointerId);
  anchor.value = cursor.value = pointerPosition(event);
}

function drag(event: PointerEvent): void {
  if (event.pointerId === pointerId) cursor.value = pointerPosition(event);
}

function clearDrag(event: PointerEvent): void {
  if (event.pointerId !== pointerId) return;
  pointerId = undefined;
  anchor.value = cursor.value = undefined;
}

function finishDrag(event: PointerEvent): void {
  if (event.pointerId !== pointerId) return;
  cursor.value = pointerPosition(event);
  if (
    rectangle.value &&
    rectangle.value.width >= 2 &&
    rectangle.value.height >= 2
  )
    submitSelection();
  clearDrag(event);
}

const arrowVectors: Partial<Record<string, ViewerPoint>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.preventDefault();
    emit("cancel");
    return;
  }
  if (event.target !== surface.value || pointerId !== undefined) return;
  const arrow = arrowVectors[event.key];
  if (!arrow && event.key !== "Enter") return;
  event.preventDefault();
  usingKeyboard.value = true;
  const point =
    cursor.value ??
    clampToVisiblePage({
      x: surface.value!.clientWidth / 2,
      y: surface.value!.clientHeight / 2,
    });
  if (arrow) {
    const step = event.shiftKey ? 1 : 8;
    cursor.value = clampToVisiblePage({
      x: point.x + step * arrow.x,
      y: point.y + step * arrow.y,
    });
  } else if (!event.repeat) {
    if (anchor.value) submitSelection();
    else anchor.value = cursor.value = point;
  }
}

onMounted(() => surface.value?.focus({ preventScroll: true }));
</script>

<template>
  <div
    ref="surface"
    class="image-ocr-selection"
    role="group"
    :aria-label="mode === 'translate' ? '번역 영역 선택' : '텍스트 추출 영역 선택'"
    :aria-describedby="hintId"
    tabindex="0"
    @pointerdown.stop.prevent="startDrag"
    @pointermove.stop="drag"
    @pointerup.stop="finishDrag"
    @pointercancel.stop="clearDrag"
    @lostpointercapture="clearDrag"
    @wheel.stop.prevent
    @dblclick.stop
    @keydown.stop="handleKeydown"
  >
    <div
      v-if="rectangleStyle"
      class="image-ocr-selection__rectangle"
      :style="rectangleStyle"
    />
    <div
      v-if="usingKeyboard && cursor"
      class="image-ocr-selection__cursor"
      :style="{ left: cursor.x + 'px', top: cursor.y + 'px' }"
      aria-hidden="true"
    />
    <div v-show="usingKeyboard || !anchor" class="image-ocr-selection__hint">
      <span :id="hintId">
        <template v-if="usingKeyboard">
          방향키로 {{ anchor ? "끝점" : "시작점" }} 이동 · Enter로
          {{ anchor ? actionLabel : "시작점 지정" }}
        </template>
        <template v-else>{{ actionLabel }}할 영역을 드래그하세요.</template>
        <span v-if="!usingKeyboard" class="visually-hidden"
          >키보드는 방향키로 이동하고 Enter로 두 모서리를 지정합니다.</span
        >
      </span>
      <button
        v-if="mode === 'extract'"
        type="button"
        class="action-button"
        title="원본 이미지 전체에서 텍스트 추출"
        @pointerdown.stop
        @click.stop="selectAll"
      >
        전체 선택
      </button>
      <button
        type="button"
        class="action-button"
        title="영역 선택 취소 (Esc)"
        @pointerdown.stop
        @click.stop="emit('cancel')"
      >
        취소
      </button>
    </div>
  </div>
</template>

<style lang="scss">
.image-ocr-selection {
  position: absolute;
  z-index: 2;
  inset: 0;
  overflow: hidden;
  cursor: crosshair;
  touch-action: none;

  &__hint {
    position: absolute;
    top: 8px;
    left: 50%;
    display: flex;
    align-items: center;
    gap: 8px;
    width: max-content;
    max-width: calc(100% - 16px);
    padding: 4px 6px 4px 10px;
    translate: -50% 0;
    pointer-events: none;
    @include mixins.raised-panel;

    button {
      flex: none;
      pointer-events: auto;
    }
  }

  &__rectangle {
    position: absolute;
    border: 1px dashed var(--color-light);
    outline: 1px solid var(--color-shadow-dark);
    box-shadow: 0 0 0 150vmax rgb(0 0 0 / 25%);
    pointer-events: none;
  }

  &__cursor {
    position: absolute;
    width: 9px;
    height: 9px;
    border: 1px solid var(--color-light);
    outline: 1px solid var(--color-shadow-dark);
    translate: -50% -50%;
    pointer-events: none;
  }
}
</style>
