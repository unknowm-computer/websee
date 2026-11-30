<script setup lang="ts">
import { nextTick, ref, useId, watch, type CSSProperties } from "vue";

import SvgIcon from "@/components/common/SvgIcon.vue";

interface Props {
  viewer?: HTMLElement;
  disabled: boolean;
  extractDisabled: boolean;
  title: string;
  hasResult: boolean;
  hasSavedResult: boolean;
}

const props = defineProps<Props>();
const emit = defineEmits<{
  (event: "translate"): void;
  (event: "extract"): void;
  (event: "delete"): void;
}>();

const trigger = ref<HTMLButtonElement>();
const menu = ref<HTMLElement>();
const open = ref(false);
const menuId = useId();
const position = ref<CSSProperties>({});

function positionMenu(): void {
  if (!trigger.value || !menu.value || !props.viewer) return;
  const anchor = trigger.value.getBoundingClientRect();
  const viewer = props.viewer.getBoundingClientRect();
  const maxLeft = viewer.width - menu.value.offsetWidth - 6;
  position.value = {
    top: `${anchor.bottom - viewer.top + 3}px`,
    left: `${Math.max(6, Math.min(anchor.left - viewer.left, maxLeft))}px`,
  };
}

async function openMenu(last = false): Promise<void> {
  if (props.disabled || !props.viewer) return;
  open.value = true;
  await nextTick();
  positionMenu();
  focusItem(last ? -1 : 0);
}

function closeMenu(restoreFocus = false): void {
  open.value = false;
  if (restoreFocus) trigger.value?.focus({ preventScroll: true });
}

function runAction(action: "translate" | "extract" | "delete"): void {
  if (!open.value || props.disabled) return;
  closeMenu();
  props.viewer?.focus({ preventScroll: true });
  if (action === "delete") emit("delete");
  else if (action === "extract") emit("extract");
  else emit("translate");
}

function focusItem(index: number, relative = false): void {
  const items = Array.from(
    menu.value?.querySelectorAll<HTMLButtonElement>(
      '[role="menuitem"]:enabled',
    ) ?? [],
  );
  if (!items.length) return;
  if (relative)
    index += items.findIndex((item) => item === document.activeElement);
  items[(index + items.length) % items.length].focus({ preventScroll: true });
}

function closeIfOutside(event: Event): void {
  const target = event.target;
  if (
    target instanceof Node &&
    !trigger.value?.contains(target) &&
    !menu.value?.contains(target)
  )
    closeMenu();
}

watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) closeMenu();
  },
);
watch(open, (visible, _, onCleanup) => {
  if (!visible) return;
  window.addEventListener("pointerdown", closeIfOutside, true);
  window.addEventListener("resize", positionMenu);
  window.addEventListener("scroll", positionMenu, true);
  onCleanup(() => {
    window.removeEventListener("pointerdown", closeIfOutside, true);
    window.removeEventListener("resize", positionMenu);
    window.removeEventListener("scroll", positionMenu, true);
  });
});
</script>

<template>
  <button
    ref="trigger"
    type="button"
    aria-label="OCR"
    aria-haspopup="menu"
    :aria-expanded="open"
    :aria-controls="open ? menuId : undefined"
    :title="title"
    :disabled="disabled"
    :class="{ 'is-pressed': open }"
    @click="open ? closeMenu() : openMenu()"
    @keydown.down.stop.prevent="openMenu()"
    @keydown.up.stop.prevent="openMenu(true)"
  >
    <SvgIcon name="glyphs" :size="20" />
    <span class="image-viewer__button-label">OCR</span>
    <SvgIcon name="arrow-down" :size="14" />
  </button>
  <Teleport v-if="open && viewer" :to="viewer">
    <div
      :id="menuId"
      ref="menu"
      class="image-translation-menu"
      :style="position"
      role="menu"
      aria-label="이미지 OCR"
      @keydown.down.stop.prevent="focusItem(1, true)"
      @keydown.up.stop.prevent="focusItem(-1, true)"
      @keydown.home.stop.prevent="focusItem(0)"
      @keydown.end.stop.prevent="focusItem(-1)"
      @keydown.esc.stop.prevent="closeMenu(true)"
      @keydown.tab="closeMenu(true)"
    >
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        @click="runAction('translate')"
      >
        <SvgIcon :name="hasResult ? 'refresh' : 'translate'" :size="18" />
        {{ hasResult ? "다시 번역" : "번역" }}
      </button>
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        :disabled="extractDisabled"
        @click="runAction('extract')"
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
          @click="runAction('delete')"
        >
          <SvgIcon name="remove" :size="18" />
          번역 삭제
        </button>
      </template>
    </div>
  </Teleport>
</template>

<style lang="scss">
@use "../../styles/surfaces";

.image-translation-menu {
  position: absolute;
  z-index: 4;
  min-width: 128px;
  padding: 3px;
  @include surfaces.raised-panel(3px 4px 10px rgb(0 0 0 / 42%));

  button {
    display: flex;
    gap: 7px;
    align-items: center;
    width: 100%;
    min-height: 31px;
    padding: 5px 8px;
    font: inherit;
    color: inherit;
    text-align: left;
    background: transparent;
    border: 0;

    &:disabled {
      color: var(--color-disabled);
    }

    &:hover:enabled,
    &:focus-visible {
      background: var(--color-highlight);
    }
  }

  hr {
    margin: 3px 2px;
    border: 0;
    border-top: 1px solid var(--color-shadow);
  }
}
</style>
