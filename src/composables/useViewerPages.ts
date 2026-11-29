import { computed, ref, watch, type Ref } from 'vue'

interface ViewerPagesOptions {
  currentId: () => string
  items: () => readonly { id: string }[]
  width: Readonly<Ref<number>>
  height: Readonly<Ref<number>>
  failed: Readonly<Ref<boolean>>
  select: (id: string) => void
  reframe: () => void
}

export function useViewerPages(options: ViewerPagesOptions) {
  const enabledKey = 'websee-viewer-half-pages'
  const directionKey = 'websee-viewer-right-page-first'
  const halfPages = ref(localStorage.getItem(enabledKey) === 'true')
  const rightFirst = ref(localStorage.getItem(directionKey) === 'true')
  const secondPage = ref(false)
  let enterAtLastPageId: string | undefined

  const currentIndex = computed(() => Math.max(0, options.items().findIndex(item => item.id === options.currentId())))
  const split = computed(() => halfPages.value && !options.failed.value
    && options.height.value > 0 && options.width.value > options.height.value)
  const side = computed(() => {
    if (!split.value) return undefined
    if (rightFirst.value) return secondPage.value ? 'left' : 'right'
    return secondPage.value ? 'right' : 'left'
  })
  const middle = computed(() => Math.floor(options.width.value / 2))
  const pageLeft = computed(() => side.value === 'right' ? middle.value : 0)
  const pageWidth = computed(() => {
    if (side.value === 'left') return middle.value
    return options.width.value - pageLeft.value
  })
  const awaitingPageSize = computed(() => halfPages.value && !options.failed.value
    && (!options.width.value || !options.height.value))
  const canMovePrevious = computed(() => !awaitingPageSize.value
    && (currentIndex.value > 0 || (split.value && secondPage.value)))
  const canMoveNext = computed(() => !awaitingPageSize.value
    && (currentIndex.value < options.items().length - 1 || (split.value && !secondPage.value)))

  // An archive entry can arrive asynchronously and its dimensions may only be
  // known after decoding. Apply the entry side to the selected file by ID.
  watch(options.currentId, id => {
    secondPage.value = id === enterAtLastPageId
    enterAtLastPageId = undefined
  })

  function toggleHalfPages(): void {
    halfPages.value = !halfPages.value
    localStorage.setItem(enabledKey, String(halfPages.value))
    enterAtLastPageId = undefined
    secondPage.value = false
    options.reframe()
  }

  function toggleReadingDirection(): void {
    rightFirst.value = !rightFirst.value
    localStorage.setItem(directionKey, String(rightFirst.value))
    secondPage.value = false
    options.reframe()
  }

  function moveBy(delta: -1 | 1): void {
    const forward = delta === 1
    const canMove = forward ? canMoveNext.value : canMovePrevious.value
    if (!canMove) return
    if (split.value && secondPage.value !== forward) {
      secondPage.value = forward
      options.reframe()
      return
    }
    const item = options.items()[currentIndex.value + delta]
    if (!item) return
    enterAtLastPageId = halfPages.value && delta === -1 ? item.id : undefined
    options.select(item.id)
  }

  function restartSequence(): void {
    enterAtLastPageId = undefined
    secondPage.value = false
    const first = options.items()[0]
    if (first && first.id !== options.currentId()) options.select(first.id)
    else options.reframe()
  }

  return {
    currentIndex, halfPages, rightFirst, side, pageLeft, pageWidth,
    awaitingPageSize, canMovePrevious, canMoveNext,
    toggleHalfPages, toggleReadingDirection, moveBy, restartSequence,
  }
}
