<script setup lang="ts">
import { computed, type CSSProperties } from "vue";

import activityZoneUrl from "@/images/icons/activity_zone.svg";
import addUrl from "@/images/icons/add.svg";
import arrowDownUrl from "@/images/icons/arrow_down.svg";
import arrowLeftUrl from "@/images/icons/arrow_left.svg";
import arrowRightUrl from "@/images/icons/arrow_right.svg";
import arrowUpUrl from "@/images/icons/arrow_up.svg";
import audioUrl from "@/images/icons/audio.svg";
import autoUrl from "@/images/icons/auto.svg";
import autorenewUrl from "@/images/icons/autorenew.svg";
import blurOffUrl from "@/images/icons/blur_off.svg";
import blurOnUrl from "@/images/icons/blur_on.svg";
import checkBoxUrl from "@/images/icons/check_box.svg";
import checkBoxOutlineUrl from "@/images/icons/check_box_outline.svg";
import closeUrl from "@/images/icons/close.svg";
import cropUrl from "@/images/icons/crop.svg";
import deleteUrl from "@/images/icons/delete.svg";
import docsUrl from "@/images/icons/docs.svg";
import documentSearchUrl from "@/images/icons/document_search.svg";
import downloadForOfflineUrl from "@/images/icons/download_for_offline.svg";
import editUrl from "@/images/icons/edit.svg";
import editOffUrl from "@/images/icons/edit_off.svg";
import fileUrl from "@/images/icons/file.svg";
import fitScreenUrl from "@/images/icons/fit_screen.svg";
import fitWidthUrl from "@/images/icons/fit_width.svg";
import folderUrl from "@/images/icons/folder.svg";
import folderOpenUrl from "@/images/icons/folder_open.svg";
import folderZipUrl from "@/images/icons/folder_zip.svg";
import formatListNumberedUrl from "@/images/icons/format_list_numbered.svg";
import fullscreenUrl from "@/images/icons/fullscreen.svg";
import fullscreenExitUrl from "@/images/icons/fullscreen_exit.svg";
import translateUrl from "@/images/icons/g_translate.svg";
import glyphsUrl from "@/images/icons/glyphs.svg";
import gridUrl from "@/images/icons/grid.svg";
import halfPageUrl from "@/images/icons/half_page.svg";
import helpUrl from "@/images/icons/help.svg";
import imageUrl from "@/images/icons/image.svg";
import infoUrl from "@/images/icons/info.svg";
import listUrl from "@/images/icons/list.svg";
import markdownUrl from "@/images/icons/markdown.svg";
import openInNewUrl from "@/images/icons/open_in_new.svg";
import optionsUrl from "@/images/icons/options.svg";
import pdfUrl from "@/images/icons/pdf.svg";
import playUrl from "@/images/icons/play.svg";
import realSizeUrl from "@/images/icons/real_size.svg";
import refreshUrl from "@/images/icons/refresh.svg";
import removeUrl from "@/images/icons/remove.svg";
import rotateUrl from "@/images/icons/rotate.svg";
import saveUrl from "@/images/icons/save.svg";
import saveAsUrl from "@/images/icons/save_as.svg";
import searchUrl from "@/images/icons/search.svg";
import searchUrlOff from "@/images/icons/search_off.svg";
import selectCheckBoxUrl from "@/images/icons/select_check_box.svg";
import subtitlesUrl from "@/images/icons/subtitles.svg";
import subtitlesOffUrl from "@/images/icons/subtitles_off.svg";
import thumbnailBarUrl from "@/images/icons/thumbnail_bar.svg";
import undoUrl from "@/images/icons/undo.svg";
import videoUrl from "@/images/icons/video.svg";
import wallpaperSlideshowUrl from "@/images/icons/wallpaper_slideshow.svg";
import zoomInUrl from "@/images/icons/zoom_in.svg";
import zoomOutUrl from "@/images/icons/zoom_out.svg";

const iconUrls = {
  "activity-zone": activityZoneUrl,
  plus: addUrl,
  "arrow-down": arrowDownUrl,
  "arrow-left": arrowLeftUrl,
  "arrow-right": arrowRightUrl,
  "arrow-up": arrowUpUrl,
  audio: audioUrl,
  auto: autoUrl,
  autorenew: autorenewUrl,
  "blur-off": blurOffUrl,
  "blur-on": blurOnUrl,
  "check-box": checkBoxUrl,
  "check-box-outline": checkBoxOutlineUrl,
  close: closeUrl,
  crop: cropUrl,
  docs: docsUrl,
  "document-search": documentSearchUrl,
  "download-for-offline": downloadForOfflineUrl,
  edit: editUrl,
  "edit-off": editOffUrl,
  file: fileUrl,
  "fit-screen": fitScreenUrl,
  "fit-width": fitWidthUrl,
  folder: folderUrl,
  "folder-open": folderOpenUrl,
  "folder-zip": folderZipUrl,
  "format-list-numbered": formatListNumberedUrl,
  fullscreen: fullscreenUrl,
  "fullscreen-exit": fullscreenExitUrl,
  glyphs: glyphsUrl,
  grid: gridUrl,
  "half-page": halfPageUrl,
  help: helpUrl,
  translate: translateUrl,
  image: imageUrl,
  info: infoUrl,
  list: listUrl,
  markdown: markdownUrl,
  "open-in-new": openInNewUrl,
  options: optionsUrl,
  pdf: pdfUrl,
  play: playUrl,
  refresh: refreshUrl,
  minus: removeUrl,
  remove: deleteUrl,
  rotate: rotateUrl,
  save: saveUrl,
  "save-as": saveAsUrl,
  search: searchUrl,
  "search-off": searchUrlOff,
  "select-check-box": selectCheckBoxUrl,
  subtitles: subtitlesUrl,
  "subtitles-off": subtitlesOffUrl,
  "thumbnail-bar": thumbnailBarUrl,
  undo: undoUrl,
  video: videoUrl,
  "wallpaper-slideshow": wallpaperSlideshowUrl,
  "zoom-in": zoomInUrl,
  "zoom-out": zoomOutUrl,
  "real-size": realSizeUrl,
} as const;

interface Props {
  name: keyof typeof iconUrls;
  size?: number;
}

const props = withDefaults(defineProps<Props>(), {
  size: 24,
});

type IconStyle = CSSProperties & {
  "--svg-icon-mask": string;
};

const iconStyle = computed<IconStyle>(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  "--svg-icon-mask": `url("${iconUrls[props.name]}")`,
}));
</script>

<template>
  <span class="svg-icon" :style="iconStyle" aria-hidden="true" />
</template>

<style lang="scss">
.svg-icon {
  display: inline-block;
  flex: 0 0 auto;
  background-color: currentColor;
  mask: var(--svg-icon-mask) center / contain no-repeat;
}
</style>
