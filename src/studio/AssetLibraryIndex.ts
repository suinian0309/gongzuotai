import type {StudioProject} from './workflows'
import type {Work} from './workspace'
import {displayAssetUsageIndex} from './ProjectAssetReferences'

export const assetPromptLimit=16*1024
export const assetBodyLimit=64*1024
export const assetQueryLimit=160
export type AssetStorage='text'|'embedded'|'remote'|'unavailable'
export type AssetFilter={kind:0|1|2|3;project:string;storage:''|AssetStorage;sort:'newest'|'oldest'}
export const defaultAssetFilter:AssetFilter={kind:0,project:'',storage:'',sort:'newest'}
export const assetStorageLabels:Record<AssetStorage,string>={text:'本机文稿',embedded:'内嵌媒体',remote:'仅外链',unavailable:'不可识别'}
export const assetKindLabels={1:'图片',2:'视频',3:'文稿'}
export type AssetLibraryRow={work:Work;title:string;storage:AssetStorage;origin:string;projectIds:Set<string>;otherProjects:string[];limited:boolean}
export type MatchField='标题'|'提示词'|'正文'
export type AssetMatch={field:MatchField;excerpt:string}

// Index only the bounded, user-visible content fields. Do not index URL paths/queries,
// header credentials or common token formats, or any media payload. No persistent index.
function safeText(value:string){
 return value
  .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/gi,' ')
  .replace(/(?:https?:\/\/|ftp:\/\/|file:\/\/|www\.|data:)[^\s<>"']+/gi,' ')
  .replace(/(?:^|[\r\n])[ \t]*(?:authorization|proxy-authorization|cookie|set-cookie|api[-_ ]?(?:key|token)|access[-_ ]?token|refresh[-_ ]?token|client[-_ ]?secret|private[-_ ]?key|secret[-_ ]?key|session(?:[-_ ]?id)?|password|passwd|pwd|secret|credentials?|token)\s*[:=][^\r\n]*/gi,' ')
  .replace(/\b(?:authorization|proxy-authorization|cookie|set-cookie|api[-_ ]?(?:key|token)|access[-_ ]?token|refresh[-_ ]?token|client[-_ ]?secret|private[-_ ]?key|secret[-_ ]?key|session(?:[-_ ]?id)?|password|passwd|pwd|secret|credentials?|token)["']?\s*[:=][^\r\n]*/gi,' ')
  .replace(/\b(?:(?:Bearer|Basic)\s+[^\s,;}]+|sk-[a-z0-9_-]{8,}|gh[pousr]_[a-z0-9_]{10,}|github_pat_[a-z0-9_]{10,}|eyJ[a-z0-9_-]{8,}\.[a-z0-9_-]{6,}\.[a-z0-9_-]{6,})/gi,' ')
  .replace(/\s+/gu,' ').trim()
}
function titleFor(work:Work){
 const start=safeText(work.prompt.slice(0,256).split(/\r?\n/)[0])
 const first=start|| (work.kind===3?safeText(work.source.slice(0,256).split(/\r?\n/)[0]):'')
 return first?first.replace(/^#{1,6}\s+/,'').slice(0,80):assetKindLabels[work.kind]+'作品'
}
export function storageFor(work:Work):AssetStorage{
 if(work.kind===3)return 'text'
 // Only inspect the header, never decode or search the contents of a data URI or external address.
 const header=work.source.slice(0,40).toLowerCase()
 if(/^https:\/\//.test(header))return 'remote'
 if(work.kind===1&&/^data:image\/(?:png|jpeg|webp);base64,/.test(header))return 'embedded'
 if(work.kind===2&&header.startsWith('data:video/mp4;base64,'))return 'embedded'
 return 'unavailable'
}
export function assetLibraryRows(works:Work[],projects:StudioProject[]):AssetLibraryRow[]{
 const byId=new Map(projects.map(p=>[p.id,p])),usage=displayAssetUsageIndex(projects)
 return works.map(work=>{
  const title=titleFor(work),projectIds=new Set((usage.get(work.id)||[]).map(u=>u.projectId))
  if(work.link?.projectId)projectIds.add(work.link.projectId)
  const originProject=work.link&&byId.get(work.link.projectId)
  const origin=work.link?originProject?(safeText(originProject.title)||'工程')+' / '+(originProject.stages.find(s=>s.id===work.link?.stageId)?.title||'原阶段已变更'):'原工程已删除 · 作品仍保留':'本机素材库'
  return {work,title,storage:storageFor(work),origin,projectIds,otherProjects:[...projectIds].filter(id=>id!==work.link?.projectId&&byId.has(id)).map(id=>safeText(byId.get(id)!.title)||'工程'),limited:work.prompt.length>assetPromptLimit||(work.kind===3&&work.source.length>assetBodyLimit)}
 })
}
export function filterAssetRows(rows:AssetLibraryRow[],filter:AssetFilter){
 const direction=filter.sort==='oldest'?1:-1
 return rows.filter(r=>(!filter.kind||r.work.kind===filter.kind)&&(!filter.project||r.projectIds.has(filter.project))&&(!filter.storage||r.storage===filter.storage))
  .sort((a,b)=>direction*(a.work.createdAt-b.work.createdAt)||a.work.id.localeCompare(b.work.id))
}
type IndexedField={field:MatchField;display:string;folded:string}
type CachedSearch={title:string;fields:IndexedField[]}
export type AssetQuery={active:boolean;needle:string;compact:string}
export function normalizedAssetQuery(raw:string):AssetQuery{
 const needle=safeText(raw.slice(0,assetQueryLimit)).toLowerCase()
 return {active:!!raw.trim(),needle,compact:needle.replace(/\s+/gu,'')}
}
function field(field:MatchField,display:string):IndexedField{return {field,display,folded:display.toLowerCase()}}
// Display-only, weakly held and keyed by each immutable Work. Never consulted when opening,
// transferring or deleting a work, and disappears with the in-memory work objects.
const searchCache=new WeakMap<Work,CachedSearch>()
function fields(row:AssetLibraryRow){
 const entry=searchCache.get(row.work)
 if(entry&&entry.title===row.title)return entry.fields
 const w=row.work,prompt=safeText(w.prompt.slice(0,assetPromptLimit))
 const indexed=[field('标题',row.title),field('提示词',prompt)]
 if(w.kind===3)indexed.push(field('正文',safeText(w.source.slice(0,assetBodyLimit))))
 searchCache.set(w,{title:row.title,fields:indexed})
 return indexed
}
function excerpt(display:string,start:number,count:number){
 const begin=Math.max(0,start-42),end=Math.min(display.length,start+Math.max(18,count)+65)
 return (begin?'…':'')+display.slice(begin,end)+(end<display.length?'…':'')
}
export function matchAssetRow(row:AssetLibraryRow,query:AssetQuery):AssetMatch|undefined{
 if(!query.needle)return undefined
 for(const f of fields(row)){
  let start=f.folded.indexOf(query.needle)
  if(start>=0)return {field:f.field,excerpt:excerpt(f.display,start,query.needle.length)}
  // Whitespace-insensitive secondary match lets a phrase span newline or wrapped text.
  const position=f.folded.replace(/\s+/gu,'').indexOf(query.compact)
  if(position<0)continue
  let nonSpace=0,from=-1,to=-1
  for(let i=0;i<f.folded.length;i++)if(!/\s/u.test(f.folded[i])){
   if(nonSpace===position)from=i
   if(nonSpace===position+query.compact.length-1){to=i+1;break}
   nonSpace++
  }
  start=Math.max(0,from)
  return {field:f.field,excerpt:excerpt(f.display,start,Math.max(1,to-start))}
 }
 return undefined
}