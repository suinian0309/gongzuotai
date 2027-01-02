// Real localhost HTTP, explicit fictional Web registrations; never any real
// site, OAuth token, cookie, supplier, quote charge or model invocation.
'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http')
const {createWebAccountRoutes}=require('../web-account-routes.cjs')
const {PATHS}=require('../web-catalog-contract.cjs')
const identity=n=>({environment:'b-test',region:'fixture-region-'+n,tenantId:'fixture-tenant-'+n,issuer:'https://fixture-'+n+'.invalid',clientId:'web-fixture-'+n})
const registration=n=>({...identity(n),webCatalog:{registered:true,models:true,mediaRead:true,mediaQuote:true}})
const binding=(n,groups,scopes)=>({...identity(n),subject:'u_'+n,sessionRef:'session-'+n,generation:'v1',expiresAt:Date.now()+60000,
 groupId:groups[0],allowedGroupIds:groups,scopes:['profile',...scopes]})
const all=['models:read','media:read','media:quote']
const model='fixture-video+original'
const path=(kind,params={})=>PATHS[kind]+(Object.keys(params).length?'?'+new URLSearchParams(params):'')
function upstream(b,q){
 let response
 if(q.kind==='groups')response={code:0,data:{groups:b.allowedGroupIds.map(id=>({id,name:'Synthetic group '+id,default:id===b.groupId,protocol:'openai_responses',billing_mode:'wallet',secret:'fixture-hidden'})),
   model_catalog_path:'/v1/models',group_header:'X-KejiCode-Group',media_read:true,media_quote:true,media_invoke:false,media_tasks:false}}
 if(q.kind==='models')response={object:'list',data:[{id:model,owned_by:'unverified-provider',key:'fixture-hidden'},{id:'fixture-untyped'}]}
 if(q.kind==='spec')response={code:0,data:{group_id:q.groupId,model:q.modelId,media_type:'video',min_seconds:2,max_seconds:8,step_seconds:2,resolution:'720p',
   explicit_resolution_required:true,pricing_unit:'per_clip',quote_available:false,submission_authorized:false}}
 if(q.kind==='quote')response={code:0,data:{group_id:q.groupId,model:q.modelId,seconds:q.seconds,resolution:q.resolution,pricing_unit:'per_clip',
   amount:q.groupId===7?'3.25000000':q.groupId===8?'6.12345678':'9.00000001',currency:'USD',quoted_at:new Date().toISOString(),
   snapshot_only:true,requires_confirmation:true,submission_authorized:false,procurement_cost:'fixture-hidden'}}
 return {binding:b,query:q,status:200,response}
}
async function fixture(t,{registered=true,tasks=false}={}){
 const A=binding(101,[7,8],all),B=binding(102,[9],all),C=binding(103,[10],['models:read']),D=binding(104,[11],['models:read','media:read'])
 if(tasks)A.scopes.push('media:tasks:read')
 const sessions=new Map([A,B,C,D].map(b=>[b.sessionRef,b])),queue=[],sockets=new WeakMap(),agents=[],reads=[]
 let read=async (b,q)=>upstream(b,q)
 const adapter={
  async resolveSession(req){const b=sessions.get(sockets.get(req.socket));return b?{state:'authenticated',binding:b}:{state:'signed-out'}},
  async isSessionCurrent(b){const current=sessions.get(b.sessionRef);return !!current&&current.generation===b.generation&&current.expiresAt===b.expiresAt},
  async readProfile(){throw Error('catalog must not call another provider operation')},
  async readCatalog(b,q,options){reads.push({session:b.sessionRef,kind:q.kind,groupId:q.groupId});return read(b,q,options)}
 }
 let route
 const server=http.createServer((req,res)=>void route(req,res))
 // Server-owned test session context, independent of every request header and URL.
 server.on('connection',s=>sockets.set(s,queue.shift()))
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
 const origin='http://127.0.0.1:'+server.address().port
 const sites=[101,102,103,104].map(registered?registration:identity)
 if(tasks)for(const site of sites)site.webCatalog.mediaTasks=true
 route=createWebAccountRoutes({origin,sites,adapter,timeoutMs:1000})
 t.after(async()=>{for(const a of agents)a.destroy();server.closeAllConnections();await new Promise(ok=>server.close(ok))})
 function client(b){
  let first=true
  const agent=new http.Agent({keepAlive:true,maxSockets:1});agents.push(agent)
  return (url,headers={},method='GET')=>new Promise((resolve,reject)=>{
   if(first){first=false;queue.push(b?.sessionRef)}
   const req=http.request(origin+url,{agent,method,headers:{Accept:'application/json','Sec-Fetch-Site':'same-origin','Sec-Fetch-Dest':'empty',...headers}},res=>{
    let raw='';res.on('data',x=>raw+=x);res.on('end',()=>resolve({code:res.statusCode,raw,body:JSON.parse(raw)}))
   });req.on('error',reject);req.end()
  })
 }
 return {A,B,C,D,sessions,reads,client,setProvider:f=>{read=f}}
}
test('original-operation receipt needs independent scope, original group, lease and exact candidate SKU',async t=>{
 const f=await fixture(t,{tasks:true}),a=f.client(f.A),b=f.client(f.B),operationId='11111111-2222-4333-8444-555555555555'
 const url=(g)=>path('task',{groupId:g,operationId})
 let state='review',receiptStatus=200
 f.setProvider(async(binding,q)=>{if(q.kind==='groups'){const u=upstream(binding,q);Object.assign(u.response.data,{media_tasks:true,media_task_path:'/api/v1/app-oauth/media-task'});return u}
 if(q.kind!=='task')throw Error('unrequested provider operation')
 return {binding,query:q,status:receiptStatus,response:{code:0,data:{operation_id:operationId,task_id:'video_proxy_'+operationId,model:'doubao-seedance-2.0-fast',seconds:15,resolution:'720p',precharged_amount:'0.10000001',state,status:'pending',created_at:new Date().toISOString(),automatic_retry:false,private:'fixture-hidden'}}}})
 assert.equal((await b(url(9))).code,403);assert.equal((await a(path('task',{groupId:7,operationId:'not-original'}))).code,400)
 const res=await a(url(7));assert.equal(res.code,200);assert.equal(res.body.data.prechargedAmount,'0.10000001');assert.equal(res.body.data.automaticRetry,false);assert(!res.raw.includes('fixture-hidden'))
 assert.equal((await a(url(7))).code,429);assert.equal(f.reads.filter(q=>q.kind==='task').length,1,'no retry')
 await new Promise(ok=>setTimeout(ok,1050));receiptStatus=404;const missing=await a(url(8));assert.deepEqual(missing.body,{version:1,state:'not-found'});assert.equal(missing.code,404)
 await new Promise(ok=>setTimeout(ok,1050));receiptStatus=200;state='unknown-future-state';assert.equal((await a(url(7))).code,502)
})
const quoteParams=(groupId,seconds=4,resolution='720p')=>({groupId,modelId:model,seconds,resolution})
test('explicit Web registration required; no Desktop token fallback or default provider',async t=>{
 const f=await fixture(t,{registered:false}),a=f.client(f.A)
 const r=await a(path('groups'))
 assert.equal(r.code,501);assert.deepEqual(r.body,{version:1,state:'unavailable'});assert.equal(f.reads.length,0)
})
test('group-scoped catalog, actual model, spec and decimal customer quote stay isolated; no submit permission',async t=>{
 const f=await fixture(t),a=f.client(f.A),b=f.client(f.B)
 const ga=await a(path('groups')),gb=await b(path('groups'))
 assert.deepEqual(ga.body.data.groups.map(g=>g.groupId),[7,8])
 assert.deepEqual(gb.body.data.groups.map(g=>g.groupId),[9])
 assert.equal(ga.body.data.mediaQuote,true);assert.equal(ga.body.data.mediaInvoke,false);assert.equal(ga.body.data.submissionAuthorized,false)
 const list=await a(path('models',{groupId:7}))
 assert.deepEqual(list.body.data.models,[model,'fixture-untyped'])
 assert(!list.raw.includes('owned_by'));assert(!list.raw.includes('fixture-hidden'))
 const spec=await a(path('spec',{groupId:7,modelId:model}))
 assert.equal(spec.code,200);assert.equal(spec.body.data.mediaType,'video')
 assert.equal(spec.body.data.quoteAvailable,false);assert.equal(spec.body.data.submissionAuthorized,false);assert(!('amount' in spec.body.data))
 for(const [client,groupId,amount] of [[a,7,'3.25000000'],[a,8,'6.12345678'],[b,9,'9.00000001']]){
  const begin=f.reads.length,r=await client(path('quote',quoteParams(groupId)))
  assert.equal(r.code,200);assert.equal(r.body.data.groupId,groupId)
  assert.equal(r.body.data.modelId,model);assert.equal(r.body.data.amount,amount)
  assert.equal(r.body.data.pricingUnit,'per_clip');assert.equal(r.body.data.snapshotOnly,true);assert.equal(r.body.data.requiresConfirmation,true)
  assert.equal(r.body.data.mediaInvoke,false);assert.equal(r.body.data.submissionAuthorized,false)
  assert(!r.raw.includes('procurement'));assert(!r.raw.includes('sessionRef'));assert(!r.raw.includes('fixture-hidden'))
  assert.deepEqual(f.reads.slice(begin).map(x=>x.kind),['groups','models','spec','quote'])
 }
 const before=f.reads.length
 assert.equal((await a(path('models',{groupId:9}))).code,403)
 assert.equal((await b(path('quote',quoteParams(8)))).code,403)
 assert.equal((await a(path('groups'),{'x-user':'u_102'})).code,403)
 assert.equal((await a(path('groups'),{},'POST')).code,405)
 assert.equal((await a(PATHS.models+'?groupId=7&groupId=8')).code,400)
 assert.equal((await a(PATHS.models+'?groupId=7&tenant=fixture-tenant-102')).code,400)
 assert.equal(f.reads.length,before,'No unauthorized URL, identity or selected group reaches provider')
})
test('scopes and current returned group/model are checked, invalid specifications do not reach quote',async t=>{
 const f=await fixture(t),a=f.client(f.A),c=f.client(f.C),d=f.client(f.D)
 const cg=await c(path('groups'));assert.equal(cg.body.data.mediaRead,false);assert.equal(cg.body.data.mediaQuote,false)
 const before=f.reads.length
 assert.equal((await c(path('spec',{groupId:10,modelId:model}))).code,403)
 assert.equal((await d(path('quote',quoteParams(11)))).code,403)
 assert.equal(f.reads.length,before)
 assert.equal((await d(path('spec',{groupId:11,modelId:model}))).code,200)
 const qCount=()=>f.reads.filter(r=>r.kind==='quote').length
 assert.equal((await a(path('quote',quoteParams(7,3)))).code,400)
 assert.equal((await a(path('quote',quoteParams(7,4,'1080p')))).code,400)
 assert.equal((await a(path('quote',{...quoteParams(7),modelId:'not-in-directory'}))).code,403)
 assert.equal(qCount(),0)
 f.setProvider(async (b,q)=>{const r=upstream(b,q);if(q.kind==='groups')r.response.data.groups=r.response.data.groups.filter(g=>g.id!==8);return r})
 assert.equal((await a(path('quote',quoteParams(8)))).code,403,'fresh groups remove stale permitted group')
 assert.equal(qCount(),0)
})
test('mismatched provider binding/query or unsafe flags/amount fail closed; stale price and unknown pricing are distinct',async t=>{
 const f=await fixture(t),a=f.client(f.A)
 for(const mutate of [
  (r,q)=>{if(q.kind==='models')r.binding=f.B},
  (r,q)=>{if(q.kind==='models')r.query={kind:'models',groupId:8}},
  (r,q)=>{if(q.kind==='spec')r.response.data.group_id=8},
  (r,q)=>{if(q.kind==='quote')r.response.data.amount=3.25},
  (r,q)=>{if(q.kind==='quote')r.response.data.amount='3.2500000'},
  (r,q)=>{if(q.kind==='quote')r.response.data.submission_authorized=true},
  (r,q)=>{if(q.kind==='groups')r.response.data.media_invoke=true},
 ]){
  f.setProvider(async (b,q)=>{const r=upstream(b,q);mutate(r,q);return r})
  const done=await a(path('quote',quoteParams(7)))
  assert.equal(done.code,502);assert(!('data' in done.body))
 }
 f.setProvider(async (b,q)=>{const r=upstream(b,q);if(q.kind==='quote')r.response.data.quoted_at='2000-01-01T00:00:00Z';return r})
 assert.equal((await a(path('quote',quoteParams(7)))).body.state,'not-determined')
 f.setProvider(async (b,q)=>{const r=upstream(b,q);if(q.kind==='quote')r.status=409;return r})
 const unknown=await a(path('quote',quoteParams(7)))
 assert.equal(unknown.code,409);assert.equal(unknown.body.state,'not-determined');assert(!('data' in unknown.body))
 f.setProvider(async (b,q)=>{const r=upstream(b,q);if(q.kind==='spec')r.status=429;return r})
 assert.equal((await a(path('quote',quoteParams(7)))).body.state,'rate-limited')
})
test('sign-out, expiry and revocation during fresh group/spec check suppress all later reads and prices',async t=>{
 const f=await fixture(t),a=f.client(f.A),b=f.client(f.B)
 f.sessions.set(f.B.sessionRef,{...f.B,expiresAt:Date.now()-1})
 assert.equal((await b(path('groups'))).body.state,'expired')
 let began,release
 const started=new Promise(ok=>began=ok),gate=new Promise(ok=>release=ok)
 f.setProvider(async (binding,q)=>{if(q.kind==='spec'){began();await gate}return upstream(binding,q)})
 const pending=a(path('quote',quoteParams(7)))
 await started;f.sessions.delete(f.A.sessionRef);release()
 const late=await pending
 assert.equal(late.code,401);assert.equal(late.body.state,'signed-out');assert(!('data' in late.body))
 assert.equal(f.reads.filter(r=>r.kind==='quote').length,0)
 assert.equal((await a(path('groups'))).body.state,'signed-out')
})
