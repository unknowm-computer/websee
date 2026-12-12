<script setup lang="ts">
import SvgIcon from "@/components/common/SvgIcon.vue";
import ViewerToolbarMenu from "@/components/viewer/ViewerToolbarMenu.vue";

interface Props {
  disabled: boolean;
  selectionDisabled: boolean;
  title: string;
  hasResult: boolean;
  hasSavedResult: boolean;
  useBubbleRegions: boolean;
}

defineProps<Props>();
const emit = defineEmits<{
  (event: "translate", bubbleRegionsOverride?: boolean): void;
  (event: "translate-region"): void;
  (event: "extract"): void;
  (event: "delete"): void;
}>();
</script>

<template>
  <ViewerToolbarMenu label="OCR" menu-label="이미지 OCR" :title="title" :disabled="disabled">
    <template #trigger>
      <SvgIcon name="glyphs" :size="20" />
      <span class="image-viewer__button-label">OCR</span>
    </template>
    <template #default="{ close }">
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        @click="close($event); emit('translate')"
      >
        <SvgIcon :name="hasResult ? 'refresh' : 'translate'" :size="18" />
        {{ hasResult ? "다시 번역" : "번역" }}
      </button>
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        :disabled="selectionDisabled"
        @click="close($event); emit('translate-region')"
      >
        <SvgIcon name="activity-zone" :size="18" />
        영역 지정 번역
      </button>
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        :disabled="selectionDisabled"
        @click="close($event); emit('extract')"
      >
        <SvgIcon name="crop" :size="18" />
        텍스트 추출
      </button>
      <hr role="separator" />
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        title="현재 이미지만 이 방식으로 번역합니다."
        @click="close($event); emit('translate', !useBubbleRegions)"
      >
        <SvgIcon :name="useBubbleRegions ? 'subtitles-off' : 'subtitles'" :size="18" />
        {{ useBubbleRegions ? "말풍선 영역 없이 번역" : "말풍선 영역으로 번역" }}
      </button>
      <template v-if="hasSavedResult">
        <hr role="separator" />
        <button
          type="button"
          role="menuitem"
          tabindex="-1"
          @click="close($event); emit('delete')"
        >
          <SvgIcon name="remove" :size="18" />
          번역 삭제
        </button>
      </template>
    </template>
  </ViewerToolbarMenu>
</template>
