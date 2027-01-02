// First-party, read-only Web account projection. No login implementation, no
// cookie parsing, no credential storage, no upstream/network client.
'use strict'
const PROFILE_PATH='/studio/api/session/profile'
const {CatalogStatus,parseCatalogRequest,webCatalogRegistration,sameCatalogQuery,checkProviderStatus,readAuthorizedCatalog}=require('./web-catalog-contract.cjs')
const environment=v=>v==='b-test'||v==='production'
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const ident=v=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(v)
const positive=v=>Number.isSafeInteger(v)&&v>0
const decimal=(value,signed=false)=>typeof value==='string'&&/^-?(?:0|[1-9]\d{0,14})(?:\.\d{1,18})?$/.test(value)&&(signed||!value.startsWith('-'))
const secretLike=s=>/(?:https?:\/\/|(?:^|\W)(?:sk-(?:proj-)?[A-Za-z0-9_-]{8,}|aat\.[A-Za-z0-9_-]{12,}|art_[A-Za-z0-9_-]{12,}|Bearer\s+|(?:api[_-]?key|token|cookie|password)\s*[:=]))/i.test(s)
const date=v=>typeof v==='string'&&v.length<=64&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():undefined
const invalid=()=>{throw Error('Invalid authenticated profile contract')}
function canonicalOrigin(value,allowLoopback=false){
 try{
  const u=new URL(value)
  if(value!==u.origin||u.username||u.password||u.search||u.hash||u.pathname!=='/')return
  if(u.protocol==='https:'||(allowLoopback&&u.protocol==='http:'&&u.hostname==='127.0.0.1'&&u.port))return u
 }catch{}
}
function siteOf(v){
 if(!object(v)||!environment(v.environment)||!ident(v.region)||!ident(v.tenantId)||!ident(v.clientId)||!canonicalOrigin(v.issuer))invalid()
 return {environment:v.environment,region:v.region,tenantId:v.tenantId,issuer:v.issuer,clientId:v.clientId}
}
function bindingOf(v){
 const site=siteOf(v)
 if(!ident(v.sessionRef)||!ident(v.generation)||typeof v.subject!=='string'||!/^u_[1-9][0-9]{0,30}$/.test(v.subject)||
    !Number.isSafeInteger(v.expiresAt)||v.expiresAt<1||v.expiresAt>8.64e15||
    !Array.isArray(v.scopes)||v.scopes.length>32||!v.scopes.includes('profile')||
    v.scopes.some(s=>typeof s!=='string'||!/^[a-z][a-z0-9:_-]{0,39}$/.test(s))||new Set(v.scopes).size!==v.scopes.length)invalid()
 if(v.groupId!==undefined&&!positive(v.groupId))invalid()
 const groups=v.allowedGroupIds===undefined?(v.groupId===undefined?[]:[v.groupId]):v.allowedGroupIds
 if(!Array.isArray(groups)||groups.length>128||groups.some(g=>!positive(g))||new Set(groups).size!==groups.length||
    (groups.length>0&&(v.groupId===undefined||!groups.includes(v.groupId))))invalid()
 return {...site,sessionRef:v.sessionRef,generation:v.generation,subject:v.subject,expiresAt:v.expiresAt,
  scopes:[...v.scopes].sort(),groupId:v.groupId,allowedGroupIds:[...groups].sort((a,b)=>a-b)}
}
const sameSite=(a,b)=>a.environment===b.environment&&a.region===b.region&&a.tenantId===b.tenantId&&a.issuer===b.issuer&&a.clientId===b.clientId
const sameBinding=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
function body(wrapper){
 if(!object(wrapper)||wrapper.code!==0||!object(wrapper.data))invalid()
 return wrapper.data
}
function amount(value,signed=false){if(!decimal(value,signed))invalid();return value}
function quota(value){
 if(value==null)return null
 // Legacy numeric limits are usable only when losslessly representable.
 if(Number.isSafeInteger(value)&&value>=0)return amount(String(value))
 return amount(value)
}
/** Validate the provider binding and site-issued candidate me/usage envelopes;
 * never deliver raw provider responses, internal identifiers, grants or tokens. */
function projectProfile(binding,read){
 if(!object(read)||!sameBinding(binding,bindingOf(read.binding)))invalid()
 const me=body(read.me)
 if(me.status!=='active'||me.issuer!==binding.issuer||me.client_id!==binding.clientId||me.sub!==binding.subject)invalid()
 if(me.group_id!==undefined&&me.group_id!==binding.groupId)invalid()
 if(me.extra_group_ids!=null){
  const gs=me.extra_group_ids
  if(!Array.isArray(gs)||gs.length>128||gs.some(g=>!positive(g)||g===binding.groupId||!binding.allowedGroupIds.includes(g))||new Set(gs).size!==gs.length)invalid()
 }
 const account={signedIn:true,expiresAt:binding.expiresAt}
 if(typeof me.name==='string'&&me.name.trim()&&me.name.length<=80&&!/[\u0000-\u001f\u007f]/.test(me.name)&&!secretLike(me.name))account.name=me.name.trim()
 const balanceScope=binding.scopes.includes('balance:read'),usageScope=binding.scopes.includes('usage:read')
 if((balanceScope||usageScope)&&read.usage!==undefined){
  const usage=body(read.usage)
  if(!['wallet','subscription'].includes(usage.billing_mode)||usage.currency!=='USD')invalid()
  if((usage.issuer!==undefined&&usage.issuer!==binding.issuer)||(usage.client_id!==undefined&&usage.client_id!==binding.clientId)||
     (usage.sub!==undefined&&usage.sub!==binding.subject)||(usage.group_id!==undefined&&usage.group_id!==binding.groupId))invalid()
  account.billingMode=usage.billing_mode;account.currency='USD'
  if(balanceScope&&usage.balance!==undefined){
   if(usage.billing_mode==='subscription'){if(usage.balance!==null)invalid();account.balance=null}
   else account.balance=amount(usage.balance,true)
  }
  if(usageScope&&usage.requests!==undefined){
   if(!Number.isSafeInteger(usage.requests)||usage.requests<0)invalid()
   account.requests=usage.requests
  }
  if(usageScope&&usage.app_actual_cost!==undefined)account.appActualCost=amount(usage.app_actual_cost)
  if(balanceScope&&usage.subscription!==undefined){
   const sub=usage.subscription
   if(usage.billing_mode!=='subscription'||usage.balance!==null||!object(sub)||!positive(sub.id)||
      !positive(sub.group_id)||sub.group_id!==binding.groupId)invalid()
   const startsAt=date(sub.starts_at),expiresAt=date(sub.expires_at)
   if(!startsAt||!expiresAt||Date.parse(startsAt)>=Date.parse(expiresAt))invalid()
   account.subscription={startsAt,expiresAt,dailyLimit:quota(sub.daily_limit),weeklyLimit:quota(sub.weekly_limit),monthlyLimit:quota(sub.monthly_limit)}
  }
 }
 return account
}
const envelope=(state,extras={})=>({version:1,state,...extras})
function send(res,code,value){
 if(res.destroyed||res.writableEnded)return
 res.setHeader('Cache-Control','private, no-store, max-age=0')
 res.setHeader('Pragma','no-cache')
 res.setHeader('Content-Type','application/json; charset=utf-8')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Cross-Origin-Resource-Policy','same-origin')
 res.setHeader('X-Frame-Options','DENY')
 res.setHeader('Vary','Cookie')
 res.setHeader('Referrer-Policy','no-referrer')
 res.statusCode=code;res.end(JSON.stringify(value))
}
function requestAllowed(req,origin){
 const headers=req.headers
 // No forwarded identity or origin headers are trusted. The deployment must
 // preserve the configured Host at the application boundary.
 if(['authorization','x-user','x-user-id','x-forwarded-user','x-tenant','x-tenant-id','x-session-id','x-kejicode-group','x-group-id','x-region','x-site'].some(n=>headers[n]!==undefined))return false
 return headers.host===origin.host&&(!headers.origin||headers.origin===origin.origin)&&
   (!headers['sec-fetch-site']||headers['sec-fetch-site']==='same-origin')&&
   (!headers['sec-fetch-dest']||headers['sec-fetch-dest']==='empty')
}
function bounded(promise,signal){
 return new Promise((resolve,reject)=>{
  if(signal.aborted)return reject(Error('Profile request canceled'))
  const cancel=()=>{signal.removeEventListener('abort',cancel);reject(Error('Profile request canceled'))}
  signal.addEventListener('abort',cancel,{once:true})
  Promise.resolve().then(promise).then(v=>{signal.removeEventListener('abort',cancel);resolve(v)},e=>{signal.removeEventListener('abort',cancel);reject(e)})
 })
}
/**
 * The deployment supplies only trusted, server-owned adapters:
 *   resolveSession(req,{signal}) => {state:'authenticated',binding} | {state:'signed-out'|'expired'|'unavailable'}
 *   readProfile(binding,{signal}) => {binding,me,usage?}, from the same existing authenticated session
 *   isSessionCurrent(binding,{signal}) => true only for the still-live exact generation
 * No default registration; no identity header/query interpretation; no request-level credentials
 * are passed into the provider. Binding/sessionRef are internal non-credential identifiers.
 */
function createWebAccountRoutes({origin,sites=[],adapter,timeoutMs=8000}={}){
 const receiptReads=new Map()
 const allowedOrigin=canonicalOrigin(origin,true)
 if(!allowedOrigin)throw Error('Invalid Web account origin')
 const registrations=sites.map(site=>({...siteOf(site),webCatalog:webCatalogRegistration(site.webCatalog,site.clientId)}))
 if(registrations.some((site,index)=>registrations.some((other,i)=>i<index&&sameSite(site,other))))throw Error('Duplicate Web site registration')
 if(adapter&&(!registrations.length||typeof adapter.resolveSession!=='function'||typeof adapter.readProfile!=='function'||typeof adapter.isSessionCurrent!=='function'))
  throw Error('Web account adapter must be explicitly registered with session and matching site checks')
 if(!positive(timeoutMs)||timeoutMs>30000)throw Error('Invalid Web account timeout')
 return async(req,res)=>{
  if(!requestAllowed(req,allowedOrigin))return send(res,403,envelope('forbidden'))
  let catalog
  if(req.url!==PROFILE_PATH){
   try{catalog=parseCatalogRequest(req.url)}catch(e){
    if(e instanceof CatalogStatus)return send(res,e.code,envelope(e.state))
    return send(res,400,envelope('invalid-request'))
   }
   if(!catalog)return send(res,404,envelope('unavailable'))
  }
  if(req.method!=='GET'){res.setHeader('Allow','GET');return send(res,405,envelope('method-not-allowed'))}
  if(req.headers['transfer-encoding']||req.headers['content-length']&&req.headers['content-length']!=='0')return send(res,400,envelope('bad-request'))
  if(!adapter)return send(res,501,envelope('unavailable'))
  const controller=new AbortController(),signal=controller.signal,timer=setTimeout(()=>controller.abort(),timeoutMs)
  const closed=()=>{if(!res.writableEnded)controller.abort()}
  res.once('close',closed);req.once('aborted',closed)
  const call=fn=>bounded(fn,signal)
  let catalogEnvironment={},releaseReceipt
  try{
   const resolved=await call(()=>adapter.resolveSession(req,{signal}))
   if(!object(resolved))invalid()
   const env=registrations.length===1?{environment:registrations[0].environment}:{}
   if(resolved.state==='signed-out')return send(res,401,envelope('signed-out',env))
   if(resolved.state==='expired')return send(res,401,envelope('expired',env))
   if(resolved.state==='unavailable')return send(res,501,envelope('unavailable'))
   // A distinct, registered read-only grant can be absent while the primary
   // account is still authenticated. Do not misreport account sign-out.
   if(resolved.state==='forbidden')return send(res,403,envelope('forbidden'))
   if(resolved.state!=='authenticated')invalid()
   const binding=bindingOf(resolved.binding)
   const registration=registrations.find(s=>sameSite(s,binding))
   if(!registration)return send(res,403,envelope('forbidden'))
   const context={environment:binding.environment}
   catalogEnvironment=context
   if(binding.expiresAt<=Date.now())return send(res,401,envelope('expired',context))
   // No request URL, cookie, authorization header, or caller-selected target flows
   // to this provider; its trusted session service is the sole lookup authority.
   const frozen=Object.freeze({...binding,scopes:Object.freeze([...binding.scopes]),allowedGroupIds:Object.freeze([...binding.allowedGroupIds])})
   if(catalog){
    if(!registration.webCatalog||typeof adapter.readCatalog!=='function')return send(res,501,envelope('unavailable'))
    const ensureLive=async()=>{
     if(binding.expiresAt<=Date.now())throw new CatalogStatus(401,'expired')
     if(await call(()=>adapter.isSessionCurrent(frozen,{signal}))!==true)throw new CatalogStatus(401,'signed-out')
     if(binding.expiresAt<=Date.now())throw new CatalogStatus(401,'expired')
    }
    if(catalog.kind==='task'&&registration.webCatalog.mediaTasks&&binding.scopes.includes('media:tasks:read')){await ensureLive()
     const now=Date.now(),key=JSON.stringify([binding.environment,binding.region,binding.issuer,binding.tenantId,binding.clientId,binding.subject]);for(const [k,v] of receiptReads)if(!v.active&&now-v.at>=1000)receiptReads.delete(k)
     if(receiptReads.has(key)||receiptReads.size>=1024)throw new CatalogStatus(429,'rate-limited');const item={at:now,active:true};receiptReads.set(key,item);releaseReceipt=()=>{item.active=false}}
    const read=async request=>{
     await ensureLive()
     const q=Object.freeze({...request})
     const result=await call(()=>adapter.readCatalog(frozen,q,{signal}))
     if(!object(result)||!sameBinding(binding,bindingOf(result.binding))||!sameCatalogQuery(result.query,q))invalid()
     checkProviderStatus(result.status,q.kind)
     return result.response
    }
    const data=await readAuthorizedCatalog({binding,registration:registration.webCatalog,query:catalog,read})
    await ensureLive()
    return send(res,200,envelope('ok',{...context,kind:catalog.kind,observedAt:new Date().toISOString(),data}))
   }
   if(await call(()=>adapter.isSessionCurrent(frozen,{signal}))!==true)return send(res,401,envelope('signed-out',context))
   let result
   try{result=await call(()=>adapter.readProfile(frozen,{signal}))}catch(error){
    // A trusted provider can learn about revocation during the read. Use the
    // existing authoritative binding check, not provider error text, to report
    // sign-out immediately instead of a generic profile failure.
    if(!signal.aborted&&await call(()=>adapter.isSessionCurrent(frozen,{signal}))!==true)return send(res,401,envelope('signed-out',context))
    throw error
   }
   const account=projectProfile(binding,result)
   if(binding.expiresAt<=Date.now())return send(res,401,envelope('expired',context))
   // Recheck the live generation after asynchronous reads, so a revoked or
   // expired session cannot display a late snapshot.
   if(await call(()=>adapter.isSessionCurrent(frozen,{signal}))!==true)return send(res,401,envelope('signed-out',context))
   if(binding.expiresAt<=Date.now())return send(res,401,envelope('expired',context))
   return send(res,200,envelope('signed-in',{...context,fetchedAt:new Date().toISOString(),account}))
  }catch(e){
   if(catalog&&e instanceof CatalogStatus)return send(res,e.code,envelope(e.state,e.code===401?catalogEnvironment:{}))
   return send(res,signal.aborted?503:502,envelope('service-error'))
  }finally{
   releaseReceipt?.();clearTimeout(timer);res.off('close',closed);req.off('aborted',closed)
  }
 }
}
module.exports={PROFILE_PATH,createWebAccountRoutes,webSession:{canonicalOrigin,siteOf,bindingOf,sameSite,sameBinding,requestAllowed,bounded,send}}
