/** Keep PDF navigations in a dedicated scope, including on subdirectory deployments. */
export function getPdfScope(scriptUrl: string): URL {
  return new URL('./websee-pdf/', scriptUrl)
}

const filePath = /^([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\/[^/]+\.pdf$/i

/** Only serve local PDF blobs created by WebSee. Let Chrome handle byte ranges. */
export function matchPdfRequest(request: Request, scope: URL): Promise<Response> | undefined {
  const url = new URL(request.url)
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return
  const match = filePath.exec(url.pathname.slice(scope.pathname.length))
  if (!match || (request.method !== 'GET' && request.method !== 'HEAD')) return
  return readPdfBlob(request, `blob:${scope.origin}/${match[1]}`)
}

async function readPdfBlob(request: Request, blobUrl: string): Promise<Response> {
  try {
    const range = request.headers.get('Range')
    const response = await fetch(blobUrl, { headers: range ? { Range: range } : undefined })
    if (response.status === 416) return new Response(null, { status: 416, headers: response.headers })
    if (!response.ok || response.headers.get('Content-Type') !== 'application/pdf') {
      return new Response(null, { status: 404 })
    }
    const headers = new Headers(response.headers)
    headers.set('Accept-Ranges', 'bytes')
    headers.set('Cache-Control', 'no-store')
    headers.set('X-Content-Type-Options', 'nosniff')
    // Returning the blob Response itself would expose its UUID as the viewer's filename.
    return new Response(request.method === 'HEAD' ? null : response.body, { status: response.status, headers })
  } catch {
    return new Response('PDF를 다시 열려면 WebSee에서 파일을 선택해 주세요.', {
      status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }
}
