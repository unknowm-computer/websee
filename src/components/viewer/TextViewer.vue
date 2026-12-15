<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  nextTick,
  ref,
  watch,
} from "vue";

import AppDialog from "@/components/common/AppDialog.vue";
import SvgIcon from "@/components/common/SvgIcon.vue";
import type { TextEditorActivityStatus } from "@/services/textEditorStatus";
import {
  readTextFile,
  requestTextFileWritePermission,
  TEXT_FILE_ENCODINGS,
  TEXT_VIEWER_WARNING_BYTES,
  TextFileSaveError,
  writeTextFile,
  type TextFileContent,
  type TextFileEncoding,
  type TextFileEncodingSelection,
} from "@/services/textFile";
import { getTextSearchLocation } from "@/services/textFileSearch";
import { splitTextBlocks } from "@/services/textViewerBlocks";
import type { MediaItem } from "@/types/media";
import { formatBytes, getExtension } from "@/utils/media";

const TextEditor = defineAsyncComponent(
  () => import("@/components/viewer/TextEditor.vue"),
);
const MarkdownPreview = defineAsyncComponent(
  () => import("@/components/viewer/MarkdownPreview.vue"),
);
const TablePreview = defineAsyncComponent(
  () => import("@/components/viewer/TablePreview.vue"),
);

interface Props {
  item: MediaItem;
  initialLine?: number;
  initialQuery?: string;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (event: "close"): void;
  (event: "saved", itemId: string, file: File): void;
}>();

const LINE_NUMBERS_STORAGE_KEY = "websee-text-viewer-line-numbers";
const LARGE_TEXT_BYTES = 1024 * 1024;
const showLineNumbers = ref(false);
const root = ref<HTMLElement>();
const contentElement = ref<HTMLElement>();
const showPreview = ref(false);
const content = ref<TextFileContent>();
const editedText = ref("");
const savedText = ref("");
const errorMessage = ref("");
const saveMessage = ref("");
const needsConfirmation = ref(false);
const loading = ref(false);
const editing = ref(false);
const saving = ref(false);
const editorActivityStatus = ref<TextEditorActivityStatus>();
const encodingSelection = ref<TextFileEncodingSelection>("auto");
const readEncodingSelection = ref<TextFileEncodingSelection>("auto");
const savedEncoding = ref<TextFileEncoding>();
let sourceFile = props.item.file;
let requestId = 0;

const ARROW_SCROLL_STEP = 26;

const canEdit = computed(() =>
  Boolean(content.value && !content.value.truncated),
);
const hasOriginalFileHandle = computed(
  () => props.item.kind === "text" && props.item.fileHandle !== undefined,
);
const saveEncoding = computed(() =>
  encodingSelection.value === "auto"
    ? content.value?.encoding
    : encodingSelection.value,
);
const dirty = computed(
  () =>
    editing.value &&
    (editedText.value !== savedText.value ||
      saveEncoding.value !== savedEncoding.value),
);
const encodingStatusText = computed(() => {
  const sourceEncoding = content.value?.encoding;
  if (!sourceEncoding || !saveEncoding.value) return "";
  if (encodingSelection.value === "auto")
    return `${sourceEncoding} 원본 형식 유지`;
  return sourceEncoding === saveEncoding.value
    ? `${saveEncoding.value} 형식으로 저장`
    : `${sourceEncoding} → ${saveEncoding.value}로 저장 예정`;
});
const editorFormat = computed(() =>
  getExtension(props.item.name).toUpperCase(),
);
const preview = computed(() => {
  switch (editorFormat.value) {
    case "MD":
    case "MARKDOWN":
      return { icon: "markdown", label: "Markdown 미리보기" } as const;
    case "CSV":
    case "TSV":
      return {
        icon: "grid",
        label: "표 보기",
        delimiter: editorFormat.value === "TSV" ? "\t" : ",",
      } as const;
    default:
      return undefined;
  }
});
const displayText = computed(() => toEditorText(content.value?.text ?? ""));
const textBlocks = computed(() =>
  !showLineNumbers.value && (content.value?.bytes.length ?? 0) >= LARGE_TEXT_BYTES
    ? splitTextBlocks(displayText.value)
    : undefined,
);
const displayLines = computed(() =>
  showLineNumbers.value
    ? displayText.value.split("\n")
    : textBlocks.value?.map((block) => block.text) ?? [displayText.value],
);
const searchLocation = computed(() =>
  props.initialLine
    ? getTextSearchLocation(
        displayText.value,
        props.initialLine,
        props.initialQuery,
      )
    : undefined,
);
const highlight = computed(() => {
  const location = searchLocation.value;
  if (!location || !props.initialLine) return;
  const blocks = textBlocks.value;
  const index = showLineNumbers.value
    ? props.initialLine - 1
    : blocks?.findIndex((block) => location.from < block.start + block.text.length) ?? 0;
  const from = showLineNumbers.value
    ? location.column
    : location.from - (blocks?.[index]?.start ?? 0);
  return {
    index,
    from,
    to: from + (location.to - location.from),
  };
});
watch(
  [contentElement, searchLocation],
  ([body, location]) => {
    if (location)
      body?.querySelector("mark")?.scrollIntoView({ block: "center" });
  },
  { flush: "post" },
);
const editorActivityText = computed(() => {
  const status = editorActivityStatus.value;
  if (!status) return "";
  if (status.kind === "replace") return `${status.count}개 변경됨`;
  if (!status.total) return "찾기 결과 없음";
  return `찾기 ${status.current} / ${status.total}`;
});

function focusViewer(): void {
  void nextTick(() => root.value?.focus());
}

function toggleLineNumbers(): void {
  showLineNumbers.value = !showLineNumbers.value;
  if (sourceFile.size >= LARGE_TEXT_BYTES) return;
  localStorage.setItem(LINE_NUMBERS_STORAGE_KEY, String(showLineNumbers.value));
}

function updateEditedText(value: string): void {
  editedText.value = value;
  if (value !== savedText.value) saveMessage.value = "";
}

function updateEditorActivityStatus(status?: TextEditorActivityStatus): void {
  editorActivityStatus.value = status;
  if (status) saveMessage.value = "";
}

function confirmDiscardChanges(): boolean {
  return !dirty.value || window.confirm("저장하지 않은 변경사항을 버릴까요?");
}

function requestClose(): void {
  if (confirmDiscardChanges()) emit("close");
}

function handleKeydown(event: KeyboardEvent): void {
  if (editing.value) {
    if (event.key === "Enter" || event.key === "Escape") {
      event.stopPropagation();
    }
    if ((event.metaKey || event.ctrlKey) && event.code === "KeyS") {
      event.preventDefault();
      if (hasOriginalFileHandle.value) void saveOriginal();
      else void saveAs();
    }
    return;
  }

  if (event.key === "Enter" || event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    requestClose();
    return;
  }
  if (!["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"].includes(event.key))
    return;

  event.preventDefault();
  const direction =
    event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
  const horizontal =
    showPreview.value &&
    preview.value?.delimiter &&
    (event.key === "ArrowLeft" || event.key === "ArrowRight");
  contentElement.value?.scrollBy({
    left: horizontal ? direction * ARROW_SCROLL_STEP : 0,
    top: horizontal ? 0 : direction * ARROW_SCROLL_STEP,
    behavior: "auto",
  });
}

function toEditorText(text: string): string {
  // CodeMirror uses LF internally. Keep the decoded source unchanged so saving
  // can restore its original line endings without marking normalization as edits.
  return text.replace(/\r\n?/g, "\n");
}

async function loadContent(): Promise<void> {
  const currentRequestId = ++requestId;
  content.value = undefined;
  editedText.value = "";
  savedText.value = "";
  savedEncoding.value = undefined;
  errorMessage.value = "";
  saveMessage.value = "";
  editorActivityStatus.value = undefined;
  editing.value = false;
  saving.value = false;
  loading.value = true;

  try {
    const nextContent = await readTextFile(
      sourceFile,
      sourceFile.size,
      readEncodingSelection.value,
    );
    if (currentRequestId !== requestId) return;
    content.value = nextContent;
    editedText.value = displayText.value;
    savedText.value = editedText.value;
    savedEncoding.value = nextContent.encoding;
  } catch {
    if (currentRequestId === requestId) {
      errorMessage.value = "텍스트 파일을 읽지 못했습니다.";
    }
  } finally {
    if (currentRequestId === requestId) loading.value = false;
  }
}

function changeEncoding(event: Event): void {
  const select = event.currentTarget;
  if (!(select instanceof HTMLSelectElement)) return;
  const selection = select.value;
  const nextEncoding =
    selection === "auto"
      ? "auto"
      : TEXT_FILE_ENCODINGS.find((encoding) => encoding === selection);
  if (!nextEncoding || nextEncoding === encodingSelection.value) return;
  if (loading.value || saving.value) {
    select.value = encodingSelection.value;
    return;
  }

  encodingSelection.value = nextEncoding;
  saveMessage.value = "";
  if (editing.value) return;

  readEncodingSelection.value = nextEncoding;
  void loadContent();
}

function startEditing(): void {
  if (!canEdit.value || !content.value) return;
  saveMessage.value = "";
  encodingSelection.value = readEncodingSelection.value;
  savedText.value = displayText.value;
  editedText.value = savedText.value;
  savedEncoding.value = content.value.encoding;
  editorActivityStatus.value = undefined;
  editing.value = true;
}

function cancelEditing(): void {
  if (!confirmDiscardChanges()) return;
  savedText.value = displayText.value;
  editedText.value = savedText.value;
  savedEncoding.value = content.value?.encoding;
  encodingSelection.value = readEncodingSelection.value;
  editorActivityStatus.value = undefined;
  editing.value = false;
  saveMessage.value = "";
  focusViewer();
}

async function saveOriginal(): Promise<void> {
  const fileHandle = props.item.fileHandle;
  const sourceContent = content.value;
  if (!fileHandle || !sourceContent || saving.value || !editing.value) return;

  const currentRequestId = requestId;
  const itemId = props.item.id;
  const textToSave = editedText.value;
  const selectionToSave = encodingSelection.value;

  saving.value = true;
  saveMessage.value = "";
  try {
    if (!(await requestTextFileWritePermission(fileHandle))) {
      if (currentRequestId === requestId) {
        saveMessage.value =
          "원본 쓰기 권한이 없습니다. 다른 이름으로 저장해주세요.";
      }
      return;
    }

    const result = await writeTextFile(
      fileHandle,
      textToSave,
      sourceContent,
      selectionToSave,
    );
    emit("saved", itemId, result.file);
    if (currentRequestId !== requestId) return;
    sourceFile = result.file;
    content.value = result.content;
    savedText.value = textToSave;
    savedEncoding.value = result.encoding;
    readEncodingSelection.value = selectionToSave;
    saveMessage.value =
      result.encoding === sourceContent.encoding
        ? "원본 파일에 저장했습니다."
        : `${result.encoding} 형식으로 원본 파일에 저장했습니다.`;
  } catch (error) {
    if (currentRequestId === requestId) {
      saveMessage.value =
        error instanceof TextFileSaveError
          ? error.message
          : "원본 파일에 저장하지 못했습니다.";
    }
  } finally {
    if (currentRequestId === requestId) saving.value = false;
  }
}

async function saveAs(): Promise<void> {
  const sourceContent = content.value;
  const showSaveFilePicker = window.showSaveFilePicker;
  if (!sourceContent || !showSaveFilePicker || saving.value || !editing.value) {
    if (!showSaveFilePicker)
      saveMessage.value = "이 Chrome에서는 다른 이름으로 저장할 수 없습니다.";
    return;
  }

  const currentRequestId = requestId;
  const textToSave = editedText.value;
  const selectionToSave = encodingSelection.value;
  saving.value = true;
  saveMessage.value = "";
  try {
    const extension = getExtension(props.item.name);
    const fileHandle = await showSaveFilePicker({
      suggestedName: props.item.name,
      types: [
        {
          description: "텍스트 파일",
          accept: { "text/plain": extension ? [`.${extension}`] : [".txt"] },
        },
      ],
    });
    const result = await writeTextFile(
      fileHandle,
      textToSave,
      sourceContent,
      selectionToSave,
    );
    if (currentRequestId !== requestId) return;
    savedText.value = textToSave;
    savedEncoding.value = result.encoding;
    saveMessage.value =
      result.encoding === sourceContent.encoding
        ? "새 파일로 저장했습니다."
        : `${result.encoding} 형식의 새 파일로 저장했습니다.`;
  } catch (error) {
    if (
      currentRequestId === requestId &&
      !(error instanceof DOMException && error.name === "AbortError")
    ) {
      saveMessage.value =
        error instanceof TextFileSaveError
          ? error.message
          : "새 파일로 저장하지 못했습니다.";
    }
  } finally {
    if (currentRequestId === requestId) saving.value = false;
  }
}

function openFullFile(): void {
  needsConfirmation.value = false;
  void loadContent();
  focusViewer();
}

watch(
  () => props.item.id,
  () => {
    sourceFile = props.item.file;
    showLineNumbers.value =
      sourceFile.size < LARGE_TEXT_BYTES &&
      localStorage.getItem(LINE_NUMBERS_STORAGE_KEY) === "true";
    // Search results point to a specific line in the source.
    showPreview.value = Boolean(preview.value) && props.initialLine === undefined;
    encodingSelection.value = "auto";
    readEncodingSelection.value = "auto";
    if (sourceFile.size >= TEXT_VIEWER_WARNING_BYTES) {
      // Invalidate any pending read before waiting for this file's confirmation.
      requestId++;
      needsConfirmation.value = true;
      return;
    }
    openFullFile();
  },
  { immediate: true },
);
</script>

<template>
  <AppDialog
    v-if="needsConfirmation"
    title="대용량 텍스트 파일 열기"
    panel-class="text-viewer-warning"
    @keydown.enter.stop
    @close="emit('close')"
  >
    <div class="text-viewer-warning__body">
      <strong>{{ item.name }} ({{ formatBytes(item.file.size) }})</strong>
      <p>파일 전체를 열면 메모리 사용량이 늘고 화면이 잠시 멈출 수 있습니다.</p>
    </div>
    <template #actions>
      <button type="button" class="action-button action-button--primary" @click="openFullFile">
        전체 열기
      </button>
      <button type="button" class="action-button" autofocus @click="emit('close')">
        취소
      </button>
    </template>
  </AppDialog>
  <section
    v-else
    ref="root"
    class="text-viewer"
    tabindex="-1"
    aria-label="텍스트 상세보기"
    @keydown="handleKeydown"
  >
    <header class="text-viewer__toolbar notranslate" translate="no">
      <strong :title="item.path">{{ item.name }}</strong>
      <div class="text-viewer__actions">
        <select
          class="text-viewer__encoding"
          aria-label="텍스트 인코딩"
          :title="
            editing
              ? '저장할 인코딩 선택 (자동 감지는 원본 유지)'
              : '텍스트 인코딩을 선택하여 다시 읽기'
          "
          :value="encodingSelection"
          :disabled="loading || saving"
          @change="changeEncoding"
          @keydown.stop
        >
          <option value="auto">자동 감지 (원본 유지)</option>
          <option
            v-for="encoding in TEXT_FILE_ENCODINGS"
            :key="encoding"
            :value="encoding"
          >
            {{ encoding }}
          </option>
        </select>
        <button
          v-if="!editing"
          type="button"
          class="action-button"
          aria-label="줄 번호 표시"
          :title="showPreview ? '원문에서만 줄 번호를 표시할 수 있습니다.' : showLineNumbers ? '줄 번호 숨기기' : '줄 번호 표시'"
          :disabled="showPreview"
          :aria-pressed="!showPreview && showLineNumbers"
          @keydown.enter.stop
          @click="toggleLineNumbers"
        >
          <SvgIcon name="format-list-numbered" :size="18" />
        </button>
        <button
          v-if="preview && !editing"
          type="button"
          class="action-button"
          :aria-label="preview.label"
          :title="showPreview ? '원문 보기' : preview.label"
          :aria-pressed="showPreview"
          :disabled="!content"
          @keydown.enter.stop
          @click="showPreview = !showPreview"
        >
          <SvgIcon :name="preview.icon" :size="18" />
        </button>
        <template v-if="editing">
          <button
            v-if="hasOriginalFileHandle"
            class="action-button"
            type="button"
            title="저장 (Cmd/Ctrl+S)"
            aria-label="저장"
            :disabled="saving || !dirty"
            @click="saveOriginal"
          >
            <SvgIcon name="save" :size="18" />
          </button>
          <button
            class="action-button"
            type="button"
            title="다른 이름으로 저장"
            aria-label="다른 이름으로 저장"
            :disabled="saving || !dirty"
            @click="saveAs"
          >
            <SvgIcon name="save-as" :size="18" />
          </button>
          <button
            class="action-button"
            type="button"
            title="편집 취소"
            aria-label="편집 취소"
            :disabled="saving"
            @click="cancelEditing"
          >
            <SvgIcon name="undo" :size="18" />
          </button>
        </template>
        <button
          v-else
          class="action-button"
          type="button"
          aria-label="편집"
          :disabled="!canEdit"
          @keydown.enter.stop
          :title="
            content?.truncated
              ? '일부만 읽은 파일은 편집할 수 없습니다.'
              : '편집'
          "
          @click="startEditing"
        >
          <SvgIcon name="edit" :size="18" />
        </button>

        <span class="text-viewer__actions-separator" aria-hidden="true" />

        <button
          class="action-button"
          type="button"
          aria-label="텍스트 상세보기 닫기"
          @click="requestClose"
        >
          <SvgIcon name="close" :size="18" />
        </button>
      </div>
    </header>

    <div v-if="loading" class="text-viewer__state notranslate" translate="no">
      <SvgIcon name="refresh" :size="36" class="loading-spin" />
      <strong>텍스트를 읽는 중입니다...</strong>
    </div>
    <div
      v-else-if="errorMessage"
      class="text-viewer__state notranslate"
      translate="no"
    >
      <SvgIcon name="docs" :size="36" />
      <strong>{{ errorMessage }}</strong>
    </div>
    <TextEditor
      v-else-if="editing"
      class="notranslate"
      translate="no"
      :model-value="editedText"
      :format="editorFormat"
      :initial-line="initialLine"
      :initial-column="searchLocation?.column"
      @activity-status="updateEditorActivityStatus"
      @update:model-value="updateEditedText"
    />
    <div
      v-else-if="showPreview && preview"
      ref="contentElement"
      class="text-viewer__preview"
      :class="{ 'text-viewer__preview--table': preview.delimiter }"
      translate="yes"
    >
      <TablePreview
        v-if="preview.delimiter"
        :text="displayText"
        :delimiter="preview.delimiter"
        @page-change="contentElement?.scrollTo({ top: 0 })"
      />
      <MarkdownPreview v-else :text="displayText" />
    </div>
    <pre
      v-else
      ref="contentElement"
      class="text-viewer__content"
      :class="{ 'text-viewer__content--numbered': showLineNumbers }"
      :style="{ '--line-digits': `${String(displayLines.length).length}ch` }"
      translate="yes"
    ><span
      v-for="(line, index) in displayLines"
      :key="index"
      class="text-viewer__line"
      :style="textBlocks && { '--block-lines': textBlocks[index].lines }"
      :class="{ 'text-viewer__line--block': textBlocks }"
    ><template v-if="highlight && index === highlight.index">{{
      line.slice(0, highlight.from)
    }}<mark>{{ line.slice(highlight.from, highlight.to) }}</mark>{{
      line.slice(highlight.to)
    }}</template><template v-else>{{ line }}</template><br v-if="!line && showLineNumbers" /></span></pre>

    <footer class="notranslate" translate="no">
      <span class="status-cell">{{ formatBytes(item.size) }}</span>
      <span class="status-cell">{{ item.format }}</span>
      <span class="status-cell">{{
        content?.encoding ?? "인코딩 확인 중"
      }}</span>
      <div class="status-cell text-viewer__status">
        <span v-if="saveMessage" class="text-viewer__save-message">{{
          saveMessage
        }}</span>
        <span v-else-if="editorActivityText">{{ editorActivityText }}</span>
        <span v-else-if="editing">{{ encodingStatusText }}</span>
        <span v-if="dirty">수정됨</span>
      </div>
    </footer>
  </section>
</template>

<style lang="scss">
.text-viewer-warning {
  width: min(400px, 100%);

  &__body {
    display: grid;
    gap: 8px;
    padding: 16px 12px 8px;
    line-height: 1.5;
    overflow-wrap: anywhere;
    word-break: keep-all;

    p {
      margin: 0;
      text-wrap: balance;
    }
  }
}

.text-viewer {
  position: fixed;
  z-index: 100;
  inset: 0;
  display: grid;
  grid-template-rows: 36px minmax(0, 1fr) 27px;
  min-width: 0;
  min-height: 0;
  color: var(--color-window-text);
  background: var(--color-face);
  outline: none;

  &__toolbar {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
    padding: 4px 6px 4px 10px;
    border-bottom: 1px solid var(--color-shadow-dark);
    box-shadow: inset 0 1px var(--color-light);

    strong {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  &__actions {
    display: flex;
    flex: 0 0 auto;
    gap: 4px;
  }

  &__encoding {
    height: 27px;
  }

  &__actions button {
    display: grid;
    flex: 0 0 28px;
    width: 28px;
    height: 27px;
    padding: 0;
    place-items: center;

    &[aria-pressed="true"] {
      --button-background: var(--color-pressed);
      --button-color: var(--color-selection);
      border-color: var(--border-pressed);
    }
  }

  &__actions-separator {
    @include mixins.toolbar-separator;
  }

  &__preview,
  &__content {
    min-width: 0;
    min-height: 0;
    padding: 20px 12px;
    overflow: auto;
    font-size: 1rem;
    overflow-wrap: anywhere;
    background: var(--color-light);
  }

  &__preview--table {
    padding: 0;
  }

  &__content {
    margin: 0;
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    line-height: 1.6;
    white-space: pre-wrap;
    tab-size: 4;

    mark {
      color: inherit;
      background: var(--color-highlight);
    }
  }

  &__line--block {
    display: block;
    content-visibility: auto;
    contain-intrinsic-block-size: auto calc(var(--block-lines) * 1lh);

    // Keep the end position stable when jumping straight to the last page.
    &:nth-last-child(-n + 2) {
      content-visibility: visible;
    }
  }

  &__content--numbered {
    --gutter-width: calc(var(--line-digits) + 1em);
    padding-inline-start: calc(var(--gutter-width) + 12px);
    counter-reset: line;
    background: linear-gradient(
      to right,
      #f5f5f5 var(--gutter-width),
      #fff var(--gutter-width)
    );
  }

  &__content--numbered > &__line {
    display: block;
    position: relative;
    counter-increment: line;

    &::before {
      position: absolute;
      inset-inline-end: calc(100% + 12px + 0.5em);
      color: var(--color-muted);
      white-space: nowrap;
      content: counter(line) / "";
      user-select: none;
    }
  }

  &__state {
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: center;
    justify-content: center;
    color: var(--color-muted);
    background: #fff;
  }

  footer {
    display: flex;
    gap: 2px;
    padding: 2px;
    border-top: 1px solid var(--color-light);

    > span {
      min-width: 90px;
    }
  }

  &__status {
    display: flex;
    flex: 1;
    gap: 6px;
    justify-content: flex-end;
    min-width: 0;
    text-align: right;

    > span {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;

      + span::before {
        margin-right: 6px;
        color: var(--color-muted);
        content: "·";
      }
    }
  }

  &__save-message {
    color: var(--color-selection-dark);
  }
}
</style>
