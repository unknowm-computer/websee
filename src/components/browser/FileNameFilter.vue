<script setup lang="ts">
import {
  fileTypeFilters,
  type FileTypeFilter,
} from "@/composables/useFileFilter";
import { computed, onMounted, ref } from "vue";

const query = defineModel<string>({ required: true });
const types = defineModel<FileTypeFilter[]>("types", { required: true });

interface Props {
  matchCount?: number;
  checkedCount: number;
  hiddenCheckedCount: number;
}

const props = defineProps<Props>();
const emit = defineEmits<{
  (event: "close"): void;
}>();

const input = ref<HTMLInputElement>();
const summary = computed(() => {
  const parts: string[] = [];
  if (props.matchCount !== undefined)
    parts.push(`검색 결과 ${props.matchCount}개`);
  if (props.checkedCount) parts.push(`체크 ${props.checkedCount}개`);
  if (props.hiddenCheckedCount)
    parts.push(`숨겨진 항목 ${props.hiddenCheckedCount}개`);
  return parts.join(" · ");
});
onMounted(() => input.value?.focus());

function handleEscape(event: KeyboardEvent): void {
  if (event.isComposing) return;
  event.preventDefault();
  emit("close");
}
</script>

<template>
  <div
    class="file-name-filter"
    role="search"
    aria-label="파일 필터"
    @keydown.esc.stop="handleEscape"
  >
    <input
      ref="input"
      v-model="query"
      type="search"
      aria-label="파일명 또는 확장자"
      placeholder="파일명 또는 확장자"
    />
    <div class="file-name-filter__types" role="group" aria-label="파일 형식">
      <label v-for="(option, type) in fileTypeFilters" :key="type">
        <input v-model="types" type="checkbox" :value="type" />
        {{ option.label }}
      </label>
    </div>
    <span role="status">{{ summary }}</span>
  </div>
</template>

<style lang="scss">
.file-name-filter {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 10px;
  padding: 4px 6px;
  background: var(--color-face);
  border-bottom: 1px solid var(--color-shadow);

  input[type="search"] {
    width: min(100%, 22em);
    min-width: 0;
    padding: 1px 4px;
  }

  &__types {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 8px;

    label {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      white-space: nowrap;
      user-select: none;
    }

    input {
      margin: 0;
    }
  }

  > span {
    color: var(--color-muted);
  }
}
</style>
