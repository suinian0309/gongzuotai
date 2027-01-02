'use strict'
const {randomUUID,createHash}=require('node:crypto')
const {webSession:{canonicalOrigin,siteOf,bindingOf,sameSite,sameBinding,requestAllowed,bounded,send}}=require('./web-account-routes.cjs')
const {LabError}=require('./web-media-lab-store.cjs')
const ROOT='/studio/api/media-lab',MAX=32768
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const exact=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v)
const group=v=>Number.isSafeInteger(v)&&v>0
const kindList=v=>Array.isArray(v)&&v.length>0&&v.length<=2&&v.every(k=>k==='image'||k==='video')&&new Set(v).size===v.length
const stable=v=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(v)
const fail=(n,s)=>{throw new LabError(n,s)}
function body(req,signal){return new Promise((ok,no)=>{
 const chunks=[];let bytes=0
 const clean=()=>{signal.removeEventListener('abort',cancel);req.off('data',take);req.off('end',end);req.off('error',error)}
 const bad=(n,s)=>{clean();req.resume();no(new LabError(n,s))}
 const cancel=()=>bad(408,'request-cancelled'),error=()=>bad(400,'invalid-request')
 const take=b=>{bytes+=b.length;if(bytes>MAX)return bad(413,'too-large');chunks.push(b)}
 const end=()=>{clean();try{ok(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))))}catch{no(new LabError(400,'invalid-request'))}}
 if(signal.aborted)return cancel();signal.addEventListener('abort',cancel,{once:true});req.on('data',take);req.once('end',end);req.once('error',error)
})}
function routeOf(raw){
 if(raw===ROOT+'/status')return {kind:'status',method:'GET'}
 if(raw===ROOT+'/history')return {kind:'history',method:'GET'}
 if(raw===ROOT+'/batch-context')return {kind:'batch-context',method:'GET'}
 if(raw===ROOT+'/tasks')return {kind:'create',method:'POST'}
 const m=typeof raw==='string'&&/^\/studio\/api\/media-lab\/tasks\/([0-9a-f-]{36})(\/result|\/cancel)?\?groupId=([1-9][0-9]{0,14})$/.exec(raw)
 if(!m||!uuid(m[1])||!group(Number(m[3])))return
 return {kind:m[2]==='/result'?'result':m[2]==='/cancel'?'cancel':'read',method:m[2]==='/cancel'?'POST':'GET',op:m[1],groupId:Number(m[3])}
}
function createMediaLabRoutes({origin,sites=[],adapter,store,timeoutMs=10000}={}){
 const base=canonicalOrigin(origin,true)
 if(!base||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>15000)throw Error('Invalid media lab origin/timeout')
 const allow=sites.filter(s=>s.webMediaLab?.registered===true&&s.webMediaLab?.synthetic===true).map(site=>{const v=siteOf(site),mediaKinds=site.webMediaLab.mediaKinds??['video'];if(v.environment!=='b-test'||!kindList(mediaKinds))throw Error('Media lab is b-test only with explicit media capabilities');return {...v,mediaKinds:[...mediaKinds].sort()}})
 if((adapter||store)&&(!adapter||!store||base.protocol!=='http:'||base.hostname!=='127.0.0.1'||!base.port||!allow.length||typeof store.kinds!=='function'||!['resolveSession','isSessionCurrent','authorizeMediaLab'].every(k=>typeof adapter[k]==='function')))throw Error('Media lab requires explicit registered loopback b-test, store and synthetic grant')
 if(allow.some((s,i)=>allow.some((t,j)=>j<i&&sameSite(s,t))))throw Error('Duplicate media lab registration')
 const contexts=new Map()
 const key=(b,g)=>JSON.stringify([b,g])
 const owner=(b,g)=>createHash('sha256').update(JSON.stringify([b.environment,b.region,b.tenantId,b.issuer,b.clientId,b.subject,g.bindingRef])).digest('hex')
 function issue(b,g){
  const now=Date.now(),k=key(b,g)
  for(const [id,c] of contexts){if(c.until<=now)contexts.delete(id);else if(c.key===k)return {id,until:c.until}}
  if(contexts.size>=256)contexts.delete(contexts.keys().next().value)
  const id=randomUUID(),until=Math.min(now+300000,b.expiresAt);contexts.set(id,{key:k,until});return {id,until}
 }
 return async function(req,res){
  const answer=(n,state,v={})=>send(res,n,{version:1,state,...v})
  if(!requestAllowed(req,base))return answer(403,'forbidden')
  const q=routeOf(req.url)
  if(!q)return answer(404,'not-found')
  if(req.method!==q.method)return answer(405,'method-not-allowed')
  if(q.method==='POST'&&(req.headers.origin!==base.origin||req.headers['content-type']!=='application/json'))return answer(403,'forbidden')
  if(q.method==='GET'&&(req.headers['transfer-encoding']||req.headers['content-length']&&req.headers['content-length']!=='0'))return answer(400,'invalid-request')
  if(q.method==='POST'&&Number(req.headers['content-length'])>MAX)return answer(413,'too-large')
  if(!adapter||!store)return answer(501,'unavailable')
  const ctrl=new AbortController(),signal=ctrl.signal,close=()=>{if(!res.writableEnded)ctrl.abort()},timer=setTimeout(()=>ctrl.abort(),timeoutMs)
  req.once('aborted',close);res.once('close',close)
  try{
   const call=fn=>bounded(fn,signal),r=await call(()=>adapter.resolveSession(req,{signal}))
   if(r?.state==='expired'||r?.state==='signed-out')return answer(401,r.state)
   if(r?.state==='unavailable')return answer(501,'unavailable')
   if(r?.state!=='authenticated')return answer(403,'forbidden')
   const b=bindingOf(r.binding)
   const registration=allow.find(s=>sameSite(s,b))
   if(b.environment!=='b-test'||!registration)return answer(403,'forbidden')
   Object.freeze(b.scopes);Object.freeze(b.allowedGroupIds);Object.freeze(b)
   const live=async()=>{if(b.expiresAt<=Date.now())fail(401,'expired');if(await call(()=>adapter.isSessionCurrent(b,{signal}))!==true)fail(401,'signed-out');if(b.expiresAt<=Date.now()||signal.aborted)fail(401,'expired')}
   const grant=async()=>{await live();const g=await call(()=>adapter.authorizeMediaLab(b,{signal}))
    if(!g||g.synthetic!==true||!sameBinding(b,bindingOf(g.binding))||!stable(g.bindingRef)||!Array.isArray(g.groupIds)||!g.groupIds.length||g.groupIds.length>8||g.groupIds.some(id=>!group(id)||!b.allowedGroupIds.includes(id))||new Set(g.groupIds).size!==g.groupIds.length)fail(403,'forbidden')
    const grantedKinds=g.mediaKinds??['video'];if(!kindList(grantedKinds))fail(403,'forbidden')
    const mediaKinds=grantedKinds.filter(k=>registration.mediaKinds.includes(k)&&store.kinds().includes(k)).sort()
    if(!mediaKinds.length)fail(403,'forbidden')
    await live();return {bindingRef:g.bindingRef,groupIds:[...g.groupIds].sort((a,b)=>a-b),mediaKinds}}
   const g=await grant()
   if(q.kind==='status'){const c=issue(b,g);return answer(200,'ready',{kind:'synthetic-local',context:c.id,expiresAt:c.until,groups:g.groupIds,mediaKinds:g.mediaKinds,pricingPolicy:'no-commercial-quote'})}
   const context=req.headers['x-studio-lab-context'],entry=typeof context==='string'&&uuid(context)&&contexts.get(context)
   if(!entry||entry.key!==key(b,g)||entry.until<=Date.now())return answer(409,'context-changed')
   let raw
   if(q.method==='POST')raw=await body(req,signal)
   const again=await grant()
   if(key(b,again)!==entry.key||entry.until<=Date.now())return answer(409,'context-changed')
   const o=owner(b,g)
   if(q.kind==='history'){if(typeof store.history!=='function')return answer(501,'unavailable');return answer(200,'ok',{kind:'synthetic-local',tasks:store.history(o,g.groupIds,g.mediaKinds)})}
   if(q.kind==='batch-context'){if(typeof store.batchSpace!=='function')return answer(501,'unavailable');return answer(200,'ok',{kind:'synthetic-local',batchRef:store.batchSpace(o)})}
   if(q.kind==='create'){
    if(!exact(raw,['version','operationId','groupId','scenario','prompt','mediaKind','pricingAcknowledged'])||raw.version!==1||!uuid(raw.operationId)||!g.groupIds.includes(raw.groupId)||!['image','video'].includes(raw.mediaKind)||raw.pricingAcknowledged!=='no-commercial-quote'||!['success','failure','unknown'].includes(raw.scenario)||typeof raw.prompt!=='string'||!raw.prompt.trim()||Buffer.byteLength(raw.prompt,'utf8')>8192||/@素材\d|https?:\/\/|data:(?:image|audio|video)\/|blob:/i.test(raw.prompt))return answer(400,'invalid-request')
    if(!g.mediaKinds.includes(raw.mediaKind))return answer(403,'forbidden')
    // Synthetic prompt is checked then discarded. It does not drive the fixed fixture.
    return answer(201,'ok',{task:store.create(o,raw)})
   }
   if(!g.groupIds.includes(q.groupId))return answer(403,'forbidden')
   if(q.kind==='cancel'){if(!exact(raw,['version'])||raw.version!==1)return answer(400,'invalid-request');return answer(200,'ok',{task:store.cancel(o,q.op,q.groupId,g.mediaKinds)})}
   if(q.kind==='read')return answer(200,'ok',{task:store.get(o,q.op,q.groupId,g.mediaKinds)})
   const artifact=store.result(o,q.op,q.groupId,g.mediaKinds)
   res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cross-Origin-Resource-Policy','same-origin');res.setHeader('Content-Type',artifact.mime);res.setHeader('Content-Length',artifact.bytes.length);res.setHeader('X-Studio-Lab-Sha256',artifact.sha);res.end(artifact.bytes)
  }catch(e){if(e instanceof LabError)return answer(e.status,e.state);return answer(signal.aborted?503:502,'service-error')}
  finally{clearTimeout(timer);req.off('aborted',close);res.off('close',close)}
 }
}
module.exports={MEDIA_LAB_PATH:ROOT,createMediaLabRoutes}
