'use strict'
const {randomUUID}=require('node:crypto')
const {webSession:{canonicalOrigin,siteOf,bindingOf,sameSite,sameBinding,requestAllowed,bounded,send}}=require('./web-account-routes.cjs')
const {ProjectError}=require('./web-project-store.cjs')
const PATH='/studio/api/projects',MAX=24*1024*1024
function fail(n,s){throw new ProjectError(n,s)}
function routeOf(url){
 if(url===PATH)return {kind:'list'}
 if(!url?.startsWith(PATH+'/'))return
 const m=/^([A-Za-z0-9_-]{1,160})(?:\/versions(?:\/([1-9]\d{0,6}))?)?$/.exec(url.slice(PATH.length+1))
 if(!m)return
 return {kind:m[2]?'read':url===PATH+'/'+m[1]+'/versions'?'versions':'save',id:m[1],revision:m[2]?Number(m[2]):undefined}
}
function archiveBody(req,signal){return new Promise((ok,no)=>{
 const bad=(n,s)=>{clean();req.resume();no(new ProjectError(n,s))}
 const stop=()=>bad(408,'request-cancelled'),err=()=>bad(400,'invalid-request')
 const finish=()=>{clean();try{ok(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))}catch{no(new ProjectError(422,'invalid-archive'))}}
 const chunks=[];let bytes=0
 const take=b=>{bytes+=b.length;if(bytes>MAX)return bad(413,'too-large');chunks.push(b)}
 const clean=()=>{signal.removeEventListener('abort',stop);req.off('error',err);req.off('data',take);req.off('end',finish)}
 if(signal.aborted)return stop();signal.addEventListener('abort',stop,{once:true})
 req.on('error',err);req.on('data',take);req.once('end',finish)
})}
function createWebProjectRoutes({origin,sites=[],adapter,store,timeoutMs=10000}={}){
 const base=canonicalOrigin(origin,true);if(!base||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)throw Error('Invalid project service origin/timeout')
 const sitesAllowed=sites.filter(s=>s.webProjects?.registered===true).map(siteOf)
 if(sitesAllowed.some((s,i)=>sitesAllowed.some((v,j)=>j<i&&sameSite(s,v))))throw Error('Duplicate workspace registration')
 if((adapter||store)&&(!sitesAllowed.length||!store||!adapter||!['authorizeProjects','resolveSession','isSessionCurrent'].every(k=>typeof adapter[k]==='function')))throw Error('Private project service requires explicit registered web site, grants, session and store')
 const contexts=new Map()
 const keyOf=b=>JSON.stringify(b)
 const issue=b=>{const now=Date.now(),key=keyOf(b);for(const [id,c] of contexts){if(c.until<=now)contexts.delete(id);else if(c.key===key)return id}
  if(contexts.size>=1024)contexts.delete(contexts.keys().next().value)
  const id=randomUUID();contexts.set(id,{key,until:Math.min(now+300000,b.expiresAt)});return id}
 return async function(req,res){
  const answer=(code,state,data={})=>send(res,code,{version:1,state,...data})
  if(!requestAllowed(req,base))return answer(403,'forbidden')
  const q=routeOf(req.url);if(!q)return answer(404,'not-found')
  const write=q.kind==='save',method=write?'PUT':'GET'
  if(req.method!==method){res.setHeader('Allow',method);return answer(405,'method-not-allowed')}
  if(write&&(req.headers.origin!==base.origin||req.headers['content-type']!=='application/json'))return answer(403,'forbidden')
  if(write&&(!/^"(?:0|[1-9]\d{0,6})"$/.test(req.headers['if-match']||'')))return answer(428,'revision-required')
  if(write&&Number(req.headers['content-length'])>MAX)return answer(413,'too-large')
  if(!write&&(req.headers['transfer-encoding']||req.headers['content-length']&&req.headers['content-length']!=='0'))return answer(400,'invalid-request')
  if(!store||!adapter)return answer(501,'unavailable')
  const ctrl=new AbortController(),signal=ctrl.signal,close=()=>{if(!res.writableEnded)ctrl.abort()},timer=setTimeout(()=>ctrl.abort(),timeoutMs)
  res.once('close',close);req.once('aborted',close)
  try{
   const wait=fn=>bounded(fn,signal),r=await wait(()=>adapter.resolveSession(req,{signal}))
   if(r?.state==='unavailable')return answer(501,'unavailable')
   if(r?.state==='expired'||r?.state==='signed-out')return answer(401,r.state)
   if(r?.state!=='authenticated')return answer(403,'forbidden')
   const b=bindingOf(r.binding);if(!sitesAllowed.some(s=>sameSite(s,b)))return answer(403,'forbidden')
   Object.freeze(b.scopes);Object.freeze(b.allowedGroupIds);Object.freeze(b)
   const live=async()=>{if(b.expiresAt<=Date.now())fail(401,'expired');if(await wait(()=>adapter.isSessionCurrent(b,{signal}))!==true)fail(401,'signed-out');if(b.expiresAt<=Date.now()||signal.aborted)fail(401,'expired')}
   // Operator-owned storage and app grant are separate from OAuth model scopes.
   const permission=async()=>{await live();const g=await wait(()=>adapter.authorizeProjects(b,{signal}))
    if(!g||!sameBinding(b,bindingOf(g.binding))||g.read!==true||typeof g.write!=='boolean'||write&&!g.write)fail(403,'forbidden');await live();return g.write}
   const canWrite=await permission()
   const validContext=()=>{const c=contexts.get(req.headers['x-studio-context']);if(!c||c.key!==keyOf(b)||c.until<=Date.now())fail(409,'context-changed')}
   if(q.kind==='list')return answer(200,'ok',{context:issue(b),canWrite,projects:store.list(b)})
   validContext()
   if(q.kind==='versions')return answer(200,'ok',{versions:store.versions(b,q.id)})
   if(q.kind==='read'){const archive=store.read(b,q.id,q.revision);res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Cookie');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cross-Origin-Resource-Policy','same-origin');res.setHeader('Content-Type','application/json; charset=utf-8');res.end(archive);return}
   const raw=await archiveBody(req,signal);await permission();validContext()
   // Synchronous SQLite transaction: no promise gap between final binding
   // check and compare-and-swap. Never replay or reconcile at a different owner.
   const v=store.save(b,q.id,Number(req.headers['if-match'].slice(1,-1)),raw)
   return answer(v.changed?201:200,'ok',v)
  }catch(e){if(e instanceof ProjectError)return answer(e.status,e.state);return answer(signal.aborted?503:502,'service-error')}
  finally{clearTimeout(timer);res.off('close',close);req.off('aborted',close)}
 }
}
module.exports={PROJECT_PATH:PATH,createWebProjectRoutes}
