/** Independent first-party catalog grant status. No directory/model/quote
 * request, identity details, credentials, retries or automatic authorization. */
export const WEB_CATALOG_ACCESS_PATH='/studio/api/session/catalog/status'
export type CatalogEnvironment='b-test'|'production'
export type CatalogAccessResult=
 | {state:'granted';environment:CatalogEnvironment;expiresAt:number}
 | {state:'signed-out'|'expired'|'grant-required'|'unavailable';environment?:CatalogEnvironment}
 | {state:'offline'|'network-error'|'service-error'|'invalid-response'|'aborted'}
export type CatalogAccessState=CatalogAccessResult['state']|'unchecked'|'grant-expired'|'permission-changed'
const LIMIT=2048
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const environment=(v:unknown):v is CatalogEnvironment=>v==='b-test'||v==='production'
const invalid=():CatalogAccessResult=>({state:'invalid-response'})
export function parseCatalogAccess(httpStatus:number,raw:unknown,now=Date.now()):CatalogAccessResult{
 if(!object(raw)||raw.version!==1||Object.keys(raw).some(k=>!['version','state','environment','expiresAt'].includes(k))||
    raw.environment!==undefined&&!environment(raw.environment))return invalid()
 if(httpStatus===501&&raw.state==='unavailable'&&raw.expiresAt===undefined)return {...(environment(raw.environment)?{environment:raw.environment}:{}),state:'unavailable'}
 if(httpStatus!==200)return invalid()
 if(raw.state==='granted'){
  if(!environment(raw.environment)||typeof raw.expiresAt!=='number'||!Number.isSafeInteger(raw.expiresAt)||raw.expiresAt<1||raw.expiresAt>8.64e15)return invalid()
  return raw.expiresAt<=now?{state:'grant-required',environment:raw.environment}:{state:'granted',environment:raw.environment,expiresAt:raw.expiresAt}
 }
 if((raw.state==='signed-out'||raw.state==='expired'||raw.state==='grant-required')&&raw.expiresAt===undefined)return {...(environment(raw.environment)?{environment:raw.environment}:{}),state:raw.state}
 return invalid()
}
async function readJson(r:Response):Promise<unknown>{
 const type=r.headers.get('content-type')||'',length=r.headers.get('content-length')
 if(!/^application\/json(?:\s*;|$)/i.test(type)||length!==null&&(!/^\d+$/.test(length)||Number(length)>LIMIT)||!r.body)throw Error('Invalid grant status')
 const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let n=0,raw=''
 try{for(;;){const chunk=await reader.read();if(chunk.done)break;n+=chunk.value.byteLength;if(n>LIMIT){await reader.cancel().catch(()=>{});throw Error('Grant status too large')}raw+=decoder.decode(chunk.value,{stream:true})}return JSON.parse(raw+decoder.decode())}finally{reader.releaseLock()}
}
const offline=()=>typeof navigator!=='undefined'&&navigator.onLine===false
export async function readCatalogAccess(signal?:AbortSignal):Promise<CatalogAccessResult>{
 if(signal?.aborted)return {state:'aborted'}
 if(offline())return {state:'offline'}
 const ctrl=new AbortController(),abort=()=>ctrl.abort()
 signal?.addEventListener('abort',abort,{once:true});const timeout=setTimeout(abort,10000)
 try{
  const r=await fetch(WEB_CATALOG_ACCESS_PATH,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'},signal:ctrl.signal})
  if(signal?.aborted)return {state:'aborted'}
  if(r.status===404)return {state:'unavailable'}
  if(r.status!==200&&r.status!==501)return {state:'service-error'}
  try{const v=await readJson(r);return signal?.aborted?{state:'aborted'}:ctrl.signal.aborted?{state:'network-error'}:parseCatalogAccess(r.status,v)}
  catch{return signal?.aborted?{state:'aborted'}:ctrl.signal.aborted?{state:'network-error'}:invalid()}
 }catch{return signal?.aborted?{state:'aborted'}:offline()?{state:'offline'}:{state:'network-error'}}
 finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort)}
}
export function catalogAccessCurrent(v:CatalogAccessResult|undefined,now=Date.now()):boolean{return v?.state==='granted'&&v.expiresAt>now}
