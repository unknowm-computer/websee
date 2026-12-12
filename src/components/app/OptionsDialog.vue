<script setup lang="ts">
import { computed, onMounted, ref } from "vue";

import TranslationEngineSettings from "@/components/app/TranslationEngineSettings.vue";
import AppDialog from "@/components/common/AppDialog.vue";
import {
  clearCachedTranslationModelData,
  getCachedTranslationModelData,
  type CachedTranslationModelData,
} from "@/services/imageTranslation/modelCache";
import {
  IMAGE_TRANSLATION_MODELS,
  IMAGE_TRANSLATION_MODEL_TOTAL_BYTES,
} from "@/services/imageTranslation/modelManifest";
import type {
  MediaListColumnKey,
  MediaListColumnVisibility,
  MediaSortKey,
} from "@/types/media";
import type {
  AppleTranslationModel,
  OcrEngineId,
  TranslationEngineId,
  VisionOcrLanguage,
} from "@/types/translationEngine";
import { formatBytes } from "@/utils/media";
import {
  isVisionOcrLanguage,
  VIEWER_SLIDESHOW_INTERVAL_OPTIONS,
  type ViewerSlideshowPreference,
} from "@/utils/viewerPreferences";

interface Props {
  showToolbarLabels: boolean;
  showAllFiles: boolean;
  sortKey: MediaSortKey;
  sortAscending: boolean;
  fileListColumns: MediaListColumnVisibility;
  slideshowPreference: ViewerSlideshowPreference;
  translationEnabled: boolean;
  translationEngine: TranslationEngineId;
  appleTranslationModel: AppleTranslationModel;
  ocrEngine: OcrEngineId;
  visionOcrLanguage: VisionOcrLanguage;
  useBubbleRegions: boolean;
  translationBusy: boolean;
  macosPlatform: boolean;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (event: "close"): void;
  (event: "update-toolbar-labels", visible: boolean): void;
  (event: "update-show-all-files", visible: boolean): void;
  (event: "update-sort-key", key: MediaSortKey): void;
  (event: "update-sort-ascending", ascending: boolean): void;
  (
    event: "set-file-list-column",
    column: MediaListColumnKey,
    visible: boolean,
  ): void;
  (
    event: "update-slideshow-preference",
    preference: ViewerSlideshowPreference,
  ): void;
  (event: "update-translation-enabled", enabled: boolean): void;
  (event: "update-translation-engine", engine: TranslationEngineId): void;
  (event: "update-apple-translation-model", model: AppleTranslationModel): void;
  (event: "update-ocr-engine", engine: OcrEngineId): void;
  (event: "update-vision-ocr-language", language: VisionOcrLanguage): void;
  (event: "update-use-bubble-regions", enabled: boolean): void;
}>();

const fileListColumnOptions: ReadonlyArray<{
  key: MediaListColumnKey;
  label: string;
}> = [
  { key: "size", label: "크기" },
  { key: "format", label: "형식" },
  { key: "resolution", label: "해상도" },
  { key: "modified", label: "수정일" },
];

const visionOcrLanguages: Record<VisionOcrLanguage, string> = {
  auto: "자동 감지",
  ja: "일본어",
  en: "영어",
  "zh-Hans": "중국어 간체",
  "zh-Hant": "중국어 번체",
  ko: "한국어",
};

const cachedData = ref<CachedTranslationModelData>({ bytes: 0, count: 0 });
const modelLoading = ref(true);
const modelClearing = ref(false);
const modelMessage = ref("");
const modelFailed = ref(false);

const cacheDescription = computed(() => {
  if (modelLoading.value) return "저장된 모델 데이터를 확인하는 중입니다.";
  if (!cachedData.value.count) return "저장된 모델 데이터가 없습니다.";
  return `${cachedData.value.count}/${IMAGE_TRANSLATION_MODELS.length}개 모델 · ${formatBytes(cachedData.value.bytes)}`;
});

const dialogBusy = computed(() => modelClearing.value);
const selectedTranslationEngine = computed<TranslationEngineId | "apple-intelligence">(() => {
  if (props.translationEngine === "chrome") return "chrome";
  return props.appleTranslationModel === "high-fidelity" ? "apple-intelligence" : "apple";
});

function setFileListColumn(column: MediaListColumnKey, event: Event): void {
  const checkbox = event.currentTarget;
  if (!(checkbox instanceof HTMLInputElement)) return;
  emit("set-file-list-column", column, checkbox.checked);
}

function updateSlideshowPreference(
  patch: Partial<ViewerSlideshowPreference>,
): void {
  emit("update-slideshow-preference", {
    ...props.slideshowPreference,
    ...patch,
  });
}

function setSlideshowEnabled(event: Event): void {
  const checkbox = event.currentTarget;
  if (!(checkbox instanceof HTMLInputElement)) return;
  updateSlideshowPreference({ enabled: checkbox.checked });
}

function setSlideshowInterval(event: Event): void {
  const select = event.currentTarget;
  if (!(select instanceof HTMLSelectElement)) return;
  const selectedInterval = Number.parseInt(select.value, 10);
  const intervalSeconds = VIEWER_SLIDESHOW_INTERVAL_OPTIONS.find(
    (option) => option === selectedInterval,
  );
  if (intervalSeconds === undefined) return;
  updateSlideshowPreference({ intervalSeconds });
}

function setSlideshowLoop(event: Event): void {
  const checkbox = event.currentTarget;
  if (!(checkbox instanceof HTMLInputElement)) return;
  updateSlideshowPreference({ loop: checkbox.checked });
}

function setTranslationEnabled(event: Event): void {
  const checkbox = event.currentTarget;
  if (!(checkbox instanceof HTMLInputElement)) return;
  emit("update-translation-enabled", checkbox.checked);
}

function setTranslationEngine(event: Event): void {
  const select = event.currentTarget;
  if (!(select instanceof HTMLSelectElement)) return;
  if (select.value === "chrome") {
    emit("update-translation-engine", "chrome");
    return;
  }
  if (select.value === "apple" || select.value === "apple-intelligence") {
    emit(
      "update-apple-translation-model",
      select.value === "apple-intelligence" ? "high-fidelity" : "low-latency",
    );
    emit("update-translation-engine", "apple");
  }
}

function setOcrEngine(event: Event): void {
  const select = event.currentTarget;
  if (!(select instanceof HTMLSelectElement)) return;
  if (select.value === "baberu" || select.value === "apple-vision") {
    emit("update-ocr-engine", select.value);
  }
}

function setVisionOcrLanguage(event: Event): void {
  const select = event.currentTarget;
  if (select instanceof HTMLSelectElement && isVisionOcrLanguage(select.value)) {
    emit("update-vision-ocr-language", select.value);
  }
}

async function refreshCachedData(): Promise<void> {
  modelLoading.value = true;
  modelFailed.value = false;
  modelMessage.value = "";
  try {
    cachedData.value = await getCachedTranslationModelData();
  } catch (error) {
    modelFailed.value = true;
    modelMessage.value =
      error instanceof Error
        ? error.message
        : "저장된 영역 감지·OCR 모델을 확인하지 못했습니다.";
  } finally {
    modelLoading.value = false;
  }
}

async function clearModelData(): Promise<void> {
  if (dialogBusy.value) return;
  modelClearing.value = true;
  modelFailed.value = false;
  modelMessage.value = "";
  try {
    await clearCachedTranslationModelData();
    cachedData.value = { bytes: 0, count: 0 };
    modelMessage.value = "다운로드한 영역 감지·OCR 모델을 삭제했습니다.";
  } catch (error) {
    modelFailed.value = true;
    modelMessage.value =
      error instanceof Error
        ? error.message
        : "영역 감지·OCR 모델을 삭제하지 못했습니다.";
  } finally {
    modelClearing.value = false;
  }
}

onMounted(() => {
  void refreshCachedData();
});
</script>

<template>
  <AppDialog
    title="WebSee 옵션"
    panel-class="options-dialog"
    close-label="옵션 닫기"
    :busy="dialogBusy"
    @close="emit('close')"
  >
    <div class="options-dialog__body">
      <section aria-labelledby="file-browser-settings-title">
        <h2 id="file-browser-settings-title">파일 탐색</h2>
        <div class="options-dialog__feature-settings options-dialog__browser-settings">
          <label>
            <input
              type="checkbox"
              :checked="showToolbarLabels"
              @change="emit('update-toolbar-labels', ($event.target as HTMLInputElement).checked)"
            />
            <span>툴바 버튼 텍스트 표시</span>
          </label>
          <label>
            <input
              type="checkbox"
              :checked="showAllFiles"
              @change="emit('update-show-all-files', ($event.target as HTMLInputElement).checked)"
            />
            <span>모든 파일 표시</span>
          </label>
          <label class="options-dialog__select-setting">
            <span>정렬 기준</span>
            <select
              :value="sortKey"
              @change="emit('update-sort-key', ($event.target as HTMLSelectElement).value as MediaSortKey)"
            >
              <option value="name">파일명</option>
              <option value="size">크기</option>
              <option value="format">형식</option>
              <option value="modified">수정일</option>
            </select>
          </label>
          <label class="options-dialog__select-setting">
            <span>정렬 방향</span>
            <select
              :value="sortAscending ? 'ascending' : 'descending'"
              @change="emit('update-sort-ascending', ($event.target as HTMLSelectElement).value === 'ascending')"
            >
              <option value="ascending">오름차순</option>
              <option value="descending">내림차순</option>
            </select>
          </label>
        </div>
      </section>

      <section aria-labelledby="file-list-columns-title">
        <h2 id="file-list-columns-title">파일 목록 표시 항목</h2>
        <p>
          목록 보기에서 파일명 옆에 표시할 정보를 선택합니다. 파일명은 항상
          표시됩니다.
        </p>
        <div class="options-dialog__checkboxes">
          <label v-for="option in fileListColumnOptions" :key="option.key">
            <input
              type="checkbox"
              :checked="fileListColumns[option.key]"
              @change="setFileListColumn(option.key, $event)"
            />
            <span>{{ option.label }}</span>
          </label>
        </div>
      </section>

      <section aria-labelledby="slideshow-title">
        <h2 id="slideshow-title">슬라이드쇼</h2>
        <p>
          슬라이드쇼를 사용하면 이미지 뷰어 툴바에 시작·정지 버튼을
          표시합니다.
        </p>
        <div class="options-dialog__feature-settings">
          <label>
            <input
              type="checkbox"
              :checked="slideshowPreference.enabled"
              @change="setSlideshowEnabled"
            />
            <span>슬라이드쇼 기능 사용</span>
          </label>
          <label class="options-dialog__select-setting">
            <span>이미지 전환 간격</span>
            <select
              :value="slideshowPreference.intervalSeconds"
              :disabled="!slideshowPreference.enabled"
              @change="setSlideshowInterval"
            >
              <option
                v-for="seconds in VIEWER_SLIDESHOW_INTERVAL_OPTIONS"
                :key="seconds"
                :value="seconds"
              >
                {{ seconds }}초
              </option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              :checked="slideshowPreference.loop"
              :disabled="!slideshowPreference.enabled"
              @change="setSlideshowLoop"
            />
            <span>마지막 이미지 다음에 처음부터 반복</span>
          </label>
        </div>
      </section>

      <section aria-labelledby="ocr-title">
        <h2 id="ocr-title">OCR</h2>
        <p>
          이미지 뷰어의 OCR 메뉴에서 선택한 영역의 글자를 추출하거나 이미지 속 글자를 한국어로 번역할 수 있습니다.
          여러 이미지를 한 번에 번역하려면 메인 툴바의 일괄 번역을 사용하세요.
        </p>
        <div class="options-dialog__feature-settings translation-setting">
          <label>
            <input
              type="checkbox"
              :checked="translationEnabled"
              @change="setTranslationEnabled"
            />
            <span>OCR 기능 사용</span>
          </label>
          <label v-if="translationEnabled" title="끄면 다음 번역부터 감지된 글자 영역에 번역문을 표시합니다.">
            <input
              type="checkbox"
              :checked="useBubbleRegions"
              :disabled="translationBusy"
              @change="emit('update-use-bubble-regions', ($event.currentTarget as HTMLInputElement).checked)"
            />
            <span>말풍선 영역 사용</span>
          </label>
          <label
            v-if="translationEnabled && macosPlatform"
            class="options-dialog__select-setting"
          >
            <span>OCR 엔진</span>
            <select :value="ocrEngine" :disabled="translationBusy" @change="setOcrEngine">
              <option value="baberu">기본 (Baberu)</option>
              <option value="apple-vision">macOS Vision</option>
            </select>
          </label>
          <label
            v-if="translationEnabled && macosPlatform"
            class="options-dialog__select-setting"
          >
            <span>번역기</span>
            <select
              :value="selectedTranslationEngine"
              :disabled="translationBusy"
              @change="setTranslationEngine"
            >
              <option value="chrome">Chrome 내장 번역</option>
              <option value="apple">macOS Apple 번역</option>
              <option value="apple-intelligence">Apple Intelligence</option>
            </select>
          </label>
          <template v-if="translationEnabled && macosPlatform && ocrEngine === 'apple-vision'">
            <label class="options-dialog__select-setting">
              <span>원문 언어</span>
              <select
                :value="visionOcrLanguage"
                :disabled="translationBusy"
                aria-describedby="vision-ocr-language-description"
                @change="setVisionOcrLanguage"
              >
                <option v-for="(label, value) in visionOcrLanguages" :key="value" :value="value">
                  {{ label }}
                </option>
              </select>
            </label>
            <span id="vision-ocr-language-description" class="options-dialog__feature-description">
              원문 언어는 글자 인식과 번역에 함께 적용됩니다. 번역문은 한국어로 표시하고, 한국어 원문은 그대로 보여줍니다.
            </span>
          </template>
        </div>
        <TranslationEngineSettings
          v-if="translationEnabled && macosPlatform"
          :engine="translationEngine"
          :apple-model="appleTranslationModel"
          :ocr-engine="ocrEngine"
          :vision-ocr-language="visionOcrLanguage"
          :use-bubble-regions="useBubbleRegions"
        />
        <p
          v-if="translationEnabled && translationBusy"
          class="options-dialog__note"
        >
          일괄 번역을 마친 후 OCR 설정을 변경할 수 있습니다.
        </p>
        <h3>영역 감지·OCR 모델 데이터</h3>
        <p>
          글자 인식에 필요한 모델은 처음 사용할 때 내려받아 이 브라우저에 보관합니다.
          영역 감지 모델과 Baberu OCR 모델을 모두 받으면 약 {{ formatBytes(IMAGE_TRANSLATION_MODEL_TOTAL_BYTES) }}입니다.
          <template v-if="macosPlatform">
            macOS Vision은 선택한 영역의 글자를 직접 인식하며, 이미지 번역에서 말풍선 영역을 사용할 때만 영역 감지 모델을 받습니다.
          </template>
        </p>
        <div class="options-dialog__status">
          <span>{{ cacheDescription }}</span>
          <button
            class="action-button"
            type="button"
            :disabled="modelLoading || dialogBusy || cachedData.count === 0"
            @click="clearModelData"
          >
            {{ modelClearing ? "삭제 중" : "모델 데이터 삭제" }}
          </button>
        </div>
        <p
          v-if="modelMessage"
          class="options-dialog__message"
          :class="{ 'is-error': modelFailed }"
          :role="modelFailed ? 'alert' : 'status'"
        >
          {{ modelMessage }}
        </p>
        <p class="options-dialog__note">
          모델을 삭제하면 다음에 글자를 추출하거나 번역할 때 필요한 모델을 다시 내려받습니다.
        </p>
      </section>
    </div>
  </AppDialog>
</template>

<style lang="scss">
.options-dialog {
  width: min(600px, 100%);

  &__body {
    display: grid;
    gap: 12px;
    max-height: min(72vh, 680px);
    padding: 16px;
    overflow-y: auto;

    section {
      padding: 12px;
      background: #fff;
      border: 1px solid var(--color-shadow);
    }

    h2 {
      margin: 0 0 8px;
      font-size: inherit;
    }

    h3 {
      margin: 14px 0 8px;
      font-size: inherit;
    }

    p {
      margin: 0 0 12px;
    }
  }

  &__status {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    min-height: 40px;
    padding: 7px 9px;
    background: var(--color-face);
    border: 1px solid var(--color-shadow);

    > button {
      flex: 0 0 auto;
    }
  }

  &__checkboxes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px 16px;
    padding: 9px;
    background: var(--color-face);
    border: 1px solid var(--color-shadow);

    label {
      display: flex;
      gap: 7px;
      align-items: center;
    }
  }

  &__feature-settings {
    display: grid;
    gap: 10px;
    padding: 9px;
    background: var(--color-face);
    border: 1px solid var(--color-shadow);

    label {
      display: flex;
      gap: 7px;
      align-items: center;
    }

    &.translation-setting {
      grid-template-columns: repeat(2, minmax(0, 1fr));

      .options-dialog__select-setting {
        flex-wrap: wrap;

        select {
          min-width: 0;
          max-width: 100%;
        }
      }
    }
  }

  &__feature-description {
    grid-column: 1 / -1;
    word-break: keep-all;
  }

  &__browser-settings {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 16px;
  }

  &__select-setting {
    justify-content: space-between;

    select {
      min-width: 86px;
    }
  }

  &__message {
    margin-top: 10px !important;
    color: var(--color-success);

    &.is-error {
      color: var(--color-error);
    }
  }

  &__note {
    margin: 10px 0 0 !important;
    color: var(--color-muted);
  }
}
</style>
