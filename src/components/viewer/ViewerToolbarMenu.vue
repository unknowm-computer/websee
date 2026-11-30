<script setup lang="ts">
import { computed, nextTick, ref, useId, watch, type CSSProperties } from "vue";

import SvgIcon from "@/components/common/SvgIcon.vue";

interface Props {
  label: string;
  title: string;
  menuLabel?: string;
  disabled?: boolean;
}

const props = defineProps<Props>();
const trigger = ref<HTMLButtonElement>();
const menu = ref<HTMLElement>();
const viewer = computed(() => trigger.value?.closest<HTMLElement>(".image-viewer"));
const open = ref(false);
const menuId = useId();
const position = ref<CSSProperties>({});

function positionMenu(): void {
  if (!trigger.value || !menu.value || !viewer.value) return;
  const anchor = trigger.value.getBoundingClientRect();
  const bounds = viewer.value.getBoundingClientRect();
  const maxLeft = bounds.width - menu.value.offsetWidth - 6;
  position.value = {
    top: `${anchor.bottom - bounds.top + 3}px`,
    maxHeight: `${Math.max(0, bounds.bottom - anchor.bottom - 9)}px`,
    left: `${Math.max(6, Math.min(anchor.left - bounds.left, maxLeft))}px`,
  };
}

async function openMenu(last = false): Promise<void> {
  if (props.disabled || !viewer.value) return;
  open.value = true;
  await nextTick();
  positionMenu();
  focusItem(last ? -1 : 0);
}

function closeMenu(restoreFocus = false): void {
  open.value = false;
  if (restoreFocus) trigger.value?.focus({ preventScroll: true });
}

function closeAfterSelection(event: MouseEvent): void {
  closeMenu(event.detail === 0);
  if (event.detail > 0) viewer.value?.focus({ preventScroll: true });
}

function focusItem(index: number, relative = false): void {
  const items = Array.from(
    menu.value?.querySelectorAll<HTMLButtonElement>(
      'button[role^="menuitem"]:enabled',
    ) ?? [],
  );
  if (!items.length) return;
  if (relative)
    index += items.findIndex((item) => item === document.activeElement);
  items[(index + items.length) % items.length].focus();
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
  window.addEventListener("focusin", closeIfOutside, true);
  window.addEventListener("pointerdown", closeIfOutside, true);
  window.addEventListener("resize", positionMenu);
  window.addEventListener("scroll", positionMenu, true);
  onCleanup(() => {
    window.removeEventListener("focusin", closeIfOutside, true);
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
    :aria-label="label"
    aria-haspopup="menu"
    :aria-expanded="open"
    :aria-controls="open ? menuId : undefined"
    :title="title"
    :disabled="disabled"
    :class="{ 'is-pressed': open }"
    @click="open ? closeAfterSelection($event) : openMenu()"
    @keydown.down.stop.prevent="openMenu()"
    @keydown.up.stop.prevent="openMenu(true)"
  >
    <slot name="trigger" />
    <SvgIcon name="arrow-down" :size="14" />
  </button>
  <Teleport v-if="open && viewer" :to="viewer">
    <div
      :id="menuId"
      ref="menu"
      class="viewer-toolbar-menu"
      :style="position"
      role="menu"
      :aria-label="menuLabel ?? label"
      @keydown.down.stop.prevent="focusItem(1, true)"
      @keydown.up.stop.prevent="focusItem(-1, true)"
      @keydown.home.stop.prevent="focusItem(0)"
      @keydown.end.stop.prevent="focusItem(-1)"
      @keydown.esc.stop.prevent="closeMenu(true)"
      @keydown.tab="closeMenu(true)"
    >
      <slot :close="closeAfterSelection" />
    </div>
  </Teleport>
</template>

<style lang="scss">
@use "../../styles/surfaces";

.viewer-toolbar-menu {
  position: absolute;
  z-index: 4;
  width: max-content;
  min-width: min(148px, calc(100% - 12px));
  max-width: calc(100% - 12px);
  overflow-y: auto;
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

    &[aria-checked]::after {
      content: "";
      flex: 0 0 16px;
      height: 16px;
      margin-inline-start: auto;
    }
    &[aria-checked="true"]::after {
      background: currentColor;
      mask: url("@/images/icons/check_small.svg") center / contain no-repeat;
    }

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
