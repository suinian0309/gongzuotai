export type Work = {kind:1|2|3; prompt:string; source:string; id:string; createdAt:number}
export type VideoTask = {id:string; prompt:string; model:string; status:string}
export type Workspace = {works:Work[]; task:VideoTask|null}
export const validTaskID = (id:string) => /^[a-zA-Z0-9_-]{1,256}$/.test(id)
export const emptyWorkspace = ():Workspace => ({works:[],task:null})
export const maxWorks=80
const maxSource=48*1024*1024
export function validWork(value:unknown):value is Work {
  if(!value||typeof value!=='object')return false
  const w=value as Work
  if(![1,2,3].includes(w.kind)||typeof w.id!=='string'||typeof w.prompt!=='string'||
     typeof w.createdAt!=='number'||!Number.isFinite(w.createdAt)||typeof w.source!=='string'||
     w.source.length>maxSource)return false
  return w.kind===3||/^https:\/\//i.test(w.source)||
    (w.kind===1&&/^data:image\/(png|jpeg|webp);base64,/.test(w.source))||
    (w.kind===2&&w.source.startsWith('data:video/mp4;base64,'))
}
export function normalizeWorkspace(value:unknown):Workspace {
  if(!value||typeof value!=='object')return emptyWorkspace()
  const x=value as Workspace
  const task=x.task
  return {
    works:Array.isArray(x.works)?x.works.filter(validWork).map(({kind,prompt,source,id,createdAt})=>({kind,prompt,source,id,createdAt})):[],
    task:task&&typeof task.id==='string'&&validTaskID(task.id)&&typeof task.prompt==='string'&&
      typeof task.model==='string'&&typeof task.status==='string'?{id:task.id,prompt:task.prompt,model:task.model,status:task.status}:null
  }
}
let dbPromise:Promise<IDBDatabase>|undefined
function database():Promise<IDBDatabase>{
  if(!dbPromise)dbPromise=new Promise<IDBDatabase>((resolve,reject)=>{
    if(typeof indexedDB==='undefined'){reject(Error('当前客户端不支持本地作品库'));return}
    const req=indexedDB.open('kejicode-studio-workspace',1)
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('workspace'))req.result.createObjectStore('workspace')}
    req.onerror=()=>reject(req.error||Error('打开本地作品库失败'))
    req.onblocked=()=>reject(Error('本地作品库暂不可用'))
    req.onsuccess=()=>resolve(req.result)
  }).catch(e=>{dbPromise=undefined;throw e})
  return dbPromise!
}
export async function loadWorkspace():Promise<Workspace>{
  const db=await database()
  return new Promise((resolve,reject)=>{
    const t=db.transaction('workspace','readonly')
    const req=t.objectStore('workspace').get('current')
    req.onsuccess=()=>resolve(normalizeWorkspace(req.result))
    req.onerror=()=>reject(req.error||Error('读取本地作品失败'))
  })
}
// Serialize writes so a slower earlier snapshot never overwrites the latest.
// Persist only explicit works/task fields: never API keys or settings.
let pending=Promise.resolve()
export function saveWorkspace(value:Workspace):Promise<void>{
  const snapshot=normalizeWorkspace(value)
  const write=async()=>{
    const db=await database()
    await new Promise<void>((resolve,reject)=>{
      const t=db.transaction('workspace','readwrite')
      t.oncomplete=()=>resolve()
      t.onerror=()=>reject(t.error||Error('写入本地作品失败'))
      t.onabort=()=>reject(t.error||Error('写入本地作品中断'))
      t.objectStore('workspace').put(snapshot,'current')
    })
  }
  pending=pending.catch(()=>{}).then(write)
  return pending
}
export type ModelKind='chat'|'image'|'video'|'unknown'
export function modelKind(id:string):ModelKind {
  const s=id.toLowerCase()
  if(/(?:^|[/:_.-])(seedance|kling|veo|wan(?:[0-9.]*)?|sora|hailuo|hunyuanvideo|video)(?:$|[/:_.-0-9])/.test(s))return 'video'
  if(/(?:^|[/:_.-])(gpt-image|imagen|dall-e|midjourney|seedream|flux|image|recraft|ideogram|qwen-image|nano-banana)(?:$|[/:_.-0-9])/.test(s))return 'image'
  if(/(?:^|[/:_.-])(gpt-(?!image)|o[134](?:$|[-.])|claude|kimi|deepseek|gemini|glm|qwen|grok|minimax|mistral|llama|doubao)(?:|[-_.0-9a-z])/.test(s))return 'chat'
  return 'unknown'
}
export function modelsForPage(ids:string[], page:number):string[]{
  const kind=page===1?'image':page===2?'video':'chat'
  return ids.filter(id=>{const k=modelKind(id);return k===kind||k==='unknown'})
}
export const completedStatus=(s:string)=>['completed','succeeded','success'].includes(s.toLowerCase())
export const failedStatus=(s:string)=>['failed','cancelled','canceled','expired','error'].includes(s.toLowerCase())
