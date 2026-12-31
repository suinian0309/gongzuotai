export type GallerySource = 'prompts' | 'gpt-image-2' | 'prompt-gallery'
export interface GalleryEntry {
  id:string; title:string; category:string; prompts:string[]; model?:string; source:GallerySource
  subcategory?:string; width?:number; height?:number; likes?:number; seq?:number; date?:string
  origin?:string; metadataOnly?:boolean
}
export type Orientation='all'|'landscape'|'portrait'|'square'|'unknown'
export type GalleryOrder='sequence'|'popular'|'newest'|'random'
export interface GalleryFilters {category?:string;subcategory?:string;model?:string;orientation?:Orientation;origin?:string}
export const IMPORT_MAX_BYTES=24*1024*1024
export const IMPORT_MAX_RECORDS=30000
const TEXT_LIMIT=32000
function record(value:unknown):Record<string,unknown>|null{
  return value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null
}
function text(value:unknown,limit:number):string{
  return typeof value==='string'?value.trim().slice(0,limit):''
}
function int(value:unknown,max:number,allowZero=false):number|undefined{
  if(typeof value!=='number'&&!(typeof value==='string'&&/^\d+$/.test(value)))return undefined
  const n=Number(value)
  return Number.isSafeInteger(n)&&n>=(allowZero?0:1)&&n<=max?n:undefined
}
function promptTexts(value:unknown):string[]{
  const candidates=Array.isArray(value)?value:[value]
  return candidates.slice(0,12).filter((p):p is string=>typeof p==='string'&&p.trim().length>0&&p.length<=TEXT_LIMIT).map(p=>p.trim())
}
export function galleryKey(entry:GalleryEntry):string{return entry.source+':'+entry.id}
export function normalizeGalleryEntries(input:unknown,source:GallerySource,metadataOnly=false):{entries:GalleryEntry[];skipped:number}{
  const obj=record(input), items=Array.isArray(input)?input:obj&&(obj.items??obj.works)
  if(!Array.isArray(items))throw new Error('目录格式不正确：应为 JSON 数组、items 或 works 数组。')
  if(items.length>IMPORT_MAX_RECORDS)throw new Error('记录超过 30,000 条，请选择更小的分片。')
  const entries:GalleryEntry[]=[],seen=new Set<string>()
  for(const item of items){
    const r=record(item);if(!r)continue
    const title=text(r.title,200),prompts=promptTexts(r.prompts??r.promptTexts??r.prompt)
    if(!title||(!prompts.length&&!metadataOnly))continue
    const rawId=typeof r.id==='number'||typeof r.id==='string'?String(r.id):String(entries.length)
    const id=rawId.slice(0,128)
    if(!id||seen.has(id))continue
    seen.add(id)
    const category=text(r.category,120)||(source==='gpt-image-2'&&typeof r.description==='string'?text(r.description.match(/^分类:\s*(.+)$/m)?.[1],120):'')||(source==='prompts'?'General':source==='gpt-image-2'?'GPT-Image-2':'Other')
    const entry:GalleryEntry={id,title,category,prompts,model:text(r.model,100)||undefined,source}
    const subcategory=text(r.subcategory,120),date=text(r.date,80)
    const origin=text(r.origin??r.sourceName??(source==='prompt-gallery'?r.source:undefined),80)
    const width=int(r.width,100000),height=int(r.height,100000),likes=int(r.likes,1e9,true),seq=int(r.seq,1e9,true)
    if(subcategory)entry.subcategory=subcategory
    if(date)entry.date=date
    if(origin&&origin!=='prompt-gallery')entry.origin=origin
    if(width!==undefined)entry.width=width
    if(height!==undefined)entry.height=height
    if(likes!==undefined)entry.likes=likes
    if(seq!==undefined)entry.seq=seq
    if(!prompts.length)entry.metadataOnly=true
    entries.push(entry)
  }
  return {entries,skipped:items.length-entries.length}
}
// Source data is merged by stable upstream ID. Importing CSV first and then JSON
// promotes matching metadata rows to usable prompts without duplicate favorites.
export function mergeGallery(old:GalleryEntry[],incoming:GalleryEntry[]):GalleryEntry[]{
  const map=new Map(old.map(e=>[galleryKey(e),e]))
  for(const e of incoming){
    const key=galleryKey(e),prev=map.get(key)
    const defined=(value:GalleryEntry|undefined)=>value?Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined)):{}
    const merged={...defined(prev),...defined(e)} as GalleryEntry
    if(prev&&e.metadataOnly&&!prev.metadataOnly){merged.prompts=prev.prompts;merged.metadataOnly=undefined}
    else merged.metadataOnly=e.metadataOnly||undefined
    map.set(key,merged)
  }
  if(map.size>IMPORT_MAX_RECORDS)throw Error('合并目录超出 30,000 条限制，请先清空或分批使用。')
  const result=[...map.values()]
  if(JSON.stringify(result).length>48*1024*1024)throw Error('合并后的文字目录超过 48 Mi 字符限制。')
  return result
}
export function parseGalleryCsv(input:string):{entries:GalleryEntry[];skipped:number}{
  if(input.length>IMPORT_MAX_BYTES)throw Error('CSV 超过 24 MB 限制。')
  const s=input.replace(/^\uFEFF/,'')
  const rows:string[][]=[];let row:string[]=[],cell='',quoted=false,closed=false
  const pushCell=()=>{row.push(cell);cell='';closed=false;if(row.length>32)throw Error('CSV 列数不符合官方目录。')}
  const pushRow=()=>{pushCell();if(row.some(Boolean)){rows.push(row);if(rows.length>IMPORT_MAX_RECORDS+1)throw Error('CSV 记录过多。')}row=[]}
  for(let i=0;i<s.length;i++){
    const ch=s[i]
    if(quoted){
      if(ch==='"'){if(s[i+1]==='"'){cell+='"';i++}else{quoted=false;closed=true}}
      else cell+=ch
    }else if(ch==='"'){
      if(cell||closed)throw Error('CSV 引号格式无效。');quoted=true
    }else if(ch===',')pushCell()
    else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&s[i+1]==='\n')i++;pushRow()}
    else {if(closed)throw Error('CSV 闭合引号后有异常字符。');cell+=ch}
    if(cell.length>TEXT_LIMIT)throw Error('CSV 单元格超长。')
  }
  if(quoted)throw Error('CSV 引号未闭合。')
  if(row.length||cell)pushRow()
  const header=rows.shift()
  if(!header||!['id','title','category'].every(k=>header.includes(k))||new Set(header).size!==header.length)throw Error('请选择官方 data/catalog.csv。')
  const allowed=['id','title','category','subcategory','width','height','model','date','likes','seq','source']
  const items=rows.filter(r=>r.length===header.length).map(values=>Object.fromEntries(allowed.map(k=>[k,values[header.indexOf(k)]])))
  const result=normalizeGalleryEntries(items,'prompt-gallery',true)
  return {entries:result.entries,skipped:result.skipped+rows.length-items.length}
}
const SYNONYMS=[
  ['海报','poster'],['人像','人物摄影','portrait'],['产品','电商','product','ecommerce'],
  ['插画','illustration'],['动漫','二次元','anime'],['建筑','architecture'],['风景','landscape'],
  ['摄影','photo','photography'],['写实','realistic'],['复古','vintage'],['夜景','night'],
  ['黑白','monochrome'],['赛博朋克','cyberpunk'],['未来','futuristic'],['电影','cinematic']
]
function synonyms(token:string):string[]{return SYNONYMS.find(g=>g.includes(token))??[token]}
const searchCache=new WeakMap<GalleryEntry,string>()
function searchable(e:GalleryEntry):string{
  const prev=searchCache.get(e);if(prev!==undefined)return prev
  const v=[e.title,e.category,e.subcategory,e.model,e.origin,...e.prompts].join(' ').toLocaleLowerCase()
  searchCache.set(e,v);return v
}
export function orientationOf(e:GalleryEntry):Orientation{
  if(!e.width||!e.height)return 'unknown'
  const ratio=e.width/e.height
  return ratio>1.05?'landscape':ratio<.95?'portrait':'square'
}
export function filterGallery(entries:GalleryEntry[],query:string,categoryOrFilters:string|GalleryFilters=''):GalleryEntry[]{
  const filters=typeof categoryOrFilters==='string'?{category:categoryOrFilters}:categoryOrFilters
  const tokens=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean).map(synonyms)
  return entries.filter(e=>
    (!filters.category||e.category===filters.category)&&(!filters.subcategory||e.subcategory===filters.subcategory)&&
    (!filters.model||e.model===filters.model)&&(!filters.origin||e.origin===filters.origin)&&
    (!filters.orientation||filters.orientation==='all'||orientationOf(e)===filters.orientation)&&
    tokens.every(group=>group.some(token=>searchable(e).includes(token))))
}
export function galleryValues(entries:GalleryEntry[],field:'category'|'subcategory'|'model'|'origin'):string[]{
  return [...new Set(entries.map(e=>e[field]).filter((x):x is string=>!!x))].sort((a,b)=>a.localeCompare(b,'zh-CN'))
}
export function galleryCategories(entries:GalleryEntry[]):string[]{return galleryValues(entries,'category')}
function prng(seed:number){let n=seed>>>0;return()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/0x100000000}}
export function orderGallery(entries:GalleryEntry[],order:GalleryOrder,seed=1):GalleryEntry[]{
  const list=[...entries]
  if(order==='random'){const next=prng(seed);for(let i=list.length-1;i>0;i--){const j=Math.floor(next()*(i+1));[list[i],list[j]]=[list[j],list[i]]}return list}
  if(order==='popular')return list.sort((a,b)=>(b.likes??-1)-(a.likes??-1))
  if(order==='newest')return list.sort((a,b)=>(Date.parse(b.date??'')||0)-(Date.parse(a.date??'')||0)||(b.seq??0)-(a.seq??0))
  return list.sort((a,b)=>(a.seq??Number.MAX_SAFE_INTEGER)-(b.seq??Number.MAX_SAFE_INTEGER))
}
export function relatedGallery(entries:GalleryEntry[],entry:GalleryEntry):GalleryEntry[]{
  return entries.filter(e=>galleryKey(e)!==galleryKey(entry)&&e.category===entry.category)
    .sort((a,b)=>Number(b.subcategory===entry.subcategory)-Number(a.subcategory===entry.subcategory)).slice(0,6)
}
const ARGUMENT=/\{argument\s+name="([^"\r\n]{1,100})"\s+default="([^"\r\n]*)"\s*\}/g
export type PromptVariable={name:string;defaultValue:string}
export function promptVariables(prompt:string):PromptVariable[]{
  const result:PromptVariable[]=[],seen=new Set<string>()
  for(const m of prompt.matchAll(ARGUMENT)){if(!seen.has(m[1])&&result.length<30){seen.add(m[1]);result.push({name:m[1],defaultValue:m[2].slice(0,1000)})}}
  return result
}
export function renderPromptVariables(prompt:string,values:Readonly<Record<string,string>>={}):string{
  return prompt.replace(ARGUMENT,(_match,name:string,def:string)=>Object.prototype.hasOwnProperty.call(values,name)?values[name]:def)
}
export function withPromptDefaults(prompt:string):string{return renderPromptVariables(prompt)}
