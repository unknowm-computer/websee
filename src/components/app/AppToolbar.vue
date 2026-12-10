<script setup lang="ts">
import AppToolbarButton from "@/components/app/AppToolbarButton.vue";
import type { MediaViewMode } from "@/types/media";

interface Props {
  batchActive: boolean;
  canBatchTranslate: boolean;
  canConvertImages: boolean;
  canExtractArchives: boolean;
  canShowFileInfo: boolean;
  canRefresh: boolean;
  hasCollection: boolean;
  filterOpen: boolean;
  showSidebar: boolean;
  hasCheckedMedia: boolean;
  hasCheckedText: boolean;
  showCheckboxes: boolean;
  showLabels: boolean;
  translationEnabled: boolean;
  viewMode: MediaViewMode;
}

defineProps<Props>();

const emit = defineEmits<{
  (event: "open-directory"): void;
  (event: "open-files"): void;
  (event: "refresh"): void;
  (event: "show-batch-translation"): void;
  (event: "show-image-conversion"): void;
  (event: "extract-archives"): void;
  (event: "search-text"): void;
  (event: "play-checked"): void;
  (event: "set-view", mode: MediaViewMode): void;
  (event: "show-file-info"): void;
  (event: "toggle-checkboxes"): void;
  (event: "toggle-filter"): void;
  (event: "toggle-sidebar"): void;
  (event: "show-options"): void;
  (event: "show-help"): void;
}>();
</script>

<template>
  <div
    class="app-toolbar"
    :class="{ 'app-toolbar--icons-only': !showLabels }"
    role="toolbar"
    aria-label="파일 탐색 도구"
  >
    <AppToolbarButton
      icon="folder-open"
      label="폴더"
      title="폴더 열기"
      @click="emit('open-directory')"
    />
    <AppToolbarButton
      icon="file"
      label="파일"
      title="이미지, 텍스트, PDF, 음악, 동영상 또는 압축파일 열기"
      @click="emit('open-files')"
    />
    <AppToolbarButton
      icon="refresh"
      label="새로고침"
      title="현재 폴더의 파일 목록 새로고침 (F5)"
      :disabled="!canRefresh"
      @click="emit('refresh')"
    />

    <span class="app-toolbar__separator" aria-hidden="true" />

    <AppToolbarButton
      icon="thumbnail-bar"
      label="사이드바"
      :title="showSidebar ? '사이드바 접기' : '사이드바 펼치기'"
      :disabled="!hasCollection"
      :class="{ 'is-pressed': hasCollection && showSidebar }"
      :aria-expanded="hasCollection && showSidebar"
      :aria-controls="hasCollection ? 'file-browser-sidebar' : undefined"
      @click="emit('toggle-sidebar')"
    />

    <AppToolbarButton
      icon="grid"
      label="썸네일"
      :class="{ 'is-pressed': viewMode === 'grid' }"
      :aria-pressed="viewMode === 'grid'"
      title="썸네일 보기"
      @click="emit('set-view', 'grid')"
    />
    <AppToolbarButton
      icon="list"
      label="목록"
      :class="{ 'is-pressed': viewMode === 'list' }"
      :aria-pressed="viewMode === 'list'"
      title="목록 보기"
      @click="emit('set-view', 'list')"
    />

    <span class="app-toolbar__separator" aria-hidden="true" />

    <AppToolbarButton
      icon="search"
      label="파일 필터"
      :title="filterOpen ? '파일 필터 닫고 전체 목록 보기' : '현재 폴더에서 파일명과 형식으로 목록 좁히기'"
      :disabled="!hasCollection"
      :class="{ 'is-pressed': filterOpen }"
      :aria-expanded="filterOpen"
      @click="emit('toggle-filter')"
    />

    <span class="app-toolbar__separator" aria-hidden="true" />

    <AppToolbarButton
      icon="select-check-box"
      label="체크 선택"
      title="파일 목록 체크박스 표시"
      :class="{ 'is-pressed': showCheckboxes }"
      :aria-pressed="showCheckboxes"
      @click="emit('toggle-checkboxes')"
    />
    <AppToolbarButton
      v-if="hasCheckedText"
      icon="document-search"
      label="내용 찾기"
      title="체크한 텍스트·자막 파일의 본문에서 찾기"
      aria-haspopup="dialog"
      @click="emit('search-text')"
    />
    <AppToolbarButton
      v-if="hasCheckedMedia"
      icon="play"
      label="연속 재생"
      title="체크한 음악·동영상을 목록 순서대로 재생"
      aria-haspopup="dialog"
      @click="emit('play-checked')"
    />

    <span class="app-toolbar__separator" aria-hidden="true" />

    <AppToolbarButton
      icon="wallpaper-slideshow"
      label="변환"
      title="이미지 형식·크기 변환 또는 JPEG·PNG 무손실 최적화"
      aria-haspopup="dialog"
      :disabled="!canConvertImages"
      @click="emit('show-image-conversion')"
    />
    <AppToolbarButton
      icon="folder-zip"
      label="압축 풀기"
      title="선택했거나 열어 둔 압축파일 전체를 폴더에 풀기"
      aria-haspopup="dialog"
      :disabled="!canExtractArchives"
      @click="emit('extract-archives')"
    />

    <span class="app-toolbar__separator" aria-hidden="true" />

    <AppToolbarButton
      icon="info"
      label="파일 정보"
      title="선택한 항목의 파일 정보 (I)"
      aria-keyshortcuts="I"
      aria-haspopup="dialog"
      :disabled="!canShowFileInfo"
      @click="emit('show-file-info')"
    />

    <template v-if="translationEnabled">
      <span class="app-toolbar__separator" aria-hidden="true" />

      <AppToolbarButton
        icon="translate"
        label="일괄 번역"
        :class="{ 'is-pressed': batchActive }"
        :aria-pressed="batchActive"
        title="체크한 항목 또는 현재 폴더 일괄 번역"
        :disabled="!canBatchTranslate"
        @click="emit('show-batch-translation')"
      />
    </template>

    <span class="app-toolbar__separator" aria-hidden="true" />

    <AppToolbarButton
      icon="options"
      label="옵션"
      title="WebSee 옵션"
      @click="emit('show-options')"
    />

    <span class="app-toolbar__separator" aria-hidden="true" />

    <AppToolbarButton
      icon="help"
      label="도움말"
      title="단축키와 사용 방법"
      @click="emit('show-help')"
    />
  </div>
</template>

<style lang="scss">
.app-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  align-items: stretch;
  min-height: 51px;
  padding: 4px 5px;
  background: var(--color-face);
  border-bottom: 1px solid var(--color-shadow-dark);
  box-shadow: inset 0 1px var(--color-light);

  > button {
    display: flex;
    flex-direction: column;
    gap: 1px;
    align-items: center;
    justify-content: center;
    min-width: 58px;
    padding: 2px 7px;
    font: inherit;
    color: var(--color-window-text);
    background: transparent;
    border: 1px solid transparent;

    &:hover:not(:disabled) {
      background: var(--color-highlight);
      border-color: var(--color-shadow);
    }

    &:active:not(:disabled),
    &.is-pressed {
      padding-top: 3px;
      padding-bottom: 1px;
      background: var(--color-pressed);
      border-color: var(--border-pressed);
    }

    &:disabled {
      color: var(--color-disabled);
    }
  }

  &__separator {
    width: 1px;
    margin: 2px 4px;
    background: var(--color-shadow);
    box-shadow: 1px 0 var(--color-light);
  }

  &--icons-only {
    min-height: 40px;

    > button {
      min-width: 36px;
      padding-inline: 5px;
    }
  }

  &--icons-only &__label {
    display: none;
  }
}
</style>
