<script setup lang="ts">
import SvgIcon from "@/components/common/SvgIcon.vue";

interface Props {
  label: string;
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  highlight?: boolean;
}

defineProps<Props>();
const emit = defineEmits<{
  (event: "check", checked: boolean): void;
}>();
</script>

<template>
  <label class="file-item-checkbox">
    <input
      type="checkbox"
      :aria-label="label"
      :checked="checked"
      :indeterminate="indeterminate"
      :disabled="disabled"
      @change="emit('check', ($event.target as HTMLInputElement).checked)"
    />
    <SvgIcon
      :name="
        checked
          ? highlight
            ? 'select-check-box'
            : 'check-box'
          : 'check-box-outline'
      "
      :size="20"
    />
    <SvgIcon
      v-if="indeterminate"
      class="file-item-checkbox__dash"
      name="minus"
      :size="14"
    />
  </label>
</template>

<style lang="scss">
.file-item-checkbox {
  position: absolute;
  display: grid;
  width: 24px;
  height: 24px;
  place-items: center;

  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;

    &:enabled {
      cursor: pointer;
    }
  }

  .svg-icon {
    pointer-events: none;
  }

  &__dash {
    position: absolute;
  }

  &:has(input:disabled) {
    color: var(--color-disabled);
    opacity: 0.6;
  }

  &:has(input:focus-visible) {
    outline: 1px dotted currentColor;
    outline-offset: -1px;
  }
}
</style>
