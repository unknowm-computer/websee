<script setup lang="ts">
import SvgIcon from "@/components/common/SvgIcon.vue";
import type { ViewerZoomMode } from "@/utils/viewerPreferences";

interface Props {
  scale: number;
  mode: ViewerZoomMode;
}

defineProps<Props>();

const emit = defineEmits<{
  (event: "zoom", multiplier: number): void;
  (event: "set-mode", mode: Exclude<ViewerZoomMode, "custom">): void;
}>();

const presets = [
  { mode: "fit", icon: "fit-screen", label: "화면 맞춤", title: "화면 맞춤 (0)" },
  { mode: "width", icon: "fit-width", label: "폭 맞춤", title: "폭 맞춤 (2)" },
  { mode: "actual", icon: "real-size", label: "실제 크기 (100%)", title: "실제 크기 (100%, 1)" },
] as const;
</script>

<template>
  <div
    class="image-zoom-controls"
    role="group"
    aria-label="이미지 배율"
  >
    <button
      type="button"
      title="축소 (-)"
      aria-label="축소"
      @click="emit('zoom', 1 / 1.2)"
    >
      <SvgIcon name="minus" :size="20" />
    </button>
    <span class="image-zoom-controls__percent">{{ Math.round(scale * 100) }}%</span>
    <button
      type="button"
      title="확대 (+)"
      aria-label="확대"
      @click="emit('zoom', 1.2)"
    >
      <SvgIcon name="plus" :size="20" />
    </button>
    <button
      v-for="preset in presets"
      :key="preset.mode"
      type="button"
      :class="{ 'is-pressed': mode === preset.mode }"
      :title="preset.title"
      :aria-label="preset.label"
      :aria-pressed="mode === preset.mode"
      @click="emit('set-mode', preset.mode)"
    >
      <SvgIcon :name="preset.icon" :size="20" />
      <span v-if="preset.mode !== 'actual'" class="image-zoom-controls__label">{{ preset.label }}</span>
    </button>
  </div>
</template>

<style lang="scss">
.image-zoom-controls {
  display: inline-flex;
  flex: none;
  gap: 3px;
  align-items: center;

  &__percent {
    min-width: 47px;
    text-align: center;
  }
}
</style>
