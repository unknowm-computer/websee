import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { openArchiveForExtraction } from '@/services/archiveExtractionReader'

describe('ZIP extraction for disk', () => {
  it('reads entries at absolute offsets when only the tail of a large ZIP is loaded', async () => {
    const stored = new Uint8Array(150_000).fill(31)
    const reader = await openArchiveForExtraction(new File([
      zipSync({ 'big.bin': [stored, { level: 0 }], 'last.txt': strToU8('last') }),
    ], 'big.zip'))
    expect(await (await reader.read(1)).text()).toBe('last')
    expect(new Uint8Array(await (await reader.read(0)).arrayBuffer())).toEqual(stored)
  })

  it('includes non-viewer files, empty directories and nested archives as ordinary bytes', async () => {
    const nested = zipSync({ 'note.txt': strToU8('inside') })
    const zip = zipSync({
      'empty/': new Uint8Array(),
      'bin/data.bin': [new Uint8Array([0, 255]), { level: 0 }],
      'sub/nested.zip': nested,
    })
    const reader = await openArchiveForExtraction(new File([zip], 'sample.CBZ'))
    expect(reader.entries.map(entry => [entry.path, entry.directory])).toEqual([
      ['empty/', true], ['bin/data.bin', false], ['sub/nested.zip', false],
    ])
    expect(new Uint8Array(await (await reader.read(2)).arrayBuffer())).toEqual(nested)
    expect(new Uint8Array(await (await reader.read(1)).arrayBuffer())).toEqual(new Uint8Array([0, 255]))
    reader.close()
  })

  it.each([0, 6] as const)('rejects corrupt checksums at compression level %i', async level => {
    const zip = zipSync({ 'notes': strToU8('these bytes should match the central directory') }, { level })
    const view = new DataView(zip.buffer)
    const centralDirectory = view.getUint32(zip.byteLength - 6, true)
    zip[centralDirectory + 16] ^= 1
    const reader = await openArchiveForExtraction(new File([zip], 'broken.zip'))
    await expect(reader.read(0)).rejects.toThrow()
  })

  it('reads a ZIP64 directory and refuses encrypted entries even when they are stored', async () => {
    const zip = zipSync({ 'file.bin': strToU8('content') }, { level: 0 })
    const eocd = zip.length - 22
    const end = new DataView(zip.buffer, eocd)
    const central = end.getUint32(16, true)
    const extension = new Uint8Array(76)
    const extra = new DataView(extension.buffer)
    extra.setUint32(0, 0x06064b50, true)
    extra.setBigUint64(4, 44n, true)
    extra.setBigUint64(24, 1n, true)
    extra.setBigUint64(32, 1n, true)
    extra.setBigUint64(40, BigInt(end.getUint32(12, true)), true)
    extra.setBigUint64(48, BigInt(central), true)
    extra.setUint32(56, 0x07064b50, true)
    extra.setBigUint64(64, BigInt(eocd), true)
    extra.setUint32(72, 1, true)
    end.setUint16(10, 0xffff, true)
    end.setUint32(16, 0xffffffff, true)
    const file = () => new File([zip.subarray(0, eocd), extension, zip.subarray(eocd)], 'archive.zip')
    const reader = await openArchiveForExtraction(file())
    expect(await (await reader.read(0)).text()).toBe('content')
    zip[central + 8] |= 1
    await expect(openArchiveForExtraction(file())).rejects.toThrow(/암호화/)
  })
})
