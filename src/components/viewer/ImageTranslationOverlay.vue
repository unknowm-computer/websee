<script setup lang="ts">
import { onBeforeUnmount, onMounted, onUpdated, ref, type CSSProperties } from "vue";

import { mapBoundsToDisplay } from "@/services/imageTranslation/detectorGeometry";
import type { ImageTranslationRegion } from "@/types/imageTranslation";

interface Props {
  displayHeight: number;
  displayWidth: number;
  imageHeight: number;
  imageWidth: number;
  regions: readonly ImageTranslationRegion[];
  viewerScale: number;
}

const props = defineProps<Props>();
const overlay = ref<HTMLDivElement | null>(null);
let fitFrame = 0;

function overflows(span: HTMLSpanElement): boolean {
  return span.scrollHeight > span.clientHeight || span.scrollWidth > span.clientWidth;
}

function fitFreeText(): void {
  fitFrame = 0;
  if (!overlay.value) return;
  const spans = Array.from(overlay.value.querySelectorAll<HTMLSpanElement>(".is-free-text > span"));
  for (const span of spans) span.style.removeProperty("--fitted-font-size");

  const overflowing = spans.filter(overflows).map(span => ({
    span,
    lower: 0,
    upper: Number.parseFloat(getComputedStyle(span).fontSize),
    trial: 0,
  }));
  // 여러 영역의 크기를 먼저 바꾼 뒤 함께 측정해 매 영역마다 레이아웃을 다시 계산하지 않는다.
  while (overflowing.some(region => region.upper - region.lower > 0.1)) {
    for (const region of overflowing) {
      region.trial = (region.lower + region.upper) / 2;
      region.span.style.setProperty("--fitted-font-size", `${region.trial}px`);
    }
    for (const region of overflowing) {
      if (overflows(region.span)) region.upper = region.trial;
      else region.lower = region.trial;
    }
  }
  for (const { span, lower } of overflowing) {
    span.style.setProperty("--fitted-font-size", `${Math.max(0.1, lower)}px`);
  }
}

function scheduleFit(): void {
  if (!fitFrame) fitFrame = requestAnimationFrame(fitFreeText);
}

onMounted(() => {
  scheduleFit();
  document.fonts.addEventListener("loadingdone", scheduleFit);
});
onUpdated(scheduleFit);
onBeforeUnmount(() => {
  cancelAnimationFrame(fitFrame);
  document.fonts.removeEventListener("loadingdone", scheduleFit);
});

function getRegionStyle(region: ImageTranslationRegion): CSSProperties {
  const { bounds, translatedText } = region;
  const displayBounds = mapBoundsToDisplay(
    bounds,
    { width: props.imageWidth, height: props.imageHeight },
    { width: props.displayWidth, height: props.displayHeight },
    region.rotation === undefined,
  );
  const { x: left, y: top, width, height } = displayBounds;
  const areaPerCharacter =
    (width * height) / Math.max(1, translatedText.length);
  const calculatedFontSize = Math.max(
    10,
    Math.min(height * 0.34, width * 0.2, Math.sqrt(areaPerCharacter) * 0.78),
  );
  const safeViewerScale = Math.max(0.03, props.viewerScale);
  const preferredSize = region.rotation === undefined ? calculatedFontSize : height / 1.28;
  const fontSize = region.kind === "free-text" ? Math.min(preferredSize, 30 / safeViewerScale) : preferredSize;
  const padding = region.kind === "bubble" ? Math.max(3, Math.min(width, height) * 0.06) : 0;

  return {
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    height: `${height}px`,
    padding: `${padding}px`,
    fontSize: `${fontSize}px`,
    transform: region.rotation ? `rotate(${region.rotation}deg)` : undefined,
  };
}
</script>

<template>
  <div ref="overlay" class="image-translation-overlay" aria-label="이미지 번역 결과">
    <div
      v-for="region in regions"
      :key="region.id"
      class="image-translation-overlay__region"
      :class="[`is-${region.kind}`, { 'is-vision-line': region.rotation !== undefined }]"
      :style="getRegionStyle(region)"
      :title="region.sourceText"
      lang="ko"
    >
      <span>{{ region.translatedText }}</span>
    </div>
  </div>
</template>

<style lang="scss">
.image-translation-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;

  &:has(.image-translation-overlay__region.is-vision-line) {
    clip-path: inset(0);
  }

  &__region {
    position: absolute;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 600;
    line-height: 1.28;
    color: #111;
    text-align: center;
    text-wrap: balance;
    overflow-wrap: anywhere;
    white-space: normal;
    background: rgb(255 255 255 / 94%);
    border: 1px solid rgb(0 0 0 / 28%);
    box-shadow: 0 1px 3px rgb(0 0 0 / 24%);
    pointer-events: auto;
    text-shadow: 0 0 1px rgba(255, 255, 255, 1);

    &:hover {
      z-index: 1;
    }

    &.is-bubble {
      border-radius: 45%;
    }

    &.is-free-text {
      background: rgb(255 255 255 / 88%);
      border-radius: 3px;

      > span {
        font-size: var(--fitted-font-size, inherit);
      }
    }

    span {
      display: block;
      max-width: 100%;
      max-height: 100%;
    }
  }
}
</style>
