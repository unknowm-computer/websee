<script setup lang="ts">
import { computed } from "vue";

import { renderMarkdown } from "@/services/markdown";

interface Props {
  text: string;
}

const props = defineProps<Props>();
const html = computed(() => renderMarkdown(props.text));
</script>

<template>
  <article
    class="markdown-preview"
    aria-label="Markdown 미리보기"
    @keydown.enter.stop
    v-html="html"
  />
</template>

<style lang="scss">
.markdown-preview {
  max-width: 54rem;
  margin-inline: auto;
  line-height: 1.65;

  > :first-child {
    margin-top: 0;
  }

  > :last-child {
    margin-bottom: 0;
  }

  :is(h1, h2, h3, h4, h5, h6) {
    margin-block: 1.4em 0.6em;
    line-height: 1.3;
  }

  :is(h1, h2) {
    padding-bottom: 0.3em;
    border-bottom: 1px solid var(--color-face);
  }

  a[href] {
    color: var(--color-selection);
  }

  :is(ul, ol) {
    padding-inline-start: 1.6em;
  }

  blockquote {
    margin-inline: 0;
    padding-inline-start: 1em;
    border-inline-start: 4px solid var(--color-highlight-dark);
  }

  blockquote,
  &__image {
    color: var(--color-muted);
  }

  pre,
  :not(pre) > code {
    background: #f5f5f5;
    border-radius: 4px;
  }

  :not(pre) > code {
    padding: 0.12em 0.3em;
  }

  pre {
    padding: 1em;
    overflow: auto;
    tab-size: 4;
  }

  table {
    display: block;
    overflow-x: auto;
    border-collapse: collapse;
  }

  th,
  td {
    padding: 0.35em 0.8em;
    border: 1px solid var(--color-face);
  }

  th {
    background: var(--color-highlight);
  }
}
</style>
