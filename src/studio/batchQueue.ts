/**
 * Persistent, local batch queue. This module never submits a model request.
 * Only an explicit dispatch in the UI may start a job; restart recovery must
 * not retry a possibly billable request whose outcome is unknown.
 */
export const maxBatchJobs = 100
export const maxBatchReferenceBytes = 4 * 1024 * 1024
export const maxBatchReferenceChars = 32 * 1024 * 1024
const statuses = ['queued','running','succeeded','failed','interrupted','canceled'] as const
const kinds = ['image','video','chat'] as const
export type BatchStatus = typeof statuses[number]
export type BatchKind = typeof kinds[number]
export type BatchTarget = {projectId:string; stageId?:string; slotId?:string; slotKind?:string; slotFingerprint?:string}
export type BatchJobInput = {
  id?:string; kind:BatchKind; prompt:string; model:string; target?:BatchTarget
  /** Local image data URI only. Never fetched from arbitrary external URLs. */
  reference?:string
  /** A work already available to the user in the local material library. */
  referenceWorkId?:string
}
export type BatchJobResult = {workId:string}
export type BatchJob = Omit<BatchJobInput,'id'> & {
  id:string; status:BatchStatus; createdAt:number; updatedAt:number; attempt:number
  result?:BatchJobResult; error?:string
}
export type BatchQueue = BatchJob[]
export type BatchOutcome = BatchJobResult | {error:string}

const isRecord=(v:unknown):v is Record<string,unknown> => !!v && typeof v==='object' && !Array.isArray(v)
const validId=(v:unknown):v is string => typeof v==='string' && /^[A-Za-z0-9_:-]{1,256}$/.test(v)
const validText=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length<=max&&!!v.trim()
const validTime=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0
const validKind=(v:unknown):v is BatchKind=>kinds.some(k=>k===v)
const validStatus=(v:unknown):v is BatchStatus=>statuses.some(s=>s===v)

export function validBatchReference(v:unknown):v is string {
  if(typeof v!=='string'||v.length>Math.ceil(maxBatchReferenceBytes/3)*4+30)return false
  const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(v)
  if(!match)return false
  const [,type,encoded]=match
  if(encoded.length%4!==0||encoded.length<16)return false
  const length=encoded.length/4*3-(encoded.endsWith('==')?2:encoded.endsWith('=')?1:0)
  if(length>maxBatchReferenceBytes)return false
  // A data URL supplied by an editor or an imported workspace must actually
  // contain the indicated raster signature, not HTML/SVG in disguise.
  try {
    const header=atob(encoded.slice(0,16))
    if(type==='png')return header.startsWith('\x89PNG\x0d\x0a\x1a\x0a')
    if(type==='jpeg')return header.startsWith('\xff\xd8\xff')
    return header.startsWith('RIFF')&&header.slice(8,12)==='WEBP'
  } catch {return false}
}
function targetOf(v:unknown):BatchTarget|undefined {
  if(!isRecord(v)||!validId(v.projectId))return
  if((v.stageId!==undefined&&!validId(v.stageId))||(v.slotId!==undefined&&!validId(v.slotId))||
    (v.slotKind!==undefined&&(typeof v.slotKind!=='string'||!(/^[A-Za-z0-9_:-]{1,64}$/).test(v.slotKind))))return
  if(v.slotFingerprint!==undefined&&(!validText(v.slotFingerprint,512)||v.slotId===undefined))return
  if(v.slotKind!==undefined&&v.slotId===undefined)return
  return {projectId:v.projectId,...(typeof v.stageId==='string'?{stageId:v.stageId}:{}),
    ...(typeof v.slotId==='string'?{slotId:v.slotId}:{}),...(typeof v.slotKind==='string'?{slotKind:v.slotKind}:{}),...(typeof v.slotFingerprint==='string'?{slotFingerprint:v.slotFingerprint}:{})}
}
function inputOf(v:unknown):Omit<BatchJobInput,'id'>|undefined {
  if(!isRecord(v)||!validKind(v.kind)||!validText(v.prompt,32768)||!validText(v.model,256))return
  const target=targetOf(v.target)
  if(v.target!==undefined&&!target)return
  if(v.reference!==undefined&&!validBatchReference(v.reference))return
  if(v.referenceWorkId!==undefined&&!validId(v.referenceWorkId))return
  // The first implementation supports a single explicit raster reference.
  // Do not silently drop unsupported references on migration.
  if(v.reference!==undefined&&v.referenceWorkId!==undefined)return
  if(v.kind!=='image'&&(v.reference!==undefined||v.referenceWorkId!==undefined))return
  return {kind:v.kind,prompt:v.prompt.trim(),model:v.model.trim(),...(target?{target}:{}),
    ...(typeof v.reference==='string'?{reference:v.reference}:{}),
    ...(typeof v.referenceWorkId==='string'?{referenceWorkId:v.referenceWorkId}:{})}
}
function resultOf(v:unknown):BatchJobResult|undefined {
  return isRecord(v)&&validId(v.workId)?{workId:v.workId}:undefined
}
function safeError(v:unknown):string {
  if(typeof v!=='string')return '任务失败'
  return v.replace(/[\x00-\x1f\x7f]/g,' ')
    .replace(/\bBearer\s+\S+/gi,'Bearer [已隐藏]')
    .replace(/\b(?:api[-_ ]?key|authorization|access[-_ ]?token|refresh[-_ ]?token)\s*[:=]\s*[^\s,;]+/gi,'[凭证已隐藏]')
    .replace(/https?:\/\/[^\s]+/gi,'[地址已隐藏]').trim().slice(0,500)||'任务失败'
}
function makeId():string {
  if(typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function')return 'batch-'+crypto.randomUUID()
  return 'batch-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2)
}

/** Whitelist fields; reject corrupt job targets/references rather than changing a billable operation. */
export function normalizeBatchQueue(value:unknown):BatchQueue {
  if(!Array.isArray(value))return []
  const out:BatchQueue=[],seen=new Set<string>()
  let refs=0
  for(const raw of value){
    if(out.length>=maxBatchJobs)break
    if(!isRecord(raw)||!validId(raw.id)||seen.has(raw.id)||!validStatus(raw.status)||
      !validTime(raw.createdAt)||!validTime(raw.updatedAt)||raw.updatedAt<raw.createdAt||
      typeof raw.attempt!=='number'||!Number.isSafeInteger(raw.attempt)||raw.attempt<0||raw.attempt>10000)continue
    const input=inputOf(raw)
    if(!input)continue
    const result=resultOf(raw.result)
    if(raw.status==='succeeded'&&!result)continue
    if(raw.status==='running'&&raw.attempt===0)continue
    const size=input.reference?.length??0
    if(refs+size>maxBatchReferenceChars)continue
    refs+=size;seen.add(raw.id)
    out.push({...input,id:raw.id,status:raw.status,createdAt:raw.createdAt,updatedAt:raw.updatedAt,attempt:raw.attempt,
      ...(raw.status==='succeeded'&&result?{result}:{}),
      ...(raw.status==='failed'||raw.status==='interrupted'?{error:safeError(raw.error)}:{})})
  }
  return out
}

/** All-or-nothing enqueue: a full or invalid batch is never partially submitted. */
export function enqueueBatchJobs(queue:BatchQueue,inputs:readonly BatchJobInput[],now=Date.now()):BatchQueue {
  if(!Array.isArray(inputs)||!inputs.length)return queue
  if(inputs.length+queue.length>maxBatchJobs)throw Error('本地任务队列最多保存 '+maxBatchJobs+' 项，请清理已完成记录后再添加')
  if(!validTime(now))throw Error('无效任务时间')
  const used=new Set(queue.map(j=>j.id))
  let refs=queue.reduce((sum,j)=>sum+(j.reference?.length??0),0)
  const additions=inputs.map((raw):BatchJob=>{
    const input=inputOf(raw),id=raw.id??makeId()
    if(!input||!validId(id))throw Error('任务模型、提示词、素材或回填目标无效')
    if(used.has(id))throw Error('任务 ID 重复')
    refs+=input.reference?.length??0
    if(refs>maxBatchReferenceChars)throw Error('批量参考图占用过大，请减少内嵌图片或使用素材库引用')
    used.add(id)
    return {...input,id,status:'queued',createdAt:now,updatedAt:now,attempt:0}
  })
  return [...queue,...additions]
}

export function getNextBatchJob(queue:BatchQueue):BatchJob|undefined {
  return queue.some(j=>j.status==='running')?undefined:queue.find(j=>j.status==='queued')
}
function update(queue:BatchQueue,id:string,fn:(j:BatchJob)=>BatchJob):BatchQueue {
  let changed=false
  const next=queue.map(j=>{if(j.id!==id)return j;const u=fn(j);changed||=u!==j;return u})
  return changed?next:queue
}
function timestamp(job:BatchJob,now:number):number {return validTime(now)?Math.max(job.updatedAt,now):job.updatedAt}

/** Start only a queued job, and only when another is not running. */
export function startBatchJob(queue:BatchQueue,id:string,now=Date.now()):BatchQueue {
  if(queue.some(j=>j.status==='running'))return queue
  return update(queue,id,j=>j.status==='queued'&&j.attempt<10000?
    {...j,status:'running',attempt:j.attempt+1,updatedAt:timestamp(j,now),error:undefined,result:undefined}:j)
}

/** A stale response from an earlier attempt cannot settle a newly dispatched attempt. */
export function settleBatchJob(queue:BatchQueue,id:string,outcome:BatchOutcome,expectedAttempt?:number,now=Date.now()):BatchQueue {
  return update(queue,id,j=>{
    if(j.status!=='running'||(expectedAttempt!==undefined&&j.attempt!==expectedAttempt)||!isRecord(outcome))return j
    if('error' in outcome)return {...j,status:'failed',updatedAt:timestamp(j,now),error:safeError(outcome.error),result:undefined}
    const result=resultOf(outcome)
    return result?{...j,status:'succeeded',updatedAt:timestamp(j,now),result,error:undefined}:j
  })
}

/** Unknown remote outcome: preserve it for explicit user investigation, never silently retry. */
export function interruptBatchJob(queue:BatchQueue,id:string,error:string,expectedAttempt?:number,now=Date.now()):BatchQueue {
  return update(queue,id,j=>j.status==='running'&&(expectedAttempt===undefined||j.attempt===expectedAttempt)?
    {...j,status:'interrupted',updatedAt:timestamp(j,now),error:safeError(error),result:undefined}:j)
}
/** Canceling a queued job is local only; an already running remote generation is not falsely reported canceled. */
export function cancelBatchJob(queue:BatchQueue,id:string,now=Date.now()):BatchQueue {
  return update(queue,id,j=>j.status==='queued'?{...j,status:'canceled',updatedAt:timestamp(j,now),error:undefined,result:undefined}:j)
}

/** UI must ask the user before replaying an uncertain/failed job. This does not dispatch anything. */
export function retryBatchJob(queue:BatchQueue,id:string,now=Date.now()):BatchQueue {
  return update(queue,id,j=>(j.status==='failed'||j.status==='interrupted'||j.status==='canceled')&&j.attempt<10000?
    {...j,status:'queued',updatedAt:timestamp(j,now),error:undefined,result:undefined}:j)
}

/** Restart preserves queued jobs but turns running jobs into an uncertain non-dispatchable state. */
export function recoverBatchQueue(queue:BatchQueue,now=Date.now()):BatchQueue {
  return queue.map(j=>j.status==='running'?{...j,status:'interrupted',updatedAt:timestamp(j,now),
    error:'上次运行在关闭前未确认结果；不会自动重试，请手动确认后处理',result:undefined}:j)
}

export function batchQueueCounts(queue:BatchQueue):Record<BatchStatus,number> {
  const counts:Record<BatchStatus,number>={queued:0,running:0,succeeded:0,failed:0,interrupted:0,canceled:0}
  for(const job of queue)counts[job.status]++
  return counts
}

/** Remove only finished local history; keep queued, in-flight and uncertain jobs by default. */
export function removeBatchJob(queue:BatchQueue,id:string):BatchQueue {
  return queue.filter(j=>j.id!==id||j.status==='running'||j.status==='queued'||j.status==='interrupted')
}
