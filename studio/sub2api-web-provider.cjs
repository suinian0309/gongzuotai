// Server-only adapter for the candidate Web confidential registration. This file
// is never imported into the browser bundle or by the unconfigured local preview.
'use strict'
const https=require('node:https'),{randomBytes}=require('node:crypto')
const {webSession}=require('./web-account-routes.cjs')
const {IDENTITY_CALLBACK}=require('./web-identity-routes.cjs')
const {fixturePair,fixtureLookup}=require('./web-identity-fixture-net.cjs')
const SCOPES=Object.freeze(['balance:read','profile','usage:read'])
const PATH=Object.freeze({authorization:'/app-oauth/authorize',token:'/api/v1/app-oauth/token',revoke:'/api/v1/app-oauth/revoke',me:'/api/v1/app-oauth/me',usage:'/api/v1/app-oauth/usage'})
const tokenValue=x=>typeof x==='string'&&/^aat\.[A-Za-z0-9_-]{43}$/.test(x)
const codeValue=x=>typeof x==='string'&&/^[A-Za-z0-9_.~-]{1,2048}$/.test(x)
const refValue=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x)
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
 * Access tokens stay in this server process; only random non-token grantRef leaves
 * this closure. A new process must not pretend it recovered its former tokens. */
function createSub2ApiWebProvider({registration,clientSecret,timeoutMs=5000,maxGrants=512,clock=Date.now,ca}={}){
 const site=registrationOf(registration)
 if(typeof clientSecret!=='string'||!/^[A-Za-z0-9_.~-]{20,256}$/.test(clientSecret)||!Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>15000||!Number.isSafeInteger(maxGrants)||maxGrants<1||maxGrants>4096)throw Error('Explicit confidential Web issuer configuration required')
 // Alternate trust roots are permitted ONLY in the explicit, loopback fixture.
 const fixture=registration.synthetic===true&&fixturePair(site.origin,site.issuer)
 if(ca!==undefined&&!fixture||registration.synthetic===true&&!fixture||fixture==='dns'&&ca===undefined||registration.synthetic!==true&&(new URL(site.origin).hostname.endsWith('.fixture.test')||new URL(site.issuer).hostname.endsWith('.fixture.test')))throw Error('Alternate trust and reserved DNS require the explicit loopback fixture')
 const basic='Basic '+Buffer.from(site.clientId+':'+clientSecret,'utf8').toString('base64')
 const records=new Map(),retired=new Map();let inflight=0
 function now(){const n=clock();if(!Number.isSafeInteger(n)||n<1||n>8.64e15-900000)reject();return n}
 function exactSite(s){return !!s&&webSession.sameSite(site,s)&&s.origin===site.origin&&s.callback===site.callback&&s.authorizationEndpoint===site.authorizationEndpoint}
 function exactBinding(b,r){return !!b&&webSession.sameSite(b,site)&&b.subject===r.subject&&exactScopes(b.scopes)&&b.groupId===undefined&&Array.isArray(b.allowedGroupIds)&&b.allowedGroupIds.length===0&&Number.isSafeInteger(b.expiresAt)&&b.expiresAt<=r.expiresAt&&b.expiresAt>now()}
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
 function tombstone(ref){retired.set(ref,now());while(retired.size>maxGrants*2)retired.delete(retired.keys().next().value)}
 async function discard(ref,{site:s}={}){
  if(!exactSite(s)||!refValue(ref))reject()
  const r=records.get(ref);if(!r){if(retired.has(ref))return;reject('unknown-grant')}
  r.state='cleanup' // fail closed before the network finishes; never restore on error.
  if(!r.job)r.job=(async()=>{try{const body=await request('revoke',{token:r.token});if(!object(body)||Object.keys(body).length!==0)reject();records.delete(ref);tombstone(ref)}finally{r.job=undefined}})()
  return r.job
 }
 async function cleanupFailed(ref){try{await discard(ref,{site})}catch{/* Keep opaque reference + token in bounded private memory for explicit retry. */}}
 async function redeem({code,verifier,site:s,scopes,signal}={}){
  if(!exactSite(s)||!codeValue(code)||!refValue(verifier)||!exactScopes(scopes)||signal?.aborted||records.size+inflight>=maxGrants)reject()
  const started=now();inflight++;let ref
  try{
   const raw=await request('token',{grant_type:'authorization_code',code,redirect_uri:site.callback,code_verifier:verifier},undefined,signal)
   if(tokenValue(raw?.access_token)){
    if([...records.values()].some(v=>v.token===raw.access_token))reject('duplicate-token')
    ref=random();records.set(ref,{token:raw.access_token,expiresAt:started+900000,state:'staging'})
   }
   if(!ref||!keys(raw,['access_token','token_type','expires_in','scope'])||raw.token_type!=='Bearer'||!Number.isSafeInteger(raw.expires_in)||raw.expires_in<1||raw.expires_in>900||typeof raw.scope!=='string'||!exactScopes(raw.scope.split(' ')))reject()
   const record=records.get(ref);record.expiresAt=started+raw.expires_in*1000
   const me=decodeMe(await request('me',undefined,record.token,signal),site)
   if(signal?.aborted||record.expiresAt<=now())reject('cancelled')
   record.subject=me.data.sub;record.state='active'
   return {grantRef:ref,issuer:site.issuer,clientId:site.clientId,environment:site.environment,region:site.region,tenantId:site.tenantId,subject:record.subject,expiresAt:record.expiresAt,scopes:[...SCOPES]}
  }catch(e){if(ref)await cleanupFailed(ref);throw e instanceof ProviderError?e:new ProviderError()}
  finally{inflight--}
 }
 function isGrantCurrent(ref,b){const r=records.get(ref);return !!r&&r.state==='active'&&r.expiresAt>now()&&exactBinding(b,r)}
 async function readProfile(binding,{grantRef,signal}={}){
  if(!refValue(grantRef)||!isGrantCurrent(grantRef,binding)||signal?.aborted)reject('denied')
  const r=records.get(grantRef)
  try{
   const me=decodeMe(await request('me',undefined,r.token,signal),site)
   if(me.data.sub!==r.subject)reject('binding')
   const usage=decodeUsage(await request('usage',undefined,r.token,signal))
   const after=decodeMe(await request('me',undefined,r.token,signal),site)
   if(after.data.sub!==r.subject)reject('binding')
   if(!isGrantCurrent(grantRef,binding)||signal?.aborted)reject('denied')
   return {binding,me:after,usage}
  }catch(e){if(e instanceof ProviderError&&['denied','binding','invalid'].includes(e.kind))await cleanupFailed(grantRef);throw e instanceof ProviderError?e:new ProviderError()}
 }
 async function drainCleanup(){let completed=0,failed=0;for(const [ref,r] of [...records])if(r.state==='cleanup'||r.expiresAt<=now())try{await discard(ref,{site});completed++}catch{failed++}return {completed,failed}}
 return Object.freeze({redeem,discard,isGrantCurrent,readProfile,drainCleanup,stats:()=>({active:[...records.values()].filter(r=>r.state==='active'&&r.expiresAt>now()).length,cleanup:[...records.values()].filter(r=>r.state==='cleanup'||r.expiresAt<=now()).length})})
}
module.exports={createSub2ApiWebProvider}
