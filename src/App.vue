<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowReactive,
  shallowRef,
  watch,
} from "vue";

import AppToolbar from "@/components/app/AppToolbar.vue";
import BatchTranslationDialog from "@/components/app/BatchTranslationDialog.vue";
import BatchTranslationMiniStatus from "@/components/app/BatchTranslationMiniStatus.vue";
import FileInfoDialog from "@/components/app/FileInfoDialog.vue";
import HelpDialog from "@/components/app/HelpDialog.vue";
import OptionsDialog from "@/components/app/OptionsDialog.vue";
import StatusBar from "@/components/app/StatusBar.vue";
import FileList from "@/components/browser/FileList.vue";
import FileNameFilter from "@/components/browser/FileNameFilter.vue";
import FolderTree from "@/components/browser/FolderTree.vue";
import ImagePreviewPane from "@/components/browser/ImagePreviewPane.vue";
import TextPreviewPane from "@/components/browser/TextPreviewPane.vue";
import ThumbnailGrid from "@/components/browser/ThumbnailGrid.vue";
import PreviewPane from "@/components/common/PreviewPane.vue";
import SvgIcon from "@/components/common/SvgIcon.vue";
import ImageViewer from "@/components/viewer/ImageViewer.vue";
import MediaPlayer from "@/components/viewer/MediaPlayer.vue";
import TextViewer from "@/components/viewer/TextViewer.vue";
import { useBatchImageTranslation } from "@/composables/useBatchImageTranslation";
import { useFileFilter } from "@/composables/useFileFilter";
import { useImageDimensions } from "@/composables/useImageDimensions";
import { useObjectUrls } from "@/composables/useObjectUrls";
import { useResizableMediaPanes } from "@/composables/useResizableMediaPanes";
import { useVideoDimensions } from "@/composables/useVideoDimensions";
import { isConvertibleImageName } from "@/services/imageConversion";
import { createImageThumbnail } from "@/services/imageThumbnail";
import { createBatchTranslationRun } from "@/services/imageTranslation/batchTranslationSources";
import {
  deleteTranslationSidecar,
  loadTranslationSidecar,
  requestTranslationSidecarPermission,
  saveTranslationSidecar,
  type TranslationSidecarSelection,
  type TranslationSidecarTarget,
} from "@/services/imageTranslation/translationSidecar";
import {
  pickTranslationSourceDirectory,
  TranslationSourceDirectoryMismatchError,
  type TranslationDirectoryPicker,
} from "@/services/imageTranslation/translationSourceDirectory";
import {
  extractArchiveEntry,
  getFileHandleLookupKey,
  loadArchiveIndex,
  loadDirectoryHandle,
  loadDirectoryLevel,
  loadSelectedFiles,
  loadUnsupportedFiles,
  readNewFolderChildren,
} from "@/services/mediaSources";
import { openPdfInNewTab } from "@/services/openPdf";
import type { BatchTranslationOptions } from "@/types/batchTranslation";
import type { ImageTranslationResult } from "@/types/imageTranslation";
import type {
  ArchiveIndex,
  MediaCollection,
  MediaDirectoryNode,
  MediaItem,
  MediaListColumnKey,
  MediaListColumnVisibility,
  MediaSortKey,
  MediaViewMode,
  PlayableItem,
} from "@/types/media";
import {
  compareDirectoryNodes,
  createMediaItem,
  formatBytes,
  getDirectoryPath,
  isArchiveFileName,
  isArchiveMediaItem,
  isCheckableItem,
  isImageFileName,
  isImageMediaItem,
  isPlayableItem,
  naturalCompare,
  setMediaDuration,
  sortMediaItems,
  SUPPORTED_FILE_ACCEPT,
} from "@/utils/media";
import { isMacOS } from "@/utils/platform";
import {
  readAppleTranslationModelPreference,
  readOcrEnginePreference,
  readTranslationEnabledPreference,
  readTranslationEnginePreference,
  readViewerSlideshowPreference,
  readVisionOcrLanguagePreference,
  writeAppleTranslationModelPreference,
  writeOcrEnginePreference,
  writeTranslationEnabledPreference,
  writeTranslationEnginePreference,
  writeViewerSlideshowPreference,
  writeVisionOcrLanguagePreference,
  type ViewerSlideshowPreference,
} from "@/utils/viewerPreferences";

const FILE_LIST_COLUMNS_STORAGE_KEY = "websee-file-list-columns";
const ArchiveExtractionDialog = defineAsyncComponent(
  () => import("@/components/app/ArchiveExtractionDialog.vue"),
);
const ImageConversionDialog = defineAsyncComponent(
  () => import("@/components/app/ImageConversionDialog.vue"),
);
const TextSearchDialog = defineAsyncComponent(
  () => import("@/components/app/TextSearchDialog.vue"),
);
const DEFAULT_FILE_LIST_COLUMNS = {
  size: true,
  format: true,
  resolution: true,
  modified: true,
} satisfies MediaListColumnVisibility;

const collection = ref<MediaCollection>();
const selectedDirectory = ref("");
const selectedItemId = ref<string>();
const viewMode = ref<MediaViewMode>(readViewMode());
const fileNameFilterOpen = ref(false);
const showSidebar = ref(readBooleanPreference("websee-show-sidebar", true));
const showCheckboxes = ref(
  readBooleanPreference("websee-show-checkboxes", false),
);
const showAllFiles = ref(readBooleanPreference("websee-show-all-files", false));
const checkedItemIds = reactive(new Set<string>());
let checkAnchorId: string | undefined;
const sortKey = ref<MediaSortKey>(readSortKey());
const sortAscending = ref(readBooleanPreference("websee-sort-ascending", true));
const showToolbarLabels = ref(
  readBooleanPreference("websee-toolbar-labels", true),
);
const fileListColumns = reactive<MediaListColumnVisibility>(
  readFileListColumns(),
);
const viewerSlideshowPreference = reactive<ViewerSlideshowPreference>(
  readViewerSlideshowPreference(localStorage),
);
const translationEnabled = ref(readTranslationEnabledPreference(localStorage));
const useBubbleRegions = ref(
  readBooleanPreference("websee-translation-use-bubble-regions", true),
);
const macosPlatform = isMacOS();
const translationEngine = ref(
  readTranslationEnginePreference(localStorage, macosPlatform),
);
const appleTranslationModel = ref(
  readAppleTranslationModelPreference(localStorage),
);
const ocrEngine = ref(readOcrEnginePreference(localStorage, macosPlatform));
const visionOcrLanguage = ref(readVisionOcrLanguagePreference(localStorage));
const viewerOpen = ref(false);
const playbackItem = ref<PlayableItem>();
const playbackQueue = shallowRef<readonly PlayableItem[]>([]);
const textViewerItem = ref<MediaItem>();
const textSearchItems = shallowRef<MediaItem[]>();
const textSearchLocation = ref<{ line: number; query: string }>();
const viewerItems = ref<MediaItem[]>([]);
const viewerCurrentId = ref<string>();
const viewerSource = ref<"folder" | "archive">("folder");
const archiveIndex = ref<ArchiveIndex>();
const archiveOuterItemId = ref<string>();
const selectedArchiveDirectory = ref("");
const pendingTreeNodeId = ref<string>();
const browserTreeNodeId = ref<string>();
const requestedExpandedTreeNodeId = ref<string>();
const archiveSelectedItemId = ref<string>();
const archivePreviewItemId = ref<string>();
const archivePreviewLoading = ref(false);
const archiveIndexing = ref(false);
const archiveIndexingCompleted = ref(0);
const archiveIndexingTotal = ref(0);
const initialSlideshow = ref(false);
const helpOpen = ref(false);
const fileInfo = shallowRef<{ items: MediaItem[]; path?: string }>();
const imageConversion = shallowRef<{
  items: MediaItem[];
  excludedCount: number;
}>();
const archiveExtraction = shallowRef<{
  items: MediaItem[];
  destination: FileSystemDirectoryHandle;
}>();
const pickingExtractionFolder = ref(false);
const archiveExtractionActive = computed(
  () => pickingExtractionFolder.value || !!archiveExtraction.value,
);
const optionsOpen = ref(false);
const batchTranslationDialogOpen = ref(false);
const loading = ref(false);
const loadingMessage = ref("파일을 읽는 중입니다...");
const errorMessage = ref("");
const dragActive = ref(false);
const folderInput = ref<HTMLInputElement>();
const fileInput = ref<HTMLInputElement>();
const mediaBrowser = ref<HTMLElement>();
const emptyWorkspace = ref<HTMLElement>();
const thumbnailGrid = ref<InstanceType<typeof ThumbnailGrid>>();
const fileList = ref<InstanceType<typeof FileList>>();
const browserViewport = computed(() => {
  const browser =
    viewMode.value === "grid" ? thumbnailGrid.value : fileList.value;
  return browser?.viewportItems ?? [];
});
const sevenZipViewport = computed(() =>
  archiveIndex.value?.format === "7z" ? browserViewport.value : [],
);
const currentDirectoryHandle = shallowRef<FileSystemDirectoryHandle>();
let dragDepth = 0;
let archiveExtractionRequest = 0;
let pendingArchiveOpen: symbol | undefined;
let archivePreviewRequest = 0;
let archivePreviewTimer: number | undefined;
let archiveIndexingRun = 0;
let pendingThumbnailIds = new Set<string>();
let pendingFolderRefresh: CollectionRestoreState | undefined;
const directoryHandleCache = shallowReactive(
  new Map<string, FileSystemDirectoryHandle>(),
);
let batchTranslationContext: BatchTranslationContext | undefined;
const directoryLoadRequests = new Map<string, Promise<void>>();
const unsupportedFileLoads = new WeakMap<MediaDirectoryNode, Promise<void>>();
let directoryCollectionGeneration = 0;
let directoryNavigationRequest = 0;

interface CollectionRestoreState {
  directoryPath: string;
  itemPath?: string;
  checkedKindsByPath: ReadonlyMap<string, MediaItem["kind"]>;
}

interface BatchTranslationContext {
  collection: MediaCollection;
  directoryPath: string;
}

interface UseCollectionOptions {
  directoryHandle?: FileSystemDirectoryHandle;
  directoryHandles?: Map<string, FileSystemDirectoryHandle>;
  restore?: CollectionRestoreState;
}

const ARCHIVE_ENTRY_CACHE_LIMIT = 3;
const ARCHIVE_AUTO_PREVIEW_MAX_ENTRY_SIZE = 128 * 1024 * 1024;
const DIRECTORY_PLACEHOLDER_FILE = new File([], "directory", {
  lastModified: 0,
});
const archiveEntryFiles = new Map<string, File>();
const archiveEntryRequests = new Map<string, Promise<File>>();
const archiveEntryCacheOrder: string[] = [];
const archiveThumbnailUrls = reactive(new Map<string, string>());

const { getUrl, revokeAll, revokeItems } = useObjectUrls();
const { ensureDimensions } = useImageDimensions(getUrl);
useVideoDimensions(
  () =>
    viewMode.value === "list" && !fileListColumns.resolution
      ? []
      : browserViewport.value,
  loadItemFile,
  ARCHIVE_AUTO_PREVIEW_MAX_ENTRY_SIZE,
);
const {
  active: batchTranslationActive,
  continueTranslation: continueBatchTranslation,
  pause: pauseBatchTranslation,
  reset: resetBatchTranslation,
  resume: resumeBatchTranslation,
  start: startBatchTranslation,
  state: batchTranslationState,
  stop: stopBatchTranslation,
} = useBatchImageTranslation(
  () => translationEngine.value,
  () => appleTranslationModel.value,
  () => ocrEngine.value,
  () => useBubbleRegions.value,
  () => visionOcrLanguage.value,
);
const {
  endResize,
  paneStyle,
  previewHeight,
  previewMaxHeight,
  previewMinHeight,
  resetPaneSize,
  resize,
  resizeWithKeyboard,
  resizing,
  sidebarMaxWidth,
  sidebarMinWidth,
  sidebarWidth,
  startResize,
} = useResizableMediaPanes(mediaBrowser);

const directoryItems = computed(() => {
  if (!collection.value) return [];
  return collection.value.items.filter(
    (item) =>
      item.directoryPath === selectedDirectory.value &&
      (item.kind !== "unsupported" || showAllFiles.value),
  );
});
const selectedDirectoryNode = computed(() =>
  collection.value
    ? findDirectoryNode(collection.value.tree, selectedDirectory.value)
    : undefined,
);
const childFolderItems = computed(() =>
  (selectedDirectoryNode.value?.children ?? [])
    .filter((node) => node.kind === "folder")
    .map((node) => createFolderItem(node, selectedDirectory.value)),
);
const folderParentItem = computed<MediaItem | undefined>(() => {
  if (!collection.value || !selectedDirectory.value) return undefined;
  const file = collection.value.items[0]?.file ?? DIRECTORY_PLACEHOLDER_FILE;

  return {
    id: `folder-parent:${selectedDirectory.value}`,
    kind: "folder-parent",
    name: "..",
    path: "상위 폴더로",
    directoryPath: selectedDirectory.value,
    file,
    size: 0,
    format: "상위 폴더",
    lastModified: file.lastModified,
    navigationPath: getDirectoryPath(selectedDirectory.value),
  };
});
const folderBrowserItems = computed(() => {
  const items = sortMediaItems(
    [...childFolderItems.value, ...directoryItems.value],
    sortKey.value,
    sortAscending.value,
  );
  return folderParentItem.value ? [folderParentItem.value, ...items] : items;
});
const selectedItem = computed(() =>
  collection.value?.items.find((item) => item.id === selectedItemId.value),
);
const archiveBrowsing = computed(() => archiveIndex.value !== undefined);
const currentArchiveItem = computed(() =>
  archiveOuterItemId.value
    ? collection.value?.items.find(
        (item) => item.id === archiveOuterItemId.value,
      )
    : undefined,
);
const archiveItems = computed(() =>
  sortMediaItems(
    archiveIndex.value?.items ?? [],
    sortKey.value,
    sortAscending.value,
  ),
);
const archiveDirectoryNode = computed(() =>
  archiveIndex.value
    ? findDirectoryNode(archiveIndex.value.tree, selectedArchiveDirectory.value)
    : undefined,
);
const archiveDirectoryItems = computed(() =>
  sortMediaItems(
    (archiveIndex.value?.items ?? []).filter(
      (item) => item.directoryPath === selectedArchiveDirectory.value,
    ),
    sortKey.value,
    sortAscending.value,
  ),
);
const archiveChildFolderItems = computed(() =>
  (archiveDirectoryNode.value?.children ?? [])
    .filter((node) => node.kind === "folder")
    .map(createArchiveFolderItem),
);
const archiveParentItem = computed<MediaItem | undefined>(() => {
  const index = archiveIndex.value;
  const outerItemId = archiveOuterItemId.value;
  if (!index || !outerItemId) return undefined;

  return {
    id: `archive-parent:${outerItemId}:${selectedArchiveDirectory.value}`,
    kind: "archive-parent",
    name: "..",
    path: "상위 폴더로",
    directoryPath: selectedArchiveDirectory.value,
    file: index.archiveFile,
    size: 0,
    format: "상위 폴더",
    lastModified: index.archiveFile.lastModified,
    navigationPath: getDirectoryPath(selectedArchiveDirectory.value),
  };
});
const archiveBrowserItems = computed(() => {
  const items = sortMediaItems(
    [...archiveChildFolderItems.value, ...archiveDirectoryItems.value],
    sortKey.value,
    sortAscending.value,
  );
  return archiveParentItem.value ? [archiveParentItem.value, ...items] : items;
});
const currentFolderItems = computed(() =>
  archiveBrowsing.value ? archiveBrowserItems.value : folderBrowserItems.value,
);
const {
  query: fileNameQuery,
  selectedTypes: selectedFileTypes,
  active: filterActive,
  filteredItems: browserItems,
  reset: resetFileFilter,
} = useFileFilter(currentFolderItems);
const playbackNavigationItems = computed(() => {
  if (!playbackItem.value) return [];
  return playbackQueue.value.length
    ? playbackQueue.value
    : browserItems.value.filter(isPlayableItem);
});
const statusItems = computed(() =>
  archiveBrowsing.value ? archiveDirectoryItems.value : directoryItems.value,
);
const statusTotalCount = computed(
  () =>
    statusItems.value.length +
    (archiveBrowsing.value
      ? archiveChildFolderItems.value.length
      : childFolderItems.value.length),
);
const statusImageCount = computed(
  () =>
    statusItems.value.filter(
      (item) => item.kind === "image" || item.kind === "archive-entry",
    ).length,
);
const visibleCheckableItems = computed(() =>
  browserItems.value.filter(isCheckableItem),
);
const visibleCheckedCount = computed(() => {
  if (!filterActive.value || !checkedItemIds.size) return checkedItemIds.size;
  return visibleCheckableItems.value.filter((item) =>
    checkedItemIds.has(item.id),
  ).length;
});
const archiveIndexingStatus = computed(() =>
  archiveBrowsing.value && archiveIndexing.value
    ? `미리보기 ${archiveIndexingCompleted.value}/${archiveIndexingTotal.value}`
    : undefined,
);
const browserSelectedId = computed(() =>
  archiveBrowsing.value ? archiveSelectedItemId.value : selectedItemId.value,
);
const selectedTreeNodeId = computed(() => {
  if (pendingTreeNodeId.value) return pendingTreeNodeId.value;
  if (browserTreeNodeId.value) return browserTreeNodeId.value;
  const outerItemId = archiveOuterItemId.value;
  if (!archiveBrowsing.value || !outerItemId)
    return `folder:${selectedDirectory.value}`;
  return selectedArchiveDirectory.value
    ? `archive-directory:${outerItemId}:${selectedArchiveDirectory.value}`
    : `archive:${outerItemId}`;
});
const selectedBrowserItem = computed(
  () =>
    playbackItem.value ??
    browserItems.value.find((item) => item.id === browserSelectedId.value),
);
const checkedItems = computed(() =>
  checkedItemIds.size
    ? currentFolderItems.value.filter((item) => checkedItemIds.has(item.id))
    : [],
);
const checkedTextItems = computed(() =>
  checkedItems.value.filter(
    (item) => item.kind === "text" || item.kind === "archive-text-entry",
  ),
);
const checkedMediaItems = computed(() =>
  checkedItems.value.filter(isPlayableItem),
);
const selectedFiles = computed(() => {
  if (checkedItems.value.length) return checkedItems.value;
  const item = selectedBrowserItem.value;
  return item &&
    item.kind !== "folder" &&
    item.kind !== "folder-parent" &&
    item.kind !== "archive-parent"
    ? [item]
    : [];
});
const conversionSelection = computed(() => {
  const selected = selectedFiles.value;
  const items = selected.filter(
    (item) => isImageMediaItem(item) && isConvertibleImageName(item.name),
  );
  return { items, excludedCount: selected.length - items.length };
});
const archivesToExtract = computed(() =>
  currentArchiveItem.value
    ? [currentArchiveItem.value]
    : selectedFiles.value.filter(isArchiveMediaItem),
);
function statusPathFor(item: MediaItem | undefined): string | undefined {
  const activeCollection = collection.value;
  if (!item || !activeCollection) return undefined;

  const parts: string[] = [];
  if (activeCollection.kind === "folder") parts.push(activeCollection.name);

  if (archiveBrowsing.value) {
    const archiveItem = archiveOuterItemId.value
      ? activeCollection.items.find(
          (candidate) => candidate.id === archiveOuterItemId.value,
        )
      : undefined;
    if (archiveItem?.path) parts.push(archiveItem.path);
    const archivePath =
      item.kind === "archive-parent" ? item.navigationPath : item.path;
    if (archivePath) parts.push(archivePath);
  } else {
    const itemPath =
      item.kind === "folder-parent" ? item.navigationPath : item.path;
    if (itemPath) parts.push(itemPath);
  }

  return parts.join("/") || item.name;
}
const selectedStatusPath = computed(() =>
  statusPathFor(selectedBrowserItem.value),
);
const selectedTextPreviewItem = computed(() => {
  const item = selectedBrowserItem.value;
  if (item?.kind === "text") return item;
  if (
    item?.kind === "archive-text-entry" &&
    item.id === archivePreviewItemId.value
  )
    return item;
  return undefined;
});
const canOpenViewer = computed(() => browserItems.value.length > 0);
const canRefreshCollection = computed(() =>
  Boolean(currentDirectoryHandle.value || collection.value?.kind === "folder"),
);
const batchDirectoryPath = computed(
  () => currentArchiveItem.value?.directoryPath ?? selectedDirectory.value,
);
const batchDirectoryHandle = computed(() =>
  directoryHandleCache.get(batchDirectoryPath.value),
);
const translationSelection = computed<TranslationSidecarSelection>(() => ({
  archive: currentArchiveItem.value,
  items: checkedItems.value.filter(
    (item) =>
      item.kind === "image" ||
      item.kind === "archive" ||
      item.kind === "archive-entry",
  ),
}));
const batchTargetItems = computed(() => {
  if (checkedItemIds.size) return translationSelection.value.items;
  return (collection.value?.items ?? []).filter(
    (item) =>
      item.directoryPath === batchDirectoryPath.value &&
      (item.kind === "image" || item.kind === "archive"),
  );
});
const batchArchiveCount = computed(
  () => batchTargetItems.value.filter(isArchiveMediaItem).length,
);
const batchImageCount = computed(
  () => batchTargetItems.value.length - batchArchiveCount.value,
);
const batchFolderLabel = computed(
  () =>
    batchDirectoryHandle.value?.name ??
    selectedDirectoryNode.value?.name ??
    collection.value?.name ??
    "현재 폴더",
);
const canBatchTranslate = computed(
  () =>
    translationEnabled.value &&
    (batchTranslationActive.value || Boolean(batchDirectoryHandle.value)),
);

function readViewMode(): MediaViewMode {
  return localStorage.getItem("websee-view-mode") === "list" ? "list" : "grid";
}

function readSortKey(): MediaSortKey {
  const value = localStorage.getItem("websee-sort-key");
  return value === "size" || value === "format" || value === "modified"
    ? value
    : "name";
}

function readBooleanPreference(key: string, fallback: boolean): boolean {
  const value = localStorage.getItem(key);
  return value === null ? fallback : value === "true";
}

function readFileListColumns(): MediaListColumnVisibility {
  const storedValue = localStorage.getItem(FILE_LIST_COLUMNS_STORAGE_KEY);
  if (!storedValue) return { ...DEFAULT_FILE_LIST_COLUMNS };

  try {
    const parsed: unknown = JSON.parse(storedValue);
    if (typeof parsed !== "object" || parsed === null) {
      return { ...DEFAULT_FILE_LIST_COLUMNS };
    }

    const storedColumns = parsed as Record<string, unknown>;
    return {
      size:
        typeof storedColumns.size === "boolean"
          ? storedColumns.size
          : DEFAULT_FILE_LIST_COLUMNS.size,
      format:
        typeof storedColumns.format === "boolean"
          ? storedColumns.format
          : DEFAULT_FILE_LIST_COLUMNS.format,
      resolution:
        typeof storedColumns.resolution === "boolean"
          ? storedColumns.resolution
          : DEFAULT_FILE_LIST_COLUMNS.resolution,
      modified:
        typeof storedColumns.modified === "boolean"
          ? storedColumns.modified
          : DEFAULT_FILE_LIST_COLUMNS.modified,
    };
  } catch {
    return { ...DEFAULT_FILE_LIST_COLUMNS };
  }
}

function findDirectoryNode(
  node: MediaDirectoryNode,
  path: string,
): MediaDirectoryNode | undefined {
  if (node.kind === "folder" && node.path === path) return node;
  for (const child of node.children) {
    const match = findDirectoryNode(child, path);
    if (match) return match;
  }
  return undefined;
}

function createFolderItem(
  node: MediaDirectoryNode,
  parentPath: string,
): MediaItem {
  const file =
    collection.value?.items.find(
      (item) =>
        item.path === node.path || item.path.startsWith(`${node.path}/`),
    )?.file ?? DIRECTORY_PLACEHOLDER_FILE;

  return {
    id: `folder:${node.path}`,
    kind: "folder",
    name: node.name,
    path: node.path,
    directoryPath: parentPath,
    file,
    size: 0,
    format: "폴더",
    lastModified: file.lastModified,
    navigationPath: node.path,
  };
}

function createArchiveFolderItem(node: MediaDirectoryNode): MediaItem {
  const index = archiveIndex.value;
  const outerItemId = archiveOuterItemId.value;
  if (!index || !outerItemId)
    throw new Error("Archive folder context is missing.");

  return {
    id: `archive-folder:${outerItemId}:${node.path}`,
    kind: "folder",
    name: node.name,
    path: node.path,
    directoryPath: selectedArchiveDirectory.value,
    file: index.archiveFile,
    size: 0,
    format: "폴더",
    lastModified: index.archiveFile.lastModified,
    navigationPath: node.path,
  };
}

function findTreeNodeById(
  node: MediaDirectoryNode,
  id: string,
): MediaDirectoryNode | undefined {
  if (node.id === id) return node;
  for (const child of node.children) {
    const match = findTreeNodeById(child, id);
    if (match) return match;
  }
  return undefined;
}

function createArchiveDirectoryTreeNode(
  node: MediaDirectoryNode,
  archiveItemId: string,
): MediaDirectoryNode {
  return {
    id: `archive-directory:${archiveItemId}:${node.path}`,
    kind: "archive-directory",
    name: node.name,
    path: node.path,
    directCount: node.directCount,
    children: node.children.map((child) =>
      createArchiveDirectoryTreeNode(child, archiveItemId),
    ),
    archiveItemId,
    indexed: true,
  };
}

function syncArchiveTree(item: MediaItem, index: ArchiveIndex): void {
  const tree = collection.value?.tree;
  if (!tree) return;
  const archiveNode = findTreeNodeById(tree, `archive:${item.id}`);
  if (!archiveNode) return;

  archiveNode.directCount = index.tree.directCount;
  archiveNode.children = index.tree.children.map((node) =>
    createArchiveDirectoryTreeNode(node, item.id),
  );
  archiveNode.indexed = true;
}

function getArchiveThumbnailUrl(item: MediaItem): string | undefined {
  return item.kind === "archive-entry"
    ? archiveThumbnailUrls.get(item.id)
    : undefined;
}

function clearArchiveThumbnails(): void {
  for (const url of archiveThumbnailUrls.values()) URL.revokeObjectURL(url);
  archiveThumbnailUrls.clear();
}

function cancelArchiveIndexing(): void {
  archiveIndexingRun += 1;
  pendingThumbnailIds.clear();
  archiveIndexing.value = false;
  archiveIndexingCompleted.value = 0;
  archiveIndexingTotal.value = 0;
}

function cancelArchiveOpen(): void {
  if (!pendingArchiveOpen) return;
  pendingArchiveOpen = undefined;
  loading.value = false;
}

function disposeArchiveBrowser(): void {
  cancelArchiveOpen();
  archiveExtractionRequest += 1;
  cancelArchivePreview();
  cancelArchiveIndexing();
  clearArchiveThumbnails();

  if (archiveIndex.value) {
    if (archiveIndex.value.format === "7z") archiveIndex.value.release();
    revokeItems(archiveIndex.value.items);
    for (const item of archiveIndex.value.items)
      item.file = archiveIndex.value.archiveFile;
  }

  archiveEntryFiles.clear();
  archiveEntryRequests.clear();
  archiveEntryCacheOrder.splice(0);
  archiveIndex.value = undefined;
  archiveOuterItemId.value = undefined;
  selectedArchiveDirectory.value = "";
  archiveSelectedItemId.value = undefined;
}

function leaveArchiveBrowser(): void {
  const outerItemId = archiveOuterItemId.value;
  closeViewer();
  closeTextViewer();
  closePlayback();
  disposeArchiveBrowser();
  selectedItemId.value = outerItemId;
  browserTreeNodeId.value = outerItemId ? `archive:${outerItemId}` : undefined;
}

function ensureFolderLoaded(node: MediaDirectoryNode): Promise<void> {
  if (node.kind !== "folder" || node.loaded !== false) return Promise.resolve();

  const existingRequest = directoryLoadRequests.get(node.path);
  if (existingRequest) return existingRequest;

  const handle = directoryHandleCache.get(node.path);
  const activeCollection = collection.value;
  const generation = directoryCollectionGeneration;
  if (!handle || !activeCollection) return Promise.resolve();

  node.loading = true;
  let request!: Promise<void>;
  request = (async () => {
    try {
      const level = await loadDirectoryLevel(handle, node.path);
      if (
        generation !== directoryCollectionGeneration ||
        collection.value !== activeCollection
      )
        return;

      for (const [path, childHandle] of level.handles) {
        directoryHandleCache.set(path, childHandle);
      }
      activeCollection.items.push(...level.items);
      node.children = level.children;
      node.unsupportedFileHandles = level.unsupportedFileHandles;
      node.directCount = level.items.length;
      node.loaded = true;
      node.expandable = level.children.length > 0;
    } catch (error) {
      const message = describeError(
        error,
        `${node.name} 폴더를 읽지 못했습니다.`,
      );
      if (message) showError(message);
    } finally {
      if (generation === directoryCollectionGeneration) node.loading = false;
      if (directoryLoadRequests.get(node.path) === request) {
        directoryLoadRequests.delete(node.path);
      }
    }
  })();

  directoryLoadRequests.set(node.path, request);
  return request;
}

async function ensureUnsupportedFiles(node: MediaDirectoryNode): Promise<void> {
  const activeCollection = collection.value;
  const handles = node.unsupportedFileHandles;
  if (!showAllFiles.value || !activeCollection || !handles?.length) return;
  const pending = unsupportedFileLoads.get(node);
  if (pending) return pending;
  const request = loadUnsupportedFiles(handles, node.path)
    .then((items) => {
      if (collection.value !== activeCollection) return;
      activeCollection.items = activeCollection.items.concat(items);
      node.directCount += items.length;
      node.unsupportedFileHandles = undefined;
    })
    .catch(() => {
      if (collection.value === activeCollection)
        showError("일부 파일의 정보를 읽지 못했습니다.");
    })
    .finally(() => unsupportedFileLoads.delete(node));
  unsupportedFileLoads.set(node, request);
  return request;
}

async function ensureDirectoryPathLoaded(
  path: string,
): Promise<MediaDirectoryNode | undefined> {
  const activeCollection = collection.value;
  if (!activeCollection) return undefined;

  let currentNode = activeCollection.tree;
  let currentPath = "";
  for (const part of path.split("/").filter(Boolean)) {
    await ensureFolderLoaded(currentNode);
    if (collection.value !== activeCollection) return undefined;
    currentPath = currentPath ? `${currentPath}/${part}` : part;
    const child = currentNode.children.find(
      (candidate) =>
        candidate.kind === "folder" && candidate.path === currentPath,
    );
    if (!child) return undefined;
    currentNode = child;
  }
  await ensureFolderLoaded(currentNode);
  if (collection.value !== activeCollection) return undefined;
  await ensureUnsupportedFiles(currentNode);
  return collection.value === activeCollection ? currentNode : undefined;
}

async function useCollection(
  nextCollection: MediaCollection,
  options: UseCollectionOptions = {},
): Promise<void> {
  closeViewer();
  closeTextViewer();
  closePlayback();
  textSearchItems.value = undefined;
  disposeArchiveBrowser();
  revokeAll();
  fileInfo.value = undefined;
  imageConversion.value = undefined;
  directoryCollectionGeneration += 1;
  const navigationRequest = ++directoryNavigationRequest;
  directoryLoadRequests.clear();
  directoryHandleCache.clear();
  for (const [path, handle] of options.directoryHandles ?? []) {
    directoryHandleCache.set(path, handle);
  }
  currentDirectoryHandle.value = options.directoryHandle;
  if (!options.restore) resetFileFilter();
  collection.value = nextCollection;
  const restorePath = options.restore?.directoryPath ?? "";
  const restoredNode = await ensureDirectoryPathLoaded(restorePath);
  if (
    !restoredNode &&
    restorePath &&
    navigationRequest === directoryNavigationRequest
  ) {
    await ensureDirectoryPathLoaded("");
  }
  if (navigationRequest !== directoryNavigationRequest) return;
  selectedDirectory.value = restoredNode?.path ?? "";
  await nextTick();
  if (navigationRequest !== directoryNavigationRequest) return;
  const restore = options.restore;
  if (
    restore?.checkedKindsByPath.size &&
    restore.directoryPath === selectedDirectory.value
  ) {
    for (const item of currentFolderItems.value) {
      if (restore.checkedKindsByPath.get(item.path) === item.kind)
        checkedItemIds.add(item.id);
    }
  }
  selectedItemId.value =
    browserItems.value.find((item) => item.path === options.restore?.itemPath)
      ?.id ?? browserItems.value[0]?.id;
  if (selectedItem.value) void ensureDimensions(selectedItem.value);
}

function showError(message: string): void {
  errorMessage.value = message;
  window.setTimeout(() => {
    if (errorMessage.value === message) errorMessage.value = "";
  }, 6000);
}

function describeError(error: unknown, fallback: string): string {
  if (error instanceof DOMException && error.name === "AbortError") return "";
  if (error instanceof Error && /encrypted|password/i.test(error.message)) {
    return "암호화된 압축파일은 지원하지 않습니다.";
  }
  if (error instanceof Error && /7z.*memory/i.test(error.message)) {
    return "이 7z 파일은 압축을 푸는 데 필요한 메모리가 너무 큽니다.";
  }
  if (
    error instanceof Error &&
    /multi-volume|volume archive|multi-part/i.test(error.message)
  ) {
    return "분할 RAR 압축파일은 지원하지 않습니다.";
  }
  return fallback;
}

async function openDirectory(): Promise<void> {
  pendingFolderRefresh = undefined;
  if (!window.showDirectoryPicker) {
    folderInput.value?.click();
    return;
  }

  try {
    const handle = await window.showDirectoryPicker();
    loadingMessage.value = "폴더의 파일 목록을 읽는 중입니다...";
    loading.value = true;
    const loadedDirectory = await loadDirectoryHandle(handle);
    await useCollection(loadedDirectory.collection, {
      directoryHandle: handle,
      directoryHandles: loadedDirectory.handles,
    });
  } catch (error) {
    const message = describeError(
      error,
      "폴더를 읽지 못했습니다. 접근 권한을 확인해주세요.",
    );
    if (message) showError(message);
  } finally {
    loading.value = false;
  }
}

async function handleFolderSelection(event: Event): Promise<void> {
  const input = event.currentTarget;
  if (!(input instanceof HTMLInputElement) || !input.files?.length) return;

  loadingMessage.value = "폴더의 파일 목록을 읽는 중입니다...";
  loading.value = true;
  try {
    const nextCollection = loadSelectedFiles([...input.files]);
    const restore =
      nextCollection.name === collection.value?.name
        ? pendingFolderRefresh
        : undefined;
    pendingFolderRefresh = undefined;
    await useCollection(nextCollection, { restore });
    if (!nextCollection.items.length)
      showError("지원하는 파일이 없는 폴더입니다.");
  } finally {
    loading.value = false;
    input.value = "";
  }
}

function getCollectionRestoreState(): CollectionRestoreState {
  const outerArchiveItem = archiveOuterItemId.value
    ? collection.value?.items.find(
        (item) => item.id === archiveOuterItemId.value,
      )
    : undefined;

  return {
    directoryPath: selectedDirectory.value,
    itemPath: outerArchiveItem?.path ?? selectedBrowserItem.value?.path,
    checkedKindsByPath: new Map(
      archiveBrowsing.value
        ? []
        : checkedItems.value.map((item) => [item.path, item.kind] as const),
    ),
  };
}

async function refreshCollection(): Promise<void> {
  if (loading.value || !collection.value || !canRefreshCollection.value) return;

  const restore = getCollectionRestoreState();
  const handle = currentDirectoryHandle.value;
  if (!handle) {
    pendingFolderRefresh = restore;
    folderInput.value?.click();
    return;
  }

  loadingMessage.value = "현재 폴더의 파일 목록을 새로고침하는 중입니다...";
  loading.value = true;
  try {
    const loadedDirectory = await loadDirectoryHandle(handle);
    await useCollection(loadedDirectory.collection, {
      directoryHandle: handle,
      directoryHandles: loadedDirectory.handles,
      restore,
    });
  } catch (error) {
    const message = describeError(
      error,
      "파일 목록을 새로고침하지 못했습니다. 폴더 접근 권한을 확인해주세요.",
    );
    if (message) showError(message);
  } finally {
    loading.value = false;
  }
}

async function handleFileSelection(event: Event): Promise<void> {
  const input = event.currentTarget;
  if (!(input instanceof HTMLInputElement) || !input.files?.length) return;

  const selected = loadSelectedFiles([...input.files]);
  input.value = "";
  await useCollection(selected);
  const [item] = selected.items;
  if (
    selected.items.length === 1 &&
    (item.kind === "pdf" || isPlayableItem(item) || isArchiveMediaItem(item))
  ) {
    openViewer(item.id);
  }
}

async function openArchiveFile(file: File): Promise<void> {
  const nextCollection = loadSelectedFiles([file]);
  await useCollection(nextCollection);
  const archiveItem = nextCollection.items[0];
  if (archiveItem) await enterArchiveBrowser(archiveItem);
}

interface DroppedFileSystemHandles {
  directories: FileSystemDirectoryHandle[];
  files: Map<string, FileSystemFileHandle>;
}

async function getDroppedFileSystemHandles(
  dataTransfer: DataTransfer,
): Promise<DroppedFileSystemHandles> {
  const handleRequests = [...dataTransfer.items]
    .filter((item) => item.kind === "file" && item.getAsFileSystemHandle)
    .map((item) => ({
      file: item.getAsFile(),
      handle: item.getAsFileSystemHandle?.(),
    }));
  const entries = await Promise.all(
    handleRequests.map(async ({ file, handle }) => ({
      file,
      handle: await handle,
    })),
  );
  const directories: FileSystemDirectoryHandle[] = [];
  const files = new Map<string, FileSystemFileHandle>();

  for (const { file, handle } of entries) {
    if (handle?.kind === "directory") directories.push(handle);
    else if (file && handle?.kind === "file") {
      files.set(getFileHandleLookupKey(file), handle);
    }
  }

  return { directories, files };
}

async function handleDrop(event: DragEvent): Promise<void> {
  dragDepth = 0;
  dragActive.value = false;
  if (
    archiveExtractionActive.value ||
    imageConversion.value ||
    textSearchItems.value ||
    fileInfo.value ||
    playbackItem.value
  )
    return;
  const dataTransfer = event.dataTransfer;
  if (!dataTransfer) return;
  const files = [...dataTransfer.files];
  let droppedHandles!: DroppedFileSystemHandles;

  try {
    droppedHandles = await getDroppedFileSystemHandles(dataTransfer);
    if (droppedHandles.directories.length > 1) {
      showError("폴더는 한 번에 하나씩 놓아주세요.");
      return;
    }
    if (droppedHandles.directories[0]) {
      const handle = droppedHandles.directories[0];
      loadingMessage.value = `${handle.name} 폴더의 파일 목록을 읽는 중입니다...`;
      loading.value = true;
      const loadedDirectory = await loadDirectoryHandle(handle);
      await useCollection(loadedDirectory.collection, {
        directoryHandle: handle,
        directoryHandles: loadedDirectory.handles,
      });
      return;
    }
  } catch (error) {
    const message = describeError(
      error,
      "놓은 폴더를 읽지 못했습니다. 접근 권한을 확인해주세요.",
    );
    if (message) showError(message);
    return;
  } finally {
    loading.value = false;
  }

  if (!files.length) return;

  if (files.length === 1 && isArchiveFileName(files[0].name)) {
    await openArchiveFile(files[0]);
    return;
  }

  const nextCollection = loadSelectedFiles(files, droppedHandles.files);
  if (!nextCollection.items.length) {
    showError("이미지, 텍스트, PDF, 음악, 동영상 또는 압축파일을 놓아주세요.");
    return;
  }
  await useCollection(nextCollection);

  const droppedItem = nextCollection.items[0];
  if (files.length === 1) openViewer(droppedItem.id);
}

function handleDragEnter(event: DragEvent): void {
  if (
    archiveExtractionActive.value ||
    imageConversion.value ||
    textSearchItems.value ||
    fileInfo.value ||
    playbackItem.value
  )
    return;
  if (!event.dataTransfer?.types.includes("Files")) return;
  dragDepth += 1;
  dragActive.value = true;
}

function handleDragLeave(): void {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dragActive.value = false;
}

async function selectDirectory(
  path: string,
  preferredItemId?: string,
): Promise<void> {
  const requestId = ++directoryNavigationRequest;
  cancelArchiveOpen();
  if (archiveBrowsing.value) leaveArchiveBrowser();
  browserTreeNodeId.value = undefined;
  cancelArchivePreview();
  selectedDirectory.value = path;
  selectedItemId.value = undefined;
  await ensureDirectoryPathLoaded(path);
  if (
    requestId !== directoryNavigationRequest ||
    selectedDirectory.value !== path
  )
    return;

  const hasPreferredItem = folderBrowserItems.value.some(
    (item) => item.id === preferredItemId,
  );
  selectedItemId.value = hasPreferredItem
    ? preferredItemId
    : folderBrowserItems.value[0]?.id;
  if (hasPreferredItem) browserTreeNodeId.value = preferredItemId;
  if (selectedItem.value) void ensureDimensions(selectedItem.value);
}

function selectArchiveDirectory(path: string, preferredItemId?: string): void {
  const index = archiveIndex.value;
  if (!index || !findDirectoryNode(index.tree, path)) return;

  browserTreeNodeId.value = undefined;
  cancelArchivePreview();
  selectedArchiveDirectory.value = path;
  const hasPreferredItem = archiveBrowserItems.value.some(
    (item) => item.id === preferredItemId,
  );
  archiveSelectedItemId.value = hasPreferredItem
    ? preferredItemId
    : archiveBrowserItems.value[0]?.id;
  if (hasPreferredItem && preferredItemId?.startsWith("archive-folder:")) {
    const outerItemId = archiveOuterItemId.value;
    const treePath = preferredItemId.slice(
      `archive-folder:${outerItemId}:`.length,
    );
    browserTreeNodeId.value = `archive-directory:${outerItemId}:${treePath}`;
  }
}

async function selectTreeNode(node: MediaDirectoryNode): Promise<void> {
  if (node.kind === "folder") {
    await selectDirectory(node.path);
    return;
  }

  pendingTreeNodeId.value = node.id;

  try {
    const archiveItemId = node.archiveItemId;
    const archiveItem = collection.value?.items.find(
      (item) => item.id === archiveItemId,
    );
    if (!archiveItem || archiveItem.kind !== "archive") return;

    if (!archiveBrowsing.value || archiveOuterItemId.value !== archiveItem.id) {
      await enterArchiveBrowser(archiveItem);
    }
    if (!archiveBrowsing.value || archiveOuterItemId.value !== archiveItem.id)
      return;

    selectArchiveDirectory(node.kind === "archive-directory" ? node.path : "");
  } finally {
    if (pendingTreeNodeId.value === node.id)
      pendingTreeNodeId.value = undefined;
  }
}

function expandTreeNode(node: MediaDirectoryNode): void {
  if (node.kind === "folder") void ensureFolderLoaded(node);
}

function selectItem(id: string): void {
  selectedItemId.value = id;
  if (selectedItem.value) void ensureDimensions(selectedItem.value);
}

function selectBrowserItem(id: string, extendRange?: boolean): void {
  if (showCheckboxes.value && extendRange !== undefined) {
    if (extendRange) checkItemRange(id);
    else checkAnchorId = id;
  }
  if (archiveBrowsing.value) {
    archiveSelectedItemId.value = id;
    const item = browserItems.value.find((candidate) => candidate.id === id);
    const outerItemId = archiveOuterItemId.value;
    if (outerItemId && item) {
      const treePath =
        item.kind === "folder"
          ? (item.navigationPath ?? "")
          : selectedArchiveDirectory.value;
      browserTreeNodeId.value = treePath
        ? `archive-directory:${outerItemId}:${treePath}`
        : `archive:${outerItemId}`;
    }
    if (item?.kind === "archive-entry" || item?.kind === "archive-text-entry") {
      scheduleArchivePreview(item);
    } else cancelArchivePreview();
    return;
  }

  cancelArchivePreview();
  selectItem(id);
  const item = browserItems.value.find((candidate) => candidate.id === id);
  if (!item) return;
  if (item.kind === "archive") {
    browserTreeNodeId.value = `archive:${item.id}`;
  } else if (item.kind === "folder") {
    browserTreeNodeId.value = `folder:${item.navigationPath ?? ""}`;
  } else if (item.kind === "folder-parent") {
    browserTreeNodeId.value = `folder:${selectedDirectory.value}`;
  } else {
    browserTreeNodeId.value = `folder:${selectedDirectory.value}`;
  }
}

function openFolderImage(item: MediaItem, slideshow: boolean): void {
  const images = browserItems.value.filter(isImageMediaItem);
  if (!images.some((image) => image.id === item.id)) return;

  viewerSource.value = "folder";
  viewerItems.value = images;
  viewerCurrentId.value = item.id;
  selectedItemId.value = item.id;
  initialSlideshow.value = slideshow;
  viewerOpen.value = true;
}

async function refreshViewerImage(item: MediaItem): Promise<boolean> {
  const activeCollection = collection.value;
  const index = archiveIndex.value;
  const navigationRequest = archiveExtractionRequest;
  try {
    const directoryHandle =
      item.kind === "image"
        ? directoryHandleCache.get(item.directoryPath)
        : undefined;
    const fileHandle = directoryHandle
      ? await directoryHandle.getFileHandle(item.name)
      : item.fileHandle;
    const sourceFile =
      item.kind === "archive-entry" && index
        ? await extractArchiveEntry(index, item)
        : fileHandle
          ? await fileHandle.getFile()
          : item.file;
    // Read fresh bytes before displaying them; do not keep a file-backed snapshot
    // that can become invalid when an external editor replaces the source file.
    const file = new File([await sourceFile.arrayBuffer()], sourceFile.name, {
      type: sourceFile.type,
      lastModified: sourceFile.lastModified,
    });
    if (
      !viewerOpen.value ||
      viewerCurrentId.value !== item.id ||
      collection.value !== activeCollection ||
      archiveIndex.value !== index ||
      archiveExtractionRequest !== navigationRequest
    )
      return false;

    item.fileHandle = fileHandle;
    item.file = file;
    item.size = file.size;
    item.lastModified = file.lastModified;
    item.width = undefined;
    item.height = undefined;
    if (item.kind === "archive-entry") {
      archiveEntryFiles.set(item.id, file);
      touchArchiveCache(item.id);
    }
    return true;
  } catch (error) {
    if (viewerOpen.value && viewerCurrentId.value === item.id) {
      showError(
        describeError(
          error,
          "이미지를 다시 읽지 못했습니다. 파일과 접근 권한을 확인해주세요.",
        ),
      );
    }
    return false;
  }
}

function openTextViewer(
  item: MediaItem,
  location?: { line: number; query: string },
): void {
  if (item.kind !== "text") return;
  closeViewer();
  textSearchLocation.value = location;
  textViewerItem.value = item;
  selectedItemId.value = item.id;
}

function closeTextViewer(): void {
  textViewerItem.value = undefined;
  textSearchLocation.value = undefined;
}

function handleTextFileSaved(itemId: string, file: File): void {
  const items = collection.value?.items;
  const itemIndex = items?.findIndex((item) => item.id === itemId) ?? -1;
  if (!items || itemIndex < 0) return;

  const updatedItem: MediaItem = {
    ...items[itemIndex],
    file,
    size: file.size,
    lastModified: file.lastModified,
  };
  items[itemIndex] = updatedItem;
  if (textViewerItem.value?.id === itemId) textViewerItem.value = updatedItem;
  if (textSearchItems.value) {
    textSearchItems.value = textSearchItems.value.map((item) =>
      item.id === itemId ? updatedItem : item,
    );
  }
}

async function enterArchiveBrowser(item: MediaItem): Promise<void> {
  closeViewer();
  closeTextViewer();
  if (archiveBrowsing.value) disposeArchiveBrowser();

  const request = Symbol();
  pendingArchiveOpen = request;
  loadingMessage.value = `${item.name} 파일 목록을 읽는 중입니다...`;
  loading.value = true;

  let index: ArchiveIndex | undefined;
  let adopted = false;
  try {
    index = await loadArchiveIndex(item.file);
    if (pendingArchiveOpen !== request) return;
    index.items.sort((left, right) => naturalCompare(left.path, right.path));
    syncArchiveTree(item, index);

    const archiveTreeNodeId = `archive:${item.id}`;
    if (requestedExpandedTreeNodeId.value === archiveTreeNodeId) {
      requestedExpandedTreeNodeId.value = undefined;
      await nextTick();
      if (pendingArchiveOpen !== request) return;
      requestedExpandedTreeNodeId.value = archiveTreeNodeId;
    }

    if (!index.items.length) {
      const nestedArchiveCount = index.nestedArchivePaths.length;
      if (nestedArchiveCount === 1) {
        const nestedArchivePath = index.nestedArchivePaths[0];
        showError(
          `압축파일 안에 "${nestedArchivePath}"이 들어 있습니다. ` +
            "중첩 압축은 지원하지 않으므로 바깥 압축을 풀고 내부 압축파일을 직접 열어주세요.",
        );
      } else if (nestedArchiveCount > 1) {
        showError(
          `압축파일 안에 다른 압축파일 ${nestedArchiveCount}개가 들어 있습니다. ` +
            "중첩 압축은 지원하지 않으므로 바깥 압축을 풀고 내부 압축파일을 직접 열어주세요.",
        );
      } else {
        showError("압축파일은 정상이지만 WebSee에서 지원하는 파일이 없습니다.");
      }
      return;
    }

    selectedItemId.value = item.id;
    archiveOuterItemId.value = item.id;
    selectedArchiveDirectory.value = "";
    archiveIndex.value = index;
    adopted = true;
    archiveSelectedItemId.value = archiveParentItem.value?.id;
    startArchiveIndexing(archiveIndex.value);
  } catch (error) {
    if (pendingArchiveOpen !== request) return;
    const message = describeError(
      error,
      "압축파일을 열지 못했습니다. 파일이 손상되지 않았는지 확인해주세요.",
    );
    if (message) showError(message);
  } finally {
    if (!adopted && index?.format === "7z") index.release();
    if (pendingArchiveOpen === request) cancelArchiveOpen();
  }
}

function touchArchiveCache(id: string): void {
  const existingIndex = archiveEntryCacheOrder.indexOf(id);
  if (existingIndex >= 0) archiveEntryCacheOrder.splice(existingIndex, 1);
  archiveEntryCacheOrder.push(id);
}

function cancelArchivePreview(clearReadyItem = true): void {
  archivePreviewRequest += 1;
  if (archivePreviewTimer !== undefined)
    window.clearTimeout(archivePreviewTimer);
  archivePreviewTimer = undefined;
  archivePreviewLoading.value = false;
  if (clearReadyItem) archivePreviewItemId.value = undefined;
}

function scheduleArchivePreview(item: MediaItem): void {
  cancelArchivePreview();

  const cachedFile = archiveEntryFiles.get(item.id);
  if (cachedFile) {
    item.file = cachedFile;
    touchArchiveCache(item.id);
    archivePreviewItemId.value = item.id;
    return;
  }

  const requestId = archivePreviewRequest;
  archivePreviewLoading.value = true;
  archivePreviewTimer = window.setTimeout(() => {
    archivePreviewTimer = undefined;
    void prepareArchivePreview(item, requestId);
  }, 160);
}

async function prepareArchivePreview(
  item: MediaItem,
  requestId: number,
): Promise<void> {
  const index = archiveIndex.value;
  if (
    !index ||
    (item.kind !== "archive-entry" && item.kind !== "archive-text-entry")
  )
    return;

  try {
    const file = await getArchiveEntryFile(index, item);
    if (
      requestId !== archivePreviewRequest ||
      archiveIndex.value !== index ||
      archiveSelectedItemId.value !== item.id
    )
      return;

    cacheArchiveEntry(index, item, file);
    archivePreviewItemId.value = item.id;
  } catch (error) {
    if (requestId !== archivePreviewRequest) return;
    const message = describeError(
      error,
      "압축파일 안의 미리보기를 만들지 못했습니다.",
    );
    if (message) showError(message);
  } finally {
    if (requestId === archivePreviewRequest)
      archivePreviewLoading.value = false;
  }
}

async function getArchiveEntryFile(
  index: ArchiveIndex,
  item: MediaItem,
): Promise<File> {
  const cached = archiveEntryFiles.get(item.id);
  if (cached) {
    touchArchiveCache(item.id);
    return cached;
  }

  const existingRequest = archiveEntryRequests.get(item.id);
  if (existingRequest) return existingRequest;

  const request = extractArchiveEntry(index, item);
  archiveEntryRequests.set(item.id, request);

  try {
    return await request;
  } finally {
    if (archiveEntryRequests.get(item.id) === request)
      archiveEntryRequests.delete(item.id);
  }
}

function getNextArchiveIndexingItem(
  index: ArchiveIndex,
  pendingIds: ReadonlySet<string>,
): MediaItem | undefined {
  if (index.format === "7z") {
    // Follow archive order within the viewport to avoid rewinding a solid block.
    let first: MediaItem | undefined;
    for (const item of sevenZipViewport.value) {
      if (!pendingIds.has(item.id) || item.archiveEntryIndex === undefined)
        continue;
      if (item.archiveEntryIndex < (first?.archiveEntryIndex ?? Infinity))
        first = item;
    }
    return first;
  }
  const currentDirectoryItem = archiveDirectoryItems.value.find((item) =>
    pendingIds.has(item.id),
  );
  return (
    currentDirectoryItem ?? index.items.find((item) => pendingIds.has(item.id))
  );
}

async function processArchiveIndexing(
  index: ArchiveIndex,
  runId: number,
  pendingIds: Set<string>,
): Promise<void> {
  while (
    pendingIds.size &&
    archiveIndexingRun === runId &&
    archiveIndex.value === index
  ) {
    const item = getNextArchiveIndexingItem(index, pendingIds);
    if (!item) break;

    try {
      if (item.size > ARCHIVE_AUTO_PREVIEW_MAX_ENTRY_SIZE) {
        throw new Error(
          "Archive entry is too large for background thumbnailing.",
        );
      }
      const file = await getArchiveEntryFile(index, item);
      const thumbnail = await createImageThumbnail(file);
      if (archiveIndexingRun !== runId || archiveIndex.value !== index) return;

      item.width = thumbnail.width;
      item.height = thumbnail.height;
      const previousUrl = archiveThumbnailUrls.get(item.id);
      if (previousUrl) URL.revokeObjectURL(previousUrl);
      archiveThumbnailUrls.set(item.id, URL.createObjectURL(thumbnail.blob));
    } catch {
      // An unreadable image should not stop metadata indexing for the remaining archive entries.
    } finally {
      pendingIds.delete(item.id);
      if (archiveIndexingRun === runId && archiveIndex.value === index) {
        archiveIndexingCompleted.value =
          archiveIndexingTotal.value - pendingIds.size;
      }
    }

    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
  }

  if (archiveIndexingRun === runId && archiveIndex.value === index) {
    archiveIndexing.value = false;
  }
}

function startArchiveIndexing(index: ArchiveIndex): void {
  pendingThumbnailIds = new Set(
    index.items
      .filter((item) => item.kind === "archive-entry")
      .map((item) => item.id),
  );
  const imageCount = pendingThumbnailIds.size;
  const runId = ++archiveIndexingRun;
  archiveIndexingCompleted.value = 0;
  archiveIndexingTotal.value = imageCount;
  archiveIndexing.value = imageCount > 0;
  if (archiveIndexing.value)
    void processArchiveIndexing(index, runId, pendingThumbnailIds);
}

watch(
  sevenZipViewport,
  (items) => {
    const index = archiveIndex.value;
    if (index?.format !== "7z" || archiveIndexing.value) return;
    if (!items.some((item) => pendingThumbnailIds.has(item.id))) return;
    archiveIndexing.value = true;
    void processArchiveIndexing(index, archiveIndexingRun, pendingThumbnailIds);
  },
  { flush: "post" },
);

function cacheArchiveEntry(
  index: ArchiveIndex,
  item: MediaItem,
  file: File,
): void {
  item.file = file;
  archiveEntryFiles.set(item.id, file);
  touchArchiveCache(item.id);
  void ensureDimensions(item);

  while (archiveEntryCacheOrder.length > ARCHIVE_ENTRY_CACHE_LIMIT) {
    const evictIndex = archiveEntryCacheOrder.findIndex(
      (id) =>
        id !== item.id &&
        id !== viewerCurrentId.value &&
        id !== textViewerItem.value?.id,
    );
    if (evictIndex < 0) break;

    const [evictedId] = archiveEntryCacheOrder.splice(evictIndex, 1);
    const evictedItem = index.items.find(
      (candidate) => candidate.id === evictedId,
    );
    if (evictedItem) {
      revokeItems([evictedItem]);
      evictedItem.file = index.archiveFile;
    }
    archiveEntryFiles.delete(evictedId);
  }
}

async function openArchiveEntry(item: MediaItem): Promise<void> {
  const index = archiveIndex.value;
  if (!index || item.kind !== "archive-entry") return;

  cancelArchivePreview();
  const requestId = ++archiveExtractionRequest;
  const previousSelectedId = archiveSelectedItemId.value;
  archiveSelectedItemId.value = item.id;
  loadingMessage.value = `${item.name} 이미지를 여는 중입니다...`;
  loading.value = true;

  try {
    const file = await getArchiveEntryFile(index, item);
    if (requestId !== archiveExtractionRequest || archiveIndex.value !== index)
      return;

    cacheArchiveEntry(index, item, file);
    archivePreviewItemId.value = item.id;
    viewerSource.value = "archive";
    viewerItems.value = browserItems.value.filter(
      (candidate) => candidate.kind === "archive-entry",
    );
    viewerCurrentId.value = item.id;
    initialSlideshow.value = false;
    viewerOpen.value = true;
  } catch (error) {
    if (requestId !== archiveExtractionRequest) return;
    archiveSelectedItemId.value = previousSelectedId;
    const message = describeError(
      error,
      "압축파일 안의 이미지를 열지 못했습니다.",
    );
    if (message) showError(message);
  } finally {
    if (requestId === archiveExtractionRequest) loading.value = false;
  }
}

async function openArchiveTextEntry(
  item: MediaItem,
  location?: { line: number; query: string },
): Promise<void> {
  const index = archiveIndex.value;
  if (!index || item.kind !== "archive-text-entry") return;

  closeViewer();
  closeTextViewer();
  cancelArchivePreview();
  const requestId = ++archiveExtractionRequest;
  const previousSelectedId = archiveSelectedItemId.value;
  archiveSelectedItemId.value = item.id;
  loadingMessage.value = `${item.name} 텍스트를 여는 중입니다...`;
  loading.value = true;

  try {
    const file = await getArchiveEntryFile(index, item);
    if (requestId !== archiveExtractionRequest || archiveIndex.value !== index)
      return;

    cacheArchiveEntry(index, item, file);
    archivePreviewItemId.value = item.id;
    textSearchLocation.value = location;
    textViewerItem.value = item;
  } catch (error) {
    if (requestId !== archiveExtractionRequest) return;
    archiveSelectedItemId.value = previousSelectedId;
    const message = describeError(
      error,
      "압축파일 안의 텍스트를 열지 못했습니다.",
    );
    if (message) showError(message);
  } finally {
    if (requestId === archiveExtractionRequest) loading.value = false;
  }
}

async function loadItemFile(item: MediaItem): Promise<File> {
  const index = archiveIndex.value;
  return index && item.archiveEntryPath
    ? getArchiveEntryFile(index, item)
    : item.file;
}

function openViewer(id?: string, slideshow = false): void {
  const targetId =
    id ?? selectedBrowserItem.value?.id ?? browserItems.value[0]?.id;
  if (!targetId) return;

  const item = browserItems.value.find(
    (candidate) => candidate.id === targetId,
  );
  if (!item) return;
  if (item.kind === "pdf") {
    void openPdfInNewTab(item.name, () =>
      item.fileHandle ? item.fileHandle.getFile() : loadItemFile(item),
    ).catch((error: Error) => showError(error.message));
    return;
  }
  if (item.kind === "unsupported") {
    showFileInfo([item]);
    return;
  }

  if (item.kind === "folder") {
    if (archiveBrowsing.value) {
      const outerItemId = archiveOuterItemId.value;
      requestedExpandedTreeNodeId.value = outerItemId
        ? `archive-directory:${outerItemId}:${item.navigationPath ?? ""}`
        : undefined;
      selectArchiveDirectory(item.navigationPath ?? "");
    } else {
      requestedExpandedTreeNodeId.value = `folder:${item.navigationPath ?? ""}`;
      selectDirectory(item.navigationPath ?? "");
    }
    return;
  }

  if (item.kind === "folder-parent") {
    const previousPath = selectedDirectory.value;
    selectDirectory(item.navigationPath ?? "", `folder:${previousPath}`);
    return;
  }

  if (item.kind === "archive-parent") {
    if (selectedArchiveDirectory.value) {
      const previousPath = selectedArchiveDirectory.value;
      const outerItemId = archiveOuterItemId.value;
      selectArchiveDirectory(
        item.navigationPath ?? "",
        outerItemId
          ? `archive-folder:${outerItemId}:${previousPath}`
          : undefined,
      );
    } else {
      leaveArchiveBrowser();
    }
    return;
  }

  if (item.kind === "archive-entry") {
    void openArchiveEntry(item);
    return;
  }

  if (item.kind === "archive-text-entry") {
    void openArchiveTextEntry(item);
    return;
  }

  if (isPlayableItem(item)) {
    // Return focus to the list on close without reselecting the original track.
    document.activeElement
      ?.closest<HTMLElement>(".file-list, .thumbnail-grid")
      ?.focus({ preventScroll: true });
    playbackQueue.value = [];
    playItem(item);
    return;
  }

  if (item.kind === "text") {
    openTextViewer(item);
    return;
  }

  if (isArchiveMediaItem(item)) {
    requestedExpandedTreeNodeId.value = `archive:${item.id}`;
    void enterArchiveBrowser(item);
    return;
  }

  openFolderImage(item, slideshow);
}

function selectViewerItem(id: string): void {
  if (viewerSource.value === "archive") {
    const item = archiveItems.value.find((candidate) => candidate.id === id);
    if (item) void openArchiveEntry(item);
    return;
  }

  viewerCurrentId.value = id;
  selectItem(id);
}

function closeViewer(): void {
  if (viewerSource.value === "archive") {
    archiveExtractionRequest += 1;
    loading.value = false;
  }

  if (viewerSource.value === "archive" && viewerCurrentId.value) {
    archiveSelectedItemId.value = viewerCurrentId.value;
  }

  viewerOpen.value = false;
  initialSlideshow.value = false;
  viewerItems.value = [];
  viewerCurrentId.value = undefined;
  viewerSource.value = "folder";
}

function updateDimensions(
  item: MediaItem,
  width: number,
  height: number,
): void {
  if (item.kind !== "image" && item.kind !== "archive-entry") return;
  item.width = width;
  item.height = height;
}

function requestDimensions(item: MediaItem): void {
  if (item.kind === "image") void ensureDimensions(item);
}

function showFileInfo(items: MediaItem[] = selectedFiles.value): void {
  if (items.length)
    fileInfo.value = {
      items,
      path: items.length === 1 ? statusPathFor(items[0]) : undefined,
    };
}

function openSearchResult(item: MediaItem, line: number, query: string): void {
  if (item.kind === "archive-text-entry")
    void openArchiveTextEntry(item, { line, query });
  else openTextViewer(item, { line, query });
}

function playItem(item: PlayableItem): void {
  selectBrowserItem(item.id);
  playbackItem.value = item;
}

function playCheckedMedia(): void {
  const queue = checkedMediaItems.value;
  if (!queue.length) return;
  playbackQueue.value = queue;
  playItem(queue[0]);
}

function closePlayback(): void {
  playbackItem.value = undefined;
  playbackQueue.value = [];
}

function showImageConversion(selection = conversionSelection.value): void {
  if (!selection.items.length) return;
  imageConversion.value = selection;
  if (selection.items.length === 1) void ensureDimensions(selection.items[0]);
}

async function extractSelectedArchives(): Promise<void> {
  const items = archivesToExtract.value;
  if (!items.length || archiveExtractionActive.value) return;
  if (!window.showDirectoryPicker) {
    showError("이 브라우저에서는 압축을 풀 폴더를 선택할 수 없습니다.");
    return;
  }
  pickingExtractionFolder.value = true;
  try {
    const destination = await window.showDirectoryPicker({
      id: "websee-archive-output",
      mode: "readwrite",
    });
    archiveExtraction.value = { items, destination };
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "AbortError")) {
      showError(
        "저장 폴더를 열지 못했습니다. 폴더에 쓸 수 있는지 확인해주세요.",
      );
    }
  } finally {
    pickingExtractionFolder.value = false;
  }
}

async function syncSavedImages(
  activeCollection: MediaCollection,
  parent: MediaDirectoryNode,
  handles: readonly FileSystemFileHandle[],
): Promise<void> {
  const images: MediaItem[] = [];
  let readFailed = false;
  for (const handle of handles) {
    if (collection.value !== activeCollection) return;
    if (!isImageFileName(handle.name)) continue;
    try {
      const file = await handle.getFile();
      const path = parent.path ? `${parent.path}/${file.name}` : file.name;
      images.push(createMediaItem(file, path, "", handle));
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "NotFoundError"))
        readFailed = true;
    }
  }
  if (collection.value !== activeCollection) return;

  const items = activeCollection.items;
  const indices = new Map(items.map((item, index) => [item.path, index]));
  for (const image of images) {
    const index = indices.get(image.path);
    if (index === undefined) {
      indices.set(image.path, items.length);
      items.push(image);
      parent.directCount++;
    } else {
      const previous = items[index];
      revokeItems([previous]);
      items[index] = image;
      if (checkedItemIds.delete(previous.id)) checkedItemIds.add(image.id);
      if (selectedItemId.value === previous.id) selectedItemId.value = image.id;
    }
  }
  if (readFailed)
    showError(
      "저장한 이미지 일부를 목록에 표시하지 못했습니다. 새로고침해 주세요.",
    );
}

async function syncDirectoryOutputs(
  destination: FileSystemHandle,
  outputs:
    | { folders: readonly string[] }
    | { files: readonly FileSystemFileHandle[] },
): Promise<void> {
  const root = currentDirectoryHandle.value;
  const activeCollection = collection.value;
  if (!root || !activeCollection) return;

  try {
    const parts = await root.resolve(destination);
    if (!parts || collection.value !== activeCollection) return;
    if (destination.kind === "file") parts.pop();

    let parent = activeCollection.tree;
    let newNames = "folders" in outputs ? outputs.folders : [];
    for (const part of parts) {
      const child = parent.children.find(
        (node) => node.kind === "folder" && node.name === part,
      );
      if (!child) {
        // A destination created in the picker may itself be new to the tree.
        newNames = [part];
        break;
      }
      parent = child;
    }

    if (parent.loading) await directoryLoadRequests.get(parent.path);
    const handle = directoryHandleCache.get(parent.path);
    if (!parent.loaded || !handle || collection.value !== activeCollection)
      return;
    if (!newNames.length && "files" in outputs) {
      await syncSavedImages(activeCollection, parent, outputs.files);
      return;
    }
    const folders = await readNewFolderChildren(parent, handle, newNames);
    if (!folders.length || collection.value !== activeCollection) return;

    const existing = new Set(parent.children.map((node) => node.id));
    for (const { node, handle: childHandle } of folders) {
      if (existing.has(node.id)) continue;
      directoryHandleCache.set(node.path, childHandle);
      parent.children.push(node);
    }
    parent.children.sort(compareDirectoryNodes);
    parent.expandable = true;
  } catch {
    if (collection.value === activeCollection)
      showError(
        "저장 결과를 폴더 목록에 반영하지 못했습니다. 새로고침해 주세요.",
      );
  }
}

function handleExtractedFolders(
  destination: FileSystemDirectoryHandle,
  folders: readonly string[],
): void {
  void syncDirectoryOutputs(destination, { folders });
}

function handleSavedImages(
  files: readonly FileSystemFileHandle[],
  directory?: FileSystemDirectoryHandle,
): void {
  if (files.length) void syncDirectoryOutputs(directory ?? files[0], { files });
}

function recordPlaybackMetadata(
  item: PlayableItem,
  media: HTMLMediaElement,
): void {
  setMediaDuration(item, media.duration);
  if (
    media instanceof HTMLVideoElement &&
    media.videoWidth &&
    media.videoHeight
  ) {
    item.width = media.videoWidth;
    item.height = media.videoHeight;
  }
}

function getTranslationSidecarTarget(
  item: MediaItem,
): TranslationSidecarTarget | undefined {
  if (item.kind === "image") {
    const directoryHandle = directoryHandleCache.get(item.directoryPath);
    return directoryHandle ? { directoryHandle, sourceItem: item } : undefined;
  }

  if (item.kind !== "archive-entry") return undefined;
  const sourceItem = currentArchiveItem.value;
  if (!sourceItem) return undefined;
  const directoryHandle = directoryHandleCache.get(sourceItem.directoryPath);
  return directoryHandle
    ? { directoryHandle, sourceItem, archiveEntryPath: item.path }
    : undefined;
}

function getTranslationSourceItem(item: MediaItem): MediaItem | undefined {
  if (item.kind === "image") return item;
  return item.kind === "archive-entry" ? currentArchiveItem.value : undefined;
}

async function requestDraggedTranslationDirectory(
  item: MediaItem,
): Promise<void> {
  const sourceItem = getTranslationSourceItem(item);
  const picker = window.showDirectoryPicker?.bind(window) as
    | TranslationDirectoryPicker
    | undefined;
  if (!sourceItem?.fileHandle || !picker) return;

  try {
    const directoryHandle = await pickTranslationSourceDirectory(
      sourceItem,
      picker,
    );
    if (directoryHandle)
      directoryHandleCache.set(sourceItem.directoryPath, directoryHandle);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return;
    if (error instanceof TranslationSourceDirectoryMismatchError) {
      showError("드래그한 원본 파일이 들어 있는 폴더를 선택해주세요.");
      return;
    }
    showError("원본 폴더를 열지 못했습니다. 폴더 접근 권한을 확인해주세요.");
  }
}

async function loadSavedTranslation(
  item: MediaItem,
): Promise<ImageTranslationResult | undefined> {
  const target = getTranslationSidecarTarget(item);
  return target ? await loadTranslationSidecar(target, item) : undefined;
}

async function prepareTranslationPersistence(
  item: MediaItem,
): Promise<boolean> {
  let target = getTranslationSidecarTarget(item);
  if (!target) {
    await requestDraggedTranslationDirectory(item);
    target = getTranslationSidecarTarget(item);
  }
  return target ? await requestTranslationSidecarPermission(target) : false;
}

async function saveTranslation(
  item: MediaItem,
  result: ImageTranslationResult,
): Promise<void> {
  const target = getTranslationSidecarTarget(item);
  if (!target) throw new Error("번역 결과를 저장할 원본 폴더 핸들이 없습니다.");
  await saveTranslationSidecar(target, item, result);
}

async function deleteSavedTranslation(item: MediaItem): Promise<boolean> {
  const target = getTranslationSidecarTarget(item);
  if (!target) return false;
  if (!(await requestTranslationSidecarPermission(target))) {
    throw new Error("번역 결과를 삭제하려면 원본 폴더 쓰기 권한이 필요합니다.");
  }
  return await deleteTranslationSidecar(target);
}

function createCurrentBatchTranslationRun(options: BatchTranslationOptions) {
  const directoryHandle = batchDirectoryHandle.value;
  const items = batchTargetItems.value;
  if (!directoryHandle || !items.length) return undefined;
  const archive = currentArchiveItem.value;

  return createBatchTranslationRun({
    directoryHandle,
    folderLabel: batchFolderLabel.value,
    items,
    selectedArchiveEntries:
      archive && checkedItemIds.size
        ? { archive, entryIds: checkedItemIds }
        : undefined,
    translationOptions: options,
  });
}

function batchTranslationContextMatchesCurrentFolder(): boolean {
  return Boolean(
    batchTranslationContext &&
    batchTranslationContext.collection === collection.value &&
    batchTranslationContext.directoryPath === batchDirectoryPath.value,
  );
}

function showBatchTranslationDialog(): void {
  if (
    !batchTranslationActive.value &&
    batchTranslationContext &&
    !batchTranslationContextMatchesCurrentFolder()
  ) {
    resetBatchTranslation();
    batchTranslationContext = undefined;
  }
  batchTranslationDialogOpen.value = true;
}

function handleStartBatchTranslation(options: BatchTranslationOptions): void {
  if (!translationEnabled.value) return;
  const run = createCurrentBatchTranslationRun(options);
  if (!run) {
    showError("현재 폴더에서 일괄 번역할 이미지나 압축파일을 찾지 못했습니다.");
    return;
  }
  const activeCollection = collection.value;
  if (!activeCollection) return;
  batchTranslationContext = {
    collection: activeCollection,
    directoryPath: batchDirectoryPath.value,
  };
  void startBatchTranslation(run);
}

function setViewMode(mode: MediaViewMode): void {
  viewMode.value = mode;
}

function toggleFileNameFilter(): void {
  fileNameFilterOpen.value = !fileNameFilterOpen.value;
  if (!fileNameFilterOpen.value) {
    resetFileFilter();
    mediaBrowser.value?.focus({ preventScroll: true });
  }
}

async function setShowAllFiles(enabled: boolean): Promise<void> {
  showAllFiles.value = enabled;
  localStorage.setItem("websee-show-all-files", String(enabled));
  if (!collection.value || archiveBrowsing.value) return;

  const navigationRequest = directoryNavigationRequest;
  if (enabled) await ensureDirectoryPathLoaded(selectedDirectory.value);
  if (
    navigationRequest !== directoryNavigationRequest ||
    showAllFiles.value !== enabled ||
    archiveBrowsing.value
  )
    return;
  if (!selectedBrowserItem.value) {
    selectedItemId.value = browserItems.value[0]?.id;
    if (selectedItem.value) void ensureDimensions(selectedItem.value);
  }
}

function checkItemRange(id: string): void {
  const items = visibleCheckableItems.value;
  const end = items.findIndex((item) => item.id === id);
  if (end < 0) return;
  let start = items.findIndex((item) => item.id === checkAnchorId);
  if (start < 0) {
    checkAnchorId = id;
    start = end;
  }
  for (
    let index = Math.min(start, end);
    index <= Math.max(start, end);
    index++
  ) {
    checkedItemIds.add(items[index].id);
  }
}

function setItemChecked(
  id: string,
  checked: boolean,
  extendRange = false,
): void {
  if (extendRange) {
    checkItemRange(id);
    return;
  }
  if (!visibleCheckableItems.value.some((item) => item.id === id)) return;
  checkAnchorId = id;
  if (checked) checkedItemIds.add(id);
  else checkedItemIds.delete(id);
}

function setAllItemsChecked(checked: boolean): void {
  checkAnchorId = undefined;
  for (const item of visibleCheckableItems.value) {
    if (checked) checkedItemIds.add(item.id);
    else checkedItemIds.delete(item.id);
  }
}

function selectSortKey(key: MediaSortKey): void {
  if (sortKey.value === key) sortAscending.value = !sortAscending.value;
  else sortKey.value = key;
}

function setFileListColumn(column: MediaListColumnKey, visible: boolean): void {
  fileListColumns[column] = visible;
}

function updateViewerSlideshowPreference(
  preference: ViewerSlideshowPreference,
): void {
  Object.assign(viewerSlideshowPreference, preference);
}

function updateTranslationEnabled(enabled: boolean): void {
  translationEnabled.value = enabled;
  if (enabled) return;
  batchTranslationDialogOpen.value = false;
  stopBatchTranslation();
}

function moveSelection(delta: number): void {
  if (!browserItems.value.length) return;
  const currentIndex = browserItems.value.findIndex(
    (item) => item.id === browserSelectedId.value,
  );
  const nextIndex = Math.min(
    browserItems.value.length - 1,
    Math.max(0, currentIndex + delta),
  );
  selectBrowserItem(browserItems.value[nextIndex].id);
}

function returnPointerFocusToBrowser(event: MouseEvent): void {
  if (event.detail === 0 || !(event.target instanceof Element)) return;
  if (!event.target.closest("button:enabled")) return;
  (mediaBrowser.value ?? emptyWorkspace.value)?.focus({ preventScroll: true });
}

function handleBrowserKeydown(event: KeyboardEvent): void {
  if (
    archiveExtractionActive.value ||
    fileInfo.value ||
    imageConversion.value ||
    (textSearchItems.value && !textViewerItem.value)
  ) {
    if (event.key === "F1" || event.key === "F5") event.preventDefault();
    return;
  }
  if (event.key === "F5") {
    event.preventDefault();
    if (
      !viewerOpen.value &&
      !textViewerItem.value &&
      !playbackItem.value &&
      !helpOpen.value &&
      !optionsOpen.value &&
      !batchTranslationDialogOpen.value
    )
      void refreshCollection();
    return;
  }
  if (event.key === "F1") {
    event.preventDefault();
    if (batchTranslationDialogOpen.value) return;
    optionsOpen.value = false;
    helpOpen.value = true;
    if (document.fullscreenElement) void document.exitFullscreen();
    return;
  }

  if (
    helpOpen.value ||
    optionsOpen.value ||
    batchTranslationDialogOpen.value ||
    playbackItem.value
  )
    return;

  const target = event.target;
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLMediaElement
  )
    return;
  if (
    event.key !== "Backspace" &&
    target instanceof Element &&
    target.closest(".folder-tree")
  )
    return;

  if (textViewerItem.value) {
    if (event.key === "Enter" || event.key === "Escape") {
      event.preventDefault();
      closeTextViewer();
    }
    return;
  }

  if (viewerOpen.value) {
    if (event.key === "Enter" && !(target instanceof HTMLButtonElement)) {
      event.preventDefault();
      closeViewer();
    }
    return;
  }

  if (event.key === " " && showCheckboxes.value) {
    if (event.defaultPrevented || event.isComposing) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    const listHasFocus =
      target instanceof Element &&
      target.matches(
        "body, .media-browser, .file-list, .file-list__row, .thumbnail-grid, .thumbnail-grid__item",
      );
    if (!listHasFocus) return;

    event.preventDefault();
    const id = browserSelectedId.value;
    if (id && !event.repeat) setItemChecked(id, !checkedItemIds.has(id));
    return;
  }

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
    event.preventDefault();
    void openDirectory();
    return;
  }

  if (
    event.code === "KeyI" &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.shiftKey &&
    selectedFiles.value.length
  ) {
    event.preventDefault();
    showFileInfo();
    return;
  }

  if (event.key === "Enter" && canOpenViewer.value) {
    if (target instanceof Element && target.closest(".app-toolbar")) return;
    event.preventDefault();
    openViewer();
  }
  if (event.key === "Backspace") {
    event.preventDefault();
    if (archiveBrowsing.value) {
      if (selectedArchiveDirectory.value) {
        const previousPath = selectedArchiveDirectory.value;
        const outerItemId = archiveOuterItemId.value;
        selectArchiveDirectory(
          getDirectoryPath(previousPath),
          outerItemId
            ? `archive-folder:${outerItemId}:${previousPath}`
            : undefined,
        );
      } else {
        leaveArchiveBrowser();
      }
    } else if (selectedDirectory.value) {
      const previousPath = selectedDirectory.value;
      void selectDirectory(
        getDirectoryPath(previousPath),
        `folder:${previousPath}`,
      );
    }
    return;
  }
  if (
    viewMode.value === "grid" &&
    thumbnailGrid.value?.moveSelectionByKey(event.key)
  ) {
    event.preventDefault();
    return;
  }
  if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
    event.preventDefault();
    moveSelection(-1);
  }
  if (event.key === "ArrowRight" || event.key === "ArrowDown") {
    event.preventDefault();
    moveSelection(1);
  }
}

watch(
  [collection, selectedDirectory, archiveIndex, selectedArchiveDirectory],
  () => {
    checkedItemIds.clear();
    checkAnchorId = undefined;
  },
);
watch(
  [selectedDirectory, archiveIndex, selectedArchiveDirectory],
  resetFileFilter,
);
watch(viewMode, (value) => localStorage.setItem("websee-view-mode", value));
watch(showSidebar, (value) => localStorage.setItem("websee-show-sidebar", String(value)));
watch(showCheckboxes, (value) => {
  if (!value) checkAnchorId = undefined;
  localStorage.setItem("websee-show-checkboxes", String(value));
});
watch(sortKey, (value) => localStorage.setItem("websee-sort-key", value));
watch(sortAscending, (value) =>
  localStorage.setItem("websee-sort-ascending", String(value)),
);
watch(showToolbarLabels, (value) =>
  localStorage.setItem("websee-toolbar-labels", String(value)),
);
watch(
  fileListColumns,
  (value) =>
    localStorage.setItem(FILE_LIST_COLUMNS_STORAGE_KEY, JSON.stringify(value)),
  { deep: true },
);
watch(
  viewerSlideshowPreference,
  (value) => writeViewerSlideshowPreference(localStorage, value),
  { deep: true },
);
watch(translationEnabled, (value) =>
  writeTranslationEnabledPreference(localStorage, value),
);
watch(translationEngine, (value) =>
  writeTranslationEnginePreference(localStorage, value),
);
watch(appleTranslationModel, (value) =>
  writeAppleTranslationModelPreference(localStorage, value),
);
watch(ocrEngine, (value) => writeOcrEnginePreference(localStorage, value));
watch(visionOcrLanguage, (value) => writeVisionOcrLanguagePreference(localStorage, value));
watch(useBubbleRegions, (value) =>
  localStorage.setItem("websee-translation-use-bubble-regions", String(value)),
);

onMounted(() => window.addEventListener("keydown", handleBrowserKeydown));
onBeforeUnmount(() => {
  window.removeEventListener("keydown", handleBrowserKeydown);
  disposeArchiveBrowser();
});
</script>

<template>
  <main
    class="websee-app"
    @dragenter.prevent="handleDragEnter"
    @dragover.prevent
    @dragleave.prevent="handleDragLeave"
    @drop.prevent="handleDrop"
  >
    <AppToolbar
      class="notranslate"
      translate="no"
      @click.capture="returnPointerFocusToBrowser"
      :batch-active="batchTranslationActive"
      :can-batch-translate="canBatchTranslate"
      :can-convert-images="conversionSelection.items.length > 0"
      :can-extract-archives="
        archivesToExtract.length > 0 && !archiveExtractionActive
      "
      :can-show-file-info="selectedFiles.length > 0"
      :has-checked-text="checkedTextItems.length > 0"
      :has-checked-media="checkedMediaItems.length > 0"
      :can-refresh="canRefreshCollection"
      :has-collection="Boolean(collection)"
      :show-sidebar="showSidebar"
      :filter-open="fileNameFilterOpen"
      :show-checkboxes="showCheckboxes"
      :show-labels="showToolbarLabels"
      :translation-enabled="translationEnabled"
      :view-mode="viewMode"
      @open-directory="openDirectory"
      @open-files="fileInput?.click()"
      @refresh="refreshCollection"
      @show-batch-translation="showBatchTranslationDialog"
      @show-image-conversion="showImageConversion"
      @extract-archives="extractSelectedArchives"
      @search-text="textSearchItems = checkedTextItems"
      @play-checked="playCheckedMedia"
      @set-view="setViewMode"
      @show-file-info="showFileInfo"
      @toggle-checkboxes="showCheckboxes = !showCheckboxes"
      @toggle-filter="toggleFileNameFilter"
      @toggle-sidebar="showSidebar = !showSidebar"
      @show-options="optionsOpen = true"
      @show-help="helpOpen = true"
    />

    <section
      v-if="collection"
      ref="mediaBrowser"
      class="media-browser"
      tabindex="-1"
      aria-label="파일 탐색 영역"
      :class="{ 'is-resizing': resizing, 'media-browser--with-sidebar': showSidebar }"
      :style="paneStyle"
    >
      <div v-show="showSidebar" id="file-browser-sidebar" class="media-browser__sidebar">
        <FolderTree
          class="media-browser__tree notranslate"
          translate="no"
          :tree="collection.tree"
          :selected-id="selectedTreeNodeId"
          :expand-id="requestedExpandedTreeNodeId"
          @select="selectTreeNode"
          @expand="expandTreeNode"
        />
        <button
          type="button"
          class="media-browser__separator media-browser__separator--horizontal"
          role="separator"
          aria-label="폴더 트리와 미리보기 높이 조절"
          aria-orientation="horizontal"
          :aria-valuemin="previewMinHeight"
          :aria-valuemax="Math.round(previewMaxHeight)"
          :aria-valuenow="Math.round(previewHeight)"
          title="드래그하여 미리보기 높이 조절 · 더블클릭하여 초기화"
          @pointerdown="startResize('preview', $event)"
          @pointermove="resize"
          @pointerup="endResize"
          @pointercancel="endResize"
          @keydown="resizeWithKeyboard('preview', $event)"
          @dblclick="resetPaneSize('preview')"
        />
        <TextPreviewPane
          v-if="selectedTextPreviewItem"
          :item="selectedTextPreviewItem"
        />
        <PreviewPane
          v-else-if="selectedBrowserItem && isPlayableItem(selectedBrowserItem)"
          class="notranslate"
          translate="no"
          label="선택한 미디어 미리보기"
          :file-name="selectedBrowserItem.name"
          :file-path="selectedBrowserItem.path"
        >
          <Teleport to="body" :disabled="!playbackItem">
            <MediaPlayer
              class="notranslate"
              translate="no"
              :item="selectedBrowserItem"
              :queue="playbackNavigationItems"
              :continuous="playbackQueue.length > 1"
              :load-file="loadItemFile"
              :expanded="Boolean(playbackItem)"
              :defer-preview="
                Boolean(selectedBrowserItem.archiveEntryPath) &&
                selectedBrowserItem.size > ARCHIVE_AUTO_PREVIEW_MAX_ENTRY_SIZE
              "
              @metadata="recordPlaybackMetadata"
              @play-item="playItem"
              @close="closePlayback"
            />
          </Teleport>
          <template #actions>
            <button
              type="button"
              class="action-button"
              aria-label="플레이어 크게 열기"
              title="플레이어 크게 열기"
              @click="openViewer(selectedBrowserItem.id)"
            >
              <SvgIcon name="zoom-out" :size="16" />
            </button>
          </template>
          <template #metadata
            >{{ selectedBrowserItem.format }} ·
            {{ formatBytes(selectedBrowserItem.size) }}</template
          >
        </PreviewPane>
        <ImagePreviewPane
          v-else
          class="notranslate"
          translate="no"
          :item="selectedBrowserItem"
          :get-url="getUrl"
          :archive-entry-ready="
            selectedBrowserItem?.id === archivePreviewItemId
          "
          :loading="archivePreviewLoading"
          @dimensions="updateDimensions"
        />
      </div>

      <button
        v-show="showSidebar"
        type="button"
        class="media-browser__separator media-browser__separator--vertical"
        role="separator"
        aria-label="폴더 영역 폭 조절"
        aria-orientation="vertical"
        :aria-valuemin="sidebarMinWidth"
        :aria-valuemax="Math.round(sidebarMaxWidth)"
        :aria-valuenow="Math.round(sidebarWidth)"
        title="드래그하여 폴더 영역 폭 조절 · 더블클릭하여 초기화"
        @pointerdown="startResize('sidebar', $event)"
        @pointermove="resize"
        @pointerup="endResize"
        @pointercancel="endResize"
        @keydown="resizeWithKeyboard('sidebar', $event)"
        @dblclick="resetPaneSize('sidebar')"
      />

      <div
        class="media-browser__content notranslate"
        :class="{ 'media-browser__content--filter': fileNameFilterOpen }"
        translate="no"
      >
        <FileNameFilter
          v-if="fileNameFilterOpen"
          v-model="fileNameQuery"
          v-model:types="selectedFileTypes"
          :match-count="filterActive ? browserItems.length : undefined"
          :checked-count="checkedItemIds.size"
          :hidden-checked-count="checkedItemIds.size - visibleCheckedCount"
          @close="toggleFileNameFilter"
        />
        <ThumbnailGrid
          v-if="browserItems.length && viewMode === 'grid'"
          ref="thumbnailGrid"
          :items="browserItems"
          :show-checkboxes="showCheckboxes"
          :checked-ids="checkedItemIds"
          :selected-id="browserSelectedId"
          :get-url="getUrl"
          :get-archive-thumbnail-url="getArchiveThumbnailUrl"
          @check="setItemChecked"
          @select="selectBrowserItem"
          @open="openViewer"
          @dimensions="updateDimensions"
        />
        <FileList
          v-else-if="browserItems.length"
          ref="fileList"
          :items="browserItems"
          :checkable-count="visibleCheckableItems.length"
          :checked-count="visibleCheckedCount"
          :show-checkboxes="showCheckboxes"
          :checked-ids="checkedItemIds"
          :columns="fileListColumns"
          :sort-key="sortKey"
          :sort-ascending="sortAscending"
          :selected-id="browserSelectedId"
          @check="setItemChecked"
          @check-all="setAllItemsChecked"
          @set-sort="selectSortKey"
          @select="selectBrowserItem"
          @open="openViewer"
          @request-dimensions="requestDimensions"
        />
        <div v-else class="media-browser__empty-folder">
          <template v-if="filterActive">
            <SvgIcon name="search-off" :size="42" />
            <strong>일치하는 항목이 없습니다.</strong>
          </template>
          <template v-else>
            <SvgIcon name="folder" :size="42" />
            <strong>{{
              showAllFiles && !archiveBrowsing
                ? "이 폴더에는 표시할 파일이 없습니다."
                : "이 폴더에는 지원하는 파일이 없습니다."
            }}</strong>
            <p>왼쪽 폴더 트리에서 파일이 있는 폴더를 선택하세요.</p>
          </template>
        </div>
      </div>
    </section>

    <section
      v-else
      ref="emptyWorkspace"
      class="empty-workspace"
      tabindex="-1"
      aria-label="열린 파일 없음"
    />

    <StatusBar
      class="notranslate"
      translate="no"
      :item="selectedBrowserItem"
      :image-count="statusImageCount"
      :item-path="selectedStatusPath"
      :task-status="archiveIndexingStatus"
      :total-count="statusTotalCount"
    />

    <input
      ref="folderInput"
      class="visually-hidden"
      type="file"
      webkitdirectory
      multiple
      aria-label="폴더 선택"
      @change="handleFolderSelection"
    />
    <input
      ref="fileInput"
      class="visually-hidden"
      type="file"
      :accept="SUPPORTED_FILE_ACCEPT"
      multiple
      aria-label="이미지, 텍스트, PDF, 음악, 동영상 또는 압축파일 선택"
      @change="handleFileSelection"
    />

    <div v-if="dragActive" class="drop-overlay notranslate" translate="no">
      <div>
        <strong>여기에 놓아서 열기</strong
        ><span>폴더, 이미지, 텍스트, PDF, 음악, 동영상 또는 압축파일</span>
      </div>
    </div>

    <div
      v-if="loading"
      class="loading-overlay notranslate"
      translate="no"
      role="status"
    >
      <div class="loading-overlay__dialog">
        <div class="loading-overlay__spinner loading-spin" aria-hidden="true" />
        <strong>{{ loadingMessage }}</strong>
        <span>이미지 수에 따라 잠시 걸릴 수 있습니다.</span>
      </div>
    </div>

    <div
      v-if="errorMessage"
      class="error-toast notranslate"
      translate="no"
      role="alert"
    >
      <strong>열기 오류</strong>
      <span>{{ errorMessage }}</span>
      <button
        type="button"
        aria-label="오류 메시지 닫기"
        @click="errorMessage = ''"
      >
        <SvgIcon name="close" :size="18" />
      </button>
    </div>

    <BatchTranslationMiniStatus
      v-if="batchTranslationActive && !batchTranslationDialogOpen"
      class="notranslate"
      translate="no"
      :state="batchTranslationState"
      :translation-engine="translationEngine"
      @continue="continueBatchTranslation"
      @open="showBatchTranslationDialog"
    />

    <ImageViewer
      v-if="viewerOpen && viewerCurrentId"
      class="notranslate"
      translate="no"
      :items="viewerItems"
      :current-id="viewerCurrentId"
      :get-url="getUrl"
      :refresh-image="refreshViewerImage"
      :initial-slideshow="initialSlideshow"
      :slideshow-preference="viewerSlideshowPreference"
      :suspended="Boolean(imageConversion)"
      :delete-saved-translation="deleteSavedTranslation"
      :load-saved-translation="loadSavedTranslation"
      :prepare-translation-persistence="prepareTranslationPersistence"
      :save-translation="saveTranslation"
      :translation-disabled="batchTranslationActive"
      :apple-translation-model="appleTranslationModel"
      :translation-engine="translationEngine"
      :ocr-engine="ocrEngine"
      :vision-ocr-language="visionOcrLanguage"
      :use-bubble-regions="useBubbleRegions"
      :translation-enabled="translationEnabled"
      @close="closeViewer"
      @convert="showImageConversion({ items: [$event], excludedCount: 0 })"
      @select="selectViewerItem"
      @dimensions="updateDimensions"
    />

    <TextViewer
      v-if="textViewerItem"
      :item="textViewerItem"
      :initial-line="textSearchLocation?.line"
      :initial-query="textSearchLocation?.query"
      @close="closeTextViewer"
      @saved="handleTextFileSaved"
    />

    <TextSearchDialog
      v-if="textSearchItems"
      class="notranslate"
      translate="no"
      :items="textSearchItems"
      :load-file="loadItemFile"
      :suspended="Boolean(textViewerItem)"
      @open-result="openSearchResult"
      @close="textSearchItems = undefined"
    />
    <ArchiveExtractionDialog
      v-if="archiveExtraction"
      class="notranslate"
      translate="no"
      :items="archiveExtraction.items"
      :destination="archiveExtraction.destination"
      @folders-created="handleExtractedFolders"
      @close="archiveExtraction = undefined"
    />
    <ImageConversionDialog
      v-if="imageConversion"
      class="notranslate"
      translate="no"
      :items="imageConversion.items"
      :excluded-count="imageConversion.excludedCount"
      @files-saved="handleSavedImages"
      @close="imageConversion = undefined"
    />
    <FileInfoDialog
      v-if="fileInfo"
      class="notranslate"
      translate="no"
      :items="fileInfo.items"
      :path="fileInfo.path"
      :load-file="loadItemFile"
      @duration="setMediaDuration"
      @close="fileInfo = undefined"
    />
    <HelpDialog
      v-if="helpOpen"
      class="notranslate"
      translate="no"
      @close="helpOpen = false"
    />
    <OptionsDialog
      v-if="optionsOpen"
      class="notranslate"
      translate="no"
      :show-toolbar-labels="showToolbarLabels"
      :show-all-files="showAllFiles"
      :sort-key="sortKey"
      :sort-ascending="sortAscending"
      :file-list-columns="fileListColumns"
      :slideshow-preference="viewerSlideshowPreference"
      :translation-enabled="translationEnabled"
      :translation-engine="translationEngine"
      :translation-busy="batchTranslationActive"
      :macos-platform="macosPlatform"
      :apple-translation-model="appleTranslationModel"
      :ocr-engine="ocrEngine"
      :vision-ocr-language="visionOcrLanguage"
      :use-bubble-regions="useBubbleRegions"
      @close="optionsOpen = false"
      @update-toolbar-labels="showToolbarLabels = $event"
      @update-show-all-files="setShowAllFiles"
      @update-sort-key="sortKey = $event"
      @update-sort-ascending="sortAscending = $event"
      @set-file-list-column="setFileListColumn"
      @update-slideshow-preference="updateViewerSlideshowPreference"
      @update-translation-enabled="updateTranslationEnabled"
      @update-translation-engine="translationEngine = $event"
      @update-apple-translation-model="appleTranslationModel = $event"
      @update-ocr-engine="ocrEngine = $event"
      @update-vision-ocr-language="visionOcrLanguage = $event"
      @update-use-bubble-regions="useBubbleRegions = $event"
    />
    <BatchTranslationDialog
      v-if="batchTranslationDialogOpen"
      class="notranslate"
      translate="no"
      :archive-count="batchArchiveCount"
      :checked-count="checkedItemIds.size"
      :translation-engine="translationEngine"
      :directory-handle="batchDirectoryHandle"
      :folder-label="batchFolderLabel"
      :image-count="batchImageCount"
      :selection="translationSelection"
      :state="batchTranslationState"
      @close="batchTranslationDialogOpen = false"
      @continue="continueBatchTranslation"
      @pause="pauseBatchTranslation"
      @resume="resumeBatchTranslation"
      @start="handleStartBatchTranslation"
      @stop="stopBatchTranslation"
    />
  </main>
</template>

<style lang="scss">
.websee-app {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  width: 100%;
  height: 100dvh;
  min-height: 430px;
  overflow: hidden;
  color: var(--color-window-text);
  background: var(--color-face);
}

.media-browser {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
  border-top: 1px solid var(--color-light);

  &--with-sidebar {
    grid-template-columns: var(--sidebar-width, 240px) 6px minmax(0, 1fr);
  }

  &__sidebar,
  &__tree,
  &__content {
    min-width: 0;
    min-height: 0;
  }

  &__sidebar {
    display: grid;
    grid-template-rows: minmax(110px, 1fr) 6px var(--preview-height, 210px);
  }

  &__tree {
    height: auto;
    border-right: 0;
    border-bottom: 0;
  }

  &__separator {
    position: relative;
    z-index: 1;
    min-width: 0;
    min-height: 0;
    padding: 0;
    touch-action: none;
    background: var(--color-face);
    border: 0;

    &::before {
      position: absolute;
      background: var(--color-shadow);
      box-shadow: 1px 1px var(--color-light);
      content: "";
    }

    &:hover,
    &:focus-visible {
      background: var(--color-highlight);
      outline: 1px dotted var(--color-selection-dark);
      outline-offset: -2px;
    }

    &--vertical {
      &::before {
        top: 0;
        bottom: 0;
        left: 2px;
        width: 1px;
      }
    }

    &--horizontal {
      &::before {
        top: 2px;
        right: 0;
        left: 0;
        height: 1px;
      }
    }
  }

  &__separator.media-browser__separator--vertical {
    cursor: col-resize;
  }

  &__separator.media-browser__separator--horizontal {
    cursor: row-resize;
  }

  &.is-resizing {
    user-select: none;
  }

  &__content {
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  }

  &__content--filter {
    grid-template-rows: auto minmax(0, 1fr);
  }

  &__empty-folder {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    justify-content: center;
    color: var(--color-muted);
    background: #fff;

    > span {
      font-size: 46px;
      color: #c6b877;
    }

    p {
      margin: 0;
    }
  }
}

.empty-workspace {
  min-width: 0;
  min-height: 0;
  background: #808080;
  background-image:
    linear-gradient(45deg, rgb(255 255 255 / 3%) 25%, transparent 25%),
    linear-gradient(-45deg, rgb(255 255 255 / 3%) 25%, transparent 25%);
  background-size: 8px 8px;
}

.drop-overlay,
.loading-overlay {
  position: fixed;
  z-index: 150;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.drop-overlay {
  background: rgb(10 36 106 / 34%);
  border: 6px dashed #fff;
  pointer-events: none;

  > div {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    padding: 24px 40px;
    color: #fff;
    background: var(--color-selection);
    border: 2px solid #fff;
    box-shadow: 0 6px 20px rgb(0 0 0 / 35%);
  }

  strong {
    font-size: 22px;
  }
}

.loading-overlay {
  background: rgb(0 0 0 / 28%);

  &__dialog {
    display: grid;
    grid-template-columns: 28px 1fr;
    gap: 6px 12px;
    min-width: 330px;
    padding: 18px;
    background: var(--color-face);
    border: 1px solid;
    border-color: var(--border-raised);
    box-shadow: 4px 5px 13px rgb(0 0 0 / 30%);

    > span {
      grid-column: 2;
      color: var(--color-muted);
    }
  }

  &__spinner {
    grid-row: 1 / 3;
    align-self: center;
    width: 24px;
    height: 24px;
    border: 3px solid #aebbd3;
    border-top-color: var(--color-selection);
    border-radius: 50%;
  }
}

.error-toast {
  position: fixed;
  z-index: 180;
  right: 14px;
  bottom: 37px;
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 3px 15px;
  width: min(420px, calc(100% - 28px));
  padding: 10px 12px;
  color: #fff;
  background: var(--color-error);
  border: 1px solid #4e0b0b;
  box-shadow: 3px 4px 12px rgb(0 0 0 / 34%);

  span {
    grid-column: 1;
  }

  button {
    grid-row: 1 / 3;
    grid-column: 2;
    align-self: start;
    width: 24px;
    height: 24px;
    padding: 0;
    color: #fff;
    background: transparent;
    border: 1px solid rgb(255 255 255 / 45%);
  }
}

@media (max-width: 700px) {
  .websee-app {
    min-width: 480px;
  }

  .media-browser--with-sidebar {
    grid-template-columns: var(--sidebar-width, 180px) 6px minmax(0, 1fr);
  }
}
</style>
