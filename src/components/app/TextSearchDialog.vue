<script setup lang="ts">
import { ref, watch } from 'vue'

import AppDialog from '@/components/common/AppDialog.vue'
import SvgIcon from '@/components/common/SvgIcon.vue'
import { useTextFileSearch } from '@/composables/useTextFileSearch'
import type { MediaItem } from '@/types/media'

interface Props {
  items: readonly MediaItem[]
  loadFile: (item: MediaItem) => Promise<File>
  suspended?: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (event: 'close'): void
  (event: 'open-result', item: MediaItem, line: number, query: string): void
}>()

const { query, running, status, partialFiles, failedFiles, groups, page, pageCount, search, showPage, stop } =
  useTextFileSearch(() => props.items, item => props.loadFile(item))
const lastOpened = ref('')
watch(query, () => { lastOpened.value = '' })

function openResult(item: MediaItem, line: number): void {
  lastOpened.value = `${item.id}:${line}`
  emit('open-result', item, line, query.value)
}
</script>

<template>
  <AppDialog v-if="!suspended" title="선택한 파일에서 찾기" panel-class="text-search-dialog" @close="emit('close')">
    <template #title-icon><SvgIcon name="document-search" :size="17" /></template>
    <div class="text-search-dialog__body">
      <form class="text-search-dialog__form" @submit.prevent="search">
        <input v-model="query" type="search" aria-label="검색어" placeholder="검색어" :autofocus="!lastOpened" />
        <button v-if="running" class="action-button" type="button" @click="stop">중지</button>
        <button v-else class="action-button" type="submit" :disabled="!query.trim()">찾기</button>
      </form>
      <p role="status">{{ status }}</p>
      <nav v-if="pageCount > 1" class="text-search-dialog__pages" aria-label="검색 결과 페이지">
        <button type="button" class="action-button" :disabled="running || !page" @click="showPage(page - 1)">이전</button>
        <span>{{ page + 1 }} / {{ pageCount }}</span>
        <button type="button" class="action-button" :disabled="running || page + 1 === pageCount" @click="showPage(page + 1)">다음</button>
      </nav>
      <p v-if="partialFiles">큰 파일 {{ partialFiles }}개는 뷰어에 표시되는 앞 5 MB에서 찾았습니다.</p>
      <details v-if="failedFiles.length">
        <summary>읽지 못한 파일 {{ failedFiles.length }}개</summary>
        <ul><li v-for="(name, index) in failedFiles" :key="index">{{ name }}</li></ul>
      </details>
      <div v-if="groups.length" class="text-search-dialog__results" role="region" aria-label="검색 결과">
        <section v-for="group in groups" :key="group.item.id">
          <strong :title="group.item.path">{{ group.item.name }}</strong>
          <ul>
            <li v-for="hit in group.lines" :key="hit.line">
              <button type="button" :disabled="running" :autofocus="lastOpened === `${group.item.id}:${hit.line}`"
                @click="openResult(group.item, hit.line)">
                <span class="text-search-dialog__line">{{ hit.line }}줄</span>
                <span>{{ hit.before }}<mark>{{ hit.match }}</mark>{{ hit.after }}</span>
              </button>
            </li>
          </ul>
        </section>
      </div>
    </div>
    <template #actions="{ close }">
      <button class="action-button" type="button" @click="close">닫기</button>
    </template>
  </AppDialog>
</template>

<style lang="scss">
.text-search-dialog {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  width: min(600px, 100%);
  max-height: 100%;

  &__body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
    padding: 12px;
    overflow: auto;

    > p { margin: 0; }
  }

  &__form {
    display: flex;
    gap: 6px;

    input {
      flex: 1;
      min-width: 0;
    }
  }

  &__pages {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  &__results {
    min-height: 5em;
    max-height: 55vh;
    padding: 6px;
    overflow: auto;
    overflow-wrap: anywhere;
    background: var(--color-light);
    border: 1px solid var(--color-shadow);

    section + section { margin-top: 8px; }
    ul { padding: 0; margin: 3px 0 0; list-style: none; }
    button {
      display: flex;
      gap: 8px;
      width: 100%;
      padding: 4px;
      font: inherit;
      text-align: left;
      background: transparent;
      border: 0;

      &:hover, &:focus-visible { background: var(--color-highlight); }
    }
    mark { color: inherit; background: var(--color-warning-surface); }
  }

  &__line {
    flex: none;
    color: var(--color-muted);
  }
}
</style>
