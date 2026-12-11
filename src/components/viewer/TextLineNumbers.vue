<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue'

interface Props {
  body?: HTMLPreElement
}

const props = defineProps<Props>()
const digits = ref(1)
const visible = shallowRef<{ number: number; center: number }[]>([])

function lowerBound(count: number, matches: (index: number) => boolean): number {
  let low = 0
  let high = count
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (matches(mid)) high = mid
    else low = mid + 1
  }
  return low
}

watch(() => props.body, (element, _, onCleanup) => {
  if (!element) return
  const body = element
  const range = document.createRange()
  let groups: { node: Text; first: number; offsets: number[] }[] = []
  let count = 0
  let frame = 0

  // Read the positions from the displayed text so wrapping and translated text
  // use the browser's actual layout. Only visible numbers need DOM elements.
  function lineCenter(index: number): number {
    const group = groups[lowerBound(groups.length, i => groups[i].first > index) - 1]
    if (!group || index >= group.first + group.offsets.length) {
      // An empty file or a trailing newline has no text to measure on its last line.
      const end = body.lastElementChild!.getBoundingClientRect()
      return end.top + end.height / 2
    }
    const offset = group.offsets[index - group.first]
    range.setStart(group.node, offset)
    range.setEnd(group.node, offset + 1)
    const rect = range.getBoundingClientRect()
    return rect.top + rect.height / 2
  }

  function render(): void {
    frame = 0
    const bounds = body.getBoundingClientRect()
    const rows: typeof visible.value = []
    const first = lowerBound(count, i => lineCenter(i) >= bounds.top)
    for (let i = first; i < count; i++) {
      const center = lineCenter(i)
      if (center >= bounds.bottom) break
      rows.push({ number: i + 1, center: center - bounds.top })
    }
    visible.value = rows
  }

  function schedule(): void {
    if (!frame) frame = requestAnimationFrame(render)
  }

  function indexLines(): void {
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT)
    groups = []
    count = 0
    let startsLine = true
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!(node instanceof Text)) continue
      const text = node.data
      if (!text) continue
      const offsets = startsLine ? [0] : []
      for (let end = text.indexOf('\n'); end >= 0; end = text.indexOf('\n', end + 1)) {
        if (end + 1 < text.length) offsets.push(end + 1)
      }
      if (offsets.length) groups.push({ node, first: count, offsets })
      count += offsets.length
      startsLine = text.endsWith('\n')
    }
    if (startsLine) count++
    digits.value = String(count).length
    schedule()
  }

  indexLines()
  const mutations = new MutationObserver(indexLines)
  mutations.observe(body, { childList: true, subtree: true, characterData: true })
  const resize = new ResizeObserver(schedule)
  resize.observe(body)
  body.addEventListener('scroll', schedule)
  onCleanup(() => {
    body.removeEventListener('scroll', schedule)
    mutations.disconnect()
    resize.disconnect()
    cancelAnimationFrame(frame)
  })
}, { immediate: true, flush: 'post' })
</script>

<template>
  <div class="text-line-numbers notranslate" translate="no" aria-hidden="true" :style="{ width: `calc(${digits}ch + 1em)` }">
    <span v-for="row in visible" :key="row.number" :style="{ top: `${row.center}px` }">{{ row.number }}</span>
  </div>
</template>

<style lang="scss">
.text-line-numbers {
  position: relative;
  overflow: hidden;
  color: var(--color-muted);
  background: #f5f5f5;
  border-inline-end: 1px solid #ddd;
  user-select: none;

  span {
    position: absolute;
    inset-inline-end: 0.5em;
    transform: translateY(-50%);
  }
}
</style>
