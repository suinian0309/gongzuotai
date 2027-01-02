import type {AccountProfile} from '../AccountPanel'
import type {WebProfileSnapshot} from '../webProfile'

/** Browser's only profile request: first-party same-origin read, never login. */
export const WEB_ACCOUNT_PROFILE_PATH='/studio/api/session/profile'
export type WebAccountLoadStatus='ready'|'signed-out'|'expired'|'unavailable'|'offline'|'network-error'|'service-error'|'invalid-response'|'aborted'
export type WebAccountLoadResult={status:'ready';snapshot:WebProfileSnapshot}|{status:'signed-out'|'expired'|'unavailable';snapshot?:WebProfileSnapshot}|{status:Exclude<WebAccountLoadStatus,'ready'|'signed-out'|'expired'|'unavailable'>;snapshot?:undefined}
const LIMIT=64*1024
type Dict=Record<string,unknown>
const object=(v:unknown):v is Dict=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const keys=(v:Dict,allowed:readonly string[])=>Object.keys(v).every(k=>allowed.includes(k))
const env=(v:unknown):v is WebProfileSnapshot['environment']=>v==='b-test'||v==='production'
const decimal=(v:unknown,signed=false):v is string=>typeof v==='string'&&/^-?(?:0|[1-9]\d{0,14})(?:\.\d{1,18})?$/.test(v)&&(signed||!v.startsWith('-'))
const date=(v:unknown):v is string=>typeof v==='string'&&v.length<=64&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v))
const safeName=(v:unknown):v is string=>typeof v==='string'&&v.length<=80&&!!v.trim()&&!/[\u0000-\u001f\u007f]/.test(v)&&!/(?:https?:\/\/|(?:^|\W)(?:sk-(?:proj-)?[A-Za-z0-9_-]{8,}|aat\.[A-Za-z0-9_-]{12,}|art_[A-Za-z0-9_-]{12,}|Bearer\s+|(?:api[_-]?key|token|cookie|password)\s*[:=]))/i.test(v)
const invalid=():WebAccountLoadResult=>({status:'invalid-response'})
function inactive(status:'signed-out'|'expired'|'unavailable',environment?:WebProfileSnapshot['environment']):WebAccountLoadResult{
 return environment?{status,snapshot:{session:status,environment}}:{status}
}
/** Reject extra fields, including any accidental credentials/identity binding.
 * A status 200 alone is never sufficient evidence of an authenticated user. */
export function parseWebAccountEnvelope(httpStatus:number,raw:unknown,now=Date.now()):WebAccountLoadResult{
 if(!object(raw)||raw.version!==1)return invalid()
 if(httpStatus!==200){
  if(!keys(raw,['version','state','environment'])||(raw.environment!==undefined&&!env(raw.environment)))return invalid()
  if(httpStatus===401&&(raw.state==='signed-out'||raw.state==='expired'))return inactive(raw.state,raw.environment)
  if(httpStatus===501&&raw.state==='unavailable')return inactive('unavailable',raw.environment)
  return invalid()
 }
 if(!keys(raw,['version','state','environment','fetchedAt','account'])||raw.state!=='signed-in'||!env(raw.environment)||!date(raw.fetchedAt)||!object(raw.account))return invalid()
 const a=raw.account
 if(!keys(a,['signedIn','name','currency','billingMode','balance','appActualCost','requests','expiresAt','subscription'])||
    a.signedIn!==true||typeof a.expiresAt!=='number'||!Number.isSafeInteger(a.expiresAt)||a.expiresAt<1||a.expiresAt>8.64e15)return invalid()
 if(a.expiresAt<=now)return inactive('expired',raw.environment)
 const account:AccountProfile={signedIn:true,expiresAt:a.expiresAt}
 if(a.name!==undefined){if(!safeName(a.name))return invalid();account.name=a.name.trim()}
 if(a.billingMode!==undefined||a.currency!==undefined){
  if((a.billingMode!=='wallet'&&a.billingMode!=='subscription')||a.currency!=='USD')return invalid()
  account.billingMode=a.billingMode;account.currency='USD'
 }
 if(a.balance!==undefined){
  if(account.currency!=='USD'||!account.billingMode)return invalid()
  if(account.billingMode==='subscription'){if(a.balance!==null)return invalid();account.balance=null}
  else{if(!decimal(a.balance,true))return invalid();account.balance=a.balance}
 }
 if(a.appActualCost!==undefined){if(account.currency!=='USD'||!decimal(a.appActualCost))return invalid();account.appActualCost=a.appActualCost}
 if(a.requests!==undefined){if(account.currency!=='USD'||typeof a.requests!=='number'||!Number.isSafeInteger(a.requests)||a.requests<0)return invalid();account.requests=a.requests}
 if(a.subscription!==undefined){
  const s=a.subscription
  if(account.billingMode!=='subscription'||account.balance!==null||!object(s)||!keys(s,['startsAt','expiresAt','dailyLimit','weeklyLimit','monthlyLimit'])||
     !date(s.startsAt)||!date(s.expiresAt)||Date.parse(s.startsAt)>=Date.parse(s.expiresAt))return invalid()
  const limit=(value:unknown)=>value===null||decimal(value)
  if(!limit(s.dailyLimit)||!limit(s.weeklyLimit)||!limit(s.monthlyLimit))return invalid()
  account.subscription={startsAt:s.startsAt,expiresAt:s.expiresAt,dailyLimit:s.dailyLimit as string|null,weeklyLimit:s.weeklyLimit as string|null,monthlyLimit:s.monthlyLimit as string|null}
 }
 return {status:'ready',snapshot:{session:'signed-in',environment:raw.environment,fetchedAt:new Date(raw.fetchedAt).toISOString(),account}}
}
async function readJson(response:Response):Promise<unknown>{
 const type=response.headers.get('content-type')||'',length=response.headers.get('content-length')
 if(!/^application\/json(?:\s*;|$)/i.test(type)||length!==null&&(!/^\d+$/.test(length)||Number(length)>LIMIT)||!response.body)throw Error('Invalid profile response')
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true})
 let size=0,raw=''
 try{
  for(;;){
   const next=await reader.read()
   if(next.done)break
   size+=next.value.byteLength
   if(size>LIMIT){await reader.cancel().catch(()=>{});throw Error('Profile response too large')}
   raw+=decoder.decode(next.value,{stream:true})
  }
  raw+=decoder.decode()
  return JSON.parse(raw)
 }finally{reader.releaseLock()}
}
const offline=()=>typeof navigator!=='undefined'&&navigator.onLine===false
/**
 * Does not read document.cookie, local/session storage, tokens, keys or URLs
 * returned by a server. Never retries. The caller must clear an old snapshot
 * when a newer request starts or fails and abort on navigation/sign-out.
 */
export async function loadWebAccountProfile(signal?:AbortSignal):Promise<WebAccountLoadResult>{
 if(signal?.aborted)return {status:'aborted'}
 if(offline())return {status:'offline'}
 const controller=new AbortController(),abort=()=>controller.abort()
 if(signal)signal.addEventListener('abort',abort,{once:true})
 const timer=setTimeout(abort,10000)
 try{
  const response=await fetch(WEB_ACCOUNT_PROFILE_PATH,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'},signal:controller.signal})
  if(signal?.aborted)return {status:'aborted'}
  if(response.status===404)return {status:'unavailable'}
  if(response.status!==200&&response.status!==401&&response.status!==501)return {status:'service-error'}
  try{
   const data=await readJson(response)
   if(signal?.aborted)return {status:'aborted'}
   if(controller.signal.aborted)return {status:'network-error'}
   return parseWebAccountEnvelope(response.status,data)
  }
  catch{return signal?.aborted?{status:'aborted'}:controller.signal.aborted?{status:'network-error'}:invalid()}
 }catch{return signal?.aborted?{status:'aborted'}:offline()?{status:'offline'}:{status:'network-error'}}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
}
