import { computed, ref, watch, type CSSProperties, type Ref } from 'vue'

import { calculateAnchoredPan, clampPanValue, clampScale, getWheelPanDelta, MIN_VIEWER_SCALE, type ViewerPoint } from '@/utils/viewerGeometry'
import type { ViewerZoomMode } from '@/utils/viewerPreferences'

interface ImageSize {
  width: number
  height: number
}

export function useComparisonViewport(stage: Ref<HTMLElement | undefined>, getSourceSize: () => ImageSize) {
  const source = computed(getSourceSize)
  const viewport = ref<ImageSize>({ width: 0, height: 0 })
  const mode = ref<ViewerZoomMode>('fit')
  const customScale = ref(1)
  const pan = ref<ViewerPoint>({ x: 0, y: 0 })

  watch(stage, (element, _, onCleanup) => {
    if (!element) return
    const measure = (): void => {
      viewport.value = { width: element.clientWidth, height: element.clientHeight }
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    onCleanup(() => observer.disconnect())
  }, { flush: 'post', immediate: true })

  const widthScale = computed(() => viewport.value.width / source.value.width || 1)
  const fitScale = computed(() => Math.min(widthScale.value, viewport.value.height / source.value.height || 1))
  // Panoramas may need less than the viewer's usual 3% minimum to fit in the stage.
  const minimumScale = computed(() => Math.min(MIN_VIEWER_SCALE, fitScale.value))
  const scale = computed(() => {
    if (mode.value === 'actual') return 1
    if (mode.value === 'custom') return customScale.value
    return clampScale(mode.value === 'width' ? widthScale.value : fitScale.value, minimumScale.value)
  })
  const width = computed(() => source.value.width * scale.value)
  const height = computed(() => source.value.height * scale.value)
  const maxPanX = computed(() => Math.max(0, (width.value - viewport.value.width) / 2))
  const maxPanY = computed(() => Math.max(0, (height.value - viewport.value.height) / 2))
  const canPan = computed(() => maxPanX.value > 0.5 || maxPanY.value > 0.5)
  const imageStyle = computed<CSSProperties>(() => ({
    width: `${width.value}px`,
    height: `${height.value}px`,
    transform: `translate(-50%, -50%) translate(${pan.value.x}px, ${pan.value.y}px)`,
  }))

  function setPan(x: number, y: number): void {
    pan.value = { x: clampPanValue(x, maxPanX.value), y: clampPanValue(y, maxPanY.value) }
  }

  function panBy(dx: number, dy: number): void {
    setPan(pan.value.x + dx, pan.value.y + dy)
  }

  function setMode(next: Exclude<ViewerZoomMode, 'custom'>): void {
    mode.value = next
    setPan(0, maxPanY.value)
  }

  function changeZoom(multiplier: number, anchor: ViewerPoint = { x: 0, y: 0 }): void {
    const previous = scale.value
    const next = clampScale(previous * multiplier, minimumScale.value)
    const offset = calculateAnchoredPan(pan.value, anchor, next / previous)
    customScale.value = next
    mode.value = 'custom'
    setPan(offset.x, offset.y)
  }

  function handleWheel(event: WheelEvent): void {
    if (event.ctrlKey) {
      const bounds = stage.value?.getBoundingClientRect()
      if (bounds && event.deltaY !== 0) {
        changeZoom(event.deltaY < 0 ? 1.12 : 0.88, {
          x: event.clientX - bounds.left - bounds.width / 2,
          y: event.clientY - bounds.top - bounds.height / 2,
        })
      }
      return
    }
    const delta = getWheelPanDelta(event, viewport.value.width, viewport.value.height)
    panBy(-delta.x, -delta.y)
  }

  watch([maxPanX, maxPanY], () => setPan(pan.value.x, pan.value.y))
  watch(source, () => setMode('fit'))

  return { mode, scale, canPan, imageStyle, changeZoom, setMode, handleWheel, panBy }
}
