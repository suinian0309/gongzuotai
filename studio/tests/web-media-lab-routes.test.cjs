'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),{randomUUID,createHash}=require('node:crypto')
const {createMediaLabStore}=require('../web-media-lab-store.cjs'),{createMediaLabRoutes}=require('../web-media-lab-routes.cjs'),{makeFixture}=require('./web-media-lab-fixture.cjs')
const site={environment:'b-test',region:'fixture',tenantId:'studio',issuer:'https://fixture.invalid',clientId:'fixture-web',webMediaLab:{registered:true,synthetic:true}}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function setup(registered=true){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-lab-http-')),bytes=makeFixture(dir);let active=true,grant=true,ref='fixture-app-key',binding={...site,sessionRef:'fixture',generation:'one',subject:'u_3',scopes:['profile'],expiresAt:Date.now()+600000,groupId:7,allowedGroupIds:[7,8]}
 let store,routes,server
 const adapter={async resolveSession(){return active?{state:'authenticated',binding}:{state:'signed-out'}},async isSessionCurrent(){return active},async authorizeMediaLab(b){return {binding:b,bindingRef:ref,synthetic:grant,groupIds:[7,8]}}}
 server=http.createServer((q,r)=>void routes(q,r));await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port
 function init(){if(registered)store=createMediaLabStore({filename:path.join(dir,'fixture.db'),fixtureBytes:bytes,queueMs:800,runMs:900});routes=createMediaLabRoutes(registered?{origin,sites:[site],adapter,store}:{origin})}
 init()
 const req=(suffix,ctx,body,requestOrigin=origin)=>fetch(origin+'/studio/api/media-lab'+suffix,{method:body?'POST':'GET',headers:{...(ctx?{'X-Studio-Lab-Context':ctx}:{}),...(body?{'Content-Type':'application/json',Origin:requestOrigin}:{})},...(body?{body:JSON.stringify(body)}:{})})
 const open=async()=>{const r=await req('/status');assert.equal(r.status,200);return (await r.json()).context}
 const send=(ctx,op,group,scenario)=>req('/tasks',ctx,{version:1,operationId:op,groupId:group,scenario,prompt:'原创几何测试',mediaKind:'video',pricingAcknowledged:'no-commercial-quote'})
 return {bytes,req,open,send,restart:()=>{store?.close();init()},change:v=>{binding={...binding,...v}},active:v=>{active=v},grant:v=>{grant=v},ref:v=>{ref=v},close:async()=>{store?.close();await new Promise(ok=>server.close(ok));fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:100})}}
}
const taskPath=(op,group,extra='')=>'/tasks/'+op+extra+'?groupId='+group
test('ordinary unregistered preview and production registration are closed',async()=>{
 const f=await setup(false);try{assert.equal((await f.req('/status')).status,501);assert.equal((await f.send(randomUUID(),randomUUID(),7,'success')).status,501)}finally{await f.close()}
 assert.throws(()=>createMediaLabRoutes({origin:'http://127.0.0.1:45678',sites:[{...site,environment:'production'}]}))
 assert.throws(()=>createMediaLabRoutes({origin:'https://fixture.invalid',sites:[site],adapter:{},store:{}}))
})
test('unique operation, real SQLite queued/running/completed, restart recovery and exact fixed MP4 bytes',async()=>{
 const f=await setup();try{let ctx=await f.open();const op=randomUUID()
 const create=await f.send(ctx,op,7,'success');assert.equal(create.status,201);const a=await create.json();assert.equal(a.task.state,'queued');assert(!JSON.stringify(a).includes('amount'))
 assert.equal((await f.send(ctx,op,7,'success')).status,409);assert.equal((await f.send(ctx,op,8,'success')).status,409)
 assert.equal((await f.req(taskPath(op,8),ctx)).status,404)
 assert.equal((await f.req(taskPath(op,7,'/result'),ctx)).status,409)
 await wait(900);assert.equal((await(await f.req(taskPath(op,7),ctx)).json()).task.state,'running')
 f.restart();assert.equal((await f.req(taskPath(op,7),ctx)).status,409);ctx=await f.open()
 await wait(1100);const b=(await(await f.req(taskPath(op,7),ctx)).json()).task
 assert.equal(b.state,'completed');assert.equal(b.operationId,op);assert.equal(b.automaticRetry,false);assert.equal(b.resultAvailable,true)
 const r=await f.req(taskPath(op,7,'/result'),ctx);assert.equal(r.status,200);assert.deepEqual(Buffer.from(await r.arrayBuffer()),f.bytes)
 assert.equal(r.headers.get('x-studio-lab-sha256'),createHash('sha256').update(f.bytes).digest('hex'))
 assert.equal((await f.req(taskPath(op,7,'/cancel'),ctx,{version:1})).status,409)
 }finally{await f.close()}
})
test('explicit cancellation, failure, unknown preserve original operation; no output or new creation',async()=>{
 const f=await setup();try{const c=await f.open(),cancel=randomUUID(),failure=randomUUID(),unknown=randomUUID()
 assert.equal((await f.send(c,cancel,7,'success')).status,201);assert.equal((await(await f.req(taskPath(cancel,7,'/cancel'),c,{version:1})).json()).task.state,'cancelled')
 assert.equal((await f.send(c,failure,7,'failure')).status,201);assert.equal((await f.send(c,unknown,8,'unknown')).status,201)
 await wait(1900)
 for(const [id,g,state] of [[cancel,7,'cancelled'],[failure,7,'failed'],[unknown,8,'unknown']]){const t=(await(await f.req(taskPath(id,g),c)).json()).task;assert.equal(t.state,state);assert.equal(t.resultAvailable,false);assert.equal((await f.req(taskPath(id,g,'/result'),c)).status,409);assert.equal((await f.send(c,id,g,'success')).status,409)}
 }finally{await f.close()}
})
test('session binding, original group, foreign origin and grant checked; inputs cannot set money or provider paths',async()=>{
 const f=await setup();try{const c=await f.open(),op=randomUUID();assert.equal((await f.send(c,op,7,'success')).status,201)
 assert.equal((await f.req('/tasks',c,{version:1,operationId:randomUUID(),groupId:7,scenario:'success',prompt:'test',mediaKind:'video',pricingAcknowledged:'no-commercial-quote',price:0})).status,400)
 assert.equal((await f.req('/tasks',c,{version:1,operationId:randomUUID(),groupId:7,scenario:'success',prompt:'https://fixture.invalid/media',mediaKind:'video',pricingAcknowledged:'no-commercial-quote'})).status,400)
 assert.equal((await f.req('/tasks',c,{version:1,operationId:randomUUID(),groupId:7,scenario:'success',prompt:'字'.repeat(2731),mediaKind:'video',pricingAcknowledged:'no-commercial-quote'})).status,400)
 assert.equal((await f.req('/tasks',c,{version:1,operationId:randomUUID(),groupId:7,scenario:'success',prompt:'test',mediaKind:'video',pricingAcknowledged:'no-commercial-quote'},'https://other.invalid')).status,403)
 f.change({generation:'two'});assert.equal((await f.req(taskPath(op,7),c)).status,409)
 let c2=await f.open();assert.equal((await f.req(taskPath(op,7),c2)).status,200)
 f.change({subject:'u_4'});c2=await f.open();assert.equal((await f.req(taskPath(op,7),c2)).status,404)
 f.change({subject:'u_3'});f.ref('changed-fixture-app');c2=await f.open();assert.equal((await f.req(taskPath(op,7),c2)).status,404)
 f.grant(false);assert.equal((await f.req('/status')).status,403);f.active(false);assert.equal((await f.req('/status')).status,401)
 }finally{await f.close()}
})
test('batch recovery namespace is opaque, durable, authenticated and isolated; read creates no financial or media task',async()=>{
 const f=await setup();try{
  const c=await f.open(),open=async(ctx)=>{const r=await f.req('/batch-context',ctx);assert.equal(r.status,200);const v=await r.json();assert.deepEqual(Object.keys(v).sort(),['batchRef','kind','state','version']);assert.equal(v.kind,'synthetic-local');assert(/^[0-9a-f-]{36}$/.test(v.batchRef));return v.batchRef}
  const a=await open(c);assert.equal(await open(c),a);assert.equal((await f.req('/batch-context',undefined)).status,409)
  f.restart();assert.equal((await f.req('/batch-context',c)).status,409);const c2=await f.open();assert.equal(await open(c2),a)
  f.change({subject:'u_4'});assert.equal((await f.req('/batch-context',c2)).status,409);const b=await open(await f.open());assert.notEqual(b,a)
  f.change({subject:'u_3'});assert.equal(await open(await f.open()),a)
  f.ref('new-synthetic-binding');assert.notEqual(await open(await f.open()),a)
  f.grant(false);assert.equal((await f.req('/batch-context',c2)).status,403)
 }finally{await f.close()}
 const f2=await setup(false);try{assert.equal((await f2.req('/batch-context',randomUUID())).status,501)}finally{await f2.close()}
})
