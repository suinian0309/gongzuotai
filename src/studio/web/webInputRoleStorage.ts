import {inputRoles,roleSummary,validateRoleSlots,type LocalInputSlot} from './webInputRoleModel'
import {openRoleFile} from './webInputRoleMedia'
const dbName='kejicode-web-local-reference-combination'
const store='local',key='latest'
let pending:Promise<IDBDatabase>|undefined
function db(){
 if(!pending)pending=new Promise<IDBDatabase>((resolve,reject)=>{
  const req=indexedDB.open(dbName,1)
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(store))req.result.createObjectStore(store)}
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(Error('本机组合存储不可用。'));req.onblocked=()=>reject(Error('本机组合存储暂被占用。'))
 }).catch(e=>{pending=undefined;throw e})
 return pending
}
async function write(value:unknown,remove=false){
 const d=await db();await new Promise<void>((resolve,reject)=>{
  const t=d.transaction(store,'readwrite')
  t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error||Error('本机组合未保存。'));t.onabort=()=>reject(t.error||Error('本机组合未保存。'))
  if(remove)t.objectStore(store).delete(key);else t.objectStore(store).put(value,key)
 })
}
/** Explicit same-device save, no API or network. Contains media, so the user
 * must press save and may clear the saved combination at any time. */
export async function saveLocalInputCombination(slots:readonly LocalInputSlot[]){
 validateRoleSlots(slots);if(!slots.length)throw Error('请先选择本机素材。')
 const records=slots.map(s=>({...roleSummary(s),id:s.id,name:s.name,mime:s.mime,digest:s.digest,file:new Blob([s.file],{type:s.mime})}))
 await write({version:1,records})
}
export async function clearLocalInputCombination(){await write(null,true)}
export async function restoreLocalInputCombination(signal:AbortSignal,progress:(done:number,total:number)=>void=()=>{}):Promise<LocalInputSlot[]>{
 const d=await db(),raw:unknown=await new Promise((resolve,reject)=>{
  const t=d.transaction(store,'readonly'),r=t.objectStore(store).get(key)
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('本机组合读取失败。'))
 })
 if(!raw)throw Error('没有已保存的本机参考组合。')
 const envelope=raw as {version?:number;records?:unknown[]}
 if(envelope.version!==1||!Array.isArray(envelope.records)||envelope.records.length>10||!envelope.records.length)throw Error('已保存组合格式无效。')
 // Revalidate every original file and digest atomically. No automatic replacement
 // with unverified content, even when the local browser storage was modified.
 const input=envelope.records as LocalInputSlot[]
 validateRoleSlots(input)
 const result:LocalInputSlot[]=[]
 for(const s of input){
  if(signal.aborted||!inputRoles.includes(s.role))throw Error('已取消或角色无效。')
  const local=await openRoleFile(s.role,new File([s.file],s.name,{type:s.mime}),signal,s.id)
  if(local.digest!==s.digest||local.mime!==s.mime||local.bytes!==s.bytes||JSON.stringify(roleSummary(local))!==JSON.stringify(roleSummary(s)))throw Error('已保存组合中的原件信息不匹配；当前组合未改变。')
  result.push(local);progress(result.length,input.length)
 }
 validateRoleSlots(result);return result
}
