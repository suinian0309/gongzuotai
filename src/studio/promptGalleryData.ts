export type GallerySource = 'prompts' | 'gpt-image-2' | 'prompt-gallery'
export interface GalleryEntry {
  id: string
  title: string
  category: string
  prompts: string[]
  model?: string
  source: GallerySource
}
export const IMPORT_MAX_BYTES = 24 * 1024 * 1024
const LIMIT = 30000
const TEXT_LIMIT = 32000
function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null
}
function text(value: unknown, limit: number): string {
  return typeof value === 'string' ? value.trim().slice(0, limit) : ''
}
function promptTexts(value: unknown): string[] {
  const candidates = Array.isArray(value) ? value : [value]
  return candidates.slice(0, 12).filter((p): p is string =>
    typeof p === 'string' && p.trim().length > 0 && p.length <= TEXT_LIMIT).map(p=>p.trim())
}
export function normalizeGalleryEntries(input: unknown, source: GallerySource):
  {entries: GalleryEntry[]; skipped: number} {
  const obj = record(input)
  const items = Array.isArray(input) ? input : obj && (obj.items ?? obj.works)
  if (!Array.isArray(items)) throw new Error('Expected a JSON array, items or works array.')
  if (items.length > LIMIT) throw new Error('Too many entries; import a smaller category file (maximum 30,000).')
  const entries: GalleryEntry[] = []
  const seen = new Set<string>()
  for (const item of items) {
    const r = record(item)
    if (!r) continue
    const title = text(r.title, 200)
    const prompts = promptTexts(r.prompts ?? r.promptTexts ?? r.prompt)
    if (!title || !prompts.length) continue
    const rawId = typeof r.id === 'number' || typeof r.id === 'string' ? String(r.id) : String(entries.length)
    const id = rawId.slice(0, 128)
    if (seen.has(id)) continue
    seen.add(id)
    const category = text(r.category, 120) ||
      (source === 'gpt-image-2' && typeof r.description === 'string'
        ? text(r.description.match(/^分类:\s*(.+)$/m)?.[1], 120) : '') ||
      (source === 'prompts' ? 'General' : source === 'gpt-image-2' ? 'GPT-Image-2' : 'Other')
    entries.push({id,title,category,prompts,model:text(r.model,100)||undefined,source})
  }
  return {entries,skipped:items.length-entries.length}
}
export function filterGallery(entries: GalleryEntry[], query: string, category = ''): GalleryEntry[] {
  const tokens = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return entries.filter(entry =>
    (!category || entry.category === category) &&
    tokens.every(token => [entry.title,entry.category,entry.model,...entry.prompts]
      .join(' ').toLocaleLowerCase().includes(token)))
}
export function galleryCategories(entries: GalleryEntry[]): string[] {
  return [...new Set(entries.map(entry => entry.category))].sort((a,b)=>a.localeCompare(b,'zh-CN'))
}
// Prompt Gallery variable syntax. Fill documented defaults, leaving unknown variables untouched
// so the user can review and edit the resulting prompt before applying it.
export function withPromptDefaults(prompt:string):string {
  return prompt.replace(/\{argument\s+name="[^"\r\n]+"\s+default="([^"\r\n]*)"\s*\}/g,(_match,value:string)=>value)
}
