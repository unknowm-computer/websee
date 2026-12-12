import { onBeforeUnmount, shallowRef } from 'vue'
import type { ImageBounds } from '@/types/imageTranslation'
import type { OcrEngineId, VisionOcrLanguage } from '@/types/translationEngine'

export type RegionOcrPanelState =
  | { phase: 'recognizing' | 'error'; message: string }
  | { phase: 'result'; text: string }

export type RegionOcrMode = 'extract' | 'translate'
type RegionOcrState = RegionOcrPanelState | { phase: 'idle' } | { phase: 'selecting'; mode: RegionOcrMode }

export function useRegionOcr() {
  const state = shallowRef<RegionOcrState>({ phase: 'idle' })
  let request: AbortController | undefined

  function clear(): void {
    request?.abort()
    request = undefined
    state.value = { phase: 'idle' }
  }

  function select(mode: RegionOcrMode): void {
    clear()
    state.value = { phase: 'selecting', mode }
  }

  async function recognize(
    file: File, bounds: ImageBounds, engine: OcrEngineId,
    visionOcrLanguage: VisionOcrLanguage = 'auto',
  ): Promise<void> {
    if (state.value.phase !== 'selecting' || state.value.mode !== 'extract') return
    const controller = new AbortController()
    request = controller
    state.value = { phase: 'recognizing', message: '선택한 영역의 글자를 인식하는 중입니다.' }
    try {
      const { extractRegionText } = await import('@/services/imageTranslation/extractRegionText')
      controller.signal.throwIfAborted()
      const text = await extractRegionText(file, bounds, engine, controller.signal, progress => {
        if (!controller.signal.aborted) state.value = { phase: 'recognizing', message: progress.message }
      }, engine === 'apple-vision' ? visionOcrLanguage : 'auto')
      if (!controller.signal.aborted) state.value = { phase: 'result', text }
    } catch (error) {
      if (!controller.signal.aborted) {
        state.value = { phase: 'error', message: error instanceof Error ? error.message : '글자를 인식하지 못했습니다.' }
      }
    } finally {
      if (request === controller) request = undefined
    }
  }

  onBeforeUnmount(clear)
  return { state, clear, select, recognize }
}
