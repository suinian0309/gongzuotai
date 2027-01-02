import {recoveredRun,type CanvasRun,type RunState,type StepState} from './WebCanvasRun'
const NAME='kejicode-studio-canvas-runs-v1',STORE='runs',LIMIT=5
const states:RunState[]=['running','done','partial','cancelled','interrupted']
const steps:StepState[]=['pending','running','done','blocked','skipped','failed','cancelled','unknown']
let connection:Promise<IDBDatabase>|undefined
function openDb(){
 if(!connection)connection=new Promise<IDBDatabase>((resolve,reject)=>{
  if(!globalThis.indexedDB){reject(Error('浏览器没有可用的本机运行档案存储。'));return}
  const req=indexedDB.open(NAME,1)
  req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:'id'})
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();connection=undefined};resolve(db)}
  req.onerror=()=>reject(Error('无法打开本机运行档案库。'))
 }).catch(e=>{connection=undefined;throw e})
 return connection
}
function checked(v:unknown):v is CanvasRun{
 const r=v as Partial<CanvasRun>|null
 return !!r&&r.format==='kejicode.canvas.run'&&r.version===1&&typeof r.id==='string'&&r.id.length<=128&&
  typeof r.title==='string'&&r.title.length<=120&&Number.isFinite(r.startedAt)&&Number.isFinite(r.updatedAt)&&
  states.includes(r.state as RunState)&&Array.isArray(r.steps)&&r.steps.length<=80&&
  (r.scope===undefined||!!r.scope&&['target','retry'].includes(r.scope.kind)&&typeof r.scope.targetId==='string'
   &&r.steps.some(s=>s?.id===r.scope?.targetId)&&(r.scope.kind!=='retry'||typeof r.scope.previousRunId==='string'&&r.scope.previousRunId.length<=128))&&
  r.steps.every(s=>s&&typeof s.id==='string'
   &&s.id.length<=128&&typeof s.title==='string'&&s.title.length<=120&&typeof s.note==='string'&&s.note.length<=300
   &&Array.isArray(s.parents)&&s.parents.length<=80&&s.parents.every((id:unknown)=>typeof id==='string'&&id.length<=128)
   &&['gather','outline','model'].includes(s.action)&&steps.includes(s.state)&&(s.output===undefined||typeof s.output==='string'&&s.output.length<=32768))
}
export async function listCanvasRuns():Promise<CanvasRun[]>{
 const db=await openDb()
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readonly'),req=tx.objectStore(STORE).getAll()
  req.onsuccess=()=>{if(!req.result.every(checked)){reject(Error('运行记录格式无效，未打开。'));return}
   resolve((req.result as CanvasRun[]).sort((a,b)=>b.startedAt-a.startedAt).map(recoveredRun))}
  req.onerror=()=>reject(Error('读取运行记录失败。'))
 })
}
export async function saveCanvasRun(row:CanvasRun,first:boolean){
 const db=await openDb()
 return new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);let reason='保存本机运行档案失败。'
  if(first){const req=store.count();req.onsuccess=()=>{if(req.result>=LIMIT){reason='本机已有5份记录，请先删除不需要的记录。';tx.abort()}else store.add(row)}}
  else{const req=store.getKey(row.id);req.onsuccess=()=>{if(req.result===undefined){reason='该运行档案已被删除，停止保存。';tx.abort()}else store.put(row)}}
  tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(Error(reason))
 })
}
export async function removeCanvasRun(id:string){
 const db=await openDb()
 return new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(id)
  tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(Error('删除本机运行档案失败。'))
 })
}
