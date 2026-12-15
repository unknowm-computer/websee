import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createThirdPartyNotices, renderPackageNotices } from '../build/thirdPartyNotices'

describe('third-party notices', () => {
  let root: string

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'websee-licenses-'))
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  function addPackage(name: string, version = '1.0.0'): string {
    const directory = join(root, 'node_modules', name)
    mkdirSync(directory, { recursive: true })
    writeFileSync(join(directory, 'package.json'), JSON.stringify({ name, version, license: 'MIT', main: 'index.ts' }))
    writeFileSync(join(directory, 'index.ts'), `export default "${name}"`)
    return directory
  }

  it('includes worker-only dependencies, groups identical texts and omits unused packages', async () => {
    const app = addPackage('app-dep')
    const worker = addPackage('@scope/worker-dep')
    addPackage('unused')
    writeFileSync(join(app, 'LICENSE'), 'Shared license text')
    writeFileSync(join(worker, 'license.md'), 'Shared license text')
    writeFileSync(join(root, 'worker.ts'), "import value from '@scope/worker-dep'; postMessage(value)")
    writeFileSync(join(root, 'app.ts'), `
      import value from 'app-dep'
      new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }).postMessage(value)
    `)
    const notices = createThirdPartyNotices()
    await build({
      root, configFile: false, logLevel: 'silent',
      plugins: [notices.app],
      worker: { plugins: () => [notices.worker()] },
      build: { rollupOptions: { input: join(root, 'app.ts') } },
    })
    const text = readFileSync(join(root, 'dist/THIRD_PARTY_NOTICES.txt'), 'utf8')
    expect(text).toContain('@scope/worker-dep@1.0.0 (MIT)\napp-dep@1.0.0 (MIT)')
    expect(text.match(/Shared license text/g)).toHaveLength(1)
    expect(text).not.toContain('unused@1.0.0')
  })

  it('requires a non-empty license even when the package provides a NOTICE', () => {
    const directory = addPackage('example')
    writeFileSync(join(directory, 'NOTICE.txt'), 'Additional attribution')
    expect(() => renderPackageNotices([directory])).toThrow('Missing license text for example@1.0.0')
    writeFileSync(join(directory, 'COPYING'), ' ')
    expect(() => renderPackageNotices([directory])).toThrow('Empty license')
    writeFileSync(join(directory, 'COPYING'), 'License text')
    expect(renderPackageNotices([directory])).toContain('License text\n\nAdditional attribution')
  })

  it('requires reviewed notices for a new native package version', () => {
    const directory = addPackage('onnxruntime-web', '99.0.0')
    expect(() => renderPackageNotices([directory])).toThrow('build/notices/onnxruntime-web@99.0.0.txt')
  })
})
