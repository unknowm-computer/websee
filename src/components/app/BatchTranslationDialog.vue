<script setup lang="ts">
import { computed, ref } from "vue";

import TranslationDataManagement from "@/components/app/TranslationDataManagement.vue";
import AppDialog from "@/components/common/AppDialog.vue";
import SvgIcon from "@/components/common/SvgIcon.vue";
import type { TranslationSidecarSelection } from "@/services/imageTranslation/translationSidecar";
import type {
  BatchTranslationOptions,
  BatchTranslationState,
} from "@/types/batchTranslation";
import type { TranslationEngineId } from "@/types/translationEngine";

interface Props {
  archiveCount: number;
  checkedCount: number;
  directoryHandle?: FileSystemDirectoryHandle;
  folderLabel: string;
  imageCount: number;
  selection: TranslationSidecarSelection;
  state: BatchTranslationState;
  translationEngine: TranslationEngineId;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (event: "close"): void;
  (event: "continue"): void;
  (event: "pause"): void;
  (event: "resume"): void;
  (event: "start", options: Omit<BatchTranslationOptions, "selectedItemIds">): void;
  (event: "stop"): void;
}>();

const includeArchives = ref(true);
const skipExisting = ref(true);
const translationDataBusy = ref(false);

const active = computed(() =>
  [
    "requesting-permission",
    "running",
    "awaiting-translation",
    "pausing",
    "paused",
    "stopping",
  ].includes(props.state.phase),
);
const awaitingTranslation = computed(
  () => props.state.phase === "awaiting-translation",
);
const terminal = computed(() =>
  ["completed", "stopped", "error"].includes(props.state.phase),
);
const hasSelection = computed(() => props.checkedCount > 0);
const translateArchives = computed(() => hasSelection.value || includeArchives.value);
const excludedCount = computed(() => props.checkedCount - props.imageCount - props.archiveCount);
const canStart = computed(
  () =>
    !translationDataBusy.value &&
    (props.imageCount > 0 || (translateArchives.value && props.archiveCount > 0)),
);

function start(): void {
  if (!canStart.value) return;
  emit("start", {
    includeArchives: translateArchives.value,
    skipExisting: skipExisting.value,
  });
}
</script>

<template>
  <AppDialog
    title="폴더 일괄 번역"
    panel-class="batch-translation-dialog"
    :close-label="active ? '일괄 번역 창 숨기기' : '일괄 번역 창 닫기'"
    :busy="translationDataBusy"
    :dismissible="!active"
    @close="emit('close')"
  >
    <template #title-icon>
      <SvgIcon name="translate" :size="19" />
    </template>

    <div class="batch-translation-dialog__body">
      <section v-if="!active" class="batch-translation-dialog__settings">
        <strong>{{ folderLabel }}</strong>
        <template v-if="hasSelection">
          <span v-if="imageCount || archiveCount">
            선택한 이미지 {{ imageCount }}개 · 압축파일 {{ archiveCount }}개
            <template v-if="excludedCount > 0"> (대상 외 {{ excludedCount }}개)</template>
          </span>
          <span v-else>
            선택한 {{ checkedCount }}개 항목 중 일괄 번역할 수 있는 파일이 없습니다.
            목록에서 이미지나 압축파일을 체크해 주세요.
          </span>
        </template>
        <template v-else>
          <span>현재 폴더 전체 · 이미지 {{ imageCount }}개</span>
          <label>
            <input
              v-model="includeArchives"
              type="checkbox"
              :disabled="archiveCount === 0"
            />
            압축파일 {{ archiveCount }}개 내부 이미지 포함
          </label>
        </template>
        <label>
          <input v-model="skipExisting" type="checkbox" />
          저장된 번역 결과가 있으면 건너뛰기
        </label>
        <p>
          하위 폴더는 포함하지 않습니다. 압축파일은 하나씩 열어 내부 이미지를
          순서대로 처리합니다.
        </p>
        <p>시작할 때 원본 폴더의 쓰기 권한을 요청합니다.</p>
      </section>

      <TranslationDataManagement
        v-if="!active"
        :directory-handle="directoryHandle"
        :folder-label="folderLabel"
        :selection="selection"
        @busy-change="translationDataBusy = $event"
      />

      <section
        v-if="active || terminal"
        class="batch-translation-dialog__progress"
        :aria-live="active ? 'polite' : 'off'"
      >
        <div class="batch-translation-dialog__progress-heading">
          <strong>{{ state.message }}</strong>
          <span>{{ state.counts.processed }}개 처리</span>
        </div>
        <progress v-if="active" />
        <progress
          v-else
          :value="state.counts.processed"
          :max="Math.max(1, state.counts.discovered)"
        />
        <span
          v-if="state.currentItemName"
          class="batch-translation-dialog__current"
        >
          {{ state.currentItemName }}
        </span>
        <dl>
          <div>
            <dt>발견</dt>
            <dd>{{ state.counts.discovered }}</dd>
          </div>
          <div>
            <dt>완료</dt>
            <dd>{{ state.counts.translated }}</dd>
          </div>
          <div>
            <dt>건너뜀</dt>
            <dd>{{ state.counts.skipped }}</dd>
          </div>
          <div>
            <dt>실패</dt>
            <dd>{{ state.counts.failed }}</dd>
          </div>
        </dl>
        <details
          v-if="state.errors.length"
          class="batch-translation-dialog__errors"
        >
          <summary>처리하지 못한 항목 {{ state.errors.length }}개</summary>
          <ul>
            <li v-for="error in state.errors" :key="error">{{ error }}</li>
          </ul>
        </details>
      </section>

      <p v-if="active" class="batch-translation-dialog__note">
        바깥 영역이나 Esc로는 닫히지 않습니다. 창 숨기기를 눌러도 작업은
        계속됩니다.
      </p>
    </div>

    <template #actions="{ close }">
      <button
        v-if="awaitingTranslation"
        class="action-button action-button--primary batch-translation-dialog__model-download"
        type="button"
        @click="emit('continue')"
      >
        <SvgIcon name="download-for-offline" :size="18" />
        {{ translationEngine === 'apple' ? '번역 계속' : '번역 모델 받기' }}
      </button>
      <template v-if="active">
        <button
          v-if="state.phase === 'running'"
          class="action-button"
          type="button"
          @click="emit('pause')"
        >
          일시정지
        </button>
        <button
          v-if="state.phase === 'paused'"
          class="action-button"
          type="button"
          @click="emit('resume')"
        >
          계속
        </button>
        <button
          class="action-button"
          type="button"
          :disabled="state.phase === 'stopping'"
          @click="emit('stop')"
        >
          {{ state.phase === "stopping" ? "중지 중" : "중지" }}
        </button>
      </template>
      <button v-else class="action-button" type="button" :disabled="!canStart" @click="start">
        {{ terminal ? "다시 실행" : "시작" }}
      </button>
      <button
        class="action-button"
        type="button"
        :disabled="translationDataBusy"
        @click="close"
      >
        {{ active ? "창 숨기기" : "닫기" }}
      </button>
    </template>
  </AppDialog>
</template>

<style lang="scss">
.batch-translation-dialog {
  width: min(600px, 100%);

  &__body {
    display: grid;
    gap: 10px;
    max-height: min(72vh, 680px);
    padding: 16px;
    overflow-y: auto;
  }

  &__settings,
  &__progress {
    display: grid;
    gap: 10px;
    padding: 12px;
    background: #fff;
    border: 1px solid var(--color-shadow);
  }

  &__settings {
    > label {
      display: flex;
      gap: 8px;
      align-items: center;
    }

    p {
      margin: 0;
      color: var(--color-muted);
    }
  }

  &__progress-heading {
    display: flex;
    gap: 10px;
    justify-content: space-between;

    strong {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  progress {
    width: 100%;
    height: 17px;
  }

  &__current {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  dl {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    margin: 0;
    border: 1px solid var(--color-shadow);

    div {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 4px;
      padding: 5px 7px;
      border-right: 1px solid var(--color-shadow);

      &:last-child {
        border-right: 0;
      }
    }

    dt,
    dd {
      margin: 0;
    }
  }

  &__errors {
    color: var(--color-error);

    ul {
      max-height: 120px;
      padding-left: 24px;
      margin-bottom: 0;
      overflow: auto;
    }
  }

  &__note {
    margin: 0;
    color: var(--color-muted);
  }

  &__model-download {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    margin-right: auto;
  }
}
</style>
