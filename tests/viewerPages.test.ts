import { effectScope, nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useViewerPages } from '@/composables/useViewerPages'

function setupPages() {
  const id = ref('spread')
  const width = ref(801)
  const height = ref(600)
  const select = vi.fn()
  const scope = effectScope()
  const pages = scope.run(() => useViewerPages({
    currentId: () => id.value, items: () => [{ id: 'spread' }, { id: 'cover' }],
    width, height, failed: ref(false), select, reframe: vi.fn(),
  }))!
  return { pages, scope, id, width, height, select }
}

describe('viewer half pages', () => {
  beforeEach(() => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('turns within an odd-width scan before selecting a file, and enters its last half on return', async () => {
    const { pages, scope, id, width, select } = setupPages()
    expect(pages.pageWidth.value).toBe(801)
    pages.toggleHalfPages()
    expect(pages.canMovePrevious.value).toBe(false)
    expect([pages.side.value, pages.pageLeft.value, pages.pageWidth.value]).toEqual(['left', 0, 400])
    pages.moveBy(1)
    expect(select).not.toHaveBeenCalled()
    expect([pages.side.value, pages.pageLeft.value, pages.pageWidth.value]).toEqual(['right', 400, 401])
    pages.moveBy(1)
    expect(select).toHaveBeenLastCalledWith('cover')
    id.value = 'cover'
    width.value = 300
    await nextTick()
    expect(pages.side.value).toBeUndefined()
    expect(pages.canMoveNext.value).toBe(false)
    pages.moveBy(-1)
    expect(select).toHaveBeenLastCalledWith('spread')
    id.value = 'spread'
    width.value = 0
    await nextTick()
    expect(pages.awaitingPageSize.value).toBe(true)
    width.value = 801
    expect(pages.side.value).toBe('right')
    pages.moveBy(-1)
    expect(pages.side.value).toBe('left')
    scope.stop()
  })

  it('supports right-first reading, restarting, and restoring the full image', () => {
    const { pages, scope, select } = setupPages()
    pages.toggleHalfPages()
    pages.toggleReadingDirection()
    expect(pages.side.value).toBe('right')
    pages.moveBy(1)
    expect(pages.side.value).toBe('left')
    pages.restartSequence()
    expect(pages.side.value).toBe('right')
    pages.toggleHalfPages()
    expect([pages.side.value, pages.pageLeft.value, pages.pageWidth.value]).toEqual([undefined, 0, 801])
    expect(select).not.toHaveBeenCalled()
    scope.stop()
  })
})
