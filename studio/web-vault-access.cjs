'use strict'
// Private storage never inherits model or payment grants; context identifiers are
// short-lived and in memory, and a different login cannot silently reuse one.
const {randomUUID}=require('node:crypto')
const {webSession:{siteOf,bindingOf,sameSite,sameBinding,bounded}}=require('./web-account-routes.cjs')
const {ProjectError}=require('./web-project-store.cjs')
const fail=(n,s)=>{throw new ProjectError(n,s)}
function createVaultAccess(kind,sites,adapter,store){
 const project=kind==='projects';if(!project&&kind!=='assets')throw Error('Unknown vault')
 const registration=project?'webProjects':'webAssets',authorize=project?'authorizeProjects':'authorizeAssets'
 const sitesAllowed=sites.filter(s=>s[registration]?.registered===true).map(siteOf)
 if(sitesAllowed.some((s,i)=>sitesAllowed.some((v,j)=>j<i&&sameSite(s,v))))throw Error('Duplicate workspace registration')
 if((adapter||store)&&(!sitesAllowed.length||!store||!adapter||![authorize,'resolveSession','isSessionCurrent'].every(k=>typeof adapter[k]==='function')))throw Error('Private service requires explicit registered web site, grants, session and store')
 const contexts=new Map()
 return async(req,signal,write)=>{
  if(!store||!adapter)fail(501,'unavailable')
  const wait=fn=>bounded(fn,signal),r=await wait(()=>adapter.resolveSession(req,{signal}))
  if(r?.state==='unavailable')fail(501,'unavailable')
  if(r?.state==='expired'||r?.state==='signed-out')fail(401,r.state)
  if(r?.state!=='authenticated')fail(403,'forbidden')
  const b=bindingOf(r.binding);if(!sitesAllowed.some(s=>sameSite(s,b)))fail(403,'forbidden')
  Object.freeze(b.scopes);Object.freeze(b.allowedGroupIds);Object.freeze(b)
  const live=async()=>{if(b.expiresAt<=Date.now())fail(401,'expired');if(await wait(()=>adapter.isSessionCurrent(b,{signal}))!==true)fail(401,'signed-out');if(b.expiresAt<=Date.now()||signal.aborted)fail(401,'expired')}
  const permission=async()=>{await live();const g=await wait(()=>adapter[authorize](b,{signal}))
   if(!g||!sameBinding(b,bindingOf(g.binding))||g.read!==true||typeof g.write!=='boolean'||write&&!g.write)fail(403,'forbidden');await live();return g.write}
  const canWrite=await permission(),key=JSON.stringify(b)
  function issue(){const now=Date.now();for(const [id,c] of contexts){if(c.until<=now)contexts.delete(id);else if(c.key===key)return id}
   if(contexts.size>=1024)contexts.delete(contexts.keys().next().value);const id=randomUUID();contexts.set(id,{key,until:Math.min(now+300000,b.expiresAt)});return id}
  function validContext(){const c=contexts.get(req.headers['x-studio-context']);if(!c||c.key!==key||c.until<=Date.now())fail(409,'context-changed')}
  return {b,canWrite,permission,issue,validContext}
 }
}
module.exports={createVaultAccess}
