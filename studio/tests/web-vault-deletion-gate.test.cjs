'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{randomUUID}=require('node:crypto')
const {createAssetStore}=require('../web-asset-store.cjs'),{createSnapshot,checked}=require('../web-vault-snapshot.cjs'),{review,stageReviewed}=require('../web-vault-deletion-gate.cjs')
test('an older, intact vault with a subsequently deleted original or missing retirement cannot be staged; unaffected owner and independent restore persist',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'studio-retirements-')),p=k=>path.join(root,k),file=p('test.sqlite'),store=createAssetStore({filename:file});t.after(()=>{store.close();fs.rmSync(root,{recursive:true,force:true})})
 const a={environment:'b-test',region:'r',tenantId:'t',issuer:'https://fixture.invalid',clientId:'web',subject:'u_1'},b={...a,subject:'u_2'},id=randomUUID(),other=randomUUID(),raw=Buffer.from('原创自制');const add=(owner,id)=>store.save(owner,id,'自有文本.txt','text/plain',raw)
 add(a,id);add(b,id);await createSnapshot(file,p('old'));store.remove(a,id);add(a,other);store.remove(a,other);await createSnapshot(file,p('reference'));await createSnapshot(file,p('candidate'))
 const cli=require('node:child_process').spawnSync(process.execPath,[require.resolve('../web-vault-deletion-gate.cjs'),'compare',p('old'),p('reference')],{encoding:'utf8'});assert.equal(cli.status,2);assert.deepEqual(JSON.parse(cli.stdout),{status:'blocked-known-deletions',knownDeletions:2,missingMarkers:2,visibleDeletedOriginals:1});
 const old=await checked(p('old'));assert.deepEqual(await review(p('old'),p('reference')),{knownDeletions:2,missingMarkers:2,visibleDeletedOriginals:1,matched:false})
 await assert.rejects(()=>stageReviewed(p('old'),p('reference'),p('never'),true));assert(!fs.existsSync(p('never')))
 await assert.rejects(()=>review(p('reference'),p('reference')));await assert.rejects(()=>stageReviewed(p('candidate'),p('reference'),p('unconfirmed')));assert(!fs.existsSync(p('unconfirmed')))
 assert.deepEqual(await stageReviewed(p('candidate'),p('reference'),p('offline'),true),{status:'staged-offline-not-activated',knownDeletions:2})
 const copy=createAssetStore({filename:p('offline/studio-vault.sqlite')});try{assert.equal(copy.list(a).used,0);assert.deepEqual(Buffer.from(copy.read(b,id).body),raw);assert.throws(()=>copy.save(a,other,'自有文本.txt','text/plain',raw),e=>e.status===409)}finally{copy.close()}
 const report=JSON.parse(fs.readFileSync(p('offline/deletion-review.json'),'utf8'));assert.deepEqual(Object.keys(report),['format','version','status','checkedAt','candidateSha256','referenceSha256','knownDeletions']);assert.equal((await checked(p('old'))).v.sha256,old.v.sha256)
 await assert.rejects(()=>stageReviewed(p('candidate'),p('reference'),p('offline'),true))
})
