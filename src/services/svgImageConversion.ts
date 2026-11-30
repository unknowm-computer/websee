import {
  ImageConversionSkipError, renderImageConversion, type ImageConversionOptions, type ImageConversionResult,
} from './imageConversion'

export async function convertSvgImage(file: Blob, options: ImageConversionOptions, signal: AbortSignal): Promise<ImageConversionResult> {
  const document = new DOMParser().parseFromString(await file.text(), 'image/svg+xml')
  const svg = document.documentElement
  if (!(svg instanceof SVGSVGElement)) throw new Error('SVG 파일을 읽을 수 없습니다.')
  const hasAnimation = svg.querySelector('animate, animateMotion, animateTransform, animateColor, set, discard')
    || [...svg.querySelectorAll('style')].some(style => /@(?:-webkit-)?keyframes\b/i.test(style.textContent ?? ''))
  if (hasAnimation) throw new ImageConversionSkipError('움직이는 SVG는 건너뜁니다.')
  signal.throwIfAborted()

  // SVG image mode disables scripts and external resources. Drawing the vector directly
  // at the output size also keeps thin paths sharp when enlarging icons.
  const image = new Image()
  const url = URL.createObjectURL(file.type === 'image/svg+xml' ? file : new Blob([file], { type: 'image/svg+xml' }))
  const stop = () => image.removeAttribute('src')
  signal.addEventListener('abort', stop, { once: true })
  try {
    image.src = url
    await image.decode()
    signal.throwIfAborted()
    return await renderImageConversion(image, image.naturalWidth, image.naturalHeight,
      options.format === 'original' ? 'png' : options.format, options)
  } finally {
    signal.removeEventListener('abort', stop)
    URL.revokeObjectURL(url)
  }
}
