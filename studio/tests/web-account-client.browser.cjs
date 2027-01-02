/* Actual Chromium same-origin Web profile read against explicit local HTTP fixtures.
 * No actual login, account, Cookie/Key access, external service or fee. */
'use strict'
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http')
const {spawn}=require('node:child_process'),{createRequire}=require('node:module')
const {createWebAccountRoutes,PROFILE_PATH}=require('../web-account-routes.cjs')
const esbuild=createRequire(require.resolve('vite'))('esbuild')
const app=String.raw`
import {loadWebAccountProfile} from '../src/studio/web/webAccountClient'
const nativeFetch=window.fetch.bind(window),calls=[]
const check=(value,message)=>{if(!value)throw Error(message)}
Object.defineProperty(document,'cookie',{get(){throw Error('client must not read Cookie')},set(){throw Error('client must not write Cookie')}})
Object.defineProperty(Storage.prototype,'setItem',{value(){throw Error('client must not store account data')}})
window.fetch=(url,opts)=>{
 check(url==='/studio/api/session/profile','fixed relative route only')
 check(opts.method==='GET'&&opts.credentials==='same-origin'&&opts.cache==='no-store'&&opts.redirect==='error','same-origin read policy')
 check(Object.keys(opts.headers).join()==='Accept','no tokens, user or group headers')
 calls.push(url);return nativeFetch(url,opts)
}
async function exercise(){
 let state=await loadWebAccountProfile()
 check(state.status==='ready'&&state.snapshot.account.name==='Local fixture account','authenticated evidence')
 check(state.snapshot.account.balance==='10.0000000001','exact decimal')
 const wire=JSON.stringify(state)
 check(!wire.includes('fixture-hidden-token')&&!wire.includes('tenant')&&!wire.includes('private@example.invalid'),'allowlisted browser projection')
 state=undefined // caller clears previous evidence before a new read
 state=await loadWebAccountProfile()
 check(state.status==='signed-out'&&!state.snapshot?.account,'revoked session did not retain old account')
 check(localStorage.length===0&&sessionStorage.length===0&&calls.length===2,'no account storage or retry')
 return 'PASS'
}
exercise().then(r=>nativeFetch('/test-result',{method:'POST',body:r}),e=>nativeFetch('/test-result',{method:'POST',body:'FAIL '+e.message}))
`
async function main(){
 const build=await esbuild.build({stdin:{contents:app,resolveDir:path.join(__dirname,'..'),sourcefile:'web-account-fixture.ts',loader:'ts'},bundle:true,platform:'browser',format:'iife',write:false,logLevel:'silent'})
 const script=build.outputFiles[0].contents
 let finish;const done=new Promise(resolve=>finish=resolve)
 let route,active=true,reads=0,requests=[]
 const site={environment:'b-test',region:'fixture-region',tenantId:'fixture-tenant',issuer:'https://fixture.invalid',clientId:'fixture-web'}
 const binding={...site,sessionRef:'fixture-session',generation:'v1',subject:'u_10',scopes:['profile','balance:read','usage:read'],expiresAt:Date.now()+60000,groupId:10,allowedGroupIds:[10]}
 const server=http.createServer((req,res)=>{
  requests.push(req.method+' '+req.url)
  if(req.url===PROFILE_PATH){
   // Only this test server simulates the already-authenticated session becoming
   // signed-out after the first successful read. No debug route or identity input.
   res.once('finish',()=>{if(res.statusCode===200)active=false});void route(req,res);return
  }
  if(req.method==='POST'&&req.url==='/test-result'){let raw='';req.on('data',b=>{if(raw.length<250)raw+=b});req.on('end',()=>{res.end('ok');finish(raw)});return}
  if(req.url==='/test.js'){res.setHeader('Content-Type','application/javascript');res.end(script);return}
  if(req.url==='/'){res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; connect-src 'self'");res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta charset=utf-8><script src=/test.js></script>');return}
  res.statusCode=404;res.end()
 })
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-web-account-browser-'))
 try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  const origin='http://127.0.0.1:'+server.address().port
  route=createWebAccountRoutes({origin,sites:[site],adapter:{
   async resolveSession(){return active?{state:'authenticated',binding}:{state:'signed-out'}},
   async isSessionCurrent(){return active},
   async readProfile(b){reads++;return {binding:b,me:{code:0,data:{status:'active',issuer:b.issuer,client_id:b.clientId,sub:b.subject,group_id:b.groupId,name:'Local fixture account',email:'private@example.invalid',token:'fixture-hidden-token'}},usage:{code:0,data:{billing_mode:'wallet',currency:'USD',balance:'10.0000000001',requests:0,app_actual_cost:'0.0'}}}}
  }})
  const edge=process.env.STUDIO_BROWSER_PATH||path.join(process.env['ProgramFiles(x86)']||'','Microsoft','Edge','Application','msedge.exe')
  const child=spawn(edge,['--headless=new','--dump-dom','--virtual-time-budget=15000','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+tmp,'--no-default-browser-check',origin],{stdio:'ignore'})
  child.once('error',e=>finish('FAIL '+e.message))
  const timer=setTimeout(()=>finish('timeout'),24000)
  let result;try{result=await done}finally{clearTimeout(timer);child.kill()}
  if(result!=='PASS'||reads!==1)throw Error(result+'; profile reads='+reads+'; fixture requests='+requests.join(','))
  console.log('PASS: real Chromium first-party account read, exact decimal, no credential/identity leakage, no Cookie/storage access; revoked second read clears evidence; real fixture provider read exactly once.')
 }finally{server.close();server.closeAllConnections();try{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:4,retryDelay:150})}catch{}}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
