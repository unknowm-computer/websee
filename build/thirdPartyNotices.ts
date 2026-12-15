import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { normalizePath, type Plugin } from 'vite'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const noticesDir = join(projectRoot, 'build/notices')

// These packages ship compiled code with additional, version-specific notices.
const nativePackages = new Set([
  '@jsquash/oxipng', 'js-mozjpeg', 'libarchive.js', 'mediainfo.js', 'node-unrar-js', 'onnxruntime-web',
])

function readText(path: string): string {
  const text = readFileSync(path, 'utf8').replace(/\r\n?/g, '\n').trimEnd()
  if (!text.trim()) throw new Error(`Empty license or notice: ${path}`)
  return text
}

function packageDirectory(id: string): string | undefined {
  // Use the actual module path so nested versions and scoped packages stay distinct.
  const path = normalizePath(id.replace(/^\0/, '')).split('?')[0]
  const marker = '/node_modules/'
  const index = path.lastIndexOf(marker)
  if (index < 0) return undefined
  const base = path.slice(0, index + marker.length)
  const parts = path.slice(base.length).split('/')
  return base + parts.slice(0, parts[0].startsWith('@') ? 2 : 1).join('/')
}

function packageNotice(directory: string): { title: string; text: string } {
  const { name, version, license } = JSON.parse(readText(join(directory, 'package.json'))) as {
    name: string
    version: string
    license?: string
  }
  const id = `${name}@${version}`
  const files = readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => entry.name)
    .sort()
  const licenses = files.filter(file => /^(licen[cs]es?|copying)([._-]|$)/i.test(file))
  const notices = files.filter(file => /^(notice|third[-_]?party[-_]?notices?)([._-]|$)/i.test(file))
  const texts = [...licenses, ...notices].map(file => readText(join(directory, file)))

  // The published onnxruntime-web package omits its MIT license. The pinned
  // upstream copy and Microsoft's third-party notices are kept together.
  if (!licenses.length && name !== 'onnxruntime-web') {
    throw new Error(`Missing license text for ${id}. Review its distribution terms before building.`)
  }
  if (nativePackages.has(name)) {
    const file = `${id.replace('/', '-')}.txt`
    if (!existsSync(join(noticesDir, file))) {
      throw new Error(`Review native notices for ${id} and add build/notices/${file}`)
    }
    texts.push(readText(join(noticesDir, file)))
  }
  return { title: license ? `${id} (${license})` : id, text: texts.join('\n\n') }
}

export function renderPackageNotices(directories: Iterable<string>): string {
  const groups = new Map<string, Set<string>>()
  for (const directory of directories) {
    const { title, text } = packageNotice(directory)
    const titles = groups.get(text) ?? new Set<string>()
    titles.add(title)
    groups.set(text, titles)
  }
  return [...groups].map(([text, titles]) => [
    ...[...titles].sort(), '---', text,
  ].join('\n')).sort().join('\n\n\n')
}

export function createThirdPartyNotices(): { app: Plugin; worker: () => Plugin } {
  const directories = new Set<string>()

  // Vite creates separate Rollup bundles for workers. Only the app emits the file.
  function plugin(worker: boolean): Plugin {
    return {
      name: 'websee-third-party-notices',
      apply: 'build',
      buildStart() {
        if (!worker) directories.clear()
      },
      generateBundle(_, bundle) {
        for (const entry of Object.values(bundle)) {
          if (entry.type !== 'chunk') continue
          for (const [id, module] of Object.entries(entry.modules)) {
            if (!module.renderedLength) continue
            const directory = packageDirectory(id)
            if (directory) directories.add(directory)
          }
        }
        if (worker) return
        const source = [
          'WebSee — Third-party notices',
          readText(join(noticesDir, 'assets.txt')),
          readText(join(projectRoot, 'public/fonts/pretendard-gov/LICENSE.txt')),
          'Bundled npm packages\n====================',
          renderPackageNotices(directories),
        ].join('\n\n') + '\n'
        this.emitFile({ type: 'asset', fileName: 'THIRD_PARTY_NOTICES.txt', source })
      },
    }
  }
  return { app: plugin(false), worker: () => plugin(true) }
}
