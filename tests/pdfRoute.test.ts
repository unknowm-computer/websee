import { afterEach, expect, it, vi } from 'vitest'

import { getPdfScope, matchPdfRequest } from '@/services/pdfRoute'

const scope = getPdfScope('https://websee.test/app/assets/pdf-worker.js')
const id = '12345678-1234-1234-1234-123456789abc'
const url = new URL(`${id}/${encodeURIComponent('겨울 #1%.pdf')}`, scope)

afterEach(() => vi.unstubAllGlobals())

it('serves the requested byte range from a local PDF at the named URL', async () => {
  const fetchBlob = vi.fn().mockResolvedValue(new Response('%PDF', {
    status: 206,
    headers: { 'Content-Type': 'application/pdf', 'Content-Range': 'bytes 0-3/40' },
  }))
  vi.stubGlobal('fetch', fetchBlob)
  const response = await matchPdfRequest(new Request(url, { headers: { Range: 'bytes=0-3' } }), scope)
  expect(fetchBlob).toHaveBeenCalledWith(`blob:https://websee.test/${id}`, { headers: { Range: 'bytes=0-3' } })
  expect(response?.status).toBe(206)
  expect(response?.headers.get('Content-Range')).toBe('bytes 0-3/40')
  expect(await response?.text()).toBe('%PDF')
})

it('only handles PDF names and blob identifiers inside its own scope', () => {
  for (const path of ['../other.pdf', 'book.pdf', `${id}/script.html`, 'https://elsewhere.test/report.pdf']) {
    expect(matchPdfRequest(new Request(new URL(path, scope)), scope)).toBeUndefined()
  }
})

it('rejects an expired blob or a blob with a different MIME type', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockRejectedValueOnce(new TypeError('Blob has expired'))
    .mockResolvedValueOnce(new Response('document', { headers: { 'Content-Type': 'text/html' } })))
  const request = new Request(url)
  expect((await matchPdfRequest(request, scope))?.status).toBe(404)
  expect((await matchPdfRequest(request, scope))?.status).toBe(404)
})
