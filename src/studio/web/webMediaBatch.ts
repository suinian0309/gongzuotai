import type {Workspace} from '../workspace'
import type {StudioProject} from '../workflows'
import {authoredShots,buildShotDraft} from './shotDraftHandoff'
import {labOperation,labScenarios,validLabPrompt,type LabKind,type LabScenario,type LabScope} from './webMediaLab'
export const batchLimit=20
export type Source={projectId:string;stageId:string;sourceId:string;sourceType:'shot'|'page'|'stage';mediaKind:LabKind;label:string;prompt:string}
export type BatchRow=Source&{id:string;revision:number;groupId:number;scenario:LabScenario;operationId?:string}
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x)
const strId=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_:-]{1,160}$/.test(x)
const short=(x:unknown,n:number):x is string=>typeof x==='string'&&x.length<=n
export const sourceKey=(s:Source)=>JSON.stringify([s.projectId,s.sourceType,s.sourceId,s.mediaKind])
export function sources(project:StudioProject):Source[]{
 const p=project,stage=(id:string)=>p.stages.find(s=>s.id===id),work=(id:string,type:Source['sourceType'],sourceId:string,label:string,prompt:string):Source[]=>{
  const s=stage(id);if(!s||s.kind===3||!strId(sourceId))return []
  return [{projectId:p.id,stageId:id,sourceType:type,sourceId,mediaKind:s.kind===1?'image':'video',label:label.slice(0,160),prompt:validLabPrompt(prompt)?prompt:''}]
 }
 if(p.type==='video')return authoredShots(p).flatMap((shot,i)=>work('clip','shot',shot.id,'第 '+(i+1)+' 镜 · '+shot.title,buildShotDraft(p,shot.id,false).videoText))
 if(p.type==='graphic'&&record(p.document)&&p.document.kind==='graphic'&&p.document.version===1&&Array.isArray(p.document.pages)&&p.document.pages.length<=20){
  const list=p.document.pages,valid=list.filter((x):x is Record<string,unknown>=>record(x)&&strId(x.id))
  const actual=valid.flatMap((x,i)=>{
   if(valid.filter(v=>v.id===x.id).length!==1||!short(x.title,100)||!short(x.subtitle,180)||!short(x.body,1500)||!['cover','feature','quote','end'].includes(String(x.layout)))return []
   return work(x.layout==='cover'?'cover':'page','page',String(x.id),'第 '+(i+1)+' 页 · '+(x.title||'未命名'),['页面标题：'+x.title,'副标题：'+x.subtitle,'正文：'+x.body].join('\n'))
  });if(actual.length)return actual
 }
 // Other image/graphic workshops expose their real existing image stages.
 return p.stages.flatMap(s=>s.kind===1?work(s.id,'stage',s.id,s.title,s.prompt):[])
}
export function sourceExists(ws:Workspace,s:Source){return !!ws.projects.find(p=>p.id===s.projectId&&sources(p).some(x=>sourceKey(x)===sourceKey(s)&&x.stageId===s.stageId))}
export function permitsRow(scope:LabScope,row:BatchRow){return scope.groups.includes(row.groupId)&&scope.mediaKinds.includes(row.mediaKind)&&scope.pricingPolicy==='no-commercial-quote'&&scope.expiresAt>Date.now()}
export function normalizeRows(v:unknown):BatchRow[]{
 if(v===undefined)return []
 if(!Array.isArray(v)||v.length>batchLimit)throw Error('本机批量测试记录无法核对；不会清空或重建原操作。')
 const ids=new Set<string>(),keys=new Set<string>(),ops=new Set<string>(),out:BatchRow[]=[]
 for(const r of v){
  if(!record(r)||!labOperation(r.id)||ids.has(r.id)||!strId(r.projectId)||!strId(r.stageId)||!strId(r.sourceId)||!['shot','page','stage'].includes(String(r.sourceType))||!['image','video'].includes(String(r.mediaKind))||!short(r.label,160)||!short(r.prompt,8192)||r.prompt!==''&&!validLabPrompt(r.prompt)||!Number.isSafeInteger(r.revision)||Number(r.revision)<0||!Number.isSafeInteger(r.groupId)||Number(r.groupId)<0||!labScenarios.includes(r.scenario as LabScenario)||r.operationId!==undefined&&(!labOperation(r.operationId)||ops.has(r.operationId)||r.prompt!==''||Number(r.groupId)<=0))throw Error('批量记录字段无效；不会重建原操作。')
  const row={id:r.id,projectId:r.projectId,stageId:r.stageId,sourceId:r.sourceId,sourceType:r.sourceType,mediaKind:r.mediaKind,label:r.label,prompt:r.prompt,revision:r.revision,groupId:r.groupId,scenario:r.scenario,...(r.operationId?{operationId:r.operationId}:{})} as BatchRow
  if(keys.has(sourceKey(row)))throw Error('批量来源记录重复，请保留原操作。')
  ids.add(row.id);keys.add(sourceKey(row));if(row.operationId)ops.add(row.operationId);out.push(row)
 }
 return out
}
export function addSources(rows:BatchRow[],selected:Source[]):BatchRow[]{
 const keys=new Set(rows.map(sourceKey)),out=[...rows]
 for(const s of selected){const key=sourceKey(s);if(keys.has(key))continue;if(out.length>=batchLimit)throw Error('本机测试清单最多 20 项；请先移除尚未确认的草稿。')
  keys.add(key);out.push({...s,id:crypto.randomUUID(),revision:0,groupId:0,scenario:'success'})
 }
 return out
}
export function editRow(rows:BatchRow[],row:BatchRow,patch:Pick<BatchRow,'prompt'|'groupId'|'scenario'>){
 return changeRow(rows,row,r=>({...r,...patch,revision:r.revision+1}))
}
export function claimRow(rows:BatchRow[],review:BatchRow,operationId:string){
 // Compare-and-set on original row revision before any create request. No replay or fresh number for a confirmed row.
 if(!labOperation(operationId)||!validLabPrompt(review.prompt)||review.groupId<=0)throw Error('预检不完整。')
 return changeRow(rows,review,r=>{if(r.prompt!==review.prompt||r.groupId!==review.groupId||r.scenario!==review.scenario)throw Error('预检内容已改变；请重新核对。');return {...r,operationId,prompt:'',revision:r.revision+1}})
}
export function dropRow(rows:BatchRow[],row:BatchRow){
 return changeRow(rows,row,()=>undefined)
}
function changeRow(rows:BatchRow[],row:BatchRow,fn:(r:BatchRow)=>BatchRow|undefined){
 const old=rows.find(r=>r.id===row.id)
 if(!old||old.operationId||old.revision!==row.revision||sourceKey(old)!==sourceKey(row)||old.stageId!==row.stageId)throw Error('原待办已变更或已经确认，请重新加载；不产生新操作。')
 return rows.flatMap(r=>r.id!==row.id?[r]:[fn(r)].filter((x):x is BatchRow=>!!x))
}
let db:Promise<IDBDatabase>|undefined
function database(){
 if(!db)db=new Promise<IDBDatabase>((resolve,reject)=>{const req=indexedDB.open('kejicode-studio-synthetic-media-batches',1);req.onupgradeneeded=()=>req.result.createObjectStore('queues');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('本机批量记录库被占用。'))}).catch(e=>{db=undefined;throw e})
 return db
}
export async function updateRows(ref:string,change?:(rows:BatchRow[])=>BatchRow[]):Promise<BatchRow[]>{
 if(!labOperation(ref))throw Error('没有可用的本机测试授权空间。')
 const store=await database()
 return new Promise((resolve,reject)=>{const tx=store.transaction('queues',change?'readwrite':'readonly'),obj=tx.objectStore('queues'),read=obj.get(ref);let next:BatchRow[],error:unknown
  tx.oncomplete=()=>resolve(next);tx.onabort=()=>reject(error||tx.error||Error('本机记录事务中断。'));tx.onerror=()=>reject(error||tx.error)
  read.onsuccess=()=>{try{const rows=normalizeRows(read.result);next=change?normalizeRows(change(rows)):rows;if(change)obj.put(next,ref)}catch(e){error=e;tx.abort()}}
 })
}
