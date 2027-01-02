'use strict'
const {webSession:{canonicalOrigin,requestAllowed,send}}=require('./web-account-routes.cjs')
const {createVaultAccess}=require('./web-vault-access.cjs'),{ProjectError}=require('./web-project-store.cjs')
const {uuid,fileMax,extensions,validName}=require('./web-asset-store.cjs')
const PATH='/studio/api/assets'
function body(req,signal){return new Promise((resolve,reject)=>{
 const chunks=[];let count=0
 const clear=()=>{req.off('end',end);req.off('error',error);req.off('data',data);signal.removeEventListener('abort',abort)}
 const bad=(n,s)=>{clear();req.resume();reject(new ProjectError(n,s))}
 const data=b=>{count+=b.length;if(count>fileMax)return bad(413,'too-large');chunks.push(b)},end=()=>{clear();resolve(Buffer.concat(chunks,count))},error=()=>bad(400,'invalid-request'),abort=()=>bad(408,'request-cancelled')
 if(signal.aborted)return abort();signal.addEventListener('abort',abort,{once:true});req.once('error',error);req.once('end',end);req.on('data',data)
})}
function createWebAssetRoutes({origin,sites=[],adapter,store,timeoutMs=15000}={}){
 const base=canonicalOrigin(origin,true);if(!base||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)throw Error('Invalid asset service origin/timeout')
 const access=createVaultAccess('assets',sites,adapter,store);let uploads=0
 return async(req,res)=>{
  const answer=(n,state,data={})=>send(res,n,{version:1,state,...data})
  if(!requestAllowed(req,base))return answer(403,'forbidden')
  const list=req.url===PATH,id=req.url?.startsWith(PATH+'/')?req.url.slice(PATH.length+1):''
  if(!list&&!uuid(id))return answer(404,'not-found')
  const methods=list?['GET']:['GET','PUT','DELETE'];if(!methods.includes(req.method)){res.setHeader('Allow',methods.join(', '));return answer(405,'method-not-allowed')}
  const put=req.method==='PUT',write=put||req.method==='DELETE'
  if(write&&req.headers.origin!==base.origin)return answer(403,'forbidden')
  if(!put&&(req.headers['transfer-encoding']||req.headers['content-length']&&req.headers['content-length']!=='0'))return answer(400,'invalid-request')
  let name='',mime=req.headers['content-type'];if(put){
   if(req.headers['x-studio-own-file']!=='confirmed')return answer(428,'review-required')
   try{name=decodeURIComponent(req.headers['x-studio-filename']||'')}catch{return answer(422,'unsupported-file')}
   if(!Object.hasOwn(extensions,mime)||!validName(name,mime))return answer(422,'unsupported-file')
   if(Number(req.headers['content-length'])>fileMax)return answer(413,'too-large')
   if(uploads>=4)return answer(503,'busy');uploads++
  }
  const c=new AbortController(),signal=c.signal,stop=()=>{if(!res.writableEnded)c.abort()},timer=setTimeout(()=>c.abort(),timeoutMs);req.once('aborted',stop);res.once('close',stop)
  try{
   const {b,permission,canWrite,issue,validContext}=await access(req,signal,write)
   if(list)return answer(200,'ok',{context:issue(),canWrite,...store.list(b)})
   validContext()
   if(put){const raw=await body(req,signal);await permission();validContext();const v=store.save(b,id,name,mime,raw);return answer(v.changed?201:200,'ok',v)}
   if(req.method==='DELETE'){if(req.headers['x-studio-remove']!==id)return answer(428,'review-required');store.remove(b,id);return answer(200,'ok')}
   const f=store.read(b,id);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename=\"studio-asset\"; filename*=UTF-8''"+encodeURIComponent(f.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)),'Content-Length':f.bytes,'Cache-Control':'private, no-store','Vary':'Cookie','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'});res.end(Buffer.from(f.body))
  }catch(e){if(e instanceof ProjectError)return answer(e.status,e.state);return answer(signal.aborted?503:502,'service-error')}
  finally{if(put)uploads--;clearTimeout(timer);req.off('aborted',stop);res.off('close',stop)}
 }
}
module.exports={createWebAssetRoutes,ASSET_PATH:PATH}
