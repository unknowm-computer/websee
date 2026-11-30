<script setup lang="ts">
import SvgIcon from "@/components/common/SvgIcon.vue";
import ViewerToolbarMenu from "@/components/viewer/ViewerToolbarMenu.vue";

interface Props {
  disabled: boolean;
  extractDisabled: boolean;
  title: string;
  hasResult: boolean;
  hasSavedResult: boolean;
}

defineProps<Props>();
const emit = defineEmits<{
  (event: "translate"): void;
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
        :disabled="extractDisabled"
        @click="close($event); emit('extract')"
      >
        <SvgIcon name="crop" :size="18" />
        텍스트 추출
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
