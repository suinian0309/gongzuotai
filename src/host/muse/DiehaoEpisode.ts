import { createHash } from 'node:crypto'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, relative } from 'node:path'
import { extractZipSafely } from '../comicgen/StyleImporter'
import { detectEmbeddedSecret } from '../comicgen/StyleValidator'
import { resolvePrivatePath } from '../storage/paths'
import { validateMuseImageBuffer, validateMuseVideoBuffer } from './MuseMediaService'
import { BatchError } from './DiehaoMcp'

export function parseEpisode(bytes: Buffer) {
  if (bytes.length > 40 * 1024 * 1024) throw new BatchError('ZIP 不能超过 40 MiB。')
  const files = extractZipSafely(bytes)
  const marker = 'prompts/all-in-one-prompts.md'
  const manifests = files.filter(e => e.name === marker || e.name.endsWith(`/${marker}`))
  if (manifests.length > 1) throw new BatchError('每次只接收一集，请从批量页重新选择总包。')
  const prefix = manifests[0]?.name.slice(0, -marker.length) ?? ''
  const entries = files.filter(e => e.name.startsWith(prefix)).map(e => ({ name: e.name.slice(prefix.length), data: e.data }))
  const prompt = manifests[0]?.data.toString('utf8').trim()
  if (!prompt || prompt.length > 8000 || prompt.includes('\uFFFD')) throw new BatchError('需提供 UTF-8 的 prompts/all-in-one-prompts.md（1–8000 字）。')
  if (detectEmbeddedSecret(prompt) || /\bdh-(?:gw|mcp)-[\w-]{12,}/i.test(prompt)) throw new BatchError('提示词疑似含密钥，已停止导入。')
  const names = [...new Set(prompt.match(/assets\/[\p{L}\p{N}_.+-]+-original\.png/giu) ?? [])]
  if (names.length < 1 || names.length > 6) throw new BatchError('整集提示词应明确引用 1–6 张 assets/…-original.png 角色主图。')
  const hash = createHash('sha256').update(prompt)
  const images = names.map(name => {
    const entry = entries.find(e => e.name === name)
    if (!entry) throw new BatchError(`缺少主图 ${name}`)
    if (validateMuseImageBuffer(entry.data) !== 'image/png') throw new BatchError(`主图格式不正确：${name}`)
    hash.update(createHash('sha256').update(entry.data).digest())
    return entry
  })
  return { id: hash.digest('hex'), prompt, images }
}

export function readCachedMp4(cache: string, path: string, expectedSize?: number) {
  if (!isAbsolute(path) || /^[/\\]{2}/.test(path)) throw new BatchError('未找到本机视频缓存。')
  const file = resolvePrivatePath(cache, relative(cache, path))
  if (realpathSync(file) !== realpathSync(path)) throw new BatchError('叠号媒体路径异常。')
  const stat = statSync(file)
  if (!stat.isFile() || stat.size > 200 * 1024 * 1024) throw new BatchError('视频缓存不是文件或超过 200 MiB。')
  if (expectedSize !== undefined && stat.size !== expectedSize) throw new BatchError('视频缓存尚未完整落盘。')
  const data = readFileSync(file)
  validateMuseVideoBuffer(data, 'video/mp4')
  let hasMedia = false, hasMovie = false
  for (let offset = 0; offset < data.length;) {
    if (offset + 8 > data.length) throw new BatchError('MP4 数据不完整。')
    let size = data.readUInt32BE(offset)
    let header = 8
    if (size === 1) {
      if (offset + 16 > data.length) throw new BatchError('MP4 数据不完整。')
      size = Number(data.readBigUInt64BE(offset + 8))
      header = 16
    } else if (!size) size = data.length - offset
    if (!Number.isSafeInteger(size) || size < header || offset + size > data.length) throw new BatchError('MP4 数据不完整。')
    const type = data.toString('ascii', offset + 4, offset + 8)
    if (type === 'moov' && size > header) hasMovie = true
    if (type === 'mdat' && size > header) hasMedia = true
    offset += size
  }
  if (!hasMovie || !hasMedia) throw new BatchError('MP4 数据不完整。')
  return data
}
