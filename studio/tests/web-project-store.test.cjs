'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{createRequire}=require('node:module')
const {createProjectStore}=require('../web-project-store.cjs'),{createWebProjectRoutes}=require('../web-project-routes.cjs')
const esbuild=createRequire(require.resolve('vite'))('esbuild')
function archiveFunctions(dir){
 const entry="export {readProjectArchive,exportProjectArchive,applyProjectArchive} from './src/studio/ProjectTransfer';export {createStudioProject} from './src/studio/workflows'"
 const file=path.join(dir,'owned-archive.cjs')
 esbuild.buildSync({stdin:{contents:entry,resolveDir:path.resolve(__dirname,'../..'),loader:'ts'},platform:'node',target:'node22',format:'cjs',bundle:true,outfile:file,logLevel:'silent'})
 return require(file)
}
const site=(tenantId)=>({environment:'b-test',tenantId,region:'fixture-region',issuer:'https://fixture.invalid',clientId:'fixture-web',webProjects:{registered:true}})
const bind=(tenant='one',subject='u_1',generation='one')=>({...site(tenant),subject,sessionRef:subject+'-'+generation,generation,expiresAt:Date.now()+900000,scopes:['profile']})
const mk=(f)=>{const p=f.createStudioProject('gzh','原创合成文档');p.id='same-local-project';p.stages[0].workIds=['first-text']
 const w={id:'first-text',kind:3,prompt:'合成说明',source:'本机合成正文',createdAt:1,link:{projectId:p.id,stageId:p.stages[0].id}}
 const ws={projects:[p],works:[w],logs:[],task:null};return {p,w,ws,raw:()=>f.exportProjectArchive(ws,p.id)}}
test('SQLite account-scoped archive revision, replay, content-linked works, reopen and offline backup restore',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-project-sqlite-'));let db
 try{const f=archiveFunctions(dir),filename=path.join(dir,'fixture.db'),opt={filename,validateArchive:f.readProjectArchive,maxVersions:2};db=createProjectStore(opt)
  const x=mk(f),a=bind(),raw=x.raw();assert.equal(db.save(a,x.p.id,0,raw).project.revision,1)
  assert.equal(db.save(a,x.p.id,0,raw).changed,false);x.w.source='第二版的自有正文';const newRaw=x.raw();assert.equal(db.save(a,x.p.id,1,newRaw).project.revision,2)
  assert.throws(()=>db.save(a,x.p.id,0,raw),e=>e.state==='revision-conflict');x.w.source='超出本机测试版本数';assert.throws(()=>db.save(a,x.p.id,2,x.raw()),e=>e.state==='capacity-reached')
  for(const other of [bind('two'),bind('one','u_2')]){assert.deepEqual(db.list(other),[]);assert.throws(()=>db.read(other,x.p.id,1),e=>e.state==='not-found')}
  assert.throws(()=>db.save(a,x.p.id,2,JSON.stringify({project:{id:x.p.id},works:[]})),e=>e.state==='invalid-archive')
  db.close();db=null;const backup=path.join(dir,'offline-snapshot.db');fs.copyFileSync(filename,backup)
  db=createProjectStore({...opt,filename:backup});assert.equal(db.list(bind('one','u_1','new-session')).length,1);assert.deepEqual(db.versions(a,x.p.id).map(v=>v.revision),[2,1])
  for(const [rev,body] of [[1,'本机合成正文'],[2,'第二版的自有正文']]){const project=f.readProjectArchive(db.read(a,x.p.id,rev)),restored=f.applyProjectArchive({works:[],projects:[],logs:[],task:null},project,'copy')
    assert.notEqual(restored.receipt.project.id,x.p.id);assert.equal(restored.receipt.works[0].source,body);assert.equal(restored.receipt.project.stages[0].workIds[0],restored.receipt.works[0].id)}
 }finally{db?.close();fs.rmSync(dir,{recursive:true,force:true})}
})
test('actual loopback HTTP account grants, revision conflict, revoked session and context change',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-proj-http-'));let db,server
 try{const f=archiveFunctions(dir),x=mk(f),raw=x.raw(),scope=bind(),other=bind('two');let active=scope,canWrite=true,registered=true,handler
 const adapter={async resolveSession(){return registered?{state:'authenticated',binding:active}:{state:'signed-out'}},async isSessionCurrent(b){return b.sessionRef===active.sessionRef&&b.tenantId===active.tenantId&&registered},async authorizeProjects(b){return {binding:b,read:true,write:canWrite}}}
 db=createProjectStore({filename:path.join(dir,'fixture.db'),validateArchive:f.readProjectArchive})
 server=http.createServer((q,s)=>handler(q,s));await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port,endpoint=origin+'/studio/api/projects'
 handler=createWebProjectRoutes({origin,sites:[site('one'),site('two')],adapter,store:db})
 const list=async()=>{const res=await fetch(endpoint);assert.equal(res.status,200);return res.json()},state=await list()
 const opts=(ctx,base,body=raw)=>({method:'PUT',headers:{origin,'Content-Type':'application/json','X-Studio-Context':ctx,'If-Match':'"'+base+'"'},body})
 let reply=await fetch(endpoint+'/'+x.p.id,opts(state.context,0));assert.equal(reply.status,201);assert.equal((await reply.json()).project.revision,1)
 x.w.source='并行编辑甲';const edit1=x.raw();x.w.source='并行编辑乙';const edit2=x.raw()
 const races=await Promise.all([edit1,edit2].map(body=>fetch(endpoint+'/'+x.p.id,opts(state.context,1,body))))
 assert.deepEqual(races.map(x=>x.status).sort(),[201,409]);x.w.source='本机合成正文'
 canWrite=false;assert.equal((await fetch(endpoint+'/'+x.p.id,opts(state.context,1))).status,403);canWrite=true
 active=other;assert.equal((await list()).projects.length,0);assert.equal((await fetch(endpoint+'/'+x.p.id,opts(state.context,0))).status,409)
 const otherState=await list();assert.equal((await fetch(endpoint+'/'+x.p.id+'/versions/1',{headers:{'X-Studio-Context':otherState.context}})).status,404)
 active=scope;const read=await fetch(endpoint+'/'+x.p.id+'/versions/1',{headers:{'X-Studio-Context':state.context}});assert.equal(read.status,200);assert.equal(f.readProjectArchive(await read.text()).works[0].source,x.w.source)
 registered=false;assert.equal((await fetch(endpoint+'/'+x.p.id,opts(state.context,1))).status,401)
 handler=createWebProjectRoutes({origin});assert.equal((await fetch(endpoint)).status,501)
 }finally{if(server){server.closeAllConnections();await new Promise(ok=>server.close(ok))};db?.close();fs.rmSync(dir,{recursive:true,force:true})}
})
