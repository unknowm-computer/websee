import { afterEach, expect, it, vi } from 'vitest'

import { openPdfInNewTab } from '@/services/openPdf'

function mockPdfTab() {
  const tab = {
    opener: {}, document: { title: '', body: { textContent: '' } },
    location: { replace: vi.fn() }, closed: false, close: vi.fn(),
  }
  const open = vi.fn(() => tab)
  const worker = Object.assign(new EventTarget(), { state: 'activated' })
  const register = vi.fn().mockResolvedValue({ active: worker })
  vi.stubGlobal('navigator', { serviceWorker: { register } })
  vi.stubGlobal('window', {
    open, setInterval, clearInterval,
    location: { protocol: 'chrome-extension:', href: 'chrome-extension://websee/index.html' },
  })
  return { open, tab, register }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('opens before extracting, then navigates to a PDF URL that stays valid until the tab closes', async () => {
  vi.useFakeTimers()
  const { open, tab, register } = mockPdfTab()
  const id = '12345678-1234-1234-1234-123456789abc'
  const blobUrl = `blob:chrome-extension://websee/${id}`
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue(blobUrl)
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  const read = vi.fn(async () => {
    expect(open).toHaveBeenCalledOnce()
    expect(tab.opener).toBeNull()
    return new File(['%PDF-1.7'], 'book.PDF', { type: 'application/octet-stream' })
  })
  const name = '보고서 #100%.PDF'
  await openPdfInNewTab(name, read)
  expect(create.mock.calls[0][0]).toMatchObject({ type: 'application/pdf' })
  const [scriptUrl, options] = register.mock.calls[0]
  expect(options).toEqual({ type: 'module', scope: new URL('./websee-pdf/', scriptUrl).href })
  expect(options.scope).not.toBe('chrome-extension://websee/')
  const viewUrl = new URL(`${id}/${encodeURIComponent(name)}`, options.scope).href
  expect(tab.location.replace).toHaveBeenCalledWith(viewUrl)
  vi.advanceTimersByTime(60_000)
  expect(revoke).not.toHaveBeenCalled()
  tab.closed = true
  vi.runOnlyPendingTimers()
  expect(revoke).toHaveBeenCalledWith(blobUrl)
})

it.each(['registration failure', 'activation failure'])('opens the blob directly after %s', async reason => {
  vi.useFakeTimers()
  const { tab, register } = mockPdfTab()
  if (reason === 'registration failure') register.mockRejectedValueOnce(new Error('Registration blocked'))
  else register.mockResolvedValueOnce({ installing: Object.assign(new EventTarget(), { state: 'redundant' }) })
  const blobUrl = 'blob:chrome-extension://websee/37b90638-51ce-4e3c-81dc-0f0bd1e698e0'
  vi.spyOn(URL, 'createObjectURL').mockReturnValue(blobUrl)
  const file = new File(['%PDF-1.7'], '한글.pdf', { type: 'application/pdf' })
  await openPdfInNewTab(file.name, async () => file)
  expect(tab.location.replace).toHaveBeenCalledWith(blobUrl)
})

it('waits for the dedicated PDF worker before the first extension navigation', async () => {
  vi.useFakeTimers()
  const { tab, register } = mockPdfTab()
  const worker = Object.assign(new EventTarget(), { state: 'installing' })
  register.mockResolvedValueOnce({ installing: worker })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:chrome-extension://websee/afe70ffe-b66e-4ab9-a92f-d782ca32ff91')
  const file = new File(['%PDF-1.7'], 'report.pdf')
  const opening = openPdfInNewTab(file.name, async () => file)
  await vi.waitFor(() => expect(register).toHaveBeenCalledOnce())
  expect(tab.location.replace).not.toHaveBeenCalled()
  worker.state = 'activated'
  worker.dispatchEvent(new Event('statechange'))
  await opening
  expect(tab.location.replace).toHaveBeenCalledWith(expect.stringMatching(/\/websee-pdf\/[^/]+\/report\.pdf$/))
  tab.closed = true
  vi.runOnlyPendingTimers()
})

it('reports a stale local file before navigating the new tab', async () => {
  const { tab, register } = mockPdfTab()
  const file = new File(['%PDF-1.7'], 'moved.pdf', { type: 'application/pdf' })
  const part = file.slice(0, 1)
  vi.spyOn(part, 'arrayBuffer').mockRejectedValueOnce(new DOMException('Missing', 'NotReadableError'))
  vi.spyOn(file, 'slice').mockReturnValueOnce(part)
  await expect(openPdfInNewTab(file.name, async () => file)).rejects.toThrow('다시 선택')
  expect(tab.location.replace).not.toHaveBeenCalled()
  expect(tab.close).toHaveBeenCalledOnce()
  expect(register).not.toHaveBeenCalled()
})

it('closes the empty tab if reading the selected PDF fails', async () => {
  const { tab } = mockPdfTab()
  await expect(openPdfInNewTab('missing.pdf', async () => { throw new Error('missing') })).rejects.toThrow('PDF')
  expect(tab.close).toHaveBeenCalledOnce()
  expect(tab.location.replace).not.toHaveBeenCalled()
})

it('reports a blocked popup before reading the file', async () => {
  vi.stubGlobal('window', { open: () => null })
  const read = vi.fn<() => Promise<File>>()
  await expect(openPdfInNewTab('book.pdf', read)).rejects.toThrow('팝업')
  expect(read).not.toHaveBeenCalled()
})
