/** Explicit same-origin read-only Web catalog adapter. No Key, token, Cookie,
 * login, create, payment, task read, supplier query or retry path. */
import type {VideoTaskReceipt} from '../TaskReceiptPanel'
export type WebTaskReceipt=VideoTaskReceipt&{groupId:number}
export type WebCatalogGroup={groupId:number;name:string;isDefault:boolean;protocol:'openai_responses'|'anthropic_messages';billingMode:'wallet'|'subscription'}
type Closed={mediaInvoke:false;submissionAuthorized:false}
export type WebCatalogGroups=Closed&{groups:WebCatalogGroup[];mediaRead:boolean;mediaQuote:boolean;mediaTasks?:true}
export type WebCatalogModels=Closed&{groupId:number;models:string[]}
export type WebMediaSpec=Closed&{groupId:number;modelId:string;mediaType:'video';minSeconds:number;maxSeconds:number;stepSeconds:number;resolution:'720p'|'1080p';explicitResolutionRequired:boolean;pricingUnit:'per_clip';quoteAvailable:false}
export type WebMediaQuoteRequest={groupId:number;modelId:string;seconds:number;resolution:'720p'|'1080p'}
export type WebMediaQuote=Closed&WebMediaQuoteRequest&{pricingUnit:'per_clip';amount:string;currency:'USD';quotedAt:string;snapshotOnly:true;requiresConfirmation:true}
export type WebCatalogStatus='ready'|'signed-out'|'expired'|'unavailable'|'forbidden'|'not-determined'|'rate-limited'|'invalid-request'|'offline'|'network-error'|'service-error'|'invalid-response'|'aborted'|'not-found'
export type WebCatalogResult<T>={status:'ready';data:T;observedAt:string;environment:'b-test'|'production'}|{status:Exclude<WebCatalogStatus,'ready'>;data?:undefined}
export type WebCatalogQuery={kind:'groups'}|{kind:'models';groupId:number}|{kind:'spec';groupId:number;modelId:string}|({kind:'quote'}&WebMediaQuoteRequest)|{kind:'task';groupId:number;operationId:string}
type Dict=Record<string,unknown>
const paths={groups:'/studio/api/session/catalog/groups',models:'/studio/api/session/catalog/models',spec:'/studio/api/session/catalog/spec',quote:'/studio/api/session/catalog/quote',task:'/studio/api/session/tasks/receipt'} as const
const LIMIT=128*1024
const obj=(v:unknown):v is Dict=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const keys=(v:Dict,allowed:readonly string[])=>Object.keys(v).every(k=>allowed.includes(k))
const env=(v:unknown):v is 'b-test'|'production'=>v==='b-test'||v==='production'
const positive=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0
const res=(v:unknown):v is '720p'|'1080p'=>v==='720p'||v==='1080p'
const date=(v:unknown):v is string=>typeof v==='string'&&v.length<=64&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v))
const secretLike=(v:string)=>/(?:https?:\/\/|(?:^|\W)(?:sk-(?:proj-)?[A-Za-z0-9_-]{8,}|aat\.[A-Za-z0-9_-]{12,}|art_[A-Za-z0-9_-]{12,}|Bearer\s+|(?:api[_-]?key|token|cookie|password)\s*[:=]))/i.test(v)
const model=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9._:/+@-]{1,160}$/.test(v)&&!secretLike(v)
const op=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s)
const name=(v:unknown):v is string=>typeof v==='string'&&v.length<=120&&!!v.trim()&&!/[\u0000-\u001f\u007f]/.test(v)&&!secretLike(v)
const closed=(v:Dict)=>v.mediaInvoke===false&&v.submissionAuthorized===false
const baseClosed={mediaInvoke:false,submissionAuthorized:false} as const
function queryPath(q:WebCatalogQuery):string|undefined{
 if(q.kind==='groups')return paths.groups
 if(!positive(q.groupId))return
 const params=new URLSearchParams({groupId:String(q.groupId)})
 if(q.kind==='task'){if(!op(q.operationId))return;params.set('operationId',q.operationId);return paths.task+'?'+params}
 if(q.kind==='models')return paths.models+'?'+params
 if(!model(q.modelId))return
 params.set('modelId',q.modelId)
 if(q.kind==='spec')return paths.spec+'?'+params
 if(q.kind!=='quote'||!positive(q.seconds)||q.seconds>3600||!res(q.resolution))return
 params.set('seconds',String(q.seconds));params.set('resolution',q.resolution)
 return paths.quote+'?'+params
}
function groups(v:Dict):WebCatalogGroups|undefined{
 if(!keys(v,['groups','mediaRead','mediaQuote','mediaTasks','mediaInvoke','submissionAuthorized'])||!closed(v)||!Array.isArray(v.groups)||v.groups.length>128||
    typeof v.mediaRead!=='boolean'||typeof v.mediaQuote!=='boolean'||v.mediaQuote&&!v.mediaRead||v.mediaTasks!==undefined&&(v.mediaTasks!==true||!v.mediaRead))return
 const seen=new Set<number>(),result:WebCatalogGroup[]=[]
 let defaults=0
 for(const raw of v.groups){
  if(!obj(raw)||!keys(raw,['groupId','name','isDefault','protocol','billingMode'])||!positive(raw.groupId)||seen.has(raw.groupId)||!name(raw.name)||
     typeof raw.isDefault!=='boolean'||(raw.protocol!=='openai_responses'&&raw.protocol!=='anthropic_messages')||(raw.billingMode!=='wallet'&&raw.billingMode!=='subscription'))return
  seen.add(raw.groupId);if(raw.isDefault&&++defaults>1)return
  result.push({groupId:raw.groupId,name:raw.name.trim(),isDefault:raw.isDefault,protocol:raw.protocol,billingMode:raw.billingMode})
 }
 return {...baseClosed,groups:result,mediaRead:v.mediaRead,mediaQuote:v.mediaQuote,...(v.mediaTasks===true?{mediaTasks:true as const}:{})}
}
function models(v:Dict,q:{groupId:number}):WebCatalogModels|undefined{
 if(!keys(v,['groupId','models','mediaInvoke','submissionAuthorized'])||!closed(v)||v.groupId!==q.groupId||!Array.isArray(v.models)||v.models.length>500||!v.models.every(model)||new Set(v.models).size!==v.models.length)return
 return {...baseClosed,groupId:q.groupId,models:[...v.models]}
}
function spec(v:Dict,q:{groupId:number;modelId:string}):WebMediaSpec|undefined{
 if(!keys(v,['groupId','modelId','mediaType','minSeconds','maxSeconds','stepSeconds','resolution','explicitResolutionRequired','pricingUnit','quoteAvailable','submissionAuthorized','mediaInvoke'])||
    !closed(v)||v.groupId!==q.groupId||v.modelId!==q.modelId||v.mediaType!=='video'||!positive(v.minSeconds)||!positive(v.maxSeconds)||!positive(v.stepSeconds)||
    v.minSeconds>v.maxSeconds||v.maxSeconds>3600||(v.maxSeconds-v.minSeconds)%v.stepSeconds!==0||!res(v.resolution)||typeof v.explicitResolutionRequired!=='boolean'||v.pricingUnit!=='per_clip'||v.quoteAvailable!==false)return
 return {...baseClosed,groupId:q.groupId,modelId:q.modelId,mediaType:'video',minSeconds:v.minSeconds,maxSeconds:v.maxSeconds,stepSeconds:v.stepSeconds,resolution:v.resolution,
  explicitResolutionRequired:v.explicitResolutionRequired,pricingUnit:'per_clip',quoteAvailable:false}
}
function quote(v:Dict,q:WebMediaQuoteRequest):WebMediaQuote|undefined{
 if(!keys(v,['groupId','modelId','seconds','resolution','pricingUnit','amount','currency','quotedAt','snapshotOnly','requiresConfirmation','submissionAuthorized','mediaInvoke'])||
    !closed(v)||v.groupId!==q.groupId||v.modelId!==q.modelId||v.seconds!==q.seconds||v.resolution!==q.resolution||v.pricingUnit!=='per_clip'||
    typeof v.amount!=='string'||!/^(?:0|[1-9]\d{0,14})\.\d{8}$/.test(v.amount)||v.amount==='0.00000000'||v.currency!=='USD'||!date(v.quotedAt)||v.snapshotOnly!==true||v.requiresConfirmation!==true)return
 return {...baseClosed,groupId:q.groupId,modelId:q.modelId,seconds:q.seconds,resolution:q.resolution,pricingUnit:'per_clip',amount:v.amount,currency:'USD',
  quotedAt:new Date(v.quotedAt).toISOString(),snapshotOnly:true,requiresConfirmation:true}
}
function task(v:Dict,q:{groupId:number;operationId:string}):WebTaskReceipt|undefined{
 if(!keys(v,['groupId','operationId','taskId','model','seconds','resolution','prechargedAmount','state','status','createdAt','automaticRetry'])||v.groupId!==q.groupId||v.operationId!==q.operationId||!op(v.operationId)||typeof v.taskId!=='string'||!/^video_proxy_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v.taskId)||v.model!=='doubao-seedance-2.0-fast'||v.seconds!==15||v.resolution!=='720p'||typeof v.prechargedAmount!=='string'||!/^(?:0|[1-9]\d{0,11})\.\d{8}$/.test(v.prechargedAmount)||typeof v.state!=='string'||!['reserved','sending','review','submitted','capture','refund','settled','refunded'].includes(v.state)||typeof v.status!=='string'||!/^[a-z][a-z0-9_-]{0,39}$/.test(v.status)||!date(v.createdAt)||v.automaticRetry!==false)return
 return {groupId:q.groupId,operationId:q.operationId,taskId:v.taskId,model:v.model,seconds:v.seconds,resolution:v.resolution,prechargedAmount:v.prechargedAmount,state:v.state as VideoTaskReceipt['state'],status:v.status,createdAt:v.createdAt,automaticRetry:false}
}
type Data=WebCatalogGroups|WebCatalogModels|WebMediaSpec|WebMediaQuote|WebTaskReceipt
const invalid=():WebCatalogResult<never>=>({status:'invalid-response'})
export function parseWebCatalogEnvelope(code:number,raw:unknown,q:WebCatalogQuery):WebCatalogResult<Data>{
 if(!obj(raw)||raw.version!==1)return invalid()
 if(code!==200){
  if(!keys(raw,['version','state','environment'])||(raw.environment!==undefined&&!env(raw.environment)))return invalid()
  if(q.kind==='task'&&code===404&&raw.state==='not-found')return {status:'not-found'}
  if(code===401&&(raw.state==='expired'||raw.state==='signed-out'))return {status:raw.state}
  if((code===400&&raw.state==='invalid-request')||(code===403&&raw.state==='forbidden')||(code===409&&raw.state==='not-determined')||
     (code===429&&raw.state==='rate-limited')||(code===501&&raw.state==='unavailable'))return {status:raw.state}
  return invalid()
 }
 if(!keys(raw,['version','state','environment','kind','observedAt','data'])||raw.state!=='ok'||raw.kind!==q.kind||!env(raw.environment)||!date(raw.observedAt)||!obj(raw.data))return invalid()
 const data=q.kind==='groups'?groups(raw.data):q.kind==='models'?models(raw.data,q):q.kind==='spec'?spec(raw.data,q):q.kind==='task'?task(raw.data,q):quote(raw.data,q)
 return data?{status:'ready',data,observedAt:new Date(raw.observedAt).toISOString(),environment:raw.environment}:invalid()
}
async function json(response:Response):Promise<unknown>{
 const type=response.headers.get('content-type')||'',length=response.headers.get('content-length')
 if(!/^application\/json(?:\s*;|$)/i.test(type)||length!==null&&(!/^\d+$/.test(length)||Number(length)>LIMIT)||!response.body)throw Error('Invalid catalog response')
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true})
 let bytes=0,body=''
 try{
  for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength
   if(bytes>LIMIT){await reader.cancel().catch(()=>{});throw Error('Catalog response too large')}
   body+=decoder.decode(next.value,{stream:true})
  }
  return JSON.parse(body+decoder.decode())
 }finally{reader.releaseLock()}
}
const offline=()=>typeof navigator!=='undefined'&&navigator.onLine===false
async function load<T extends Data>(q:WebCatalogQuery,signal?:AbortSignal):Promise<WebCatalogResult<T>>{
 if(signal?.aborted)return {status:'aborted'}
 if(offline())return {status:'offline'}
 const path=queryPath(q)
 if(!path)return {status:'invalid-request'}
 const ctrl=new AbortController(),cancel=()=>ctrl.abort()
 signal?.addEventListener('abort',cancel,{once:true})
 const timer=setTimeout(cancel,10000)
 try{
  const response=await fetch(path,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'},signal:ctrl.signal})
  if(signal?.aborted)return {status:'aborted'}
  if(response.status===404&&q.kind!=='task')return {status:'unavailable'}
  if(![200,400,401,403,404,409,429,501].includes(response.status))return {status:'service-error'}
  try{
   const raw=await json(response)
   if(signal?.aborted)return {status:'aborted'}
   if(ctrl.signal.aborted)return {status:'network-error'}
   // Kind, group, actual model and quote parameters must all match the request.
   return parseWebCatalogEnvelope(response.status,raw,q) as WebCatalogResult<T>
  }catch{return signal?.aborted?{status:'aborted'}:ctrl.signal.aborted?{status:'network-error'}:invalid()}
 }catch{return signal?.aborted?{status:'aborted'}:offline()?{status:'offline'}:{status:'network-error'}}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel)}
}
export const loadWebTaskReceipt=(groupId:number,operationId:string,signal?:AbortSignal)=>load<WebTaskReceipt>({kind:'task',groupId,operationId},signal)
export const loadWebCatalogGroups=(signal?:AbortSignal)=>load<WebCatalogGroups>({kind:'groups'},signal)
export const loadWebCatalogModels=(groupId:number,signal?:AbortSignal)=>load<WebCatalogModels>({kind:'models',groupId},signal)
export const loadWebMediaSpec=(groupId:number,modelId:string,signal?:AbortSignal)=>load<WebMediaSpec>({kind:'spec',groupId,modelId},signal)
/** Only call from explicit UI quote action. Clear prior quote on any selection,
 * session, or request change; never treat this response as an order permit. */
export const loadWebMediaQuote=(request:WebMediaQuoteRequest,signal?:AbortSignal)=>load<WebMediaQuote>({kind:'quote',groupId:request.groupId,modelId:request.modelId,seconds:request.seconds,resolution:request.resolution},signal)
