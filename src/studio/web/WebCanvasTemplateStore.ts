import {canvasId} from './WebCanvasModel'
import {parseCanvasTemplate,serializeCanvasTemplate,type CanvasTemplate,templateByteLimit} from './WebCanvasTemplates'
const DB='kejicode-studio-local-canvas-templates-v1',STORE='recipes'
export const templateFamilyLimit=10,templateVersionLimit=6
type Entry={revision:number;savedAt:number;raw:string}
type RecordData={id:string;versions:Entry[]}
export type LocalTemplateVersion={revision:number;savedAt:number;recipe:CanvasTemplate}
export type LocalTemplate={id:string;versions:LocalTemplateVersion[]}
export type TemplateBase={id:string;revision:number}
let connection:Promise<IDBDatabase>|undefined
function openDb(){
 if(!connection)connection=new Promise<IDBDatabase>((resolve,reject)=>{
  if(!globalThis.indexedDB){reject(Error('此浏览器没有本机模板存储。'));return}
  const req=indexedDB.open(DB,1)
  req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:'id'})
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();connection=undefined};resolve(db)}
  req.onerror=()=>reject(Error('无法打开本机模板库。'))
 }).catch(e=>{connection=undefined;throw e})
 return connection
}
function validated(v:unknown):{raw:RecordData;item:LocalTemplate}{
 const r=v as Partial<RecordData>|undefined
 if(!r||typeof r.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(r.id)||!Array.isArray(r.versions)||!r.versions.length||r.versions.length>templateVersionLimit)throw Error('本机模板记录无效。')
 let last=0
 const versions=r.versions.map(v=>{
  if(!v||!Number.isSafeInteger(v.revision)||v.revision<=last||!Number.isSafeInteger(v.savedAt)||v.savedAt<0||typeof v.raw!=='string'||v.raw.length>templateByteLimit)throw Error('本机模板版本记录无效。')
  last=v.revision
  return {revision:v.revision,savedAt:v.savedAt,recipe:parseCanvasTemplate(v.raw)}
 })
 return {raw:r as RecordData,item:{id:r.id,versions}}
}
export async function listLocalTemplates():Promise<LocalTemplate[]>{
 const db=await openDb()
 return new Promise((resolve,reject)=>{
  const req=db.transaction(STORE,'readonly').objectStore(STORE).getAll()
  req.onsuccess=()=>{try{if(req.result.length>templateFamilyLimit)throw Error('本机模板数量异常。');resolve(req.result.map(r=>validated(r).item).sort((a,b)=>b.versions.at(-1)!.savedAt-a.versions.at(-1)!.savedAt))}catch(e){reject(e)}}
  req.onerror=()=>reject(Error('无法读取本机模板。'))
 })
}
export async function saveLocalTemplate(recipe:CanvasTemplate,base?:TemplateBase):Promise<LocalTemplate>{
 const raw=serializeCanvasTemplate(recipe),db=await openDb()
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);let result:LocalTemplate,reason='本机模板保存失败。'
  const fail=(e:unknown)=>{reason=e instanceof Error?e.message:String(e);tx.abort()}
  const write=(r:RecordData,newFamily:boolean)=>{result=validated(r).item;newFamily?store.add(r):store.put(r)}
  if(base){
   const req=store.get(base.id)
   req.onsuccess=()=>{try{
    if(!req.result)throw Error('模板已不存在；请刷新列表。')
    const r=validated(req.result).raw,head=r.versions.at(-1)!
    if(head.revision!==base.revision)throw Error('模板版本已变化；请刷新后重新选择。')
    if(r.versions.length>=templateVersionLimit)throw Error('此模板已达6个版本，请先删除不需要的历史版。')
    write({...r,versions:[...r.versions,{revision:head.revision+1,savedAt:Date.now(),raw}]},false)
   }catch(e){fail(e)}}
  }else{
   const req=store.count()
   req.onsuccess=()=>{try{if(req.result>=templateFamilyLimit)throw Error('本机已有10组模板，请先整理。')
    write({id:canvasId(),versions:[{revision:1,savedAt:Date.now(),raw}]},true)
   }catch(e){fail(e)}}
  }
  tx.oncomplete=()=>resolve(result!);tx.onerror=tx.onabort=()=>reject(Error(reason))
 })
}
export async function deleteLocalTemplate(base:TemplateBase,revision?:number){
 const db=await openDb()
 return new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),req=store.get(base.id);let reason='删除本机模板失败。'
  req.onsuccess=()=>{try{
   if(!req.result)throw Error('模板已不存在，请刷新列表。')
   const r=validated(req.result).raw,head=r.versions.at(-1)!
   if(head.revision!==base.revision)throw Error('模板已有新版本，请重新核对。')
   if(revision===undefined)store.delete(base.id)
   else{
    if(revision===head.revision||!r.versions.some(v=>v.revision===revision))throw Error('只能单独删除仍保留的历史版本。')
    store.put({...r,versions:r.versions.filter(v=>v.revision!==revision)})
   }
  }catch(e){reason=e instanceof Error?e.message:String(e);tx.abort()}}
  tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(Error(reason))
 })
}
