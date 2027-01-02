// Server-only adapter for the candidate Web confidential registration. This file
// is never imported into the browser bundle or by the unconfigured local preview.
'use strict'
const https=require('node:https'),{randomBytes}=require('node:crypto')
const {webSession}=require('./web-account-routes.cjs')
const {IDENTITY_CALLBACK}=require('./web-identity-routes.cjs')
const {fixturePair,fixtureLookup}=require('./web-identity-fixture-net.cjs')
const {siteFingerprint,normalizeRecord,grantReference,tokenValue,createMemoryGrantVault}=require('./web-grant-vault-contract.cjs')
const SCOPES=Object.freeze(['balance:read','profile','usage:read'])
const PATH=Object.freeze({authorization:'/app-oauth/authorize',token:'/api/v1/app-oauth/token',revoke:'/api/v1/app-oauth/revoke',me:'/api/v1/app-oauth/me',usage:'/api/v1/app-oauth/usage'})
const codeValue=x=>typeof x==='string'&&/^[A-Za-z0-9_.~-]{1,2048}$/.test(x)
const refValue=grantReference
const subject=x=>typeof x==='string'&&/^u_[1-9][0-9]{0,30}$/.test(x)
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const keys=(x,list)=>object(x)&&Object.keys(x).every(k=>list.includes(k))
const exactScopes=x=>Array.isArray(x)&&x.length===SCOPES.length&&[...x].sort().every((v,i)=>v===SCOPES[i])
const decimal=(v,signed=false)=>typeof v==='string'&&/^-?(?:0|[1-9]\d{0,14})(?:\.\d{1,18})?$/.test(v)&&(signed||!v.startsWith('-'))
const random=()=>randomBytes(32).toString('base64url')
class ProviderError extends Error{constructor(kind='invalid'){super('Studio Web issuer request unavailable');this.kind=kind}}
const reject=kind=>{throw new ProviderError(kind)}
function registrationOf(r){
 const s=webSession.siteOf(r),origin=webSession.canonicalOrigin(r.origin)
 if(!origin||origin.protocol!=='https:'||origin.hostname.includes('*')||new URL(s.issuer).hostname.includes('*')||r.registrationVerified!==true||
  r.clientType!=='web'||r.sub2apiClientType!=='web_confidential'||!/^[A-Za-z0-9_-]{1,64}$/.test(s.clientId)||s.clientId==='desktop_public'||
  r.callback!==origin.origin+IDENTITY_CALLBACK||r.authorizationEndpoint!==s.issuer+PATH.authorization||!exactScopes(r.scopes))throw Error('Verified confidential Web registration required')
 return Object.freeze({...s,origin:origin.origin,callback:r.callback,authorizationEndpoint:r.authorizationEndpoint})
}
function decodeMe(body,s){
 if(!keys(body,['code','message','data'])||body.code!==0||!keys(body.data,['client_id','status','issuer','sub','name']))reject()
 const m=body.data
 if(m.client_id!==s.clientId||m.status!=='active'||m.issuer!==s.issuer||!subject(m.sub)||m.name!==undefined&&(typeof m.name!=='string'||m.name.length>256))reject()
 return {code:0,data:{client_id:m.client_id,status:m.status,issuer:m.issuer,sub:m.sub,...(m.name===undefined?{}:{name:m.name})}}
}
function decodeUsage(body){
 if(!keys(body,['code','message','data'])||body.code!==0||!keys(body.data,['currency','billing_mode','balance','requests','app_actual_cost']))reject()
 const u=body.data
 if(u.currency!=='USD'||u.billing_mode!=='wallet'||!decimal(u.balance,true)||!decimal(u.app_actual_cost)||!Number.isSafeInteger(u.requests)||u.requests<0)reject()
 return {code:0,data:{currency:'USD',billing_mode:'wallet',balance:u.balance,requests:u.requests,app_actual_cost:u.app_actual_cost}}
}
/** No default provider configuration. Explicit server-only secret is supplied
 * by the host, not a request body, header, URL, browser storage or environment scan.
 * Only opaque grantRef leaves the provider. No production registration can use
 * the fallback in-memory vault; an independently reviewed encrypted host vault
 * is required. The synthetic vault implementation is never enabled by default. */
function createSub2ApiWebProvider({registration,clientSecret,timeoutMs=5000,maxGrants=512,clock=Date.now,ca,credentialVault,vaultVerified=false}={}){
 const site=registrationOf(registration)
 if(typeof clientSecret!=='string'||!/^[A-Za-z0-9_.~-]{20,256}$/.test(clientSecret)||!Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>15000||!Number.isSafeInteger(maxGrants)||maxGrants<1||maxGrants>4096)throw Error('Explicit confidential Web issuer configuration required')
 // Alternate trust roots are permitted ONLY in the explicit, loopback fixture.
 const fixture=registration.synthetic===true&&fixturePair(site.origin,site.issuer)
 if(ca!==undefined&&!fixture||registration.synthetic===true&&!fixture||fixture==='dns'&&ca===undefined||registration.synthetic!==true&&(new URL(site.origin).hostname.endsWith('.fixture.test')||new URL(site.issuer).hostname.endsWith('.fixture.test')))throw Error('Alternate trust and reserved DNS require the explicit loopback fixture')
 const basic='Basic '+Buffer.from(site.clientId+':'+clientSecret,'utf8').toString('base64')
 const pin=siteFingerprint(site),synthetic=registration.synthetic===true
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
 function exactSite(s){return !!s&&webSession.sameSite(site,s)&&s.origin===site.origin&&s.callback===site.callback&&s.authorizationEndpoint===site.authorizationEndpoint}
 function bindingShape(b,r){try{const v=webSession.bindingOf(b);return webSession.sameSite(v,site)&&v.subject===r.subject&&exactScopes(v.scopes)&&v.groupId===undefined&&v.allowedGroupIds.length===0&&v.expiresAt<=r.expiresAt}catch{return false}}
 function matchesBinding(b,r){return bindingShape(b,r)&&r.binding?.sessionRef===b.sessionRef&&r.binding.generation===b.generation&&r.binding.expiresAt===b.expiresAt}
 function exactBinding(b,r){return matchesBinding(b,r)&&b.expiresAt>now()}
 // All URLs are constructed from pinned origin + fixed path; no response-provided
 // redirect, URL, issuer discovery, proxy option, cookie or Origin forwarding.
 function request(kind,form,token,signal){return new Promise((resolve,rejectPromise)=>{
  if(signal?.aborted)return rejectPromise(new ProviderError('cancelled'))
  const post=kind==='token'||kind==='revoke',body=post?new URLSearchParams(form).toString():undefined
  const headers={Accept:'application/json','Accept-Encoding':'identity',Authorization:post?basic:'Bearer '+token, ...(post?{'Content-Type':'application/x-www-form-urlencoded','Content-Length':Buffer.byteLength(body)}:{})}
  let req,timer,done=false
  function finish(err,value){if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);err?rejectPromise(err):resolve(value)}
  function abort(){req?.destroy();finish(new ProviderError('cancelled'))}
  try{req=https.request(site.issuer+PATH[kind],{method:post?'POST':'GET',headers,agent:false,rejectUnauthorized:true,...(ca!==undefined?{ca,family:4,...(fixture==='dns'?{lookup:fixtureLookup}:{})}:{})},res=>{
    if(res.statusCode!==200){res.destroy();finish(new ProviderError(res.statusCode===401||res.statusCode===403?'denied':'status'));return}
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
   if(signal?.aborted||expiresAt<=now()||record.stageUntil<=now()||!cas(row,{...record,expiresAt,subject:me.data.sub,state:'active'}))reject('cancelled')
   return {grantRef:ref,issuer:site.issuer,clientId:site.clientId,environment:site.environment,region:site.region,tenantId:site.tenantId,subject:me.data.sub,expiresAt,scopes:[...SCOPES]}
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
 async function readProfile(binding,{grantRef,signal}={}){
  if(!refValue(grantRef)||!isGrantCurrent(grantRef,binding)||signal?.aborted)reject('denied')
  const r=read(grantRef)?.record;if(!r||!isGrantCurrent(grantRef,binding))reject('denied')
  try{
   const me=decodeMe(await request('me',undefined,r.token,signal),site)
   if(me.data.sub!==r.subject||!isGrantCurrent(grantRef,binding))reject('binding')
   const usage=decodeUsage(await request('usage',undefined,r.token,signal))
   if(!isGrantCurrent(grantRef,binding))reject('binding')
   const after=decodeMe(await request('me',undefined,r.token,signal),site)
   if(after.data.sub!==r.subject)reject('binding')
   if(!isGrantCurrent(grantRef,binding)||signal?.aborted)reject('denied')
   return {binding,me:after,usage}
  }catch(e){if(e instanceof ProviderError&&['denied','binding','invalid'].includes(e.kind))await cleanupFailed(grantRef);throw e instanceof ProviderError?e:new ProviderError()}
 }
 function cleanupDue(r){return r.state!=='revoked'&&(r.state==='cleanup'||r.expiresAt<=now()||(!r.binding&&r.stageUntil<=now()))}
 async function drainCleanup(){let completed=0,failed=0;for(const row of list().filter(x=>cleanupDue(x.record)).slice(0,32))try{await discard(row.ref,{site});completed++}catch{failed++}return {completed,failed}}
 return Object.freeze({redeem,discard,bindGrant,retireGrant,isGrantCurrent,readProfile,drainCleanup,stats:()=>{const rows=list().map(x=>x.record);return {active:rows.filter(r=>r.state==='active'&&r.binding&&r.expiresAt>now()).length,cleanup:rows.filter(cleanupDue).length}}})
}
module.exports={createSub2ApiWebProvider}
