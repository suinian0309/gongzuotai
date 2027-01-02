'use strict'
// Actual local TLS host: independent account and 4-scope catalog providers,
// separate encrypted synthetic vaults and durable first-party authorities.
// No production, real credentials, gateway, provider generation or payment.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),https=require('node:https')
const {execFileSync}=require('node:child_process'),{createRequire}=require('node:module'),{randomBytes,randomUUID,createHash}=require('node:crypto')
const {createStudioWebHost}=require('../web-host-composition.cjs'),{validatePlan}=require('../web-production-preflight.cjs')
const {openSyntheticEncryptedGrantVault}=require('../web-grant-vault-synthetic.cjs'),{openSyntheticWebIdentity}=require('../web-identity-synthetic-store.cjs')
const {openSyntheticWebCatalogIdentity}=require('../web-catalog-identity.cjs'),{CATALOG_SCOPES}=require('../sub2api-web-catalog-provider.cjs')
const {siteFingerprint,catalogSiteFingerprint}=require('../web-grant-vault-contract.cjs')
const {createProjectStore}=require('../web-project-store.cjs'),{createAssetStore}=require('../web-asset-store.cjs')
const rand=()=>randomBytes(32).toString('base64url'),hash=s=>createHash('sha256').update(s,'ascii').digest('base64url')
const profiles='/studio/api/session/profile',groups='/studio/api/session/catalog/groups',catalogStatus='/studio/api/session/catalog/status',projects='/studio/api/projects',assets='/studio/api/assets'
const receipts='/studio/api/session/tasks/receipt',model='doubao-seedance-2.0-fast',scopes=['balance:read','profile','usage:read'],catScopes=[...CATALOG_SCOPES]
const endpoint='/studio/identity',catalogEndpoint=endpoint+'/catalog',quotePath='/studio/api/session/catalog/quote?groupId=7&modelId='+model+'&seconds=15&resolution=720p'
async function listen(protocol,options,handler){const srv=protocol==='https'?https.createServer(options,handler):http.createServer(handler);await new Promise((ok,no)=>srv.once('error',no).listen(0,'127.0.0.1',ok));return srv}
const stop=s=>s?new Promise(ok=>{s.close(ok);s.closeAllConnections()}):Promise.resolve()
const catalogRegOf=(r,id='studio-catalog-fixture')=>({...Object.fromEntries(['environment','region','tenantId','issuer','origin','clientType','registrationVerified','authorizationEndpoint'].map(k=>[k,r[k]])),...(r.synthetic===true?{synthetic:true}:{}),clientId:id,sub2apiClientType:'web_catalog_confidential',callback:r.origin+catalogEndpoint+'/callback',groupId:7,scopes:catScopes})
test('unconfigured namespace actual HTTP is closed; incomplete, reused or arbitrary catalog registration cannot mount',async()=>{
 const h=createStudioWebHost();const srv=await listen('http',null,async(q,s)=>{if(!await h.handle(q,s))s.writeHead(404).end()})
 try{const base='http://127.0.0.1:'+srv.address().port;assert.equal((await(await fetch(base+'/studio/health')).json()).productionReady,false)
  for(const p of [profiles,groups,catalogStatus,catalogEndpoint,projects,assets,endpoint,'/studio/send','/studio/api/media-lab/status','/studio/api/dialogue/status','/studio/api/unknown'])assert.equal((await fetch(base+p)).status,501,p)
 }finally{await stop(srv)}
 assert.throws(()=>createStudioWebHost({mode:'registered-https'}))
 const plan=JSON.parse(fs.readFileSync(path.join(__dirname,'../web-deployment-plan.example.json'),'utf8')),r=plan.registration
 r.origin='https://studio.example.com';r.issuer='https://issuer.example.com';r.callback=r.origin+endpoint+'/callback';r.authorizationEndpoint=r.issuer+'/app-oauth/authorize'
 plan.catalog={registration:catalogRegOf(r),references:Object.fromEntries(['registrationEvidence','catalogAuthority','credentialVault','credentialVaultReview','baseRetirementHookReview','revocationPlan'].map(k=>[k,'UNVERIFIED-EXAMPLE-'+k]))}
 assert.equal(validatePlan(plan).catalogDeclared,true);assert.equal(validatePlan(plan).productionReady,false)
 for(const mutate of [p=>p.catalog.registration.clientId=p.registration.clientId,p=>p.catalog.registration.callback=p.registration.callback,p=>p.catalog.registration.issuer='https://other.example.com',p=>p.catalog.registration.scopes.push('media:tasks:read'),p=>delete p.catalog.references.credentialVaultReview,p=>p.catalog.registration.groupId=0]){const bad=structuredClone(plan);mutate(bad);assert.throws(()=>validatePlan(bad))}
 let called=0;const stub=()=>{called++;throw Error('No calls in rejected configuration')},vault={version:1,siteKey:siteFingerprint(r),encrypted:true,syntheticOnly:true,get:stub,list:stub,create:stub,compareAndSwap:stub}
 const config={mode:'registered-https',plan,clientSecret:rand(),credentialVault:vault,vaultVerified:true,bindHost:stub,projectStore:{},assetStore:{}}
 assert.throws(()=>createStudioWebHost(config));assert.throws(()=>createStudioWebHost({...config,credentialVault:undefined}));assert.throws(()=>createStudioWebHost({...config,fixtureCA:Buffer.from('fixture')}));
 assert.throws(()=>createStudioWebHost({...config,catalog:{clientSecret:config.clientSecret,credentialVault:vault,vaultVerified:true,bindCatalogHost:stub}}))
 assert.throws(()=>createStudioWebHost({mode:'synthetic-https-loopback',registration:r}));assert.equal(called,0)
})
test('real same TLS host: base account and dedicated catalog consent/revocation stay independent of private assets/projects; no paid receipt grant', {skip:process.platform==='win32'?'Encrypted synthetic vault requires verified POSIX permissions':false},async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-catalog-host-')),key=randomBytes(32),catKey=randomBytes(32)
 let issuerServer,studioServer,plainServer,authority,vault,catVault,catalogAuthority,proj,asset,host=createStudioWebHost(),wrapped,realProvider,catalogProvider,reg,catReg
 const counts={accountToken:0,catalogToken:0,accountMe:0,catalogMe:0,usage:0,accountRevoke:0,catalogRevoke:0,baseCatalogReads:0,otherwise:0,static:0,catalogReads:[]}
 const codes=new Map(),tokens=new Map(),grants=new Map()
 const client='studio-host-fixture',catClient='studio-catalog-fixture',secret=rand(),catSecret=rand(),op=randomUUID()
 const basics=new Map([[client,'Basic '+Buffer.from(client+':'+secret).toString('base64')],[catClient,'Basic '+Buffer.from(catClient+':'+catSecret).toString('base64')]])
 const paths={key:path.join(tmp,'key'),cert:path.join(tmp,'cert'),ca:path.join(tmp,'ca'),cak:path.join(tmp,'cak'),csr:path.join(tmp,'csr'),ext:path.join(tmp,'ext')}
 try{
  const run=(...a)=>execFileSync('openssl',a,{stdio:'ignore'})
  run('req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=Isolated Studio host fixture CA','-addext','basicConstraints=critical,CA:TRUE','-keyout',paths.cak,'-out',paths.ca)
  run('req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=Local Studio host fixture','-keyout',paths.key,'-out',paths.csr)
  fs.writeFileSync(paths.ext,'subjectAltName=IP:127.0.0.1,DNS:localhost\nextendedKeyUsage=serverAuth\nbasicConstraints=critical,CA:FALSE\n')
  run('x509','-req','-in',paths.csr,'-CA',paths.ca,'-CAkey',paths.cak,'-CAcreateserial','-days','1','-extfile',paths.ext,'-out',paths.cert)
  const tls={key:fs.readFileSync(paths.key),cert:fs.readFileSync(paths.cert)},ca=fs.readFileSync(paths.ca)
  let issuer,origin
  const respond=(s,n,v)=>s.writeHead(n,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(v)),env=data=>({code:0,data})
  const form=async q=>{let body='';for await(const b of q)body+=b;return new URLSearchParams(body)}
  const forClient=id=>id===client?reg:id===catClient?catReg:undefined
  const knownClient=value=>[...basics].find(([,b])=>b===value)?.[0]
  const exactQuery=(q,names)=>[...q.keys()].sort().join(',')===[...names].sort().join(',')
  issuerServer=await listen('https',tls,async(q,s)=>{try{
   const u=new URL(q.url,issuer),p=u.pathname
   if(p==='/app-oauth/authorize'&&q.method==='GET'){
    const z=u.searchParams,id=z.get('client_id'),r=forClient(id);assert(r);assert.equal(z.get('redirect_uri'),r.callback);assert.equal(z.get('scope'),r.scopes.join(' '));assert.equal(z.get('code_challenge_method'),'S256')
    const c=rand();codes.set(c,{id,sub:q.headers.cookie==='choose=B'?'u_13':'u_12',challenge:z.get('code_challenge')});const cb=new URL(r.callback);cb.search=new URLSearchParams({state:z.get('state'),code:c,iss:issuer}).toString();s.writeHead(303,{Location:cb.href}).end();return
   }
   if(q.headers.origin||q.headers.cookie||q.headers['x-kejicode-group'])throw Error('Unexpected forwarded browser context')
   if(p==='/api/v1/app-oauth/token'&&q.method==='POST'&&!u.search){
    const id=knownClient(q.headers.authorization),r=forClient(id),f=await form(q);assert(r);assert.equal(f.get('redirect_uri'),r.callback);const c=codes.get(f.get('code'));codes.delete(f.get('code'));assert(c&&c.id===id&&hash(f.get('code_verifier'))===c.challenge)
    if(id===client)counts.accountToken++;else counts.catalogToken++
    const token='aat.'+rand();tokens.set(token,{id,sub:c.sub,active:true});respond(s,200,{access_token:token,expires_in:900,scope:r.scopes.join(' '),token_type:'Bearer'});return
   }
   if(p==='/api/v1/app-oauth/revoke'&&q.method==='POST'&&!u.search){const id=knownClient(q.headers.authorization),f=await form(q),row=tokens.get(f.get('token'));assert(row&&row.id===id);if(id===client)counts.accountRevoke++;else counts.catalogRevoke++;row.active=false;respond(s,200,{});return}
   const v=tokens.get(q.headers.authorization?.slice(7));if(!v?.active)return respond(s,401,{})
   if(p==='/api/v1/app-oauth/me'&&q.method==='GET'&&!u.search){const isCat=v.id===catClient;if(isCat)counts.catalogMe++;else counts.accountMe++;return respond(s,200,env({issuer,client_id:v.id,status:'active',sub:v.sub,name:'Synthetic '+v.sub,...(isCat?{group_id:7,default_model:model,protocol:'openai_responses'}:{})}))}
   if(v.id===client&&p==='/api/v1/app-oauth/usage'&&q.method==='GET'&&!u.search){counts.usage++;return respond(s,200,env({currency:'USD',billing_mode:'wallet',balance:v.sub==='u_12'?'21.123400':'16.000100',requests:1,app_actual_cost:'0.000000'}))}
   if(v.id!==catClient||q.method!=='GET')throw Error('Unexpected grant or capability')
   if(p==='/api/v1/app-oauth/groups'&&!u.search){counts.catalogReads.push('groups');return respond(s,200,env({groups:[{id:7,name:'Fixture video',default:true,default_model:model,protocol:'openai_responses',billing_mode:'wallet'}],model_catalog_path:'/api/v1/app-oauth/models',group_header:'X-KejiCode-Group',text_authorized:false,text_oauth_entrypoints:[],media_read:true,media_spec_path:'/api/v1/app-oauth/media-specs',media_quote:true,media_quote_path:'/api/v1/app-oauth/media-quote',media_tasks:false,media_invoke:false}))}
   if(p==='/api/v1/app-oauth/models'&&!u.search){counts.catalogReads.push('models');return respond(s,200,env({object:'list',data:[{id:model,object:'model',protocol:'openai_responses'}]}))}
   if(p==='/api/v1/app-oauth/media-specs'&&exactQuery(u.searchParams,['model'])&&u.searchParams.get('model')===model){counts.catalogReads.push('spec');return respond(s,200,env({group_id:7,model,media_type:'video',min_seconds:15,max_seconds:15,step_seconds:1,resolution:'720p',explicit_resolution_required:true,pricing_unit:'per_clip',quote_available:false,submission_authorized:false}))}
   if(p==='/api/v1/app-oauth/media-quote'&&exactQuery(u.searchParams,['model','seconds','resolution'])&&u.searchParams.get('model')===model&&u.searchParams.get('seconds')==='15'&&u.searchParams.get('resolution')==='720p'){counts.catalogReads.push('quote');return respond(s,200,env({group_id:7,model,seconds:15,resolution:'720p',pricing_unit:'per_clip',amount:'0.12345678',currency:'USD',quoted_at:new Date().toISOString(),snapshot_only:true,requires_confirmation:true,submission_authorized:false}))}
   throw Error('Unexpected issuer path')
  }catch{counts.otherwise++;if(!s.headersSent)respond(s,400,{});else s.end()}})
  issuer='https://localhost:'+issuerServer.address().port
  const dispatch=async(q,s)=>{if(!await host.handle(q,s)){counts.static++;s.writeHead(404).end('static fallback only')}}
  studioServer=await listen('https',tls,dispatch);origin='https://127.0.0.1:'+studioServer.address().port
  plainServer=await listen('http',null,dispatch)
  reg={origin,callback:origin+endpoint+'/callback',environment:'b-test',region:'fixture-region',tenantId:'fixture-tenant',issuer,clientId:client,clientType:'web',sub2apiClientType:'web_confidential',registrationVerified:true,authorizationEndpoint:issuer+'/app-oauth/authorize',scopes,synthetic:true,webProjects:{registered:true},webAssets:{registered:true},webCatalog:{registered:true,models:true,mediaRead:true,mediaQuote:true,mediaTasks:true}};catReg=catalogRegOf(reg,catClient)
  const authDir=path.join(tmp,'authority'),vaultDir=path.join(tmp,'vault'),catDir=path.join(tmp,'catalog-authority'),catVaultDir=path.join(tmp,'catalog-vault')
  for(const p of [authDir,vaultDir,catDir,catVaultDir])fs.mkdirSync(p,{mode:0o700})
  const schema=path.join(tmp,'archive.cjs'),esbuild=createRequire(require.resolve('vite'))('esbuild')
  esbuild.buildSync({stdin:{contents:"export {readProjectArchive,exportProjectArchive} from './src/studio/ProjectTransfer';export {createStudioProject} from './src/studio/workflows'",resolveDir:path.resolve(__dirname,'../..'),loader:'ts'},platform:'node',target:'node22',format:'cjs',bundle:true,outfile:schema,logLevel:'silent'})
  const archive=require(schema),doc=archive.createStudioProject('gzh','合成装配工程');doc.id='host-local-project';doc.stages[0].workIds=['owned-text']
  const text='自制原件，在独立目录授权与原工程素材边界中验证。',w={id:'owned-text',kind:3,prompt:'合成正文',source:text,createdAt:1,link:{projectId:doc.id,stageId:doc.stages[0].id}}
  const raw=archive.exportProjectArchive({projects:[doc],works:[w],logs:[],task:null},doc.id),aid=randomUUID(),gKey=b=>b.sessionRef+':'+b.generation,granted=b=>grants.get(gKey(b))||{}
  const profileBinding=c=>{const res=authority.adapter.resolveSession({headers:{cookie:c}});assert.equal(res.state,'authenticated');return res.binding}
  function mount(enabled){
   host=createStudioWebHost();catalogAuthority?.close();catalogAuthority=undefined;authority?.close();proj?.close();asset?.close();vault?.close();catVault?.close();catVault=undefined
   vault=openSyntheticEncryptedGrantVault({mode:'synthetic-encrypted-loopback',registration:reg,directory:vaultDir,keyId:'account-fixture-key',key})
   proj=createProjectStore({filename:path.join(tmp,'projects.sqlite'),validateArchive:archive.readProjectArchive})
   asset=createAssetStore({filename:path.join(tmp,'assets.sqlite')})
   if(enabled)catVault=openSyntheticEncryptedGrantVault({mode:'synthetic-encrypted-loopback',registration:catReg,directory:catVaultDir,keyId:'catalog-fixture-key',key:catKey,purpose:'catalog'})
   const options={mode:'synthetic-https-loopback',registration:reg,fixtureCA:ca,clientSecret:secret,credentialVault:vault,vaultVerified:true,projectStore:proj,assetStore:asset,bindHost({registration,provider,onSessionRetired}){
    realProvider=provider
    authority=openSyntheticWebIdentity({mode:'synthetic-loopback',registration,directory:authDir,readProfile:provider.readProfile,grantAvailable:provider.isGrantCurrent,bindGrant:provider.bindGrant,retireGrant:provider.retireGrant,...(enabled?{onSessionRetired}:{})})
    const base=authority.adapter
    const adapter={...base,async authorizeProjects(b){return {binding:b,read:!!granted(b).project,write:!!granted(b).project}},async authorizeAssets(b){return {binding:b,read:!!granted(b).asset,write:!!granted(b).asset}},async readCatalog(){counts.baseCatalogReads++;throw Error('Base grant never performs catalog')}}
    return {reviewed:true,authority:authority.authority,adapter,wrapProvider(p){wrapped=authority.wrapProvider(p);return wrapped},...(enabled?{catalogRetirementHookBound:true}:{})}
   }}
   if(enabled)options.catalog={registration:catReg,clientSecret:catSecret,credentialVault:catVault,vaultVerified:true,bindCatalogHost({registration,accountRegistration,provider,baseAdapter}){
    catalogProvider=provider;catalogAuthority=openSyntheticWebCatalogIdentity({registration,accountRegistration,baseAdapter,provider,directory:catDir})
    return {reviewed:true,syntheticOnly:true,identityRoutes:catalogAuthority.identityRoutes,catalogRoutes:catalogAuthority.catalogRoutes,retireBase:catalogAuthority.retireBase,retryCleanup:catalogAuthority.retryCleanup}
   }}
   host=createStudioWebHost(options)
  }
  const request=(url,{method='GET',cookie,headers={},body,servername}={})=>new Promise((ok,no)=>{const q=https.request(url,{method,family:4,ca,agent:false,...(servername?{servername}:{}),headers:{...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Length':Buffer.byteLength(body)}),...headers}},s=>{const chunks=[];s.on('data',b=>chunks.push(b));s.on('end',()=>{const bytes=Buffer.concat(chunks);ok({code:s.statusCode,headers:s.headers,cookie:s.headers['set-cookie']?.[0]?.split(';')[0],bytes,body:bytes.toString('utf8')})})});q.on('error',no);q.end(body)})
  const get=(p,c,headers)=>request(origin+p,{cookie:c,headers}),json=r=>JSON.parse(r.body)
  const post=(p,c)=>request(origin+p,{method:'POST',cookie:c,headers:{Origin:origin}})
  async function begin(p,c,choice){const start=await post(p+'/start',c);assert.equal(start.code,303);const a=await request(start.headers.location,{cookie:'choose='+choice});assert.equal(a.code,303);return a.headers.location}
  async function login(choice){const boot=await get(endpoint);assert.equal(boot.code,200);assert(boot.cookie&&/Secure; HttpOnly|HttpOnly; Secure/.test(boot.headers['set-cookie'][0]));const cb=await request(await begin(endpoint,boot.cookie,choice),{cookie:boot.cookie});assert.equal(cb.code,303);return cb.cookie}
  async function status(c,state){const before=JSON.stringify(counts);const x=await get(catalogStatus,c);assert.equal(x.code,200,x.body);assert.equal(json(x).state,state);assert.equal(JSON.stringify(counts),before,'catalog status is local; no issuer request')}
  async function authorize(c,choice,checkWrongPath=false){const cb=await begin(catalogEndpoint,c,choice)
   if(checkWrongPath){const wrong=new URL(cb);wrong.pathname=endpoint+'/callback';const no=await request(wrong.href,{cookie:c});assert.equal(no.code,401)}
   const done=await request(cb,{cookie:c});assert.equal(done.code,303,done.body);assert(!done.cookie,'catalog never issues a second first-party account cookie')
  }
  const verifyQuote=async c=>{const before=counts.catalogReads.length,x=await get(quotePath,c);assert.equal(x.code,200,x.body);const v=json(x).data;assert.equal(v.amount,'0.12345678');assert.equal(v.submissionAuthorized,false);assert.equal(v.mediaInvoke,false);assert.deepEqual(counts.catalogReads.slice(before),['groups','models','spec','quote'])}
  const receiptPath=receipts+'?groupId=7&operationId='+op
  assert.equal((await get(endpoint)).code,501);mount(false)
  assert.equal(json(await get('/studio/health')).catalogRegistered,false)
  const plain=await fetch('http://127.0.0.1:'+plainServer.address().port+profiles,{headers:{Host:new URL(origin).host}});assert.equal(plain.status,403)
  assert.equal((await request(origin+profiles,{servername:'localhost',headers:{Host:'fixture.invalid'}})).code,403)
  assert.equal((await get(profiles,undefined,{'X-Api-Key':'synthetic-placeholder'})).code,403)
  const a=await login('A'),ab=profileBinding(a),ag={};grants.set(gKey(ab),ag)
  assert.equal(json(await get(profiles,a)).account.balance,'21.123400')
  for(const p of [groups,catalogStatus,catalogEndpoint,quotePath])assert.equal((await get(p,a)).code,501,p)
  for(const p of [projects,assets,receiptPath])assert.equal((await get(p,a)).code,403,p)
  ag.project=true;assert.equal((await get(projects,a)).code,200);assert.equal((await get(assets,a)).code,403)
  ag.asset=true;assert.equal((await get(assets,a)).code,200)
  const pd=json(await get(projects,a)),ad=json(await get(assets,a))
  assert.equal((await request(origin+projects+'/'+doc.id,{method:'PUT',cookie:a,headers:{Origin:origin,'Content-Type':'application/json','If-Match':'"0"','X-Studio-Context':pd.context},body:raw})).code,201)
  assert.equal((await request(origin+assets+'/'+aid,{method:'PUT',cookie:a,headers:{Origin:origin,'Content-Type':'text/plain','X-Studio-Filename':encodeURIComponent('自制.txt'),'X-Studio-Own-File':'confirmed','X-Studio-Context':ad.context},body:text})).code,201)
  mount(true) // same account authority and private stores, new separately configured catalog client.
  assert.equal(json(await get('/studio/health')).catalogRegistered,true);assert.equal(json(await get('/studio/health')).productionReady,false)
  assert.equal(json(await get(profiles,a)).account.balance,'21.123400')
  assert.match((await get(endpoint,a)).body,/单独授权目录与报价/)
  await status(a,'grant-required');assert.equal((await get(groups,a)).code,403)
  assert.equal((await get(receiptPath,a)).code,403);assert.equal(counts.baseCatalogReads,0)
  await authorize(a,'A',true);await status(a,'granted')
  const cat=json(await get(groups,a)).data;assert.equal(cat.groups[0].groupId,7);assert.equal(cat.mediaInvoke,false);assert.equal(cat.mediaTasks??false,false)
  await verifyQuote(a);assert.equal((await get(receiptPath,a)).code,403)
  const ar=json(await get(assets,a)),pr=json(await get(projects,a));assert.equal((await get(assets+'/'+aid,a,{'X-Studio-Context':ad.context})).code,409)
  assert.equal((await get(assets+'/'+aid,a,{'X-Studio-Context':ar.context})).body,text)
  assert.equal(archive.readProjectArchive((await get(projects+'/'+doc.id+'/versions/1',a,{'X-Studio-Context':pr.context})).body).works[0].source,text)
  const b=await login('B'),bb=profileBinding(b);grants.set(gKey(bb),{project:true,asset:true})
  assert.equal(json(await get(profiles,b)).account.balance,'16.000100');await status(b,'grant-required');assert.equal((await get(groups,b)).code,403)
  await authorize(b,'B');await status(b,'granted');await verifyQuote(b)
  const ba=json(await get(assets,b)),bp=json(await get(projects,b));assert.equal(ba.assets.length,0);assert.equal(bp.projects.length,0)
  assert.equal((await get(assets+'/'+aid,b,{'X-Studio-Context':ba.context})).code,404)
  assert.equal((await get(projects+'/'+doc.id+'/versions/1',b,{'X-Studio-Context':bp.context})).code,404)
  assert.equal((await post(catalogEndpoint+'/logout',a)).code,303)
  await status(a,'grant-required');assert.equal((await get(groups,a)).code,403);await status(b,'granted')
  assert.equal(json(await get(profiles,a)).account.balance,'21.123400')
  assert.equal((await get(assets+'/'+aid,a,{'X-Studio-Context':ar.context})).body,text)
  assert.equal((await catalogAuthority.retryCleanup()).failed,0)
  mount(true);await status(b,'granted');await verifyQuote(b);await status(a,'grant-required')
  assert.equal(json(await get(profiles,a)).account.balance,'21.123400');assert.equal(json(await get(assets,a)).assets.length,1)
  assert.equal((await get(assets+'/'+aid,a,{'X-Studio-Context':ar.context})).code,409)
  await authorize(a,'A');await status(a,'granted')
  for(const p of ['/studio/send','/studio/api/media-lab/status','/studio/api/dialogue/status','/studio/api/new/unregistered','/studio/api/session/catalog/task','/studio/identity/catalog/unknown']){
   assert.equal((await get(p,a)).code,501);assert.equal((await request(origin+p,{method:'POST',cookie:a,headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'})).code,501)
  }
  assert.equal((await get(receiptPath,a)).code,403);assert.equal((await get(receiptPath,b)).code,403)
  assert.equal((await post(endpoint+'/logout',a)).code,303);await status(a,'signed-out')
  for(const p of [profiles,projects,assets,groups])assert.equal((await get(p,a)).code,401,p)
  await status(b,'granted');await verifyQuote(b);assert.equal((await get(profiles,b)).code,200)
  assert.equal((await post(endpoint+'/logout',b)).code,303);await status(b,'signed-out')
  assert.equal((await wrapped.drain()).failed,0);assert.equal((await catalogAuthority.retryCleanup()).failed,0)
  assert.equal(realProvider.stats().active,0);assert.equal(catalogProvider.stats().active,0);assert.equal(catalogAuthority.stats().grants,0)
  assert.equal(counts.accountToken,2);assert.equal(counts.catalogToken,3);assert.equal(counts.accountRevoke,2);assert.equal(counts.catalogRevoke,3)
  assert.equal(counts.baseCatalogReads,0);assert.equal(counts.otherwise,0);assert.equal(counts.static,0)
  console.log(JSON.stringify({mode:'synthetic-loopback',tls:true,distinctEncryptedVaults:true,accountExchanges:counts.accountToken,catalogExchanges:counts.catalogToken,accountRevocations:counts.accountRevoke,catalogRevocations:counts.catalogRevoke,accountReads:counts.accountMe,usageReads:counts.usage,catalogMeReads:counts.catalogMe,catalogResourceReads:counts.catalogReads.length,quote:'0.12345678',statusLocalOnly:true,privateStoreReopen:true,unknownOtherOwner:404,oldContext:409,revokedSession:401,receiptWithoutIndependentGrant:403,paidPathsClosed:true,baseCatalogReads:counts.baseCatalogReads,unexpectedIssuerRequests:counts.otherwise,studioFallbacks:counts.static,productionReady:false}))
 }finally{await stop(plainServer);await stop(studioServer);await stop(issuerServer);catalogAuthority?.close();authority?.close();proj?.close();asset?.close();vault?.close();catVault?.close();key.fill(0);catKey.fill(0);fs.rmSync(tmp,{recursive:true,force:true})}
})
