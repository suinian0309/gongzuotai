'use strict'
// Actual local TLS routing with the real server provider, encrypted synthetic
// vault, durable first-party authority and independent synthetic grants.
// No production site, real credentials, provider generation or payment.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),https=require('node:https')
const {execFileSync}=require('node:child_process'),{createRequire}=require('node:module'),{randomBytes,randomUUID,createHash}=require('node:crypto')
const {createStudioWebHost}=require('../web-host-composition.cjs')
const {openSyntheticEncryptedGrantVault}=require('../web-grant-vault-synthetic.cjs')
const {openSyntheticWebIdentity}=require('../web-identity-synthetic-store.cjs')
const {siteFingerprint}=require('../web-grant-vault-contract.cjs')
const {createProjectStore}=require('../web-project-store.cjs'),{createAssetStore}=require('../web-asset-store.cjs')
const {webSession}=require('../web-account-routes.cjs')
const rand=()=>randomBytes(32).toString('base64url'),hash=s=>createHash('sha256').update(s,'ascii').digest('base64url')
const profiles='/studio/api/session/profile',groups='/studio/api/session/catalog/groups',projects='/studio/api/projects',assets='/studio/api/assets'
const receipts='/studio/api/session/tasks/receipt',model='doubao-seedance-2.0-fast',scopes=['balance:read','profile','usage:read']
const extraScopes=['models:read','media:read','media:quote','media:tasks:read']
const endpoint='/studio/identity'
async function listen(protocol,options,handler){const srv=protocol==='https'?https.createServer(options,handler):http.createServer(handler);await new Promise((ok,no)=>srv.once('error',no).listen(0,'127.0.0.1',ok));return srv}
const stop=s=>s?new Promise(ok=>{s.close(ok);s.closeAllConnections()}):Promise.resolve()
test('unconfigured namespace actual HTTP is always closed; partial production/fixture configuration cannot mount',async()=>{
 const h=createStudioWebHost();const srv=await listen('http',null,async(q,s)=>{if(!await h.handle(q,s))s.writeHead(404).end()})
 try{const base='http://127.0.0.1:'+srv.address().port;assert.equal((await(await fetch(base+'/studio/health')).json()).productionReady,false)
  for(const p of [profiles,groups,projects,assets,endpoint,'/studio/send','/studio/api/media-lab/status','/studio/api/dialogue/status','/studio/api/unknown'])assert.equal((await fetch(base+p)).status,501,p)
 }finally{await stop(srv)}
 assert.throws(()=>createStudioWebHost({mode:'registered-https'}))
 const plan=JSON.parse(fs.readFileSync(path.join(__dirname,'../web-deployment-plan.example.json'),'utf8'))
 const r=plan.registration;r.origin='https://studio.example.com';r.issuer='https://issuer.example.com';r.callback=r.origin+'/studio/identity/callback';r.authorizationEndpoint=r.issuer+'/app-oauth/authorize'
 let called=0;const stub=()=>{called++;throw Error('No calls in rejected configuration')},vault={version:1,siteKey:siteFingerprint(r),encrypted:true,syntheticOnly:true,get:stub,list:stub,create:stub,compareAndSwap:stub}
 const config={mode:'registered-https',plan,clientSecret:rand(),credentialVault:vault,vaultVerified:true,bindHost:stub,projectStore:{},assetStore:{}}
 assert.throws(()=>createStudioWebHost(config));assert.throws(()=>createStudioWebHost({...config,credentialVault:undefined}));assert.throws(()=>createStudioWebHost({...config,fixtureCA:Buffer.from('test')}));
 assert.throws(()=>createStudioWebHost({mode:'synthetic-https-loopback',registration:r}));assert.equal(called,0)
})
test('one real local TLS host: encrypted grant, exact session, distinct grants, read-only quote/receipt, durable private assets/projects and closed labs', {skip:process.platform==='win32'?'Encrypted synthetic vault requires verified POSIX permissions':false},async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-host-fixture-'));const key=randomBytes(32)
 let issuerServer,studioServer,plainServer,authority,vault,proj,asset,host=createStudioWebHost(),wrapped,realProvider,reg
 const counts={token:0,profile:0,usage:0,revoke:0,otherwise:0,static:0}
 const codes=new Map(),tokens=new Map(),grants=new Map(),reads=[]
 const secret=rand(),client='studio-host-fixture',basic='Basic '+Buffer.from(client+':'+secret).toString('base64'),op=randomUUID()
 const paths={key:path.join(tmp,'key'),cert:path.join(tmp,'cert'),ca:path.join(tmp,'ca'),cak:path.join(tmp,'cak'),csr:path.join(tmp,'csr'),ext:path.join(tmp,'ext')}
 try{
  const run=(...a)=>execFileSync('openssl',a,{stdio:'ignore'})
  run('req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=Isolated Studio host fixture CA','-addext','basicConstraints=critical,CA:TRUE','-keyout',paths.cak,'-out',paths.ca)
  run('req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=Local Studio host fixture','-keyout',paths.key,'-out',paths.csr)
  fs.writeFileSync(paths.ext,'subjectAltName=IP:127.0.0.1,DNS:localhost\nextendedKeyUsage=serverAuth\nbasicConstraints=critical,CA:FALSE\n')
  run('x509','-req','-in',paths.csr,'-CA',paths.ca,'-CAkey',paths.cak,'-CAcreateserial','-days','1','-extfile',paths.ext,'-out',paths.cert)
  const tls={key:fs.readFileSync(paths.key),cert:fs.readFileSync(paths.cert)},ca=fs.readFileSync(paths.ca)
  let issuer,origin
  const respond=(s,n,v)=>s.writeHead(n,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(v))
  const form=async q=>{let body='';for await(const b of q)body+=b;return new URLSearchParams(body)}
  issuerServer=await listen('https',tls,async(q,s)=>{try{
   const u=new URL(q.url,issuer),p=u.pathname
   if(p==='/app-oauth/authorize'&&q.method==='GET'){
    const z=u.searchParams;assert.equal(z.get('redirect_uri'),reg.callback);assert.equal(z.get('client_id'),client);assert.equal(z.get('scope'),scopes.join(' '));assert.equal(z.get('code_challenge_method'),'S256')
    const c=rand();codes.set(c,{sub:q.headers.cookie==='choose=B'?'u_13':'u_12',challenge:z.get('code_challenge')});const cb=new URL(reg.callback);cb.search=new URLSearchParams({state:z.get('state'),code:c,iss:issuer}).toString();s.writeHead(303,{Location:cb.href}).end();return
   }
   if(q.headers.origin||q.headers.cookie||u.search)return respond(s,400,{})
   if(p==='/api/v1/app-oauth/token'&&q.method==='POST'){
    counts.token++;const f=await form(q);assert.equal(q.headers.authorization,basic);assert.equal(f.get('redirect_uri'),reg.callback);const c=codes.get(f.get('code'));codes.delete(f.get('code'));assert(c&&hash(f.get('code_verifier'))===c.challenge)
    const token='aat.'+rand();tokens.set(token,{sub:c.sub,active:true});respond(s,200,{access_token:token,expires_in:900,scope:scopes.join(' '),token_type:'Bearer'});return
   }
   if(p==='/api/v1/app-oauth/revoke'&&q.method==='POST'){counts.revoke++;assert.equal(q.headers.authorization,basic);const f=await form(q),row=tokens.get(f.get('token'));assert(row);row.active=false;respond(s,200,{});return}
   if(q.method==='GET'&&['/api/v1/app-oauth/me','/api/v1/app-oauth/usage'].includes(p)){
    const v=tokens.get(q.headers.authorization?.slice(7));if(!v?.active)return respond(s,401,{})
    if(p.endsWith('/me')){counts.profile++;respond(s,200,{code:0,data:{issuer,client_id:client,status:'active',sub:v.sub,name:'Synthetic '+v.sub}})}
    else {counts.usage++;respond(s,200,{code:0,data:{currency:'USD',billing_mode:'wallet',balance:v.sub==='u_12'?'21.123400':'16.000100',requests:1,app_actual_cost:'0.000000'}})}
    return
   }
   counts.otherwise++;respond(s,404,{})
  }catch{counts.otherwise++;if(!s.headersSent)respond(s,400,{});else s.end()}})
  issuer='https://localhost:'+issuerServer.address().port
  const dispatch=async(q,s)=>{if(!await host.handle(q,s)){counts.static++;s.writeHead(404).end('static fallback only')}}
  studioServer=await listen('https',tls,dispatch);origin='https://127.0.0.1:'+studioServer.address().port
  plainServer=await listen('http',null,dispatch)
  reg={origin,callback:origin+endpoint+'/callback',environment:'b-test',region:'fixture-region',tenantId:'fixture-tenant',issuer,clientId:client,clientType:'web',sub2apiClientType:'web_confidential',registrationVerified:true,authorizationEndpoint:issuer+'/app-oauth/authorize',scopes,synthetic:true,webProjects:{registered:true},webAssets:{registered:true},webCatalog:{registered:true,models:true,mediaRead:true,mediaQuote:true,mediaTasks:true}}
  const authDir=path.join(tmp,'authority'),vaultDir=path.join(tmp,'vault');fs.mkdirSync(authDir,{mode:0o700});fs.mkdirSync(vaultDir,{mode:0o700})
  const schema=path.join(tmp,'archive.cjs'),esbuild=createRequire(require.resolve('vite'))('esbuild')
  esbuild.buildSync({stdin:{contents:"export {readProjectArchive,exportProjectArchive} from './src/studio/ProjectTransfer';export {createStudioProject} from './src/studio/workflows'",resolveDir:path.resolve(__dirname,'../..'),loader:'ts'},platform:'node',target:'node22',format:'cjs',bundle:true,outfile:schema,logLevel:'silent'})
  const archive=require(schema),doc=archive.createStudioProject('gzh','合成装配工程');doc.id='host-local-project';doc.stages[0].workIds=['owned-text']
  const text='自制材料，通过独立合成账号验证。',w={id:'owned-text',kind:3,prompt:'合成正文',source:text,createdAt:1,link:{projectId:doc.id,stageId:doc.stages[0].id}}
  const raw=archive.exportProjectArchive({projects:[doc],works:[w],logs:[],task:null},doc.id),aid=randomUUID()
  const baseOf=b=>webSession.bindingOf({...b,scopes,groupId:undefined,allowedGroupIds:[]})
  const gKey=b=>b.sessionRef+':'+b.generation
  const granted=b=>grants.get(gKey(b))||{}
  const projected=b=>webSession.bindingOf(granted(b).catalog?{...b,scopes:[...scopes,...extraScopes],groupId:7,allowedGroupIds:[7]}:b)
  const profileBinding=c=>{const res=authority.adapter.resolveSession({headers:{cookie:c}});assert.equal(res.state,'authenticated');return res.binding}
  function mount(){
   host=createStudioWebHost();authority?.close();proj?.close();asset?.close();vault?.close()
   vault=openSyntheticEncryptedGrantVault({mode:'synthetic-encrypted-loopback',registration:reg,directory:vaultDir,keyId:'fixture-key',key})
   proj=createProjectStore({filename:path.join(tmp,'projects.sqlite'),validateArchive:archive.readProjectArchive})
   asset=createAssetStore({filename:path.join(tmp,'assets.sqlite')})
   host=createStudioWebHost({mode:'synthetic-https-loopback',registration:reg,fixtureCA:ca,clientSecret:secret,credentialVault:vault,vaultVerified:true,projectStore:proj,assetStore:asset,bindHost({registration,provider}){
    realProvider=provider
    authority=openSyntheticWebIdentity({mode:'synthetic-loopback',registration,directory:authDir,readProfile:provider.readProfile,grantAvailable:provider.isGrantCurrent,bindGrant:provider.bindGrant,retireGrant:provider.retireGrant})
    const base=authority.adapter
    const adapter={
     resolveSession(q,opts){const a=base.resolveSession(q,opts);return a.state==='authenticated'?{...a,binding:projected(a.binding)}:a},
     isSessionCurrent(b,opts){const a=baseOf(b);return base.isSessionCurrent(a,opts)&&webSession.sameBinding(projected(a),b)},
     async readProfile(b,opts){const p=await base.readProfile(baseOf(b),opts);return {...p,binding:b}},
     async authorizeProjects(b){return {binding:b,read:!!granted(b).project,write:!!granted(b).project}},
     async authorizeAssets(b){return {binding:b,read:!!granted(b).asset,write:!!granted(b).asset}},
     async readCatalog(b,q){
      assert(granted(b).catalog);reads.push(q.kind)
      let response,status=200
      if(q.kind==='groups')response={code:0,data:{groups:[{id:7,name:'Fixture group',default:true,protocol:'openai_responses',billing_mode:'wallet'}],model_catalog_path:'/v1/models',group_header:'X-KejiCode-Group',media_read:true,media_quote:true,media_invoke:false,media_tasks:true,media_task_path:'/api/v1/app-oauth/media-task'}}
      else if(q.kind==='models')response={object:'list',data:[{id:model}]}
      else if(q.kind==='spec')response={code:0,data:{group_id:7,model,media_type:'video',min_seconds:15,max_seconds:15,step_seconds:1,resolution:'720p',explicit_resolution_required:true,pricing_unit:'per_clip',quote_available:false,submission_authorized:false}}
      else if(q.kind==='quote')response={code:0,data:{group_id:7,model,seconds:15,resolution:'720p',pricing_unit:'per_clip',amount:'0.12345678',currency:'USD',quoted_at:new Date().toISOString(),snapshot_only:true,requires_confirmation:true,submission_authorized:false}}
      else if(q.kind==='task'&&b.subject==='u_12'&&q.operationId===op)response={code:0,data:{operation_id:op,task_id:'video_proxy_'+op,model,seconds:15,resolution:'720p',precharged_amount:'0.37500001',state:'review',status:'pending',created_at:new Date().toISOString(),automatic_retry:false,prompt:'synthetic private prompt not projected'}}
      else status=404
      return {binding:b,query:q,status,response}
     }}
    return {reviewed:true,authority:authority.authority,adapter,wrapProvider(p){wrapped=authority.wrapProvider(p);return wrapped}}
   }})
  }
  const request=(url,{method='GET',cookie,headers={},body,servername}={})=>new Promise((ok,no)=>{const q=https.request(url,{method,family:4,ca,agent:false,...(servername?{servername}:{}),headers:{...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Length':Buffer.byteLength(body)}),...headers}},s=>{const chunks=[];s.on('data',b=>chunks.push(b));s.on('end',()=>{const bytes=Buffer.concat(chunks);ok({code:s.statusCode,headers:s.headers,cookie:s.headers['set-cookie']?.[0]?.split(';')[0],bytes,body:bytes.toString('utf8')})})});q.on('error',no);q.end(body)})
  const get=(p,c,headers)=>request(origin+p,{cookie:c,headers}),json=r=>JSON.parse(r.body)
  const login=async choice=>{
   const boot=await get(endpoint);assert.equal(boot.code,200);assert(boot.cookie&&/Secure; HttpOnly|HttpOnly; Secure/.test(boot.headers['set-cookie'][0]))
   const start=await request(origin+endpoint+'/start',{method:'POST',cookie:boot.cookie,headers:{Origin:origin}});assert.equal(start.code,303)
   const auth=await request(start.headers.location,{cookie:'choose='+choice});assert.equal(auth.code,303)
   const cb=await request(auth.headers.location,{cookie:boot.cookie});assert.equal(cb.code,303);assert(cb.cookie)
   return cb.cookie
  }
  assert.equal((await get(endpoint)).code,501);mount()
  const health=json(await get('/studio/health'));assert.equal(health.productionReady,false);assert.equal(health.mediaInvoke,false);assert.equal(health.syntheticLabs,false)
  const clear=await fetch('http://127.0.0.1:'+plainServer.address().port+profiles,{headers:{Host:new URL(origin).host}});assert.equal(clear.status,403)
  assert.equal((await request(origin+profiles,{servername:'localhost',headers:{Host:'fixture.invalid'}})).code,403)
  assert.equal((await get(profiles,undefined,{'X-Api-Key':'synthetic-placeholder'})).code,403)
  const a=await login('A'),ab=profileBinding(a),ag={};grants.set(gKey(ab),ag)
  assert.equal(json(await get(profiles,a)).account.balance,'21.123400')
  for(const p of [groups,projects,assets])assert.equal((await get(p,a)).code,403,p)
  assert.equal(reads.length,0);ag.project=true;assert.equal((await get(projects,a)).code,200);assert.equal((await get(assets,a)).code,403)
  ag.asset=true;assert.equal((await get(assets,a)).code,200);assert.equal((await get(groups,a)).code,403);ag.catalog=true
  const catReply=await get(groups,a);assert.equal(catReply.code,200,catReply.body);const cat=json(catReply).data;assert.equal(cat.groups[0].groupId,7);assert.equal(cat.mediaInvoke,false)
  const quoteReply=await get('/studio/api/session/catalog/quote?groupId=7&modelId='+model+'&seconds=15&resolution=720p',a);assert.equal(quoteReply.code,200,quoteReply.body);const quote=json(quoteReply).data;assert.equal(quote.amount,'0.12345678');assert.equal(quote.submissionAuthorized,false)
  const receiptReply=await get(receipts+'?groupId=7&operationId='+op,a);assert.equal(receiptReply.code,200,receiptReply.body);const receipt=json(receiptReply).data;assert.equal(receipt.prechargedAmount,'0.37500001');assert(!JSON.stringify(receipt).includes('synthetic private prompt'))
  const pd=json(await get(projects,a)),ad=json(await get(assets,a))
  const pput=await request(origin+projects+'/'+doc.id,{method:'PUT',cookie:a,headers:{Origin:origin,'Content-Type':'application/json','If-Match':'"0"','X-Studio-Context':pd.context},body:raw});assert.equal(pput.code,201)
  const aput=await request(origin+assets+'/'+aid,{method:'PUT',cookie:a,headers:{Origin:origin,'Content-Type':'text/plain','X-Studio-Filename':encodeURIComponent('自制.txt'),'X-Studio-Own-File':'confirmed','X-Studio-Context':ad.context},body:text});assert.equal(aput.code,201)
  assert.equal(json(await get(projects,a,{'X-Studio-Project-Family':'canvas'})).projects.length,0)
  mount() // independent new adapter/store instances; same private encrypted vault, authority and project data paths.
  assert.equal(json(await get(profiles,a)).account.balance,'21.123400')
  assert.equal((await get(assets+'/'+aid,a,{'X-Studio-Context':ad.context})).code,409)
  const ar=json(await get(assets,a)),pr=json(await get(projects,a))
  assert.equal((await get(assets+'/'+aid,a,{'X-Studio-Context':ar.context})).body,text)
  assert.equal(archive.readProjectArchive((await get(projects+'/'+doc.id+'/versions/1',a,{'X-Studio-Context':pr.context})).body).works[0].source,text)
  const b=await login('B'),bb=profileBinding(b);grants.set(gKey(bb),{project:true,asset:true,catalog:true})
  assert.equal(json(await get(profiles,b)).account.balance,'16.000100')
  const bp=json(await get(projects,b)),ba=json(await get(assets,b));assert.equal(bp.projects.length,0);assert.equal(ba.assets.length,0)
  assert.equal((await get(projects+'/'+doc.id+'/versions/1',b,{'X-Studio-Context':bp.context})).code,404)
  assert.equal((await get(assets+'/'+aid,b,{'X-Studio-Context':ba.context})).code,404)
  assert.equal((await get(receipts+'?groupId=7&operationId='+op,b)).code,404)
  for(const p of ['/studio/send','/studio/api/media-lab/status','/studio/api/dialogue/status','/studio/api/new/unregistered']){
   assert.equal((await get(p,a)).code,501);assert.equal((await request(origin+p,{method:'POST',cookie:a,headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'})).code,501)
  }
  const logout=async c=>{const x=await request(origin+endpoint+'/logout',{method:'POST',cookie:c,headers:{Origin:origin}});assert.equal(x.code,303)}
  await logout(a);for(const p of [profiles,projects,assets,groups])assert.equal((await get(p,a)).code,401,p)
  assert.equal((await get(profiles,b)).code,200);await logout(b)
  const drained=await wrapped.drain();assert.equal(drained.failed,0);assert.equal(counts.revoke,2);assert.equal(realProvider.stats().active,0);assert.equal(realProvider.stats().cleanup,0)
  assert.equal(counts.token,2);assert.equal(counts.otherwise,0);assert.equal(counts.static,0)
  console.log(JSON.stringify({mode:'synthetic-loopback',tls:true,encryptedVault:true,issuerTokenExchanges:counts.token,issuerRevocations:counts.revoke,profileReads:counts.profile,usageReads:counts.usage,quote:'0.12345678',receipt:'0.37500001',privateStoreReopen:true,unknownOtherOwner:404,oldContext:409,revokedSession:401,paidPathsClosed:true,unexpectedIssuerRequests:counts.otherwise,studioFallbacks:counts.static,productionReady:false}))
 }finally{await stop(plainServer);await stop(studioServer);await stop(issuerServer);authority?.close();proj?.close();asset?.close();vault?.close();key.fill(0);fs.rmSync(tmp,{recursive:true,force:true})}
})
