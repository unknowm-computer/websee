<script setup lang="ts">
import { computed, ref, watch } from "vue";

import { parseTextTable, type TableDelimiter } from "@/services/textTable";

interface Props {
  text: string;
  delimiter: TableDelimiter;
}

const props = defineProps<Props>();
const emit = defineEmits<{
  (event: "page-change"): void;
}>();

const table = computed(() => parseTextTable(props.text, props.delimiter));
const page = ref(0);
// Limit the number of cells in the DOM while allowing multiline rows of any height.
const pageSize = computed(() => {
  const columns = Math.max(1, table.value.columnCount);
  return Math.max(1, Math.min(1000, Math.floor(20000 / columns)));
});
const start = computed(() => page.value * pageSize.value);
const rows = computed(() =>
  table.value.rows.slice(start.value, start.value + pageSize.value),
);
const end = computed(() => start.value + rows.value.length);

function changePage(next: number): void {
  page.value = next;
  emit("page-change");
}

watch(table, () => {
  page.value = 0;
});
</script>

<template>
  <div class="table-preview">
    <p v-if="!table.columnCount" class="table-preview__message" role="status">
      표시할 내용이 없습니다.
    </p>
    <p v-else-if="table.hasErrors" class="table-preview__message" role="status">
      일부 셀의 따옴표가 올바르지 않아 표가 다르게 보일 수 있습니다. 원문을
      확인해 주세요.
    </p>
    <table v-if="table.columnCount" aria-label="표 미리보기">
      <thead>
        <tr>
          <th scope="col" class="table-preview__number" aria-label="행 번호">
            #
          </th>
          <th v-for="column in table.columnCount" :key="column" scope="col">
            {{ table.header[column - 1] || `열 ${column}` }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in rows" :key="start + index">
          <th scope="row" class="table-preview__number" translate="no">
            {{ start + index + 1 }}
          </th>
          <td v-for="column in table.columnCount" :key="column">
            {{ row[column - 1] }}
          </td>
        </tr>
      </tbody>
    </table>
    <nav
      v-if="table.rows.length > pageSize"
      class="table-preview__pages notranslate"
      aria-label="표 페이지"
      translate="no"
      @keydown.enter.stop
    >
      <button
        type="button"
        class="action-button"
        :disabled="!page"
        @click="changePage(page - 1)"
      >
        이전
      </button>
      <span aria-live="polite"
        >{{ start + 1 }}–{{ end }} / {{ table.rows.length }}행</span
      >
      <button
        type="button"
        class="action-button"
        :disabled="end === table.rows.length"
        @click="changePage(page + 1)"
      >
        다음
      </button>
    </nav>
  </div>
</template>

<style lang="scss">
.table-preview {
  display: contents;
  line-height: 1.45;

  table {
    width: max-content;
    min-width: 100%;
    border-spacing: 0;
  }

  :where(th, td) {
    min-width: 6rem;
    max-width: 28rem;
    padding: 5px 10px;
    text-align: left;
    vertical-align: top;
    white-space: pre-wrap;
    border-right: 1px solid var(--color-face);
    border-bottom: 1px solid var(--color-face);
  }

  th {
    position: sticky;
    background: var(--color-highlight);
  }

  thead th {
    top: 0;
    z-index: 1;
    border-bottom-color: var(--color-highlight-dark);
  }

  &__number {
    left: 0;
    width: 1px;
    min-width: 3rem;
    font-variant-numeric: tabular-nums;
    text-align: right;
    white-space: nowrap;
    user-select: none;
  }

  thead tr &__number {
    z-index: 2;
  }

  tbody &__number {
    font-weight: 400;
    color: var(--color-muted);
    background: #f5f5f5;
  }

  tbody tr:hover td {
    background: var(--color-highlight);
  }

  &__message {
    margin: 12px;
    color: var(--color-muted);
  }

  &__pages {
    position: sticky;
    bottom: 0;
    left: 0;
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: center;
    padding: 5px;
    background: var(--color-face);
    border-top: 1px solid var(--color-shadow);
  }
}
</style>
