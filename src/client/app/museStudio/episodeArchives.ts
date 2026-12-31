const MiB = 1024 * 1024
const marker = 'prompts/all-in-one-prompts.md'

interface Entry {
  name: string
  offset: number
  length: number
  record: DataView<ArrayBuffer>
}

// 只拼装压缩数据切片，解压、体积限制和内容校验仍由 Host 逐集完成。
function pack(file: File, name: string, entries: Entry[]) {
  const parts: BlobPart[] = []
  let offset = 0, size = 0
  for (const e of entries) {
    parts.push(file.slice(e.offset, e.offset + e.length))
    e.record.setUint32(42, offset, true)
    offset += e.length
    size += e.record.byteLength
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, entries.length, true)
  end.setUint16(10, entries.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, offset, true)
  return new File([...parts, ...entries.map(e => e.record), end], name, { type: 'application/zip' })
}

export async function episodeArchives(file: File): Promise<File[]> {
  if (file.size > 512 * MiB) throw new Error('总包不能超过 512 MiB，请分批选择。')
  const tail = new DataView(await file.slice(-65557).arrayBuffer())
  let end = tail.byteLength - 22
  while (end >= 0 && (tail.getUint32(end, true) !== 0x06054b50 || end + 22 + tail.getUint16(end + 20, true) !== tail.byteLength)) end--
  if (end < 0) throw new Error('ZIP 不完整，请重新打包。')
  const count = tail.getUint16(end + 10, true)
  const size = tail.getUint32(end + 12, true)
  const start = tail.getUint32(end + 16, true)
  if (!count || count > 2048 || size > 4 * MiB || start + size !== file.size - tail.byteLength + end || tail.getUint32(end + 4, true)) {
    throw new Error('ZIP 目录异常、超过 2048 项或使用了分卷压缩。')
  }
  const bytes = await file.slice(start, start + size).arrayBuffer()
  const cd = new DataView(bytes)
  const entries: Entry[] = []
  const seen = new Set<string>()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let pos = 0
  for (let i = 0; i < count; i++) {
    if (pos + 46 > size || cd.getUint32(pos, true) !== 0x02014b50) throw new Error('ZIP 文件目录损坏。')
    const n = cd.getUint16(pos + 28, true)
    const len = 46 + n + cd.getUint16(pos + 30, true) + cd.getUint16(pos + 32, true)
    if (!n || pos + len > size || cd.getUint16(pos + 8, true) & 1) throw new Error('不支持加密或目录不完整的 ZIP。')
    let name: string
    try { name = decoder.decode(new Uint8Array(bytes, pos + 46, n)) } catch { throw new Error('请使用 UTF-8 文件名重新打包。') }
    const path = name.replace(/\/$/, '')
    const key = path.toLowerCase()
    if (path.length > 240 || /[\\:\x00-\x1f]|^~/.test(path) || path.split('/').some(s => !s || s === '.' || s === '..') || seen.has(key) || (cd.getUint32(pos + 38, true) >>> 16 & 0o170000) === 0o120000) {
      throw new Error('ZIP 存在非法路径、重复路径或符号链接。')
    }
    seen.add(key)
    entries.push({ name, offset: cd.getUint32(pos + 42, true), length: 0, record: new DataView(bytes, pos, len) })
    pos += len
  }
  entries.sort((a, b) => a.offset - b.offset)
  for (const [i, entry] of entries.entries()) {
    entry.length = (entries[i + 1]?.offset ?? start) - entry.offset
    if (entry.length < 30 + entry.record.getUint32(20, true)) throw new Error('ZIP 数据区异常，请重新打包。')
  }
  const folders = new Set<string>()
  for (const { name } of entries) {
    const image = /^(.*\/)?assets\/[^/]+-original\.png$/iu.exec(name)
    if (image) folders.add(image[1] ?? '')
    if (name === marker || name.endsWith(`/${marker}`)) folders.add(name.slice(0, -marker.length))
  }
  const roots = [...folders]
  if (!roots.length || (roots.length === 1 && !roots[0])) return [file]
  if (roots.length > 32 || roots.some(prefix => roots.some(other => prefix !== other && prefix.startsWith(other)))) {
    throw new Error('总包最多 32 集，请分别放在独立的剧集文件夹中。')
  }
  const names = new Set<string>()
  return roots.sort((a, b) => a.localeCompare(b, 'zh', { numeric: true })).map(prefix => {
    const name = `${prefix.split('/').at(-2)}.zip`
    if (names.has(name.toLowerCase())) throw new Error('总包内剧集文件夹重名，请为每集使用不同名称。')
    names.add(name.toLowerCase())
    return pack(file, name, entries.filter(e => e.name.startsWith(prefix) && e.name !== prefix))
  })
}
