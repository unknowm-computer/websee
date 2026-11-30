import pdfWorkerUrl from './pdfViewer.worker?worker&url'
import { getPdfScope } from './pdfRoute'

function isWorkerReady(worker: ServiceWorker): Promise<boolean> {
  return new Promise(resolve => {
    const onStateChange = (): void => {
      if (worker.state !== 'activated' && worker.state !== 'redundant') return
      worker.removeEventListener('statechange', onStateChange)
      resolve(worker.state === 'activated')
    }
    worker.addEventListener('statechange', onStateChange)
    onStateChange()
  })
}

async function getPdfViewUrl(blobUrl: string, name: string): Promise<string> {
  if (!navigator.serviceWorker) return blobUrl
  try {
    // A WebSee tab can load a newer build than the extension background worker.
    // Install this build's PDF handler under its own scope before navigating.
    const scriptUrl = new URL(pdfWorkerUrl, window.location.href)
    const scope = getPdfScope(scriptUrl.href)
    const registration = await navigator.serviceWorker.register(scriptUrl, { scope: scope.href, type: 'module' })
    const worker = registration.active ?? registration.waiting ?? registration.installing
    if (!worker || !await isWorkerReady(worker)) return blobUrl
    const id = blobUrl.slice(blobUrl.lastIndexOf('/') + 1)
    return new URL(`${id}/${encodeURIComponent(name)}`, scope).href
  } catch {
    return blobUrl
  }
}

/** Open during the user gesture, before an archived PDF needs to be extracted. */
export async function openPdfInNewTab(name: string, readFile: () => Promise<File>): Promise<void> {
  const tab = window.open('about:blank', '_blank')
  if (!tab) throw new Error('PDF를 열려면 WebSee의 팝업을 허용해 주세요.')

  let url: string | undefined
  try {
    tab.opener = null
    tab.document.title = name
    tab.document.body.textContent = 'PDF를 여는 중입니다…'
    const file = await readFile()
    if (tab.closed) return
    // getFile() can return a snapshot whose underlying file is no longer readable.
    if (!(await file.slice(0, 1).arrayBuffer()).byteLength) throw new Error('Empty PDF')
    const pdf = file.type === 'application/pdf' ? file : new File([file], name, { type: 'application/pdf' })
    url = URL.createObjectURL(pdf)
    const viewUrl = await getPdfViewUrl(url, name)
    if (tab.closed) {
      URL.revokeObjectURL(url)
      return
    }
    tab.location.replace(viewUrl)

    // The native viewer can request more bytes or reload while its tab is open.
    const pdfUrl = url
    const timer = window.setInterval(() => {
      if (tab.closed) {
        window.clearInterval(timer)
        URL.revokeObjectURL(pdfUrl)
      }
    }, 2000)
  } catch (error) {
    if (url) URL.revokeObjectURL(url)
    tab.close()
    throw new Error('PDF를 열지 못했습니다. 파일이 비어 있거나 이동되었는지 확인하고 다시 선택해 주세요.', { cause: error })
  }
}
