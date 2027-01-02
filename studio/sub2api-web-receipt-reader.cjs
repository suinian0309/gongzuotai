// Server-only, deliberately synthetic-only transport for the known receipt
// shape. Current Sub2API Web account/catalog grants have no receipt binding.
// DO NOT enable real traffic by changing config or substituting desktop/API keys.
'use strict'
const https=require('node:https')
const {webSession}=require('./web-account-routes.cjs')
const {fixturePair,fixtureLookup}=require('./web-identity-fixture-net.cjs')
const {CatalogStatus,sameCatalogQuery}=require('./web-catalog-contract.cjs')
const WEB_RECEIPT_RELEASE_READY=false
const SCOPES=Object.freeze(['media:read','media:tasks:read','models:read','profile'])
const PATH=Object.freeze({me:'/api/v1/app-oauth/me',groups:'/api/v1/app-oauth/groups',task:'/api/v1/app-oauth/media-task'})
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
const exact=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[0-9a-f]{12}$/.test(v)
const tokenValue=v=>typeof v==='string'&&/^aat\.[A-Za-z0-9_-]{43}$/.test(v)
const positive=v=>Number.isSafeInteger(v)&&v>0
const scopeOf=v=>Array.isArray(v)&&v.length===SCOPES.length&&[...v].sort().every((s,i)=>s===SCOPES[i])
const invalid=()=>{throw Error('Synthetic media receipt response unavailable')}
const denied=()=>{throw new CatalogStatus(403,'forbidden')}
function requestShape(q,b){
 if(exact(q,['kind'])&&q.kind==='groups')return
 if(!exact(q,['kind','groupId','operationId'])||q.kind!=='task'||!positive(q.groupId)||q.groupId!==b.groupId||!uuid(q.operationId))denied()
}
function createSub2ApiWebReceiptReader({registration,authority,ca,timeoutMs=2000}={}){
 const site=webSession.siteOf(registration),origin=webSession.canonicalOrigin(registration.origin),fixture=origin&&fixturePair(origin.origin,site.issuer)
 // There is no production registration allowing this endpoint. A real future
 // release needs a reviewed server contract for SAME Web originating grant.
 if(registration.synthetic!==true||registration.webReceiptFixture!==true||registration.registrationVerified!==true||registration.environment!=='b-test'||!fixture||
  !/^studio-media-receipt-fixture-[a-z0-9-]{1,32}$/.test(site.clientId)||!ca||!scopeOf(registration.scopes)||
  !exact(registration.webCatalog,['registered','models','mediaRead','mediaQuote','mediaTasks'])||registration.webCatalog.registered!==true||registration.webCatalog.models!==true||registration.webCatalog.mediaRead!==true||registration.webCatalog.mediaQuote!==false||registration.webCatalog.mediaTasks!==true||
  !authority||typeof authority.resolveSyntheticReceiptGrant!=='function'||typeof authority.isSyntheticReceiptGrantCurrent!=='function'||
  !Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>10000)throw Error('Media receipt transport is closed outside explicitly registered, CA-pinned synthetic Web fixture')
 function bindingOf(b){
  const v=webSession.bindingOf(b)
  if(!webSession.sameSite(v,site)||!scopeOf(v.scopes)||!positive(v.groupId)||v.allowedGroupIds.length!==1||v.allowedGroupIds[0]!==v.groupId||v.expiresAt<=Date.now())denied()
  return v
 }
 async function grant(b,signal){
  if(signal?.aborted)invalid()
  if(b.expiresAt<=Date.now())throw new CatalogStatus(401,'expired')
  const g=await webSession.bounded(()=>authority.resolveSyntheticReceiptGrant(b,{signal}),signal)
  if(!g||!exact(g,['binding','grantRef','token','syntheticReceiptOnly','originatingClientId','originatingGroupId'])||g.syntheticReceiptOnly!==true||!uuid(g.grantRef)||!tokenValue(g.token)||g.originatingClientId!==site.clientId||g.originatingGroupId!==b.groupId||
    !webSession.sameBinding(webSession.bindingOf(g.binding),b))denied()
  if(await webSession.bounded(()=>authority.isSyntheticReceiptGrantCurrent(g.grantRef,b,{signal}),signal)!==true)throw new CatalogStatus(401,'signed-out')
  if(signal?.aborted||b.expiresAt<=Date.now())throw new CatalogStatus(401,'expired')
  return {ref:g.grantRef,token:g.token}
 }
 async function unchanged(b,g,signal){
  const current=await grant(b,signal)
  if(current.ref!==g.ref||current.token!==g.token)throw new CatalogStatus(401,'signed-out')
 }
 function get(kind,b,query,token,signal){return new Promise((resolve,reject)=>{
  if(signal.aborted)return reject(Error('Synthetic receipt cancelled'))
  const url=new URL(site.issuer+PATH[kind]),headers={Accept:'application/json','Accept-Encoding':'identity',Authorization:'Bearer '+token}
  if(kind==='task'){url.search=new URLSearchParams({operation_id:query.operationId}).toString();headers['X-KejiCode-Group']=String(b.groupId)}
  let req,timer,done=false
  const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',abort);error?reject(error):resolve(value)}
  const fail=()=>finish(Error('Synthetic receipt issuer unavailable'))
  const abort=()=>{req?.destroy();fail()}
  try{
   req=https.request(url,{method:'GET',headers,agent:false,rejectUnauthorized:true,ca,family:4,...(fixture==='dns'?{lookup:fixtureLookup}:{})},res=>{
    const status=res.statusCode
    if(status!==200){
     // No error text, redirect, URL or raw issuer response ever crosses the boundary.
     res.destroy()
     if([400,401,403,404,409,429,501].includes(status))finish(null,{status})
     else fail()
     return
    }
    const length=res.headers['content-length'],type=res.headers['content-type']||'',encoding=res.headers['content-encoding']
    if(!/^application\/json(?:\s*;|$)/i.test(type)||length!==undefined&&(!/^\d+$/.test(length)||Number(length)>65536)||encoding&&encoding!=='identity'){res.destroy();fail();return}
    let count=0;const chunks=[]
    res.on('data',part=>{count+=part.length;if(count>65536){res.destroy();fail();return}chunks.push(part)})
    res.once('aborted',fail);res.once('error',fail)
    res.once('end',()=>{try{const response=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));if(!object(response)||response.code!==0||!object(response.data))return fail();finish(null,{status:200,response})}catch{fail()}})
   })
   req.once('error',fail);signal.addEventListener('abort',abort,{once:true});timer=setTimeout(abort,timeoutMs)
   if(signal.aborted)return abort()
   req.end()
  }catch{abort()}
 })}
 async function verifyIssuer(b,g,signal){
  await unchanged(b,g,signal)
  const r=await get('me',b,null,g.token,signal)
  if(r.status===401)throw new CatalogStatus(401,'expired')
  if(r.status===403)denied()
  if(r.status!==200)invalid()
  const v=r.response.data
  // Only the synthetic issuer's profile identity is needed, never original
  // Key, binding IDs, names, balances or upstream fields.
  if(v.client_id!==site.clientId||v.issuer!==site.issuer||v.sub!==b.subject||v.status!=='active')denied()
  await unchanged(b,g,signal)
 }
 function projection(q,result){
  if(result.status!==200)return {status:result.status}
  const v=result.response.data
  if(q.kind==='groups'){
   if(!Array.isArray(v.groups)||v.groups.length!==1||v.media_invoke!==false||v.media_quote!==false)invalid()
   // Existing BFF additionally validates exact group and its capabilities.
   return {status:200,response:{code:0,data:{groups:v.groups.map(g=>{if(!object(g))invalid();return {id:g.id,name:g.name,default:g.default,protocol:g.protocol,billing_mode:g.billing_mode}}),
    model_catalog_path:v.model_catalog_path,group_header:v.group_header,media_read:v.media_read,media_quote:false,media_invoke:false,media_tasks:v.media_tasks,...(v.media_task_path===undefined?{}:{media_task_path:v.media_task_path})}}}
  }
  // No source URL, prompt, provider IDs, procurement or Key data returned.
  const fields=['operation_id','task_id','model','seconds','resolution','precharged_amount','state','status','created_at','automatic_retry']
  if(!fields.every(k=>Object.hasOwn(v,k))||v.operation_id!==q.operationId||v.automatic_retry!==false)invalid()
  return {status:200,response:{code:0,data:Object.fromEntries(fields.map(k=>[k,v[k]]))}}
 }
 async function readCatalog(binding,query,{signal}={}){
  if(!signal||typeof signal.addEventListener!=='function'||signal.aborted)invalid()
  const b=bindingOf(binding);requestShape(query,b)
  const q=query.kind==='groups'?{kind:'groups'}:{kind:'task',groupId:query.groupId,operationId:query.operationId}
  if(!sameCatalogQuery(query,q))denied()
  const g=await grant(b,signal)
  await verifyIssuer(b,g,signal)
  const raw=await get(q.kind,b,q,g.token,signal)
  await unchanged(b,g,signal)
  // Recheck remote identity even after a negative task result; a revoked grant
  // must never display a late successful or missing result as current.
  await verifyIssuer(b,g,signal)
  if(signal.aborted)invalid()
  return {binding:b,query:q,...projection(q,raw)}
 }
 return Object.freeze({readCatalog})
}
module.exports={createSub2ApiWebReceiptReader,WEB_RECEIPT_RELEASE_READY}
