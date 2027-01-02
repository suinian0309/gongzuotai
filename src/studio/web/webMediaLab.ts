import {localWork} from './webWorkAssets'
import type {Work} from '../workspace'
const BASE='/studio/api/media-lab',MAX=4*1024*1024
export const labScenarios=['success','failure','unknown'] as const
export type LabScenario=typeof labScenarios[number]
export type LabKind='image'|'video'
export const labKindLabel=(v:LabKind)=>v==='image'?'图片 PNG':'视频 MP4'
export const labSpecLabel=(v:LabKind)=>v==='image'?'1024 × 1024 PNG':'15 秒 / 720p MP4'
export type LabState='queued'|'running'|'completed'|'failed'|'unknown'|'cancelled'
export type LabScope={context:string;expiresAt:number;groups:number[];mediaKinds:LabKind[];pricingPolicy:'no-commercial-quote'}
export type LabIdentity={operationId:string;groupId:number}
export type LabTask=LabIdentity&{scenario:LabScenario;state:LabState;createdAt:number;updatedAt:number;resultAvailable:boolean;kind:'synthetic-local';automaticRetry:false}&({mediaKind:'video';model:'synthetic-fixed-video';seconds:15;resolution:'720p'}|{mediaKind:'image';model:'synthetic-fixed-image';width:1024;height:1024})
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const exact=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
export const labOperation=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v)
const group=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0
export const activeLabState=(v:LabState)=>v==='queued'||v==='running'
export const validLabPrompt=(s:string)=>!!s.trim()&&new TextEncoder().encode(s).byteLength<=8192&&!/@素材\d|https?:\/\/|data:(?:image|audio|video)\/|blob:/i.test(s)
export class LabIssue extends Error{constructor(public state:string){super(labMessage(state))}}
export const labMessage=(v:string)=>({
 unavailable:'当前未注册本机媒体测试服务。普通预览及真实站点都不能启用此测试。',
 forbidden:'当前会话没有原组的本机媒体测试授权。',
 'signed-out':'本机测试会话已失效，请重新检查授权。',
 expired:'本机测试授权已过期；保留原组和操作号。',
 'context-changed':'原授权上下文已更改。请重新核对原组与操作号。',
 'original-operation-exists':'原操作号已存在，不会重复创建。请只读恢复同一操作号。',
 'not-found':'当前原组和授权绑定未查到该测试操作。结果未知，不能凭此重新创建。',
 'invalid-request':'输入、测试规格或操作号不符合本机合同。',
 'not-cancellable':'任务已不在可取消的本机状态，请读取原操作。',
 'result-unavailable':'固定测试片尚不可取回或已不匹配；不会伪造结果。',
 'lab-limit':'此测试绑定已达到本机任务容量上限。',
 aborted:'已停止等待本次操作；如果已确认创建，需核对原操作号。',
 'service-error':'本机测试服务或网络结果未知，请只读核对原操作，不重发。',
 'invalid-response':'返回未通过本机测试合同核对，结果未知。'
 } as Record<string,string>)[v]||'本机测试操作未取得结果。'
async function response(path:string,method:'GET'|'POST',signal:AbortSignal,scope?:LabScope,data?:unknown,mediaKind?:LabKind){
 if(signal.aborted)throw new LabIssue('aborted')
 if(scope&&scope.expiresAt<=Date.now())throw new LabIssue('expired')
 const c=new AbortController(),abort=()=>c.abort();signal.addEventListener('abort',abort,{once:true})
 const timer=setTimeout(abort,12000)
 try{
  const r=await fetch(BASE+path,{method,headers:{Accept:'application/json',...(scope?{'X-Studio-Lab-Context':scope.context}:{}),...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{}),credentials:'same-origin',redirect:'error',cache:'no-store',signal:c.signal})
  if(r.status===404&&path==='/status')throw new LabIssue('unavailable')
  if(path.includes('/result?')&&r.status===200){const sha=r.headers.get('X-Studio-Lab-Sha256'),length=Number(r.headers.get('Content-Length'))
    const mime=mediaKind==='image'?'image/png':mediaKind==='video'?'video/mp4':''
    if(!mime||r.headers.get('content-type')!==mime||!sha||!/^[0-9a-f]{64}$/.test(sha)||!Number.isSafeInteger(length)||length<16||length>MAX||!r.body)throw new LabIssue('invalid-response')
    const reader=r.body.getReader(),parts:Uint8Array[]=[];let total=0
    try{for(;;){const item=await reader.read();if(item.done)break;total+=item.value.byteLength;if(total>length||total>MAX){await reader.cancel().catch(()=>{});throw new LabIssue('invalid-response')}parts.push(item.value)}}finally{reader.releaseLock()}
    if(total!==length)throw new LabIssue('invalid-response')
    const bytes=new Uint8Array(total);let at=0;for(const part of parts){bytes.set(part,at);at+=part.length}
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('')
    const head=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    const correct=mediaKind==='video'?String.fromCharCode(...bytes.subarray(4,8))==='ftyp':bytes.length>=32&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)&&head.getUint32(8)===13&&String.fromCharCode(...bytes.subarray(12,16))==='IHDR'&&head.getUint32(16)===1024&&head.getUint32(20)===1024
    if(hash!==sha||!correct)throw new LabIssue('invalid-response')
    return new Blob([bytes],{type:mime})
  }
  if(!/^application\/json(?:\s*;|$)/i.test(r.headers.get('content-type')||'')||!r.body)throw new LabIssue('invalid-response')
  const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,s=''
  try{for(;;){const item=await reader.read();if(item.done)break;bytes+=item.value.byteLength;if(bytes>65536){await reader.cancel().catch(()=>{});throw new LabIssue('invalid-response')}s+=decoder.decode(item.value,{stream:true})}}finally{reader.releaseLock()}
  const v:unknown=JSON.parse(s+decoder.decode())
  if(!object(v)||v.version!==1||typeof v.state!=='string')throw new LabIssue('invalid-response')
  if(r.status!==200&&r.status!==201)throw new LabIssue(v.state)
  return v
 }catch(e){if(signal.aborted)throw new LabIssue('aborted');if(e instanceof LabIssue)throw e;throw new LabIssue('service-error')}
 finally{clearTimeout(timer);signal.removeEventListener('abort',abort)}
}
export async function loadLabScope(signal:AbortSignal):Promise<LabScope>{
 const r=await response('/status','GET',signal)
 if(!object(r)||!exact(r,['version','state','kind','context','expiresAt','groups','mediaKinds','pricingPolicy'])||r.state!=='ready'||r.kind!=='synthetic-local'||!labOperation(r.context)||typeof r.expiresAt!=='number'||!Number.isSafeInteger(r.expiresAt)||r.expiresAt<=Date.now()||r.expiresAt>Date.now()+300000||!Array.isArray(r.groups)||r.groups.length<1||r.groups.length>8||!r.groups.every(group)||new Set(r.groups).size!==r.groups.length||r.pricingPolicy!=='no-commercial-quote'||!Array.isArray(r.mediaKinds)||r.mediaKinds.length<1||r.mediaKinds.length>2||!r.mediaKinds.every(k=>k==='image'||k==='video')||new Set(r.mediaKinds).size!==r.mediaKinds.length)throw new LabIssue('invalid-response')
 return {context:r.context,expiresAt:r.expiresAt,groups:r.groups,mediaKinds:r.mediaKinds,pricingPolicy:'no-commercial-quote'}
}
export async function loadLabBatchRef(scope:LabScope,signal:AbortSignal):Promise<string>{
 const r=await response('/batch-context','GET',signal,scope)
 if(!object(r)||!exact(r,['version','state','kind','batchRef'])||r.state!=='ok'||r.kind!=='synthetic-local'||!labOperation(r.batchRef))throw new LabIssue('invalid-response')
 return r.batchRef
}
const taskOf=(r:unknown,q:LabIdentity,scope:LabScope,expected?:LabKind):LabTask=>{
 if(!object(r)||!exact(r,['version','state','task'])||r.version!==1||r.state!=='ok'||!object(r.task))throw new LabIssue('invalid-response')
 const t=r.task
 const kind=t.mediaKind
 const basic=['operationId','groupId','scenario','state','createdAt','updatedAt','resultAvailable','kind','mediaKind','model','automaticRetry']
 const shape=kind==='video'?t.model==='synthetic-fixed-video'&&t.seconds===15&&t.resolution==='720p'&&exact(t,[...basic,'seconds','resolution']):kind==='image'&&t.model==='synthetic-fixed-image'&&t.width===1024&&t.height===1024&&exact(t,[...basic,'width','height'])
 if(!shape||!scope.mediaKinds.includes(kind as LabKind)||expected&&kind!==expected||t.operationId!==q.operationId||t.groupId!==q.groupId||!labScenarios.includes(t.scenario as LabScenario)||!['queued','running','completed','failed','unknown','cancelled'].includes(String(t.state))||typeof t.createdAt!=='number'||!Number.isSafeInteger(t.createdAt)||typeof t.updatedAt!=='number'||!Number.isSafeInteger(t.updatedAt)||t.updatedAt<t.createdAt||typeof t.resultAvailable!=='boolean'||t.resultAvailable&&t.state!=='completed'||t.kind!=='synthetic-local'||t.automaticRetry!==false)throw new LabIssue('invalid-response')
 return t as LabTask
}
const pathOf=(q:LabIdentity,scope:LabScope,suffix='')=>{
 if(!labOperation(q.operationId)||!scope.groups.includes(q.groupId))throw new LabIssue('invalid-request')
 return '/tasks/'+q.operationId+suffix+'?groupId='+q.groupId
}
export async function createLabTask(scope:LabScope,q:LabIdentity,scenario:LabScenario,prompt:string,mediaKind:LabKind,signal:AbortSignal):Promise<LabTask>{
 pathOf(q,scope)
 if(!labScenarios.includes(scenario)||!validLabPrompt(prompt)||!scope.mediaKinds.includes(mediaKind)||scope.pricingPolicy!=='no-commercial-quote')throw new LabIssue('invalid-request')
 return taskOf(await response('/tasks','POST',signal,scope,{version:1,...q,scenario,prompt,mediaKind,pricingAcknowledged:'no-commercial-quote'}),q,scope,mediaKind)
}
export async function loadLabHistory(scope:LabScope,signal:AbortSignal):Promise<LabTask[]>{
 const raw=await response('/history','GET',signal,scope)
 if(!object(raw)||!exact(raw,['version','state','kind','tasks'])||raw.state!=='ok'||raw.kind!=='synthetic-local'||!Array.isArray(raw.tasks)||raw.tasks.length>40)throw new LabIssue('invalid-response')
 const seen=new Set<string>()
 return raw.tasks.map(v=>{
  if(!object(v)||!labOperation(v.operationId)||!group(v.groupId)||!scope.groups.includes(v.groupId)||seen.has(v.operationId))throw new LabIssue('invalid-response')
  seen.add(v.operationId)
  return taskOf({version:1,state:'ok',task:v},{operationId:v.operationId,groupId:v.groupId},scope)
 })
}
export const readLabTask=async(scope:LabScope,q:LabIdentity,signal:AbortSignal)=>taskOf(await response(pathOf(q,scope),'GET',signal,scope),q,scope)
export const cancelLabTask=async(scope:LabScope,q:LabIdentity,signal:AbortSignal)=>taskOf(await response(pathOf(q,scope,'/cancel'),'POST',signal,scope,{version:1}),q,scope)
export async function loadLabResultBlob(scope:LabScope,q:LabIdentity,mediaKind:LabKind,signal:AbortSignal):Promise<Blob>{
 if(!scope.mediaKinds.includes(mediaKind))throw new LabIssue('forbidden')
 const blob=await response(pathOf(q,scope,'/result'),'GET',signal,scope,undefined,mediaKind)
 if(!(blob instanceof Blob)||signal.aborted)throw new LabIssue('invalid-response')
 if(mediaKind==='image'){
  const url=URL.createObjectURL(blob)
  try{const img=new Image();img.src=url;await img.decode();if(img.naturalWidth!==1024||img.naturalHeight!==1024)throw new LabIssue('invalid-response')}
  finally{URL.revokeObjectURL(url)}
 }
 if(signal.aborted)throw new LabIssue('aborted')
 return blob
}
export async function copyLabResult(scope:LabScope,q:LabIdentity,mediaKind:LabKind,signal:AbortSignal):Promise<Work>{
 const blob=await loadLabResultBlob(scope,q,mediaKind,signal)
 const id='lab_'+q.operationId
 if(mediaKind==='image'){
  // Keep exact verified original bytes; never re-encode the PNG.
  const source=await new Promise<string>((ok,no)=>{const r=new FileReader();r.onload=()=>typeof r.result==='string'?ok(r.result):no(new LabIssue('invalid-response'));r.onerror=()=>no(new LabIssue('invalid-response'));r.readAsDataURL(blob)})
  if(!source.startsWith('data:image/png;base64,')||signal.aborted)throw new LabIssue('invalid-response')
  return {id,kind:1,prompt:'本机合成原创测试 PNG · '+q.operationId.slice(0,8)+' · 非模型作品',source,createdAt:Date.now()}
 }
 const w=await localWork({id:'lab-'+q.operationId,name:'本机合成测试片.mp4',mime:'video/mp4',bytes:blob.size,savedAt:Date.now()},blob)
 if(signal.aborted)throw new LabIssue('aborted')
 return {...w,id,prompt:'本机合成测试片 · '+q.operationId.slice(0,8)+' · 非模型作品'}
}
