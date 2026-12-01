<script setup lang="ts">
import { useId } from "vue";

import SvgIcon from "@/components/common/SvgIcon.vue";
import ViewerToolbarMenu from "@/components/viewer/ViewerToolbarMenu.vue";
import type { ViewerBackground } from "@/utils/viewerPreferences";

interface Props {
  conversionDisabled: boolean;
  enhancementActive: boolean;
  enhancementDisabled: boolean;
  enhancementLabel: string;
  halfPages: boolean;
  rightFirst: boolean;
  background: ViewerBackground;
}

defineProps<Props>();
const emit = defineEmits<{
  (event: "convert"): void;
  (event: "rotate"): void;
  (event: "toggle-enhancement"): void;
  (event: "toggle-half-pages"): void;
  (event: "toggle-reading-direction"): void;
  (event: "set-background", value: ViewerBackground): void;
}>();

const backgroundLabelId = useId();
const backgrounds = [
  { value: "checkerboard", label: "체크무늬" },
  { value: "light", label: "밝게" },
  { value: "dark", label: "어둡게" },
] as const satisfies ReadonlyArray<{ value: ViewerBackground; label: string }>;
</script>

<template>
  <ViewerToolbarMenu label="보기" title="보기 설정">
    <template #trigger>
      <SvgIcon name="image" :size="20" />
      <span class="image-viewer__button-label">보기</span>
    </template>
    <template #default="{ close }">
      <button
        type="button" role="menuitem" tabindex="-1"
        title="시계 방향으로 회전 (R)" aria-keyshortcuts="R"
        @click="emit('rotate'); close($event)"
      >
        <SvgIcon name="rotate" :size="18" />
        회전
        <kbd class="image-view-menu__shortcut" aria-hidden="true">R</kbd>
      </button>
      <button
        type="button" role="menuitemcheckbox" tabindex="-1"
        :aria-checked="enhancementActive" :disabled="enhancementDisabled"
        :title="`${enhancementLabel} (E)`" aria-keyshortcuts="E"
        @click="emit('toggle-enhancement'); close($event)"
      >
        <SvgIcon :name="enhancementActive ? 'blur-on' : 'blur-off'" :size="18" />
        화질 개선
        <kbd class="image-view-menu__shortcut" aria-hidden="true">E</kbd>
      </button>
      <hr role="separator" />
      <button
        type="button" role="menuitemcheckbox" tabindex="-1"
        :aria-checked="halfPages" title="가로 이미지를 한쪽씩 보기"
        @click="emit('toggle-half-pages'); close($event)"
      >
        <SvgIcon name="half-page" :size="18" />
        반쪽 보기
      </button>
      <button
        v-if="halfPages" type="button" role="menuitemcheckbox" tabindex="-1"
        :aria-checked="rightFirst"
        :title="rightFirst ? '오른쪽부터 읽는 중 · 왼쪽부터 읽기로 변경' : '왼쪽부터 읽는 중 · 오른쪽부터 읽기로 변경'"
        @click="emit('toggle-reading-direction'); close($event)"
      >
        <SvgIcon :name="rightFirst ? 'arrow-left' : 'arrow-right'" :size="18" />
        오른쪽부터 읽기
      </button>
      <hr role="separator" />
      <div role="group" :aria-labelledby="backgroundLabelId">
        <span :id="backgroundLabelId" class="image-view-menu__group-label">배경</span>
        <button
          v-for="choice in backgrounds" :key="choice.value"
          type="button" role="menuitemradio" tabindex="-1"
          :aria-checked="background === choice.value"
          @click="emit('set-background', choice.value); close($event)"
        >
          <span
            class="image-view-menu__swatch"
            :class="`image-view-menu__swatch--${choice.value}`" aria-hidden="true"
          />
          {{ choice.label }}
        </button>
      </div>
      <hr role="separator" />
      <button
        type="button" role="menuitem" tabindex="-1"
        :disabled="conversionDisabled"
        @click="close($event); emit('convert')"
      >
        <SvgIcon name="wallpaper-slideshow" :size="18" />
        이미지 변환…
      </button>
    </template>
  </ViewerToolbarMenu>
</template>

<style lang="scss">
.image-view-menu {
  &__shortcut {
    margin-inline-start: auto;
    color: var(--color-muted);
    font: inherit;
  }

  &__group-label {
    display: block;
    padding: 4px 8px;
    color: var(--color-muted);
  }

  &__swatch {
    box-sizing: border-box;
    flex: none;
    width: 18px;
    height: 18px;
    border: 1px solid var(--color-shadow);

    &--checkerboard {
      background: var(--viewer-background-checkerboard);
      background-size: 8px 8px;
    }
    &--light { background: var(--viewer-background-light); }
    &--dark { background: var(--viewer-background-dark); }
  }
}
</style>
