/* Actual Chromium Web read-only group/model/spec/quote fixture.
 * Everything is synthetic/local; no external account, credential or generation. */
'use strict'
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http')
const {spawn}=require('node:child_process'),{createRequire}=require('node:module')
const {createWebAccountRoutes}=require('../web-account-routes.cjs')
const {PATHS}=require('../web-catalog-contract.cjs')
const esbuild=createRequire(require.resolve('vite'))('esbuild')
const app=String.raw`
import {loadWebCatalogGroups,loadWebCatalogModels,loadWebMediaSpec,loadWebMediaQuote} from '../src/studio/web/webCatalogClient'
const nativeFetch=window.fetch.bind(window),calls=[]
const check=(value,message)=>{if(!value)throw Error(message)}
Object.defineProperty(document,'cookie',{get(){throw Error('client read Cookie')},set(){throw Error('client wrote Cookie')}})
Object.defineProperty(Storage.prototype,'setItem',{value(){throw Error('client stored quote/catalog')}})
window.fetch=(url,opts)=>{
 check(typeof url==='string'&&url.startsWith('/studio/api/session/catalog/')&&opts.method==='GET','fixed same-origin catalog GET only')
 check(opts.credentials==='same-origin'&&opts.redirect==='error'&&opts.cache==='no-store'&&Object.keys(opts.headers).join()==='Accept','no token/identity headers')
 calls.push(url);return nativeFetch(url,opts)
}
async function exercise(){
 const groups=await loadWebCatalogGroups()
 check(groups.status==='ready'&&groups.data.groups.length===2&&groups.data.mediaQuote&&!groups.data.mediaInvoke,'authorized directory only')
 const model='fixture-video+original'
 const models=await loadWebCatalogModels(7)
 check(models.status==='ready'&&models.data.models.includes(model)&&models.data.groupId===7,'actual selected group models')
 const spec=await loadWebMediaSpec(7,model)
 check(spec.status==='ready'&&spec.data.mediaType==='video'&&spec.data.quoteAvailable===false&&spec.data.minSeconds===2,'verified read-only spec')
 const invalid=await loadWebMediaQuote({groupId:7,modelId:model,seconds:3,resolution:'720p'})
 check(invalid.status==='invalid-request','invalid spec never quoted')
 for(const [groupId,amount] of [[7,'0.12345678'],[8,'9.87654321']]){
   const price=await loadWebMediaQuote({groupId,modelId:model,seconds:4,resolution:'720p'})
   check(price.status==='ready'&&price.data.amount===amount&&price.data.groupId===groupId,'exact group decimal')
   check(price.data.snapshotOnly&&price.data.requiresConfirmation&&!price.data.submissionAuthorized&&!price.data.mediaInvoke,'price is not order permission')
   check(!JSON.stringify(price).includes('fixture-hidden'),'server private fields not forwarded')
 }
 const late=await loadWebCatalogGroups()
 check(late.status==='signed-out'&&!late.data,'revoked scope cannot display old data')
 check(localStorage.length===0&&sessionStorage.length===0&&calls.length===7,'no storage/retry')
 return 'PASS'
}
exercise().then(r=>nativeFetch('/result',{method:'POST',body:r}),e=>nativeFetch('/result',{method:'POST',body:'FAIL '+e.message}))
`
async function main(){
 const build=await esbuild.build({stdin:{contents:app,resolveDir:path.join(__dirname,'..'),sourcefile:'web-catalog-browser.ts',loader:'ts'},bundle:true,platform:'browser',format:'iife',write:false,logLevel:'silent'})
 const script=build.outputFiles[0].contents
 let completion;const done=new Promise(resolve=>completion=resolve)
 let route,active=true,quoteReads=0
 const site={environment:'b-test',region:'fixture-region',tenantId:'fixture-tenant',issuer:'https://fixture.invalid',clientId:'fixture-web'}
 const binding={...site,sessionRef:'fixture-session',generation:'v1',subject:'u_10',scopes:['profile','models:read','media:read','media:quote'],expiresAt:Date.now()+60000,groupId:7,allowedGroupIds:[7,8]}
 const read=async (b,q)=>{
  const m='fixture-video+original';let response
  if(q.kind==='groups')response={code:0,data:{groups:[7,8].map(id=>({id,name:'Fixture group '+id,default:id===7,protocol:'openai_responses',billing_mode:'wallet'})),model_catalog_path:'/v1/models',group_header:'X-KejiCode-Group',media_read:true,media_quote:true,media_invoke:false}}
  if(q.kind==='models')response={object:'list',data:[{id:m}]}
  if(q.kind==='spec')response={code:0,data:{group_id:q.groupId,model:m,media_type:'video',min_seconds:2,max_seconds:8,step_seconds:2,resolution:'720p',explicit_resolution_required:true,pricing_unit:'per_clip',quote_available:false,submission_authorized:false}}
  if(q.kind==='quote'){quoteReads++;response={code:0,data:{group_id:q.groupId,model:m,seconds:q.seconds,resolution:q.resolution,pricing_unit:'per_clip',
   amount:q.groupId===7?'0.12345678':'9.87654321',currency:'USD',quoted_at:new Date().toISOString(),snapshot_only:true,requires_confirmation:true,submission_authorized:false,private:'fixture-hidden'}}}
  return {binding:b,query:q,status:200,response}
 }
 const server=http.createServer((req,res)=>{
  if(req.url.startsWith('/studio/api/session/catalog/')){
   res.once('finish',()=>{if(req.url.startsWith(PATHS.quote+'?')&&res.statusCode===200&&quoteReads===2)active=false})
   void route(req,res);return
  }
  if(req.method==='POST'&&req.url==='/result'){let raw='';req.on('data',b=>{if(raw.length<250)raw+=b});req.on('end',()=>{res.end('ok');completion(raw)});return}
  if(req.url==='/test.js'){res.setHeader('Content-Type','application/javascript');res.end(script);return}
  if(req.url==='/'){res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; connect-src 'self'");res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta charset=utf-8><script src=/test.js></script>');return}
  res.statusCode=404;res.end()
 })
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-web-catalog-test-'))
 try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  const origin='http://127.0.0.1:'+server.address().port
  route=createWebAccountRoutes({origin,sites:[{...site,webCatalog:{registered:true,models:true,mediaRead:true,mediaQuote:true}}],adapter:{
   async resolveSession(){return active?{state:'authenticated',binding}:{state:'signed-out'}},async isSessionCurrent(){return active},
   async readProfile(){throw Error('not part of catalog')},readCatalog:read
  }})
  const edge=process.env.STUDIO_BROWSER_PATH||path.join(process.env['ProgramFiles(x86)']||'','Microsoft','Edge','Application','msedge.exe')
  const child=spawn(edge,['--headless=new','--dump-dom','--virtual-time-budget=15000','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+tmp,'--no-default-browser-check',origin],{stdio:'ignore'})
  child.once('error',e=>completion('FAIL '+e.message))
  const timer=setTimeout(()=>completion('timeout'),24000)
  let answer;try{answer=await done}finally{clearTimeout(timer);child.kill()}
  if(answer!=='PASS'||quoteReads!==2)throw Error(answer+'; quote provider reads='+quoteReads)
  console.log('PASS: Chromium same-origin groups/models/spec and two explicit group-specific exact decimal quote snapshots; invalid spec blocked; session revoked; no storage/Cookie/API invocation.')
 }finally{server.close();server.closeAllConnections();try{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:4,retryDelay:150})}catch{}}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
