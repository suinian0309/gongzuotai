'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),{randomUUID,createHash}=require('node:crypto'),{DatabaseSync}=require('node:sqlite')
const {createMediaLabStore}=require('../web-media-lab-store.cjs'),{createMediaLabRoutes}=require('../web-media-lab-routes.cjs'),{makeFixture,makeImageFixture}=require('./web-media-lab-fixture.cjs')
const site={environment:'b-test',region:'fixture',tenantId:'studio',issuer:'https://fixture.invalid',clientId:'fixture-web',webMediaLab:{registered:true,synthetic:true,mediaKinds:['video','image']}}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function setup(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-image-lab-')),video=makeFixture(dir),image=makeImageFixture(dir),otherImage=makeImageFixture(dir,'0x785143')
 let registeredKinds=['video','image'],scopeKinds=['video','image'],scopeGroups=[7,8],store,routes,server
 const binding={...site,sessionRef:'fixture',generation:'one',subject:'u_3',scopes:['profile'],expiresAt:Date.now()+600000,groupId:7,allowedGroupIds:[7,8]}
 server=http.createServer((q,r)=>void routes(q,r));await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port
 function init(imageBytes=image){
  store?.close()
  store=createMediaLabStore({filename:path.join(dir,'fixture.db'),fixtureBytes:video,imageFixtureBytes:imageBytes,queueMs:800,runMs:900})
  routes=createMediaLabRoutes({origin,sites:[{...site,webMediaLab:{registered:true,synthetic:true,mediaKinds:registeredKinds}}],adapter:{async resolveSession(){return {state:'authenticated',binding}},async isSessionCurrent(){return true},async authorizeMediaLab(b){return {binding:b,bindingRef:'synthetic-app',synthetic:true,groupIds:scopeGroups,mediaKinds:scopeKinds}}},store})
 }
 init()
 const req=(suffix,ctx,body)=>fetch(origin+'/studio/api/media-lab'+suffix,{method:body?'POST':'GET',headers:{...(ctx?{'X-Studio-Lab-Context':ctx}:{}),...(body?{'Content-Type':'application/json',Origin:origin}:{})},...(body?{body:JSON.stringify(body)}:{})})
 const open=async()=>{const r=await req('/status');assert.equal(r.status,200);return await r.json()}
 const submit=(ctx,op,g,scenario='success',mediaKind='image',pricingAcknowledged='no-commercial-quote')=>req('/tasks',ctx,{version:1,operationId:op,groupId:g,scenario,mediaKind,prompt:'自有原创图片测试',pricingAcknowledged})
 return {dir,video,image,otherImage,open,req,submit,restart:init,scope:v=>{scopeKinds=v},groups:v=>{scopeGroups=v},subject:v=>{binding.subject=v},registration:v=>{registeredKinds=v;init()},close:async()=>{store?.close();await new Promise(ok=>server.close(ok));fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:100})}}
}
const p=(op,g,action='')=>'/tasks/'+op+action+'?groupId='+g
test('actual PNG lifecycle: explicit registered media grant and noncommercial quote acknowledgment, global original ID and exact bytes',async()=>{
 const f=await setup();try{let c=await f.open();assert.deepEqual(c.mediaKinds,['image','video']);assert.equal(c.pricingPolicy,'no-commercial-quote')
 const op=randomUUID()
 assert.equal((await f.submit(c.context,op,7,'success','image','0 USD')).status,400)
 const r=await f.submit(c.context,op,7);assert.equal(r.status,201);const a=(await r.json()).task
 assert.deepEqual([a.mediaKind,a.model,a.width,a.height,a.state],['image','synthetic-fixed-image',1024,1024,'queued']);assert(!Object.hasOwn(a,'seconds'));assert(!Object.hasOwn(a,'price'))
 assert.equal((await f.submit(c.context,op,7,'success','video')).status,409);assert.equal((await f.submit(c.context,op,8)).status,409)
 assert.equal((await f.req(p(op,8),c.context)).status,404)
 await wait(900);assert.equal((await(await f.req(p(op,7),c.context)).json()).task.state,'running')
 f.restart();assert.equal((await f.req(p(op,7),c.context)).status,409);c=await f.open()
 await wait(1100);const b=(await(await f.req(p(op,7),c.context)).json()).task;assert.equal(b.state,'completed');assert.equal(b.operationId,op);assert.equal(b.mediaKind,'image');assert(b.resultAvailable)
 const result=await f.req(p(op,7,'/result'),c.context);assert.equal(result.status,200);assert.equal(result.headers.get('content-type'),'image/png');assert.deepEqual(Buffer.from(await result.arrayBuffer()),f.image);assert.equal(result.headers.get('x-studio-lab-sha256'),createHash('sha256').update(f.image).digest('hex'))
 f.restart(f.otherImage);c=await f.open();assert.equal((await(await f.req(p(op,7),c.context)).json()).task.resultAvailable,false);assert.equal((await f.req(p(op,7,'/result'),c.context)).status,409)
 f.restart();c=await f.open();assert.equal((await(await f.req(p(op,7),c.context)).json()).task.resultAvailable,true)
 }finally{await f.close()}
})
test('image kind must be enabled in both test registration and current grant, including recovery and cancellation',async()=>{
 const f=await setup();try{f.scope(['video']);let c=await f.open();assert.deepEqual(c.mediaKinds,['video']);assert.equal((await f.submit(c.context,randomUUID(),7)).status,403)
 f.scope(['image','video']);f.registration(['video']);c=await f.open();assert.deepEqual(c.mediaKinds,['video']);assert.equal((await f.submit(c.context,randomUUID(),7)).status,403)
 f.registration(['video','image']);c=await f.open();const op=randomUUID();assert.equal((await f.submit(c.context,op,7)).status,201)
 f.scope(['video']);c=await f.open();assert.equal((await f.req(p(op,7),c.context)).status,403);assert.equal((await f.req(p(op,7,'/cancel'),c.context,{version:1})).status,403);assert.equal((await f.req(p(op,7,'/result'),c.context)).status,403)
 }finally{await f.close()}
})
test('image failure, unknown and cancel have no result and preserve original op',async()=>{
 const f=await setup();try{const c=await f.open(),fail=randomUUID(),unknown=randomUUID(),cancel=randomUUID()
 assert.equal((await f.submit(c.context,cancel,7)).status,201);assert.equal((await(await f.req(p(cancel,7,'/cancel'),c.context,{version:1})).json()).task.state,'cancelled')
 assert.equal((await f.submit(c.context,fail,7,'failure')).status,201);assert.equal((await f.submit(c.context,unknown,8,'unknown')).status,201)
 await wait(1900)
 for(const [id,g,state] of [[cancel,7,'cancelled'],[fail,7,'failed'],[unknown,8,'unknown']]){const t=(await(await f.req(p(id,g),c.context)).json()).task;assert.equal(t.state,state);assert.equal(t.mediaKind,'image');assert.equal(t.resultAvailable,false);assert.equal((await f.req(p(id,g,'/result'),c.context)).status,409);assert.equal((await f.submit(c.context,id,g,'success','video')).status,409)}
 }finally{await f.close()}
})
test('existing isolated video database migrates only local kind column and preserves original digest, state and ID',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-lab-legacy-'));let store
 try{const video=makeFixture(dir),image=makeImageFixture(dir),file=path.join(dir,'legacy.db'),op=randomUUID(),db=new DatabaseSync(file),now=Date.now()
 db.exec('CREATE TABLE lab_tasks(owner TEXT NOT NULL, op TEXT NOT NULL, grp INTEGER NOT NULL, scenario TEXT NOT NULL, state TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, start_at INTEGER NOT NULL, finish_at INTEGER NOT NULL, fixture_sha TEXT NOT NULL, PRIMARY KEY(owner,op))')
 db.prepare('INSERT INTO lab_tasks VALUES(?,?,?,?,?,?,?,?,?,?)').run('legacy-owner',op,7,'success','completed',now-3,now-1,now-2,now-1,createHash('sha256').update(video).digest('hex'));db.close()
 store=createMediaLabStore({filename:file,fixtureBytes:video,imageFixtureBytes:image})
 const q=store.get('legacy-owner',op,7);assert.equal(q.mediaKind,'video');assert.equal(q.state,'completed');assert.deepEqual(store.result('legacy-owner',op,7).bytes,video)
 assert.throws(()=>store.create('legacy-owner',{operationId:op,groupId:8,scenario:'success',mediaKind:'image'}),{status:409})
 }finally{store?.close();fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:100})}
})

test('explicit scoped history persists original operations, excludes other owner/group/type and marks changed fixture unavailable',async()=>{
 const f=await setup();try{
 const a=randomUUID(),b=randomUUID(),c=randomUUID()
 let grant=await f.open();const hist=async()=>{const r=await f.req('/history',grant.context);assert.equal(r.status,200);const v=await r.json();assert.deepEqual(Object.keys(v).sort(),['kind','state','tasks','version']);assert.equal(v.kind,'synthetic-local');return v.tasks}
 assert.deepEqual(await hist(),[]);assert.equal((await f.req('/history',undefined)).status,409);assert.equal((await f.req('/history?owner=other',grant.context)).status,404)
 assert.equal((await f.submit(grant.context,a,7,'success','image')).status,201);assert.equal((await f.submit(grant.context,b,8,'failure','video')).status,201);assert.equal((await f.submit(grant.context,c,8,'unknown','image')).status,201)
 await wait(1900);let h=await hist();assert.equal(h.length,3);assert.equal(h.find(t=>t.operationId===a).resultAvailable,true);assert.equal(h.find(t=>t.operationId===b).state,'failed');assert.equal(h.find(t=>t.operationId===c).state,'unknown');assert(!/原创图片测试|price|prompt|balance/.test(JSON.stringify(h)))
 f.scope(['video']);assert.equal((await f.req('/history',grant.context)).status,409);grant=await f.open();assert.deepEqual((await hist()).map(t=>t.operationId),[b])
 f.groups([7]);grant=await f.open();assert.deepEqual(await hist(),[])
 f.scope(['video','image']);f.groups([7,8]);f.subject('u_9');grant=await f.open();assert.deepEqual(await hist(),[])
 f.subject('u_3');f.restart(f.otherImage);grant=await f.open();h=await hist();assert.equal(h.length,3);assert.equal(h.find(t=>t.operationId===a).state,'completed');assert.equal(h.find(t=>t.operationId===a).resultAvailable,false);assert.equal((await f.req(p(a,7,'/result'),grant.context)).status,409);assert.equal((await f.submit(grant.context,a,7)).status,409)
 }finally{await f.close()}
})
