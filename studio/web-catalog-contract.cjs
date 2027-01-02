// Read-only projection of the candidate Sub2API group/model/spec/price contracts.
// No model invocation, task creation, quote token, scheduling or payment.
'use strict'
const PATHS={
 groups:'/studio/api/session/catalog/groups',models:'/studio/api/session/catalog/models',
 spec:'/studio/api/session/catalog/spec',quote:'/studio/api/session/catalog/quote',task:'/studio/api/session/tasks/receipt'
}
class CatalogStatus extends Error{constructor(code,state){super(state);this.code=code;this.state=state}}
const fail=(code,state)=>{throw new CatalogStatus(code,state)}
const bad=()=>{throw Error('Invalid catalog contract')}
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const positive=v=>Number.isSafeInteger(v)&&v>0
const knownResolution=v=>v==='720p'||v==='1080p'
const secretLike=v=>/(?:https?:\/\/|(?:^|\W)(?:sk-(?:proj-)?[A-Za-z0-9_-]{8,}|aat\.[A-Za-z0-9_-]{12,}|art_[A-Za-z0-9_-]{12,}|Bearer\s+|(?:api[_-]?key|token|cookie|password)\s*[:=]))/i.test(v)
const modelId=v=>typeof v==='string'&&/^[A-Za-z0-9._:/+@-]{1,160}$/.test(v)&&!secretLike(v)
const operationId=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v)
const groupName=v=>typeof v==='string'&&v.length<=120&&!!v.trim()&&!/[\u0000-\u001f\u007f]/.test(v)&&!secretLike(v)
const integer=v=>typeof v==='string'&&/^[1-9]\d{0,15}$/.test(v)&&positive(Number(v))?Number(v):undefined
function parseCatalogRequest(url){
 if(typeof url!=='string')return null
 const question=url.indexOf('?'),path=question<0?url:url.slice(0,question)
 const kind=Object.keys(PATHS).find(k=>PATHS[k]===path)
 if(!kind)return null
 if(url.length>2048||url.includes('#'))fail(400,'invalid-request')
 if(kind==='groups'){if(question!==-1)fail(400,'invalid-request');return {kind}}
 if(question<0)fail(400,'invalid-request')
 const params=new URLSearchParams(url.slice(question+1))
 const allowed=kind==='task'?['groupId','operationId']:kind==='models'?['groupId']:kind==='spec'?['groupId','modelId']:['groupId','modelId','seconds','resolution']
 if([...params.keys()].length!==allowed.length||allowed.some(k=>params.getAll(k).length!==1)||[...params.keys()].some(k=>!allowed.includes(k)))fail(400,'invalid-request')
 const groupId=integer(params.get('groupId'))
 if(!groupId)fail(400,'invalid-request')
 if(kind==='task'){const op=params.get('operationId');if(!operationId(op))fail(400,'invalid-request');return {kind,groupId,operationId:op}}
 if(kind==='models')return {kind,groupId}
 const model=params.get('modelId')
 if(!modelId(model))fail(400,'invalid-request')
 if(kind==='spec')return {kind,groupId,modelId:model}
 const seconds=integer(params.get('seconds')),resolution=params.get('resolution')
 if(!seconds||seconds>3600||!knownResolution(resolution))fail(400,'invalid-request')
 return {kind,groupId,modelId:model,seconds,resolution}
}
function webCatalogRegistration(v,clientId){
 if(v===undefined)return undefined
 if(clientId==='gongzuotai')throw Error('Desktop-only application is not a registered Web catalog client')
 if(!object(v)||Object.keys(v).some(k=>!['registered','models','mediaRead','mediaQuote','mediaTasks','modelCatalogPath'].includes(k))||
    v.registered!==true||v.models!==true||typeof v.mediaRead!=='boolean'||typeof v.mediaQuote!=='boolean'||v.mediaQuote&&!v.mediaRead||v.mediaTasks!==undefined&&(typeof v.mediaTasks!=='boolean'||v.mediaTasks&&!v.mediaRead)||v.modelCatalogPath!==undefined&&(v.modelCatalogPath!=='/api/v1/app-oauth/models'||v.mediaTasks===true||v.mediaRead!==true||v.mediaQuote!==true))
  throw Error('Catalog requires an existing explicitly registered Web client and its read capabilities')
 return {registered:true,models:true,mediaRead:v.mediaRead,mediaQuote:v.mediaQuote,...(v.mediaTasks?{mediaTasks:true}:{}),...(v.modelCatalogPath?{modelCatalogPath:v.modelCatalogPath}:{})}
}
function sameCatalogQuery(a,b){
 return object(a)&&Object.keys(a).length===Object.keys(b).length&&Object.entries(b).every(([k,v])=>Object.prototype.hasOwnProperty.call(a,k)&&a[k]===v)
}
function body(raw){if(!object(raw)||raw.code!==0||!object(raw.data))bad();return raw.data}
function groupsProjection(binding,registration,raw){
 const v=body(raw)
 if(!Array.isArray(v.groups)||v.groups.length>128||v.model_catalog_path!==(registration.modelCatalogPath||'/v1/models')||v.group_header!=='X-KejiCode-Group'||
    typeof v.media_read!=='boolean'||typeof v.media_quote!=='boolean'||v.media_invoke!==false)bad()
 const seen=new Set(),groupSet=new Set(binding.allowedGroupIds)
 const groups=v.groups.map(item=>{
  if(!object(item)||!positive(item.id)||!groupSet.has(item.id)||seen.has(item.id)||!groupName(item.name)||
     typeof item.default!=='boolean'||item.default!==(item.id===binding.groupId)||
     !['openai_responses','anthropic_messages'].includes(item.protocol)||!['wallet','subscription'].includes(item.billing_mode))bad()
  seen.add(item.id)
  return {groupId:item.id,name:item.name.trim(),isDefault:item.default,protocol:item.protocol,billingMode:item.billing_mode}
 })
 const mediaRead=registration.mediaRead&&binding.scopes.includes('media:read')&&v.media_read===true
 const mediaTasks=!!(mediaRead&&registration.mediaTasks&&binding.scopes.includes('media:tasks:read')&&v.media_tasks===true&&v.media_task_path==='/api/v1/app-oauth/media-task')
 return {groups,mediaRead,...(mediaTasks?{mediaTasks:true}:{}),mediaQuote:mediaRead&&registration.mediaQuote&&binding.scopes.includes('media:quote')&&v.media_quote===true,
  mediaInvoke:false,submissionAuthorized:false}
}
function modelsProjection(groupId,raw){
 if(!object(raw)||raw.object!=='list'||!Array.isArray(raw.data)||raw.data.length>500)bad()
 const seen=new Set()
 const models=raw.data.map(v=>{
  if(!object(v)||!modelId(v.id)||seen.has(v.id))bad()
  seen.add(v.id);return v.id
 })
 return {groupId,models,mediaInvoke:false,submissionAuthorized:false}
}
function specProjection(query,raw){
 const v=body(raw)
 if(v.group_id!==query.groupId||v.model!==query.modelId||v.media_type!=='video'||!positive(v.min_seconds)||!positive(v.max_seconds)||
    !positive(v.step_seconds)||v.min_seconds>v.max_seconds||v.max_seconds>3600||(v.max_seconds-v.min_seconds)%v.step_seconds!==0||
    !knownResolution(v.resolution)||typeof v.explicit_resolution_required!=='boolean'||v.pricing_unit!=='per_clip'||
    v.quote_available!==false||v.submission_authorized!==false)bad()
 return {groupId:query.groupId,modelId:query.modelId,mediaType:'video',minSeconds:v.min_seconds,maxSeconds:v.max_seconds,
  stepSeconds:v.step_seconds,resolution:v.resolution,explicitResolutionRequired:v.explicit_resolution_required,
  pricingUnit:'per_clip',quoteAvailable:false,submissionAuthorized:false,mediaInvoke:false}
}
function quoteProjection(query,raw){
 const v=body(raw)
 if(v.group_id!==query.groupId||v.model!==query.modelId||v.seconds!==query.seconds||v.resolution!==query.resolution||
    v.pricing_unit!=='per_clip'||typeof v.amount!=='string'||!/^(?:0|[1-9]\d{0,14})\.\d{8}$/.test(v.amount)||v.amount==='0.00000000'||
    v.currency!=='USD'||v.snapshot_only!==true||v.requires_confirmation!==true||v.submission_authorized!==false||
    typeof v.quoted_at!=='string'||v.quoted_at.length>64||!/^\d{4}-\d{2}-\d{2}T/.test(v.quoted_at)||!Number.isFinite(Date.parse(v.quoted_at)))bad()
 const age=Date.now()-Date.parse(v.quoted_at)
 // Local display freshness guard only; not a price lock, quote validity or
 // server confirmation period. Never reuse an old price after this read.
 if(age>120000||age< -60000)fail(409,'not-determined')
 return {groupId:query.groupId,modelId:query.modelId,seconds:query.seconds,resolution:query.resolution,
  pricingUnit:'per_clip',amount:v.amount,currency:'USD',quotedAt:new Date(v.quoted_at).toISOString(),
  snapshotOnly:true,requiresConfirmation:true,submissionAuthorized:false,mediaInvoke:false}
}
function taskProjection(q,raw){
 const v=body(raw)
 if(v.operation_id!==q.operationId||!operationId(v.operation_id)||typeof v.task_id!=='string'||!/^video_proxy_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v.task_id)||
    v.model!=='doubao-seedance-2.0-fast'||v.seconds!==15||v.resolution!=='720p'||typeof v.precharged_amount!=='string'||!/^(?:0|[1-9]\d{0,11})\.\d{8}$/.test(v.precharged_amount)||
    !['reserved','sending','review','submitted','capture','refund','settled','refunded'].includes(v.state)||typeof v.status!=='string'||!/^[a-z][a-z0-9_-]{0,39}$/.test(v.status)||
    typeof v.created_at!=='string'||v.created_at.length>64||!/^\d{4}-\d{2}-\d{2}T/.test(v.created_at)||!Number.isFinite(Date.parse(v.created_at))||v.automatic_retry!==false)bad()
 return {groupId:q.groupId,operationId:v.operation_id,taskId:v.task_id,model:v.model,seconds:v.seconds,resolution:v.resolution,prechargedAmount:v.precharged_amount,
 state:v.state,status:v.status,createdAt:new Date(v.created_at).toISOString(),automaticRetry:false}
}
function checkProviderStatus(status,kind){
 if(status===200)return
 if(status===400)fail(400,'invalid-request')
 if(status===401)fail(401,'expired')
 if(status===403)fail(403,'forbidden')
 if(status===409)fail(409,'not-determined')
 if(status===429)fail(429,'rate-limited')
 if(kind==='task'&&status===404)fail(404,'not-found')
 if(status===404||status===501)fail(501,'unavailable')
 throw Error('Catalog provider failed')
}
/** Ordered read-only checks. Always use the current session's explicit group,
 * fresh authorized group/model lists and fresh spec before a requested quote. */
async function readAuthorizedCatalog({binding,registration,query,read}){
 if(!registration?.registered||registration.models!==true)fail(501,'unavailable')
 if(!binding.scopes.includes('models:read')||query.kind!=='groups'&&!binding.allowedGroupIds.includes(query.groupId))fail(403,'forbidden')
 if(query.kind==='spec'||query.kind==='quote'){
  if(!registration.mediaRead)fail(501,'unavailable')
  if(!binding.scopes.includes('media:read'))fail(403,'forbidden')
 }
 if(query.kind==='quote'){
  if(!registration.mediaQuote)fail(501,'unavailable')
  if(!binding.scopes.includes('media:quote'))fail(403,'forbidden')
 }
 if(query.kind==='task'&&(!registration.mediaTasks||!registration.mediaRead))fail(501,'unavailable')
 if(query.kind==='task'&&(!binding.scopes.includes('media:read')||!binding.scopes.includes('media:tasks:read')))fail(403,'forbidden')
 const groups=groupsProjection(binding,registration,await read({kind:'groups'}))
 if(query.kind==='groups')return groups
 if(!groups.groups.some(g=>g.groupId===query.groupId))fail(403,'forbidden')
 if(query.kind==='task'){if(!groups.mediaTasks)fail(403,'forbidden');return taskProjection(query,await read(query))}
 if((query.kind==='spec'||query.kind==='quote')&&!groups.mediaRead)fail(403,'forbidden')
 if(query.kind==='quote'&&!groups.mediaQuote)fail(403,'forbidden')
 const models=modelsProjection(query.groupId,await read({kind:'models',groupId:query.groupId}))
 if(query.kind==='models')return models
 if(!models.models.includes(query.modelId))fail(403,'forbidden')
 const specRequest={kind:'spec',groupId:query.groupId,modelId:query.modelId}
 const spec=specProjection(specRequest,await read(specRequest))
 if(query.kind==='spec')return spec
 if(query.seconds<spec.minSeconds||query.seconds>spec.maxSeconds||(query.seconds-spec.minSeconds)%spec.stepSeconds!==0||query.resolution!==spec.resolution)fail(400,'invalid-request')
 return quoteProjection(query,await read(query))
}
module.exports={PATHS,CatalogStatus,parseCatalogRequest,webCatalogRegistration,sameCatalogQuery,checkProviderStatus,readAuthorizedCatalog}
