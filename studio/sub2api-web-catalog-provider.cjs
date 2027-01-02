// Server-only adapter for the dedicated Web catalog confidential registration. This file
// is never imported into the browser bundle or by the unconfigured local preview.
'use strict'
const https=require('node:https'),{randomBytes}=require('node:crypto')
const {webSession}=require('./web-account-routes.cjs')
const CATALOG_CALLBACK='/studio/identity/catalog/callback'
const {fixturePair,fixtureLookup}=require('./web-identity-fixture-net.cjs')
const {catalogSiteFingerprint,normalizeRecord,grantReference,tokenValue,createMemoryGrantVault}=require('./web-grant-vault-contract.cjs')
const SCOPES=Object.freeze(['media:quote','media:read','models:read','profile'])
const PATH=Object.freeze({authorization:'/app-oauth/authorize',token:'/api/v1/app-oauth/token',revoke:'/api/v1/app-oauth/revoke',me:'/api/v1/app-oauth/me',groups:'/api/v1/app-oauth/groups',models:'/api/v1/app-oauth/models',spec:'/api/v1/app-oauth/media-specs',quote:'/api/v1/app-oauth/media-quote'})
const codeValue=x=>typeof x==='string'&&/^[A-Za-z0-9_.~-]{1,2048}$/.test(x)
const refValue=grantReference
const subject=x=>typeof x==='string'&&/^u_[1-9][0-9]{0,30}$/.test(x)
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const keys=(x,list)=>object(x)&&Object.keys(x).every(k=>list.includes(k))
const exactScopes=x=>Array.isArray(x)&&x.length===SCOPES.length&&[...x].sort().every((v,i)=>v===SCOPES[i])
const modelId=v=>typeof v==='string'&&/^[A-Za-z0-9._:/+@-]{1,160}$/.test(v),positive=v=>Number.isSafeInteger(v)&&v>0
const random=()=>randomBytes(32).toString('base64url')
class ProviderError extends Error{constructor(kind='invalid',status){super('Studio catalog issuer request unavailable');this.kind=kind;this.status=status}}
const reject=kind=>{throw new ProviderError(kind)}
function catalogRegistration(r){
 const s=webSession.siteOf(r),origin=webSession.canonicalOrigin(r.origin)
 if(!origin||origin.protocol!=='https:'||origin.hostname.includes('*')||new URL(s.issuer).hostname.includes('*')||r.registrationVerified!==true||
  r.clientType!=='web'||r.sub2apiClientType!=='web_catalog_confidential'||!positive(r.groupId)||!/^[A-Za-z0-9_-]{1,64}$/.test(s.clientId)||s.clientId==='desktop_public'||
  r.callback!==origin.origin+CATALOG_CALLBACK||r.authorizationEndpoint!==s.issuer+PATH.authorization||!exactScopes(r.scopes))throw Error('Verified confidential catalog registration required')
 return Object.freeze({...s,origin:origin.origin,callback:r.callback,authorizationEndpoint:r.authorizationEndpoint,groupId:r.groupId})
}
function decodeMe(body,s){
 if(!keys(body,['code','message','data'])||body.code!==0||!keys(body.data,['client_id','status','issuer','sub','name','group_id','default_model','protocol']))reject()
 const m=body.data;if(m.client_id!==s.clientId||m.status!=='active'||m.issuer!==s.issuer||!subject(m.sub)||m.group_id!==s.groupId||!modelId(m.default_model)||!['openai_responses','anthropic_messages'].includes(m.protocol)||m.name!==undefined&&(typeof m.name!=='string'||m.name.length>256))reject()
 return {sub:m.sub}
}
function decodeResource(q,body,site){
 if(!keys(body,['code','message','data'])||body.code!==0||!object(body.data))reject();const d=body.data
 if(q.kind==='models'){if(d.object!=='list'||!Array.isArray(d.data)||d.data.length>500)reject();return d}
 if(q.kind==='groups'){
  if(!Array.isArray(d.groups)||d.groups.length!==1||d.groups[0].id!==site.groupId||d.model_catalog_path!==PATH.models||d.group_header!=='X-KejiCode-Group'||d.text_authorized!==false||!Array.isArray(d.text_oauth_entrypoints)||d.text_oauth_entrypoints.length||d.media_read!==true||d.media_spec_path!==PATH.spec||typeof d.media_quote!=='boolean'||d.media_quote&&d.media_quote_path!==PATH.quote||d.media_tasks!==false||d.media_invoke!==false||'media_task_path' in d||'media_create_path' in d)reject()
 }
 return {code:0,data:d}
}
function queryFor(q,site){
 if(!object(q)||!['groups','models','spec','quote'].includes(q.kind))reject()
 if(q.kind==='groups'){if(Object.keys(q).length!==1)reject();return undefined}
 if(q.groupId!==site.groupId)reject('denied');if(q.kind==='models'){if(Object.keys(q).length!==2)reject();return undefined}
 if(!modelId(q.modelId))reject();if(q.kind==='spec'){if(Object.keys(q).length!==3)reject();return {model:q.modelId}}
 if(Object.keys(q).length!==5||!positive(q.seconds)||q.seconds>3600||!['720p','1080p'].includes(q.resolution))reject();return {model:q.modelId,seconds:String(q.seconds),resolution:q.resolution}
}
/** No default provider configuration. Explicit server-only secret is supplied
 * by the host, not a request body, header, URL, browser storage or environment scan.
 * Only opaque grantRef leaves the provider. No production registration can use
 * the fallback in-memory vault; an independently reviewed encrypted host vault
 * is required. The synthetic vault implementation is never enabled by default. */
function createSub2ApiWebCatalogProvider({registration,clientSecret,timeoutMs=5000,maxGrants=512,clock=Date.now,ca,credentialVault,vaultVerified=false}={}){
 const site=catalogRegistration(registration)
 if(typeof clientSecret!=='string'||!/^[A-Za-z0-9_.~-]{20,256}$/.test(clientSecret)||!Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>15000||!Number.isSafeInteger(maxGrants)||maxGrants<1||maxGrants>4096)throw Error('Explicit confidential Web issuer configuration required')
 // Alternate trust roots are permitted ONLY in the explicit, loopback fixture.
 const fixture=registration.synthetic===true&&fixturePair(site.origin,site.issuer)
 if(ca!==undefined&&!fixture||registration.synthetic===true&&!fixture||fixture==='dns'&&ca===undefined||registration.synthetic!==true&&(new URL(site.origin).hostname.endsWith('.fixture.test')||new URL(site.issuer).hostname.endsWith('.fixture.test')))throw Error('Alternate trust and reserved DNS require the explicit loopback fixture')
 const basic='Basic '+Buffer.from(site.clientId+':'+clientSecret,'utf8').toString('base64')
 const pin=catalogSiteFingerprint(site),synthetic=registration.synthetic===true
 if(!synthetic&&(!credentialVault||vaultVerified!==true||credentialVault.syntheticOnly!==false))throw Error('Reviewed server credential vault required for confidential Web registration')
 const vault=credentialVault||createMemoryGrantVault(pin)
 if(vault.version!==1||vault.siteKey!==pin||credentialVault&&vault.encrypted!==true||!['get','list','create','compareAndSwap'].every(k=>typeof vault[k]==='function'))throw Error('Invalid scoped Web grant vault')
 const jobs=new Map();let inflight=0
 function validated(row,expected){if(!row)return undefined;if(!refValue(row.ref)||expected!==undefined&&row.ref!==expected||!Number.isSafeInteger(row.revision)||row.revision<1)reject('vault');return {ref:row.ref,revision:row.revision,record:normalizeRecord(row.record)}}
 function read(ref){return validated(vault.get(ref),ref)}
 function list(){const rows=vault.list();if(!Array.isArray(rows)||rows.length>maxGrants*4+1)reject('vault');return rows.map(r=>validated(r))}
 function cas(row,next){return vault.compareAndSwap(row.ref,row.revision,normalizeRecord(next))===true}
 list() // authenticate/verify adapter readiness before registering any routes.
 function now(){const n=clock();if(!Number.isSafeInteger(n)||n<1||n>8.64e15-900000)reject();return n}
 function exactSite(s){return !!s&&webSession.sameSite(site,s)&&s.origin===site.origin&&s.callback===site.callback&&s.authorizationEndpoint===site.authorizationEndpoint&&s.groupId===site.groupId}
 function bindingShape(b,r){try{const v=webSession.bindingOf(b);return webSession.sameSite(v,site)&&v.subject===r.subject&&exactScopes(v.scopes)&&v.groupId===site.groupId&&v.allowedGroupIds.length===1&&v.allowedGroupIds[0]===site.groupId&&v.expiresAt<=r.expiresAt}catch{return false}}
 function matchesBinding(b,r){return bindingShape(b,r)&&r.binding?.sessionRef===b.sessionRef&&r.binding.generation===b.generation&&r.binding.expiresAt===b.expiresAt}
 function exactBinding(b,r){return matchesBinding(b,r)&&b.expiresAt>now()}
 // All URLs are constructed from pinned origin + fixed path; no response-provided
 // redirect, URL, issuer discovery, proxy option, cookie or Origin forwarding.
 function request(kind,form,token,signal,query){return new Promise((resolve,rejectPromise)=>{
  if(signal?.aborted)return rejectPromise(new ProviderError('cancelled'))
  const post=kind==='token'||kind==='revoke',body=post?new URLSearchParams(form).toString():undefined
  const headers={Accept:'application/json','Accept-Encoding':'identity',Authorization:post?basic:'Bearer '+token, ...(post?{'Content-Type':'application/x-www-form-urlencoded','Content-Length':Buffer.byteLength(body)}:{})}
  let req,timer,done=false
  function finish(err,value){if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);err?rejectPromise(err):resolve(value)}
  function abort(){req?.destroy();finish(new ProviderError('cancelled'))}
  try{const url=new URL(site.issuer+PATH[kind]);if(query)url.search=new URLSearchParams(query).toString();req=https.request(url,{method:post?'POST':'GET',headers,agent:false,rejectUnauthorized:true,...(ca!==undefined?{ca,family:4,...(fixture==='dns'?{lookup:fixtureLookup}:{})}:{})},res=>{
    if(res.statusCode!==200){res.destroy();finish(new ProviderError(res.statusCode===401||res.statusCode===403?'denied':'status',res.statusCode));return}
    const len=res.headers['content-length'],type=res.headers['content-type']||'',enc=res.headers['content-encoding']
    if(!/^application\/json(?:\s*;|$)/i.test(type)||len!==undefined&&(!/^\d+$/.test(len)||Number(len)>65536)||enc&&enc!=='identity'){
     res.destroy();finish(new ProviderError());return}
    const chunks=[];let count=0
    res.on('data',chunk=>{count+=chunk.length;if(count>65536){res.destroy();finish(new ProviderError());return}chunks.push(chunk)})
    res.once('aborted',()=>finish(new ProviderError('transport')));res.once('error',()=>finish(new ProviderError('transport')))
    res.once('end',()=>{try{finish(null,JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))))}catch{finish(new ProviderError())}})
   });req.once('error',()=>finish(new ProviderError('transport')));signal?.addEventListener('abort',abort,{once:true});timer=setTimeout(abort,timeoutMs)
   if(signal?.aborted){abort();return}req.end(body)
  }catch{req?.destroy();finish(new ProviderError('transport'))}
 })}
 function markCleanup(ref){for(let attempt=0;attempt<8;attempt++){const row=read(ref);if(!row)reject('unknown-grant');if(row.record.state==='revoked')return null;if(row.record.state==='cleanup')return row;if(cas(row,{...row.record,state:'cleanup'}))return read(ref)}reject('vault-conflict')}
 async function discard(ref,{site:s}={}){
  if(!exactSite(s)||!refValue(ref))reject()
  if(jobs.has(ref))return jobs.get(ref)
  const row=markCleanup(ref);if(!row||row.record.state==='revoked')return
  const job=(async()=>{const body=await request('revoke',{token:row.record.token});if(!object(body)||Object.keys(body).length!==0)reject()
   // Durable tombstone is written only after issuer confirmed revoke. No token retained.
   for(let attempt=0;attempt<8;attempt++){const current=read(ref);if(current?.record.state==='revoked')return;if(!current||current.record.state!=='cleanup'||current.record.token!==row.record.token)reject('vault-conflict');if(cas(current,{state:'revoked',retiredAt:now()}))return}reject('vault-conflict')})()
  jobs.set(ref,job);try{await job}finally{if(jobs.get(ref)===job)jobs.delete(ref)}
 }
 async function cleanupFailed(ref){try{await discard(ref,{site})}catch{/* Durable cleanup remains non-usable; host retries explicitly. */}}
 async function redeem({code,verifier,site:s,scopes,signal}={}){
  if(!exactSite(s)||!codeValue(code)||!refValue(verifier)||!exactScopes(scopes)||signal?.aborted||list().filter(r=>r.record.state!=='revoked').length+inflight>=maxGrants)reject()
  const started=now();inflight++;let ref,untracked
  try{
   const raw=await request('token',{grant_type:'authorization_code',code,redirect_uri:site.callback,code_verifier:verifier},undefined,signal)
   if(tokenValue(raw?.access_token)){
    // Save the known token BEFORE me or callback commit. If the vault cannot
    // store it, try revoke only when the handle is not already owned elsewhere.
    if(list().some(v=>v.record.token===raw.access_token))reject('duplicate-token')
    untracked=raw.access_token;const id=random(),record={token:untracked,expiresAt:started+900000,stageUntil:now()+60000,state:'staging'}
    if(vault.create(id,record,maxGrants)!==true)reject('vault-store');ref=id;untracked=undefined
   }
   if(!ref||!keys(raw,['access_token','token_type','expires_in','scope'])||raw.token_type!=='Bearer'||!Number.isSafeInteger(raw.expires_in)||raw.expires_in<1||raw.expires_in>900||typeof raw.scope!=='string'||!exactScopes(raw.scope.split(' ')))reject()
   const row=read(ref),record=row.record,expiresAt=started+raw.expires_in*1000
   const me=decodeMe(await request('me',undefined,record.token,signal),site)
   if(signal?.aborted||expiresAt<=now()||record.stageUntil<=now()||!cas(row,{...record,expiresAt,subject:me.sub,state:'active'}))reject('cancelled')
   return {grantRef:ref,issuer:site.issuer,clientId:site.clientId,environment:site.environment,region:site.region,tenantId:site.tenantId,subject:me.sub,expiresAt,scopes:[...SCOPES],groupId:site.groupId}
  }catch(e){if(ref)await cleanupFailed(ref);else if(untracked)try{if(!list().some(v=>v.record.token===untracked))await request('revoke',{token:untracked})}catch{/* Issuer reconciliation needed for an uncertain unrecorded token. */}throw e instanceof ProviderError?e:new ProviderError()}
  finally{inflight--}
 }
 // Called by the trusted authority only during exact callback commit. One grant
 // can be bound to one sessionRef/generation/deadline; never rebind on restart.
 function bindGrant(ref,b){if(!refValue(ref))return false;const row=read(ref),r=row?.record;if(r?.state!=='active'||!bindingShape(b,r)||b.expiresAt<=now())return false
  if(r.binding)return exactBinding(b,r);if(r.stageUntil<=now())return false
  return cas(row,{...r,binding:{sessionRef:b.sessionRef,generation:b.generation,expiresAt:b.expiresAt}})}
 // Exact trusted host retirement marks the token unusable before the network
 // cleanup worker runs. Expired bindings can still be retired, never rebound.
 function retireGrant(ref,b){if(!refValue(ref))return false;for(let attempt=0;attempt<8;attempt++){const row=read(ref),r=row?.record;if(!r)return false;if(r.state==='revoked')return true;if(!matchesBinding(b,r))return false;if(r.state==='cleanup')return true;if(r.state!=='active')return false;if(cas(row,{...r,state:'cleanup'}))return true}return false}
 function isGrantCurrent(ref,b){const r=read(ref)?.record;return !!r&&r.state==='active'&&r.expiresAt>now()&&exactBinding(b,r)}
 async function readCatalog(binding,query,{grantRef,signal}={}){
  const parameters=queryFor(query,site)
  if(!refValue(grantRef)||!isGrantCurrent(grantRef,binding)||signal?.aborted)reject('denied')
  const r=read(grantRef)?.record;if(!r||!isGrantCurrent(grantRef,binding))reject('denied')
  try{
   const me=decodeMe(await request('me',undefined,r.token,signal),site)
   if(me.sub!==r.subject||!isGrantCurrent(grantRef,binding))reject('binding')
   let response,status=200
   try{response=decodeResource(query,await request(query.kind,undefined,r.token,signal,parameters),site)}catch(e){if(!(e instanceof ProviderError)||![400,401,403,404,409,429,501].includes(e.status))throw e;status=e.status}
   if(!isGrantCurrent(grantRef,binding))reject('binding')
   const after=decodeMe(await request('me',undefined,r.token,signal),site)
   if(after.sub!==r.subject||!isGrantCurrent(grantRef,binding)||signal?.aborted)reject('denied')
   return {binding,query,status,...(status===200?{response}:{})}
  }catch(e){if(e instanceof ProviderError&&['denied','binding','invalid'].includes(e.kind))await cleanupFailed(grantRef);throw e instanceof ProviderError?e:new ProviderError()}
 }
 function cleanupDue(r){return r.state!=='revoked'&&(r.state==='cleanup'||r.expiresAt<=now()||(!r.binding&&r.stageUntil<=now()))}
 async function drainCleanup(){let completed=0,failed=0;for(const row of list().filter(x=>cleanupDue(x.record)).slice(0,32))try{await discard(row.ref,{site});completed++}catch{failed++}return {completed,failed}}
 return Object.freeze({redeem,discard,bindGrant,retireGrant,isGrantCurrent,readCatalog,drainCleanup,stats:()=>{const rows=list().map(x=>x.record);return {active:rows.filter(r=>r.state==='active'&&r.binding&&r.expiresAt>now()).length,cleanup:rows.filter(cleanupDue).length}}})
}
module.exports={createSub2ApiWebCatalogProvider,catalogRegistration,CATALOG_CALLBACK,CATALOG_SCOPES:SCOPES}
