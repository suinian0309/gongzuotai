'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),{randomUUID}=require('node:crypto')
const path=require('node:path'),os=require('node:os'),fs=require('node:fs')
const {createAssetStore}=require('../web-asset-store.cjs'),{createWebAssetRoutes}=require('../web-asset-routes.cjs')
const site=t=>({environment:'b-test',region:'fixture',tenantId:t,issuer:'https://fixture.invalid',clientId:'test-web',webAssets:{registered:true}})
const binding=(t='one',who='u_1',generation='first')=>({...site(t),subject:who,sessionRef:who+'-'+generation,generation,expiresAt:Date.now()+600000,scopes:['profile']})
test('account file bytes + immutable replay, separate subject/tenant, quota, ownership and offline recovery',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-asset-')),name=path.join(dir,'test.db'),backup=path.join(dir,'restored.db')
 let db;try{db=createAssetStore({filename:name,maxBytesPerOwner:24,maxFiles:2});const a=binding(),b=binding('one','u_2'),c=binding('two'),id=randomUUID(),jpg=randomUUID(),txt=Buffer.from('original text')
 assert.equal(db.save(a,id,'剧本.txt','text/plain',txt).changed,true);assert.equal(db.save(a,id,'剧本.txt','text/plain',txt).changed,false)
 assert.throws(()=>db.save(a,id,'改名.txt','text/plain',txt),e=>e.status===409);assert.throws(()=>db.save(a,randomUUID(),'大.txt','text/plain',Buffer.alloc(16,'a')),e=>e.status===507)
 for(const wrong of [b,c]){assert.equal(db.list(wrong).used,0);assert.throws(()=>db.read(wrong,id),e=>e.status===404);assert.throws(()=>db.remove(wrong,id),e=>e.status===404)}
 for(const [fn,t,raw] of [['invalid.png','image/png',txt],['file.html','text/plain',txt],['../file.txt','text/plain',txt],['x.txt','text/plain',Buffer.from([255,254])]])assert.throws(()=>db.save(a,jpg,fn,t,raw),e=>e.status===422)
 db.close();db=null;fs.copyFileSync(name,backup);db=createAssetStore({filename:backup,maxBytesPerOwner:24,maxFiles:2});assert.deepEqual(Buffer.from(db.read(a,id).body),txt);db.remove(a,id);assert.equal(db.list(a).used,0);assert.throws(()=>db.save(a,id,'剧本.txt','text/plain',txt),e=>e.status===409);db.close();db=createAssetStore({filename:name});assert.equal(db.list(a).assets.length,1)
 }finally{db?.close();fs.rmSync(dir,{recursive:true,force:true})}
})
test('localhost binary HTTP: separate asset grant, explicit review, tenant context, safe attachment delivery and confirmed reclaim',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-asset-http-')),db=createAssetStore({filename:path.join(dir,'vault.db')});let srv
 try{const a=binding(),b=binding('two');let active=a,read=true,write=true,live=true,handler
 const adapter={resolveSession:async()=>({state:'authenticated',binding:active}),isSessionCurrent:async()=>live,authorizeAssets:async g=>({binding:g,read,write})}
 srv=http.createServer((q,s)=>handler(q,s));await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port,base=origin+'/studio/api/assets',id=randomUUID(),file=base+'/'+id
 assert.throws(()=>createWebAssetRoutes({origin,sites:[{...site('one'),webAssets:null,webProjects:{registered:true}}],adapter,store:db}));handler=createWebAssetRoutes({origin});assert.equal((await fetch(base)).status,501)
 handler=createWebAssetRoutes({origin,sites:[site('one'),site('two')],adapter,store:db})
 const directory=async()=>{const res=await fetch(base);assert.equal(res.status,200);return res.json()},d=await directory()
 const h={'X-Studio-Context':d.context,origin,'Content-Type':'text/plain','X-Studio-Own-File':'confirmed','X-Studio-Filename':encodeURIComponent('原创资产.txt')},body='owned synthetic test'
 const put=(headers=h)=>fetch(file,{method:'PUT',headers,body}),fileGet=headers=>fetch(file,{headers})
 assert.equal((await put({...h,'X-Studio-Own-File':'no'})).status,428);assert.equal((await put({...h,origin:'https://wrong.invalid'})).status,403)
 let response=await put();assert.equal(response.status,201);assert.equal((await response.json()).asset.name,'原创资产.txt');assert.equal((await put()).status,200);assert.equal((await directory()).used,Buffer.byteLength(body))
 active=b;const other=await directory();assert.equal(other.assets.length,0);assert.equal((await fileGet(h)).status,409);assert.equal((await fileGet({'X-Studio-Context':other.context})).status,404);active=a
 response=await fileGet(h);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'application/octet-stream');assert.match(response.headers.get('content-disposition'),/^attachment;/);assert.equal(response.headers.get('x-content-type-options'),'nosniff');assert.equal(await response.text(),body)
 write=false;assert.equal((await put()).status,403);write=true;read=false;assert.equal((await fileGet(h)).status,403);read=true;live=false;assert.equal((await fileGet(h)).status,401);live=true
 assert.equal((await fetch(file,{method:'DELETE',headers:h})).status,428);assert.equal((await fetch(file,{method:'DELETE',headers:{...h,'X-Studio-Remove':id}})).status,200);assert.equal((await directory()).used,0)
 }finally{if(srv){srv.closeAllConnections();await new Promise(resolve=>srv.close(resolve))}db.close();fs.rmSync(dir,{recursive:true,force:true})}
})
