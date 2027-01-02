'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs'),{randomUUID}=require('node:crypto')
const {createAssetStore}=require('../web-asset-store.cjs'),{createProjectStore}=require('../web-project-store.cjs'),{createSnapshot,checked,restoreNew}=require('../web-vault-snapshot.cjs')
test('snapshot while WAL connections are open; restore original account-bound bytes to a new separate path; no existing DB is overwritten',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-owned-snapshot-')),live=path.join(dir,'synthetic.db'),snapshot=path.join(dir,'backup'),restore=path.join(dir,'restored'),id=randomUUID()
 const owner={environment:'b-test',region:'r',tenantId:'t',issuer:'https://fixture.invalid',clientId:'web',subject:'u_1'}
 let src,pr,dst,prRestored;try{src=createAssetStore({filename:live});pr=createProjectStore({filename:live,validateArchive:JSON.parse});const raw=Buffer.from('自制原文件，只用合成数据')
 const projectRaw=n=>JSON.stringify({format:'kejicode.studio.project',version:1,project:{id:'project-fixture',type:'gzh',title:'合成版本 '+n},works:[]});pr.save(owner,'project-fixture',0,projectRaw(1));pr.save(owner,'project-fixture',1,projectRaw(2));src.save(owner,id,'原创.txt','text/plain',raw);const v=await createSnapshot(live,snapshot);assert.equal(v.counts.studio_asset_v1,1);assert.equal(v.counts.studio_project_versions_v1,2)
 src.remove(owner,id);pr.save(owner,'project-fixture',2,projectRaw(3));assert.equal(src.list(owner).used,0);await checked(snapshot);await restoreNew(snapshot,restore);await assert.rejects(()=>restoreNew(snapshot,restore));await assert.rejects(()=>createSnapshot(live,snapshot))
 dst=createAssetStore({filename:path.join(restore,'studio-vault.sqlite')});prRestored=createProjectStore({filename:path.join(restore,'studio-vault.sqlite'),validateArchive:JSON.parse});assert.equal(prRestored.list(owner)[0].revision,2);assert.equal(pr.list(owner)[0].revision,3);assert.equal(JSON.parse(prRestored.read(owner,'project-fixture',1)).project.title,'合成版本 1');assert.deepEqual(Buffer.from(dst.read(owner,id).body),raw);assert.equal(dst.list({...owner,subject:'u_2'}).used,0)
 await assert.rejects(()=>createSnapshot(path.join(dir,'missing.db'),path.join(dir,'absent')));assert.equal(fs.existsSync(path.join(dir,'missing.db')),false)
 const m=path.join(snapshot,'manifest.json'),x=JSON.parse(fs.readFileSync(m));x.sha256='0'.repeat(64);fs.writeFileSync(m,JSON.stringify(x));await assert.rejects(()=>checked(snapshot));await assert.rejects(()=>restoreNew(snapshot,path.join(dir,'never')));assert(!fs.existsSync(path.join(dir,'never')))
 }finally{prRestored?.close();dst?.close();pr?.close();src?.close();fs.rmSync(dir,{recursive:true,force:true})}
})
