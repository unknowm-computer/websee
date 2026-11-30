<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'

import ImageComparisonDialog from '@/components/app/ImageComparisonDialog.vue'
import AppDialog from '@/components/common/AppDialog.vue'
import SvgIcon from '@/components/common/SvgIcon.vue'
import { useImageConversion } from '@/composables/useImageConversion'
import type { ImageConversionOptions } from '@/services/imageConversion'
import type { ImageConversionJob, ImageConversionRow } from '@/types/imageConversion'
import type { MediaItem } from '@/types/media'
import { formatBytes, getMediaMimeType } from '@/utils/media'

interface Props {
  items: readonly MediaItem[]
  excludedCount: number
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (event: 'close'): void
  (event: 'files-saved', files: readonly FileSystemFileHandle[], directory?: FileSystemDirectoryHandle): void
}>()

const { phase, results, message, run, save, cancel, reset } = useImageConversion(() => props.items)
const comparison = ref<ImageConversionRow>()
const busy = computed(() => phase.value !== 'idle')
const formId = useId()
const single = computed(() => props.items.length === 1 ? props.items[0] : undefined)
const sourceTypes = computed(() => props.items.map(item => getMediaMimeType(item.name)))
const hasSvg = computed(() => sourceTypes.value.includes('image/svg+xml'))
const onlySvg = computed(() => sourceTypes.value.every(type => type === 'image/svg+xml'))
const canKeepFormat = computed(() => sourceTypes.value.every(type =>
  ['image/jpeg', 'image/png', 'image/webp'].includes(type),
))
const optimizableCount = computed(() => sourceTypes.value.filter(type =>
  type === 'image/jpeg' || type === 'image/png',
).length)

const mode = ref<ImageConversionJob['mode']>('convert')
const format = ref<ImageConversionOptions['format']>(hasSvg.value ? 'png' : canKeepFormat.value ? 'original' : 'webp')
const sizeMode = ref<ImageConversionOptions['resize']['mode']>('original')
const percent = ref(50)
const quality = ref(80)
const background = ref('#ffffff')
const withoutEnlargement = ref(!onlySvg.value)
const lastAxis = ref<'width' | 'height'>('width')
const pixelWidth = ref<number | null>()
const pixelHeight = ref<number | null>()

const usesQuality = computed(() => format.value === 'original'
  ? sourceTypes.value.some(type => type === 'image/jpeg' || type === 'image/webp')
  : format.value === 'jpeg' || format.value === 'webp')
const usesBackground = computed(() => format.value === 'jpeg' &&
  sourceTypes.value.some(type => type !== 'image/jpeg'))

function editQuality(event: Event): void {
  const input = event.currentTarget as HTMLInputElement
  if (input.validity.valid) quality.value = input.valueAsNumber
}

function pixelValue(axis: 'width' | 'height'): number | undefined {
  const value = axis === 'width' ? pixelWidth.value : pixelHeight.value
  const item = single.value
  if (!item) return value === undefined ? (axis === 'width' ? 1920 : 1080) : value ?? undefined
  if (axis === lastAxis.value) return value === undefined ? item[axis] : value ?? undefined
  const otherValue = lastAxis.value === 'width' ? pixelWidth.value : pixelHeight.value
  const original = item[axis]
  const otherOriginal = item[lastAxis.value]
  if (otherValue === undefined) return original
  if (!otherValue) return undefined
  return original && otherOriginal ? Math.max(1, Math.round(otherValue * original / otherOriginal)) : undefined
}

function editPixels(axis: 'width' | 'height', event: Event): void {
  const input = event.currentTarget as HTMLInputElement
  const value = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : null
  lastAxis.value = axis
  if (axis === 'width') pixelWidth.value = value
  else pixelHeight.value = value
}

const job = computed<ImageConversionJob>(() => {
  if (mode.value === 'optimize') return { mode: 'optimize' }
  let resize: ImageConversionOptions['resize'] = { mode: 'original' }
  if (sizeMode.value === 'percent') resize = { mode: 'percent', percent: percent.value }
  if (sizeMode.value === 'pixels') {
    resize = {
      mode: 'pixels',
      width: !single.value || lastAxis.value === 'width' ? pixelValue('width') : undefined,
      height: !single.value || lastAxis.value === 'height' ? pixelValue('height') : undefined,
      withoutEnlargement: !single.value && withoutEnlargement.value,
    }
  }
  return { mode: 'convert', options: { format: format.value, resize, quality: quality.value / 100, background: background.value } }
})

watch(job, () => { if (!busy.value) reset() })

const counts = computed(() => {
  const total = { ready: 0, saved: 0, skipped: 0, failed: 0 }
  for (const row of results.value) total[row.status]++
  return total
})

const statusLabels: Record<ImageConversionRow['status'], string> = {
  ready: '저장 대기', skipped: '건너뜀', failed: '실패', saved: '저장 완료',
}

async function saveResults(): Promise<void> {
  const { files, directory } = await save()
  if (files.length) emit('files-saved', files, directory)
}

function sizeChange(original: number, output: number): string {
  if (original === output) return '용량 동일'
  if (!original) return ''
  const percentChange = Math.abs(output - original) * 100 / original
  const amount = percentChange < 0.1 ? '0.1% 미만' : `${Number(percentChange.toFixed(1))}%`
  return `${amount} ${output < original ? '감소' : '증가'}`
}
</script>

<template>
  <AppDialog
    title="이미지 변환"
    panel-class="image-conversion-dialog"
    :busy="busy"
    :close-on-backdrop-click="false"
    @close="emit('close')"
  >
    <template #title-icon><SvgIcon name="wallpaper-slideshow" :size="18" /></template>

    <div class="image-conversion-dialog__body">
      <p class="image-conversion-dialog__selection">
        <strong v-if="single">{{ single.name }}</strong>
        <strong v-else>대상 이미지 {{ items.length }}개</strong>
        <span v-if="single">
          {{ formatBytes(single.size) }}
          <template v-if="single.width && single.height"> · {{ single.width }} × {{ single.height }}</template>
        </span>
        <span v-if="excludedCount">대상 외 {{ excludedCount }}개</span>
      </p>

      <form :id="formId" @submit.prevent="run(job)">
        <fieldset class="image-conversion-dialog__controls" :disabled="busy">
          <legend>변환 설정</legend>
          <label class="image-conversion-dialog__field">
            <span>작업</span>
            <select v-model="mode">
              <option value="convert">형식·크기 변경</option>
              <option value="optimize" :disabled="!optimizableCount">무손실 최적화 (JPEG·PNG)</option>
            </select>
          </label>

          <template v-if="mode === 'convert'">
            <label class="image-conversion-dialog__field">
              <span>출력 형식</span>
              <select v-model="format">
                <option v-if="canKeepFormat" value="original">원본 형식</option>
                <option value="jpeg">JPEG</option>
                <option value="png">PNG</option>
                <option value="webp">WebP</option>
              </select>
            </label>
            <div v-if="usesQuality" class="image-conversion-dialog__field">
              <label :for="`${formId}-quality`">품질</label>
              <span class="image-conversion-dialog__range">
                <input :id="`${formId}-quality`" v-model.number="quality" type="range" min="1" max="100" :aria-valuetext="`${quality}%`" />
                <label class="image-conversion-dialog__quality-value">
                  <input :value="quality" type="number" min="1" max="100" step="1" required aria-label="품질 직접 입력 (%)" @input="editQuality" />
                  %
                </label>
              </span>
            </div>
            <label v-if="usesBackground" class="image-conversion-dialog__field">
              <span>투명 영역 배경색</span>
              <input v-model="background" type="color" />
            </label>
            <label class="image-conversion-dialog__field">
              <span>이미지 크기</span>
              <select v-model="sizeMode">
                <option value="original">원본 크기</option>
                <option value="percent">비율로 조절</option>
                <option value="pixels">픽셀로 지정</option>
              </select>
            </label>
            <label v-if="sizeMode === 'percent'" class="image-conversion-dialog__field">
              <span>크기 비율 (%)</span>
              <input v-model.number="percent" type="number" min="1" step="1" required />
            </label>
            <template v-if="sizeMode === 'pixels'">
              <div class="image-conversion-dialog__dimensions">
                <label>
                  {{ single ? '가로' : '최대 가로' }} (px)
                  <input type="number" min="1" step="1" :required="single ? lastAxis === 'width' : !pixelValue('height')"
                    :value="pixelValue('width')" @input="editPixels('width', $event)" />
                </label>
                <label>
                  {{ single ? '세로' : '최대 세로' }} (px)
                  <input type="number" min="1" step="1" :required="single ? lastAxis === 'height' : !pixelValue('width')"
                    :value="pixelValue('height')" @input="editPixels('height', $event)" />
                </label>
              </div>
              <p class="image-conversion-dialog__hint">{{ single
                ? '가로나 세로를 입력하면 원본 비율에 맞춥니다.'
                : '한쪽만 입력하면 해당 길이에 맞추고, 둘 다 입력하면 그 범위 안에 맞춥니다.' }}</p>
              <label v-if="!single"><input v-model="withoutEnlargement" type="checkbox" /> 작은 이미지 확대 안 함</label>
            </template>
            <p v-if="hasSvg" class="image-conversion-dialog__hint">정적 SVG는 지정한 크기로 그려서 저장합니다. 움직이는 SVG는 건너뜁니다.</p>
            <p v-if="!onlySvg" class="image-conversion-dialog__hint">변환본에는 촬영일·위치 등 원본 EXIF 정보가 포함되지 않습니다.</p>
          </template>
          <p v-else class="image-conversion-dialog__hint">
            원본 화질과 해상도를 유지하며 용량이 줄어든 파일만 저장할 수 있습니다.
            <template v-if="optimizableCount < items.length">JPEG·PNG {{ optimizableCount }}개가 대상입니다.</template>
          </p>
        </fieldset>
      </form>

      <p v-if="busy || message" role="status">
        <template v-if="phase === 'processing'">처리 중 · {{ results.length }} / {{ items.length }}</template>
        <template v-else-if="phase === 'saving'">저장 중 · {{ counts.saved }}개 완료</template>
        <template v-else>{{ message }}</template>
      </p>
      <progress v-if="phase === 'processing'" :value="results.length" :max="items.length" aria-label="이미지 처리 진행률" />

      <section v-if="results.length" class="image-conversion-dialog__results" aria-label="처리 결과">
        <strong>처리 결과</strong>
        <p class="image-conversion-dialog__hint" role="status">
          저장 대기 {{ counts.ready }}개 · 저장 완료 {{ counts.saved }}개 · 건너뜀 {{ counts.skipped }}개 · 실패 {{ counts.failed }}개
        </p>
        <ul class="image-conversion-dialog__list">
          <li
            v-for="row in results"
            :key="row.id"
            class="image-conversion-dialog__result"
            :class="{ 'image-conversion-dialog__result--comparable': row.images }"
          >
            <button
              v-if="row.images"
              type="button"
              class="action-button image-conversion-dialog__compare"
              :aria-label="`${row.name} 변환 전후 비교`"
              title="변환 전후 비교"
              @click="comparison = row"
            >
              <SvgIcon name="open-in-new" :size="16" />
            </button>
            <strong>{{ row.name }}</strong>
            <span v-if="row.outputName && row.name !== row.outputName"> → {{ row.outputName }}</span>
            <span class="image-conversion-dialog__row-status" :class="{ 'image-conversion-dialog__row-status--failed': row.status === 'failed' }">
              {{ statusLabels[row.status] }}
            </span>
            <div v-if="row.originalWidth && row.originalHeight && row.width && row.height">
              {{ row.originalWidth }} × {{ row.originalHeight }} → {{ row.width }} × {{ row.height }} px
            </div>
            <div v-if="row.images">
              {{ formatBytes(row.originalBytes) }} → {{ formatBytes(row.images.output.size) }} · {{ sizeChange(row.originalBytes, row.images.output.size) }}
            </div>
            <div v-if="row.note">{{ row.note }}</div>
          </li>
        </ul>
      </section>
    </div>

    <ImageComparisonDialog
      v-if="comparison?.images"
      :row="comparison"
      :original="comparison.images.original"
      :output="comparison.images.output"
      :size-delta="sizeChange(comparison.originalBytes, comparison.images.output.size)"
      @close="comparison = undefined"
    />

    <template #actions="{ close }">
      <button v-if="busy" type="button" class="action-button" @click="cancel">
        {{ phase === 'saving' ? '저장 중지' : '처리 취소' }}
      </button>
      <template v-else>
        <button type="submit" class="action-button" :form="formId" :disabled="!items.length">
          {{ mode === 'optimize' ? '최적화' : '변환' }}
        </button>
        <button v-if="counts.ready" type="button" class="action-button action-button--primary" @click="saveResults">
          {{ single ? '다른 이름으로 저장' : '폴더에 저장' }}
        </button>
        <button type="button" class="action-button" @click="close">닫기</button>
      </template>
    </template>
  </AppDialog>
</template>

<style lang="scss">
.image-conversion-dialog {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  width: min(500px, 100%);
  max-height: 100%;

  &__body {
    display: grid;
    gap: 12px;
    padding: 12px;
    overflow: auto;

    p { margin: 0; }
    progress { width: 100%; }
  }

  &__selection {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 10px;
    overflow-wrap: anywhere;
  }

  &__controls,
  &__results {
    display: grid;
    gap: 8px;
    min-width: 0;
    padding: 10px;
    margin: 0;
    background: var(--color-light);
    border: 1px solid var(--color-shadow);
  }

  &__field {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;

    select { max-width: 65%; }
    input[type='number'] { width: 6em; }
  }

  &__range,
  &__dimensions {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  &__range {
    min-width: 0;
    input[type='range'] { min-width: 0; width: min(26vw, 130px); }
  }

  &__quality-value {
    display: flex;
    align-items: center;
    gap: 2px;
    input[type='number'] { width: 4em; text-align: end; }
  }

  &__dimensions {
    flex-wrap: wrap;
    justify-content: space-between;
    input { width: 6em; }
  }

  &__hint,
  &__selection span,
  &__row-status { color: var(--color-muted); }

  &__row-status {
    margin-inline-start: 6px;
    &--failed { color: var(--color-error); }
  }

  &__list {
    max-height: 28vh;
    padding: 0;
    margin: 0;
    overflow: auto;
    list-style: none;
  }

  &__result {
    position: relative;
    padding: 6px 0;
    border-top: 1px solid var(--color-face);
    overflow-wrap: anywhere;

    &--comparable { padding-inline-end: 32px; }
  }

  &__compare {
    position: absolute;
    inset-block-start: 4px;
    inset-inline-end: 2px;
    display: grid;
    width: 27px;
    height: 27px;
    padding: 0;
    place-items: center;
  }

  @media (hover: hover) and (pointer: fine) {
    &__result:not(:hover):not(:focus-within) &__compare { opacity: 0; }
  }
}
</style>
