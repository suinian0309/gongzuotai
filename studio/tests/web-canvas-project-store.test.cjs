'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{createRequire}=require('node:module')
const {createProjectStore}=require('../web-project-store.cjs'),{createWebProjectRoutes}=require('../web-project-routes.cjs')
const esbuild=createRequire(require.resolve('vite'))('esbuild')
function fixtures(dir){
 const file=path.join(dir,'canvas-archive.cjs')
 esbuild.buildSync({stdin:{contents:"export {readProjectArchive,exportProjectArchive} from './src/studio/ProjectTransfer';export {createStudioProject} from './src/studio/workflows';export {prepareCanvasProject,freshCanvasFromAccount} from './src/studio/web/WebCanvasProjectArchive'",resolveDir:path.resolve(__dirname,'../..'),loader:'ts'},platform:'node',target:'node22',format:'cjs',bundle:true,outfile:file,logLevel:'silent'})
 return require(file)
}
const site=tenantId=>({environment:'b-test',tenantId,region:'fixture-region',issuer:'https://fixture.invalid',clientId:'fixture-web',webProjects:{registered:true}})
const bind=(tenant='one',subject='u_1',generation='one')=>({...site(tenant),subject,sessionRef:subject+'-'+generation,generation,expiresAt:Date.now()+900000,scopes:['profile']})
function canvas(f,id,text){
 const now=Date.now(),doc={format:'kejicode.canvas',version:1,title:'自制合成画布',nodes:[{id:'a',kind:'text',title:'原文',text,position:{x:0,y:0},width:250,height:180},{id:'b',kind:'text',title:'要点',text:'本机编辑',action:'outline',position:{x:300,y:0},width:250,height:180}],edges:[{id:'e',source:'a',target:'b'}],viewport:{x:0,y:0,zoom:1}}
 return f.prepareCanvasProject(doc,true,{id,createdAt:1,updatedAt:now}).raw
}
test('same SQLite vault isolates canvas family while preserving original workshop routes and account binding',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-canvas-project-'));let db,server
 try{
  const f=fixtures(dir),a=bind(),b=bind('one','u_2'),anotherTenant=bind('two','u_1');let active=a,canWrite=true,signedIn=true,handler
  const adapter={async resolveSession(){return signedIn?{state:'authenticated',binding:active}:{state:'signed-out'}},async isSessionCurrent(v){return signedIn&&v.sessionRef===active.sessionRef&&v.tenantId===active.tenantId},async authorizeProjects(v){return {binding:v,read:true,write:canWrite}}}
  db=createProjectStore({filename:path.join(dir,'fixture.db'),validateArchive:f.readProjectArchive})
  server=http.createServer((q,s)=>handler(q,s));await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port,end=origin+'/studio/api/projects'
  handler=createWebProjectRoutes({origin,sites:[site('one'),site('two')],adapter,store:db})
  const family=c=>c?{'X-Studio-Project-Family':'canvas'}:{}
  const list=async c=>{const r=await fetch(end,{headers:family(c)});assert.equal(r.status,200);return r.json()}
  const get=(c,ctx,path)=>fetch(end+path,{headers:{...family(c),'X-Studio-Context':ctx}})
  const put=(c,ctx,id,rev,body)=>fetch(end+'/'+id,{method:'PUT',headers:{...family(c),origin,'Content-Type':'application/json','X-Studio-Context':ctx,'If-Match':'"'+rev+'"'},body})
  const old=await list(false),fresh=await list(true);assert.equal(old.family,undefined);assert.equal(fresh.family,'canvas');assert.notEqual(fresh.context,old.context)
  const p=f.createStudioProject('gzh','旧工坊样本');p.id='workshop-1';const workshop=f.exportProjectArchive({projects:[p],works:[],task:null,logs:[]},p.id)
  const raw=canvas(f,'canvas-1','原创合成正文')
  assert.equal((await put(false,old.context,p.id,0,workshop)).status,201)
  assert.equal((await put(true,fresh.context,'canvas-1',0,raw)).status,201)
  assert.deepEqual((await list(false)).projects.map(h=>h.id),[p.id]);assert.deepEqual((await list(true)).projects.map(h=>h.id),['canvas-1'])
  assert.equal((await get(true,old.context,'/canvas-1/versions')).status,409)
  assert.equal((await get(false,fresh.context,'/canvas-1/versions')).status,409)
  assert.equal((await get(false,old.context,'/canvas-1/versions/1')).status,404)
  assert.equal((await get(true,fresh.context,'/'+p.id+'/versions/1')).status,404)
  // Neither format can silently cross families or take over an existing ID.
  assert.equal((await put(false,old.context,'canvas-1',1,raw)).status,422)
  assert.equal((await put(true,fresh.context,p.id,0,workshop)).status,422)
  assert.equal((await put(true,fresh.context,p.id,1,canvas(f,p.id,'other family'))).status,409)
  const mutations=[a=>{a.project.document.graph.nodes[0].action='model'},a=>{a.project.document.graph.nodes[0].kind='image';a.project.document.graph.nodes[0].image='data:image/png;base64,AAAA'},a=>{a.project.document.graph.nodes[0].text='api_key: synthetic-fixture'},a=>{a.works=[{}]}]
  for(const change of mutations){const invalid=JSON.parse(raw);change(invalid);assert.equal((await put(true,fresh.context,'canvas-1',1,JSON.stringify(invalid))).status,422)}
  const r=await Promise.all([put(true,fresh.context,'canvas-1',1,canvas(f,'canvas-1','并发甲')),put(true,fresh.context,'canvas-1',1,canvas(f,'canvas-1','并发乙'))])
  assert.deepEqual(r.map(x=>x.status).sort(),[201,409])
  const versions=await(await get(true,fresh.context,'/canvas-1/versions')).json();assert.deepEqual(versions.versions.map(v=>v.revision),[2,1])
  const original=f.readProjectArchive(await(await get(true,fresh.context,'/canvas-1/versions/1')).text()),copy=f.freshCanvasFromAccount(original);assert.equal(copy.nodes[0].text,'原创合成正文');assert.notEqual(copy.nodes[0].id,'a')
  canWrite=false;assert.equal((await put(true,fresh.context,'canvas-1',2,raw)).status,403);canWrite=true
  for(const other of [b,anotherTenant]){active=other;const own=await list(true);assert.deepEqual(own.projects,[]);assert.equal((await get(true,own.context,'/canvas-1/versions/1')).status,404);assert.equal((await get(true,fresh.context,'/canvas-1/versions/1')).status,409)}
  active=a;signedIn=false;assert.equal((await get(true,fresh.context,'/canvas-1/versions/1')).status,401)
  signedIn=true;assert.equal((await fetch(end,{headers:{'X-Studio-Project-Family':'unrecognized'}})).status,400)
  handler=createWebProjectRoutes({origin});assert.equal((await fetch(end,{headers:family(true)})).status,501)
 }finally{if(server){server.closeAllConnections();await new Promise(ok=>server.close(ok))};db?.close();fs.rmSync(dir,{recursive:true,force:true})}
})
