/// <reference lib="webworker" />

import { getPdfScope, matchPdfRequest } from './pdfRoute'

const worker = self as unknown as ServiceWorkerGlobalScope
const scope = getPdfScope(worker.location.href)
worker.addEventListener('fetch', event => {
  const response = matchPdfRequest(event.request, scope)
  if (response) event.respondWith(response)
})
