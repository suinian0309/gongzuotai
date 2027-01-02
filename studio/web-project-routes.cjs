'use strict'
const {webSession:{canonicalOrigin,requestAllowed,send}}=require('./web-account-routes.cjs')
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
function archiveBody(req,signal,limit=MAX){return new Promise((ok,no)=>{
 const bad=(n,s)=>{clean();req.resume();no(new ProjectError(n,s))}
 const stop=()=>bad(408,'request-cancelled'),err=()=>bad(400,'invalid-request')
 const finish=()=>{clean();try{ok(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))}catch{no(new ProjectError(422,'invalid-archive'))}}
 const chunks=[];let bytes=0
 const take=b=>{bytes+=b.length;if(bytes>limit)return bad(413,'too-large');chunks.push(b)}
 const clean=()=>{signal.removeEventListener('abort',stop);req.off('error',err);req.off('data',take);req.off('end',finish)}
 if(signal.aborted)return stop();signal.addEventListener('abort',stop,{once:true})
 req.on('error',err);req.on('data',take);req.once('end',finish)
})}
function createWebProjectRoutes({origin,sites=[],adapter,store,timeoutMs=10000}={}){
 const base=canonicalOrigin(origin,true);if(!base||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)throw Error('Invalid project service origin/timeout')
 const {createVaultAccess}=require('./web-vault-access.cjs')
 const legacyAccess=createVaultAccess('projects',sites,adapter,store),canvasAccess=createVaultAccess('projects',sites,adapter,store)
 return async function(req,res){
  const answer=(code,state,data={})=>send(res,code,{version:1,state,...data})
  if(!requestAllowed(req,base))return answer(403,'forbidden')
  const q=routeOf(req.url);if(!q)return answer(404,'not-found')
  const requested=req.headers['x-studio-project-family'];if(requested!==undefined&&requested!=='canvas')return answer(400,'invalid-request')
  // Family only selects format/filter. Each path must independently pass the same registered account grants.
  const family=requested==='canvas'?'canvas':'workshop',access=family==='canvas'?canvasAccess:legacyAccess,limit=family==='canvas'?1024*1024:MAX
  const write=q.kind==='save',method=write?'PUT':'GET'
  if(req.method!==method){res.setHeader('Allow',method);return answer(405,'method-not-allowed')}
  if(write&&(req.headers.origin!==base.origin||req.headers['content-type']!=='application/json'))return answer(403,'forbidden')
  if(write&&(!/^"(?:0|[1-9]\d{0,6})"$/.test(req.headers['if-match']||'')))return answer(428,'revision-required')
  if(write&&Number(req.headers['content-length'])>limit)return answer(413,'too-large')
  if(!write&&(req.headers['transfer-encoding']||req.headers['content-length']&&req.headers['content-length']!=='0'))return answer(400,'invalid-request')
  if(!store||!adapter)return answer(501,'unavailable')
  const ctrl=new AbortController(),signal=ctrl.signal,close=()=>{if(!res.writableEnded)ctrl.abort()},timer=setTimeout(()=>ctrl.abort(),timeoutMs)
  res.once('close',close);req.once('aborted',close)
  try{
   const {b,canWrite,permission,issue,validContext}=await access(req,signal,write)
   if(q.kind==='list')return answer(200,'ok',{context:issue(),canWrite,projects:store.list(b,family),...(family==='canvas'?{family}:{})})
   validContext()
   if(q.kind==='versions')return answer(200,'ok',{versions:store.versions(b,q.id,family)})
   if(q.kind==='read'){const archive=store.read(b,q.id,q.revision,family);res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Cookie, X-Studio-Project-Family');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cross-Origin-Resource-Policy','same-origin');res.setHeader('Content-Type','application/json; charset=utf-8');res.end(archive);return}
   const raw=await archiveBody(req,signal,limit);await permission();validContext()
   // Synchronous SQLite transaction: no promise gap between final binding
   // check and compare-and-swap. Never replay or reconcile at a different owner.
   const v=store.save(b,q.id,Number(req.headers['if-match'].slice(1,-1)),raw,family)
   return answer(v.changed?201:200,'ok',v)
  }catch(e){if(e instanceof ProjectError)return answer(e.status,e.state);return answer(signal.aborted?503:502,'service-error')}
  finally{clearTimeout(timer);res.off('close',close);req.off('aborted',close)}
 }
}
module.exports={PROJECT_PATH:PATH,createWebProjectRoutes}
