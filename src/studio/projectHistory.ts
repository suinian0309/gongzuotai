import type {StudioProject,ProjectStage} from './workflows'
import type {Workspace,Work} from './workspace'
import {normalizeArticleDraft} from './editors/articleDraft'
import {normalizeGraphicDocument} from './editors/graphicDocument'
import {loadEcomDocument} from './editors/ecomModel'
import {normalizeStoryboard} from './editors/storyboard'
import {readBook} from './editors/book'

type Dict=Record<string,unknown>
type Path=Array<string|number>
export type HistoryStage=Pick<ProjectStage,'id'|'prompt'|'status'|'workIds'>
export type HistoryMedia={path:Path;sha256?:string}
export type ProjectCheckpoint={id:string;name:string;savedAt:number;title:string;stages:HistoryStage[];document?:Dict;media:HistoryMedia[]}
export type HistoryCopy={source:StudioProject;checkpointId:string;project:StudioProject;missingMedia:string[];missingWorks:string[]}
export const checkpointLimit=8,checkpointBytes=512*1024,projectHistoryBytes=1024*1024,workspaceHistoryBytes=4*1024*1024
const bytes=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value)).byteLength
export const projectCheckpointBytes=(c:ProjectCheckpoint[])=>bytes(c)
const obj=(v:unknown):v is Dict=>!!v&&typeof v==='object'&&!Array.isArray(v)
const id=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_:-]{1,160}$/.test(v)
const uid=()=>globalThis.crypto?.randomUUID?.()??'history-'+Date.now()+'-'+Math.random().toString(36).slice(2)
const denied=/^(?:__proto__|constructor|prototype|api[-_]?key|secret|private[-_]?key|password|authorization|cookie|credentials?|access[-_]?token|refresh[-_]?token|session[-_]?(?:id|token|secret)|client[-_]?secret|id[-_]?token|app[-_]?secret|access[-_]?key(?:[-_]?(?:id|secret))?|signing[-_]?key|passphrase|pkce[-_]?verifier|code[-_]?verifier|token|headers|taskId|providerJobId|remoteId|batchQueue)$/i
const obviousSecret=/\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._~-]{12,}|(?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|cookie|authorization)\s*[:=]\s*["']?\S{4,}|https?:\/\/[^\s]*(?:[?&](?:token|access_token|key|api_key|signature|sig|x-amz-signature)=|:\/\/[^/\s]+@))/i
function plain(v:unknown,max:number):string{
 if(typeof v!=='string'||v.length>max||obviousSecret.test(v))throw Error('检查点文字过长或含疑似凭据，请先整理创作内容。')
 return v
}
const mediaField=/^(?:image|photo|cover|portrait|source|thumbnail|video|reference)$/i
const localRaster=(v:string)=>/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)
const mediaString=(v:string,key:unknown)=>/^data:/i.test(v)||(typeof key==='string'&&mediaField.test(key)&&/^(?:https?:|blob:|file:)/i.test(v))
async function fingerprint(v:string){
 if(!globalThis.crypto?.subtle||!localRaster(v))return undefined
 const h=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))
 return [...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,'0')).join('')
}
// Only the active editing state is captured; existing editor-local version
// lists are neither nested nor replicated. The path is data, not a selector.
function visitDocument(raw:unknown,media?:(value:string,path:Path)=>void):Dict{
 if(!obj(raw))throw Error('检查点文档格式无效')
 let nodes=0
 function visit(v:unknown,path:Path):unknown{
  if(++nodes>12000||path.length>15)throw Error('检查点文档结构超限')
  if(typeof v==='string'){
   if(mediaString(v,path.at(-1))){if(!media)throw Error('检查点不可内嵌媒体');media(v,path);return ''}
   return plain(v,512*1024)
  }
  if(v===null||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))return v
  if(Array.isArray(v)){if(v.length>2000)throw Error('检查点文档项目过多');return v.map((x,i)=>visit(x,[...path,i]))}
  if(!obj(v))throw Error('检查点文档格式无效')
  const out:Dict={}
  for(const [k,x] of Object.entries(v)){
   if(path.length===0&&['versions','updatedAt'].includes(k)){if(!media)throw Error('检查点格式无效');continue}
   if(k.length>100||denied.test(k))throw Error('文档含有不支持的账户或任务字段，未创建检查点')
   if(x!==undefined)out[k]=visit(x,[...path,k])
  }
  return out
 }
 return visit(raw,[]) as Dict
}
function safePath(raw:unknown):raw is Path{
 return Array.isArray(raw)&&raw.length>0&&raw.length<=15&&raw.every(p=>(typeof p==='string'&&p.length>0&&p.length<=100&&!denied.test(p))||(Number.isSafeInteger(p)&&Number(p)>=0&&Number(p)<2000))
}
function getAt(doc:unknown,path:Path):unknown{
 let v=doc
 for(const p of path){if(!v||typeof v!=='object'||!Object.prototype.hasOwnProperty.call(v,p))return undefined;v=(v as Dict)[p]}
 return v
}
function writeAt(doc:Dict,path:Path,value:string){
 const parent=getAt(doc,path.slice(0,-1))
 if(parent&&typeof parent==='object'&&Object.prototype.hasOwnProperty.call(parent,path.at(-1)!))(parent as Dict)[path.at(-1)!]=value
}
function cleanStages(raw:unknown,stages:ProjectStage[]):HistoryStage[]{
 if(!Array.isArray(raw)||raw.length!==stages.length)throw Error('检查点流程不匹配')
 return stages.map(s=>{
  const item=raw.find(v=>obj(v)&&v.id===s.id)
  if(!obj(item)||!(item.status==='todo'||item.status==='done')||!Array.isArray(item.workIds)||item.workIds.length>100||item.workIds.some(w=>!id(w)))throw Error('检查点流程不匹配')
  return {id:s.id,prompt:plain(item.prompt,32768),status:item.status,workIds:[...new Set(item.workIds as string[])]}
 })
}
function cleanCheckpoint(raw:unknown,stages:ProjectStage[]):ProjectCheckpoint{
 if(!obj(raw)||!id(raw.id)||typeof raw.savedAt!=='number'||!Number.isSafeInteger(raw.savedAt)||raw.savedAt<0||!Array.isArray(raw.media)||raw.media.length>160)throw Error('检查点格式无效')
 const title=plain(raw.title,120).trim(),name=plain(raw.name,80).trim()
 if(!title||!name)throw Error('检查点名称无效')
 const document=raw.document===undefined?undefined:visitDocument(raw.document)
 const paths=new Set<string>()
 const media:HistoryMedia[]=raw.media.map(x=>{
  if(!obj(x)||!safePath(x.path)||getAt(document,x.path)!==''||(x.sha256!==undefined&&(typeof x.sha256!=='string'||!/^[0-9a-f]{64}$/.test(x.sha256))))throw Error('媒体引用无效')
  const path=x.path.slice(),key=JSON.stringify(path)
  if(paths.has(key))throw Error('重复媒体引用')
  paths.add(key)
  return {path,...(typeof x.sha256==='string'?{sha256:x.sha256}:{})}
 })
 const result:ProjectCheckpoint={id:raw.id,name,savedAt:raw.savedAt,title,stages:cleanStages(raw.stages,stages),...(document?{document}:{}),media}
 if(bytes(result)>checkpointBytes)throw Error('本次检查点超出 512 KiB，请缩小文稿后重试。')
 return result
}
export function normalizeProjectHistory(raw:unknown,stages:ProjectStage[]):ProjectCheckpoint[]{
 if(!Array.isArray(raw))return []
 const out:ProjectCheckpoint[]=[],seen=new Set<string>()
 for(const value of raw.slice(0,checkpointLimit)){try{const c=cleanCheckpoint(value,stages);if(!seen.has(c.id)&&bytes([...out,c])<=projectHistoryBytes){out.push(c);seen.add(c.id)}}catch{/* invalid histories are never restored */}}
 return out
}
export async function captureProjectCheckpoint(project:StudioProject,name:string):Promise<ProjectCheckpoint>{
 const pending:Array<{value:string;path:Path}>=[]
 const document=project.document===undefined?undefined:visitDocument(project.document,(v,path)=>{
  if(pending.length>=160)throw Error('媒体引用数量超限')
  pending.push({value:v,path})
 })
 const media:HistoryMedia[]=[]
 for(const {value,path} of pending){const sha256=await fingerprint(value);media.push({path,...(sha256?{sha256}:{})})}
 return cleanCheckpoint({id:uid(),name:name.trim(),savedAt:Date.now(),title:project.title,stages:project.stages,...(document?{document}:{}),media},project.stages)
}
const creative=(c:ProjectCheckpoint)=>JSON.stringify([c.title,c.stages,c.document??null,c.media])
export function putCheckpoint(projects:StudioProject[],projectId:string,c:ProjectCheckpoint):StudioProject[]{
 const p=projects.find(x=>x.id===projectId)
 if(!p)throw Error('项目已移除，未保存检查点')
 const version=cleanCheckpoint(c,p.stages),old=p.checkpoints||[]
 if(old.some(x=>creative(x)===creative(version)))throw Error('此内容已有检查点，不重复保存。')
 const checkpoints=[version,...old]
 if(checkpoints.length>checkpointLimit||bytes(checkpoints)>projectHistoryBytes)throw Error('此项目检查点已满，请先清理不再需要的历史。')
 const next=projects.map(x=>x===p?{...x,checkpoints}:x)
 if(next.reduce((n,x)=>n+bytes(x.checkpoints||[]),0)>workspaceHistoryBytes)throw Error('工作区检查点总容量已满，请先清理。')
 return next
}
export function removeCheckpoint(projects:StudioProject[],projectId:string,checkpointId:string):StudioProject[]{
 return projects.map(p=>{if(p.id!==projectId||!p.checkpoints?.some(x=>x.id===checkpointId))return p;const checkpoints=p.checkpoints.filter(x=>x.id!==checkpointId);if(checkpoints.length)return {...p,checkpoints};const {checkpoints:_removed,...rest}=p;return rest})
}
// Historical text stays immutable. Only exact, presently available inlined
// raster data is reattached; never fetch old URLs, nor substitute new content.
async function restoredData(c:ProjectCheckpoint,p:StudioProject,available:Set<string>){
 const document=c.document?visitDocument(c.document):undefined
 const missingMedia:string[]=[],missingWorks=new Set<string>()
 for(const ref of c.media){
  const value=getAt(p.document,ref.path)
  if(ref.sha256&&typeof value==='string'&&await fingerprint(value)===ref.sha256&&document)writeAt(document,ref.path,value)
  else {missingMedia.push(ref.path.map(k=>typeof k==='number'?String(k+1):k).join(' / '));if(document)writeAt(document,ref.path,'')}
 }
 const missing=(wid:string)=>{if(available.has(wid))return false;missingWorks.add(wid);return true}
 const stages=c.stages.map(s=>({...s,workIds:s.workIds.filter(w=>!missing(w))}))
 // Current video documents use clipWorkId; other project documents may add
 // reference ids. Keep shared available works, remove only missing references.
 function refs(o:Dict|unknown[]){
  for(const [k,v] of Object.entries(o)){
   if(/workId$/i.test(k)&&typeof v==='string'&&v&&missing(v))delete (o as Dict)[k]
   else if(/workIds$/i.test(k)&&Array.isArray(v))(o as Dict)[k]=v.filter(w=>typeof w==='string'&&!missing(w))
   else if(Array.isArray(v)||obj(v))refs(v)
  }
 }
 if(document)refs(document)
 return {document,stages,missingMedia,missingWorks:[...missingWorks]}
}
export async function prepareHistoryCopy(source:StudioProject,c:ProjectCheckpoint,works:ReadonlyArray<Pick<Work,'id'>>,projects:StudioProject[]):Promise<HistoryCopy>{
 const saved=source.checkpoints?.find(v=>v.id===c.id)
 if(!saved)throw Error('检查点已清理')
 c=cleanCheckpoint(saved,source.stages)
 if(projects.length>=100)throw Error('项目空间已满')
 const data=await restoredData(c,source,new Set(works.map(w=>w.id)))
 const used=new Set(projects.map(p=>p.id));let copyId=uid();while(used.has(copyId))copyId=uid()
 let title=''
 for(let i=1;i<=101;i++){const suffix='（历史副本'+(i>1?' '+i:'')+'）';title=c.title.slice(0,120-suffix.length)+suffix;if(!projects.some(p=>p.title===title))break}
 const now=Date.now()
 const project:StudioProject={id:copyId,type:source.type,title,createdAt:now,updatedAt:now,stages:source.stages.map(s=>({...s,...data.stages.find(v=>v.id===s.id)!})),...(data.document?{document:canonicalCopyDocument(source.type,data.document)}:{})}
 return {source,checkpointId:c.id,project,missingMedia:data.missingMedia,missingWorks:data.missingWorks}
}
function canonicalCopyDocument(type:string,doc:Dict):Dict{
 if(type==='gzh')return {...normalizeArticleDraft(doc)}
 if(type==='graphic')return normalizeGraphicDocument(doc)
 if(type==='video')return {...normalizeStoryboard(doc)}
 if(type==='ecom')return {...loadEcomDocument(doc)}
 if(type==='comic'||type==='storybook')return {...readBook(doc,type==='comic')}
 throw Error('该项目类型暂无可恢复的编辑文档')
}
function referencedWorks(p:Pick<ProjectCheckpoint,'stages'|'document'>){
 const ids=new Set(p.stages.flatMap(s=>s.workIds))
 function visit(v:unknown,key=''){if(typeof v==='string'&&/workIds?$/i.test(key)&&v)ids.add(v);else if(Array.isArray(v))v.forEach(x=>visit(x,key));else if(obj(v))for(const [k,x] of Object.entries(v))visit(x,k)}
 visit(p.document)
 return ids
}
export function checkpointWorkIds(p:StudioProject):Set<string>{
 return new Set((p.checkpoints||[]).flatMap(c=>[...referencedWorks(c)]))
}
export function historyWorkspaceFits(ws:Workspace){return bytes(ws)<=48*1024*1024}
export function addHistoryCopy(ws:Workspace,r:HistoryCopy):Workspace{
 const source=ws.projects.find(p=>p.id===r.source.id)
 if(!source||source!==r.source||!source.checkpoints?.some(c=>c.id===r.checkpointId))throw Error('原工程已变化，请重新预览检查点。')
 if(ws.projects.length>=100||ws.projects.some(p=>p.id===r.project.id||p.title===r.project.title))throw Error('项目空间或名称已变化，请重新预览。')
 const works=new Set(ws.works.map(w=>w.id))
 if([...referencedWorks(r.project)].some(w=>!works.has(w)))throw Error('恢复期间作品引用已变化，请重新预览。')
 const next={...ws,projects:[r.project,...ws.projects]}
 if(!historyWorkspaceFits(next))throw Error('恢复副本将超过工作区 48 MiB 容量；原工程未改动。')
 return next
}
export function undoHistoryCopy(ws:Workspace,r:HistoryCopy):Workspace{
 const p=ws.projects.find(x=>x.id===r.project.id),id=r.project.id
 if(!p||JSON.stringify(p)!==JSON.stringify(r.project)||ws.works.some(w=>w.link?.projectId===id)||ws.logs.some(l=>l.link?.projectId===id)||ws.task?.link?.projectId===id||ws.batchQueue?.some(q=>q.target?.projectId===id))throw Error('副本已经有新编辑、任务或作品，不能自动撤销。')
 return {...ws,projects:ws.projects.filter(x=>x.id!==id)}
}
export function historyDifference(c:ProjectCheckpoint,p:StudioProject){
 const stageChanges=c.stages.flatMap(old=>{const live=p.stages.find(s=>s.id===old.id);if(!live)return [old.id+' 已变更']
  const changed=[...(old.prompt!==live.prompt?['提示词']:[]),...(old.status!==live.status?['完成状态']:[]),...(JSON.stringify(old.workIds)!==JSON.stringify(live.workIds)?['作品引用']:[])]
  return changed.length?[live.title+'：'+changed.join('、')]:[]
 })
 let documentChanged=!!c.document!==!!p.document
 if(c.document&&p.document)try{documentChanged=JSON.stringify(c.document)!==JSON.stringify(visitDocument(p.document,()=>{}))}catch{documentChanged=true}
 return {titleChanged:c.title!==p.title,stageChanges,documentChanged}
}
