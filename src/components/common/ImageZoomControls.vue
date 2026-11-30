<script setup lang="ts">
import { computed } from "vue";

import SvgIcon from "@/components/common/SvgIcon.vue";
import ViewerToolbarMenu from "@/components/viewer/ViewerToolbarMenu.vue";
import type { ViewerZoomMode } from "@/utils/viewerPreferences";

interface Props {
  scale: number;
  mode: ViewerZoomMode;
}

const props = defineProps<Props>();
const percent = computed(() => Math.round(props.scale * 100));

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
    <ViewerToolbarMenu
      :label="`배율 선택, 현재 ${percent}%`"
      title="배율 선택"
    >
      <template #trigger>
        <span class="image-zoom-controls__percent">{{ percent }}%</span>
      </template>
      <template #default="{ close }">
        <button
          v-for="preset in presets"
          :key="preset.mode"
          type="button"
          role="menuitemradio"
          tabindex="-1"
          :aria-checked="mode === preset.mode"
          :title="preset.title"
          @click="emit('set-mode', preset.mode); close($event)"
        >
          <SvgIcon :name="preset.icon" :size="18" />
          {{ preset.label }}
        </button>
      </template>
    </ViewerToolbarMenu>
    <button
      type="button"
      title="확대 (+)"
      aria-label="확대"
      @click="emit('zoom', 1.2)"
    >
      <SvgIcon name="plus" :size="20" />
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
    min-width: 4ch;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }
}
</style>
