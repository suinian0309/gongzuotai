'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process'),{once}=require('node:events'),{createHash}=require('node:crypto')
const {pack,verify}=require('../web-offline-release.cjs'),{validatePlan,checkAdapterContracts}=require('../web-production-preflight.cjs'),{siteFingerprint}=require('../web-grant-vault-contract.cjs')
const ROOT=path.resolve(__dirname,'../..')
const plan=()=>JSON.parse(fs.readFileSync(path.join(ROOT,'studio/web-deployment-plan.example.json'),'utf8'))
test('production preflight requires exact HTTPS contracts and independent trusted host/storage declarations, never runs adapters or claims ready',()=>{
 const good=plan(),seen=[]
 assert.equal(validatePlan(good).productionReady,false)
 for(const mutate of [
  p=>p.registration.origin='http://studio.example.invalid',
  p=>p.registration.callback='https://wrong.example.invalid/studio/identity/callback',
  p=>p.registration.authorizationEndpoint='https://wrong.example.invalid/authorize',
  p=>delete p.references.assetGrant,p=>delete p.references.backupRestoreEvidence,p=>delete p.references.credentialVaultReview,
  p=>p.registration.webAssets.registered=false,p=>p.registration.webProjects.registered=false,
  p=>p.registration.webCatalog.mediaQuote=true&&delete p.registration.webCatalog.mediaRead,
  p=>p.registration.clientId='desktop_public',
  p=>p.disabled.mediaInvoke=false,p=>p.disabled.syntheticDialogue=false,
  p=>p.registration.unexpectedCredential='synthetic-not-a-real-secret'
 ]){const bad=plan();mutate(bad);assert.throws(()=>validatePlan(bad))}
 const methods=ks=>Object.fromEntries(ks.map(k=>[k,()=>{seen.push(k);throw Error('Preflight invoked adapter')}]))
 const actual={vaultVerified:true,credentialVault:{version:1,siteKey:siteFingerprint(good.registration),encrypted:true,syntheticOnly:false,...methods(['get','list','create','compareAndSwap'])},authority:methods(['context','putAttempt','takeAttempt','commitSession','endSession','isSignedIn']),provider:methods(['redeem','discard']),adapter:methods(['resolveSession','isSessionCurrent','readProfile','readCatalog','authorizeProjects','authorizeAssets']),projectStore:methods(['list','versions','read','save','close']),assetStore:methods(['list','read','save','remove','close'])}
 const report=checkAdapterContracts(good,actual);assert.equal(report.productionReady,false);assert.equal(report.adapterEvidenceVerified,false);assert.equal(report.networkChecked,false);assert.deepEqual(seen,[])
 assert.throws(()=>checkAdapterContracts(good,{...actual,assetStore:{read(){}}}))
 const wrong={...actual,adapter:{...actual.adapter}};delete wrong.adapter.authorizeProjects;assert.throws(()=>checkAdapterContracts(good,wrong))
 assert.throws(()=>checkAdapterContracts(good,{...actual,credentialVault:{...actual.credentialVault,syntheticOnly:true}}));assert.throws(()=>checkAdapterContracts(good,{...actual,vaultVerified:false}));assert.deepEqual(seen,[])
})
const sha=b=>createHash('sha256').update(b).digest('hex')
function endpointDigest(){const p=path.join(ROOT,'studio','endpoint.json');return fs.existsSync(p)?sha(fs.readFileSync(p)):null}
async function launch(bundle,outer){
 const proc=spawn(process.execPath,[path.join(bundle,'launch.cjs'),'serve','0'],{cwd:outer,stdio:['ignore','pipe','pipe'],windowsHide:true})
 let stdout='',stderr=''
 const url=await new Promise((ok,no)=>{
  const timer=setTimeout(()=>no(Error('Local preview startup timed out')),15000)
  proc.stderr.on('data',b=>stderr+=b)
  proc.stdout.on('data',b=>{stdout+=b;const line=stdout.split(/\r?\n/)[0];if(stdout.includes('\n')){try{const v=JSON.parse(line);clearTimeout(timer);assert.equal(v.productionReady,false);ok(v.url)}catch(e){no(e)}}})
  proc.once('error',e=>{clearTimeout(timer);no(e)});proc.once('exit',c=>{clearTimeout(timer);no(Error('Preview exited '+c))})
 }).catch(e=>{proc.kill();throw e})
 assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/)
 return {url,close:async()=>{if(proc.exitCode===null){proc.kill();await once(proc,'exit')}}}
}
test('fresh signed-off source builds offline package, portable restart fails closed, integrity rejects incomplete and altered files',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'studio-offline-release-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const bundle=path.join(root,'fresh preview'),moved=path.join(root,'another folder'),before=endpointDigest()
 const initial=await pack(bundle,ROOT);assert.equal(endpointDigest(),before,'offline packaging may not modify existing endpoint configuration')
 assert.equal(initial.productionReady,false);assert.equal(initial.provider,false);assert.ok(initial.files.length>20)
 assert(!fs.existsSync(path.join(bundle,'node_modules')));assert(!fs.existsSync(path.join(bundle,'studio','endpoint.json')))
 assert(initial.files.every(x=>!/(?:\.db|\.sqlite|\.env|cookies|token\.json)$/i.test(x.path)))
 await fsp.rename(bundle,moved);assert.deepEqual(await verify(moved),initial)
 for(let i=0;i<2;i++){
  const service=await launch(moved,root)
  try{
   const get=p=>fetch(service.url+p,{redirect:'error'}),home=await get('/');assert.equal(home.status,200);assert((await home.text()).includes('离线预览包 · 未连接'))
   const csp=home.headers.get('content-security-policy');assert.match(csp,/connect-src 'self'/);assert(!csp.includes('https:'))
   const health=await (await get('/studio/health')).json();assert.equal(health.mode,'offline-preview');assert.equal(health.productionReady,false);assert.equal(health.provider,false);assert.equal(health.payment,false)
   for(const p of ['/studio/identity','/studio/identity/catalog','/studio/api/session/profile','/studio/api/session/catalog/status','/studio/api/session/catalog/groups','/studio/api/projects','/studio/api/assets','/studio/api/dialogue/status','/studio/api/media-lab/status']){
    const r=await get(p);assert.equal(r.status,501,p);assert.match(r.headers.get('cache-control'),/no-store/)
   }
   const canvas=await fetch(service.url+'/studio/api/projects',{headers:{'X-Studio-Project-Family':'canvas'}});assert.equal(canvas.status,501)
   const legacy=await fetch(service.url+'/studio/send',{method:'POST',headers:{'Content-Type':'application/json','Origin':service.url},body:'{}'});assert.equal(legacy.status,501)
   assert.equal((await get('/licenses/index.txt')).status,200);assert.equal((await get('/launch.cjs')).status,404);assert.equal((await get('/download/windows')).status,404)
  }finally{await service.close()}
 }
 const p=path.join(moved,'public','index.html'),original=await fsp.readFile(p);await fsp.writeFile(p,Buffer.concat([original,Buffer.from('\nchanged fixture')]))
 await assert.rejects(()=>verify(moved));await fsp.writeFile(p,original);await verify(moved)
 const unknown=path.join(moved,'unknown.txt');await fsp.writeFile(unknown,'unexpected');await assert.rejects(()=>verify(moved));await fsp.unlink(unknown)
 const manifest=path.join(moved,'manifest.json'),saved=await fsp.readFile(manifest);await fsp.unlink(manifest);await assert.rejects(()=>verify(moved));await fsp.writeFile(manifest,saved);await verify(moved)
})
