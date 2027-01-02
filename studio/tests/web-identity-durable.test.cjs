'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {execFileSync,spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path')
const {fixture}=require('./fixtures/web-identity-harness.cjs')
const {openSyntheticWebIdentity}=require('../web-identity-synthetic-store.cjs')
const {IDENTITY_PATH:PAGE,IDENTITY_LOGOUT:END}=require('../web-identity-routes.cjs')
const prof='/studio/api/session/profile'
const lookup=(f,c)=>f.request(f.origin+prof,'GET',c)
const resolve=(f,c)=>f.adapter.resolveSession({headers:{cookie:c}})
const login=async(f,c,choice='A')=>{const r=await f.request(await f.authorize(c,choice),'GET',c);assert.equal(r.code,303);assert.notEqual(r.cookie,c);return r.cookie}
test('restart the same first-party TLS routes before callback and after authorization; exact old cookie retired, separate process verifies persisted binding',async t=>{
 const f=await fixture(t,{durable:true}),a=await f.beginning(),b=await f.beginning(),ret=await f.authorize(a)
 assert.equal(f.store.stats().attempts,1);f.restartStore()
 const unrelated=await f.request(ret,'GET',b);assert.equal(unrelated.code,401);assert.equal(f.store.stats().attempts,1)
 const response=await f.request(ret,'GET',a);assert.equal(response.code,303);const ac=response.cookie
 f.restartStore();assert.equal((await f.request(ret,'GET',a)).code,401);assert.equal((await lookup(f,a)).code,401)
 assert.equal(JSON.parse((await lookup(f,ac)).body).account.balance,'21.123400')
 const bc=await login(f,b,'B');assert.equal(JSON.parse((await lookup(f,bc)).body).account.balance,'16.000100')
 // A fresh Node process, exact same DB + registration, no shared JS maps.
 // The ephemeral fixture cookie goes through stdin only; stdout emits no identifier.
 const script=`const fs=require('node:fs'),assert=require('node:assert/strict'),{openSyntheticWebIdentity}=require(${JSON.stringify(path.join(__dirname,'../web-identity-synthetic-store.cjs'))});const {registration,directory,cookie,now}=JSON.parse(fs.readFileSync(0,'utf8'));const store=openSyntheticWebIdentity({mode:'synthetic-loopback',registration,directory,clock:()=>now,readProfile(){throw Error('not called')}});assert.equal(store.adapter.resolveSession({headers:{cookie}}).state,'authenticated');assert.equal(store.stats().sessions,2);store.close();process.stdout.write('ok')`
 assert.equal(execFileSync(process.execPath,['-e',script],{input:JSON.stringify({registration:f.site,directory:f.storeDir,cookie:ac,now:f.state.now}),encoding:'utf8'}),'ok')
 // The high-entropy session cookie value is never stored verbatim.
 assert.equal(fs.readFileSync(path.join(f.storeDir,'web-identity.sqlite')).includes(Buffer.from(ac.split('=')[1])),false)
 assert.equal(f.store.stats().attempts,0)
})
test('durable sign-out and generation-scoped revocation; failed cleanup survives restart and affects only matching browser',async t=>{
 const f=await fixture(t,{durable:true}),a=await login(f,await f.beginning()),b=await login(f,await f.beginning(),'B')
 const bound=resolve(f,a).binding,other=resolve(f,b).binding
 assert.equal(f.store.revokeSession(bound.sessionRef,other.generation),false)
 assert.equal(f.store.revokeSession(bound.sessionRef,bound.generation),true)
 assert.equal(f.store.revokeSession(bound.sessionRef,bound.generation),false)
 f.state.discardFails=true;assert.deepEqual(await f.provider.drain(),{completed:0,failed:1});f.restartStore()
 assert.equal((await lookup(f,a)).code,401);assert.equal((await lookup(f,b)).code,200)
 assert.equal(f.store.stats().cleanup,1);f.state.discardFails=false
 assert.deepEqual(await f.provider.drain(),{completed:1,failed:0});assert.equal(f.discarded.length,1)
 assert.deepEqual(await f.provider.drain(),{completed:0,failed:0})
 const out=await f.request(f.origin+END,'POST',b,{Origin:f.origin});assert.equal(out.code,303);assert.match(out.headers['set-cookie'][0],/Max-Age=0/)
 f.restartStore();assert.equal((await lookup(f,b)).code,401);assert.deepEqual(await f.provider.drain(),{completed:1,failed:0});assert.equal(f.discarded.length,2)
})
test('consumed callback racing logout and slow profile read cannot restore or display late session',async t=>{
 const f=await fixture(t,{durable:true}),a=await f.beginning(),cb=await f.authorize(a)
 const began=new Promise(r=>{f.state.began=r});let release;f.state.delay=new Promise(r=>{release=r})
 const pending=f.request(cb,'GET',a);await began
 assert.equal((await f.request(f.origin+END,'POST',a,{Origin:f.origin})).code,303);assert.equal(f.store.stats().attempts,0)
 release();assert.equal((await pending).code,409);f.state.delay=undefined;assert.equal(f.discarded.length,1)
 f.restartStore();assert.equal((await f.request(cb,'GET',a)).code,401);assert.equal((await lookup(f,a)).code,401)
 const c=await login(f,await f.beginning());const reading=new Promise(r=>{f.state.readBegan=r});let end;f.state.readDelay=new Promise(r=>{end=r})
 const read=lookup(f,c);await reading;const bound=resolve(f,c).binding;assert.equal(f.store.revokeSession(bound.sessionRef,bound.generation),true);end()
 assert.equal((await read).code,401);f.restartStore();assert.equal((await lookup(f,c)).code,401)
})
test('attempt quota, expiry, registration pin and default fail-closed',async t=>{
 const f=await fixture(t,{durable:true,maxAttempts:2}),a=await f.beginning();const cb=await f.authorize(a);await f.authorize(a)
 assert.equal((await f.start(a)).code,409);f.restartStore();assert.equal((await f.start(a)).code,409)
 f.state.now+=300001;assert.equal((await f.request(cb,'GET',a)).code,401);assert.equal(f.store.stats().attempts,0)
 const c=await login(f,a);f.state.now+=70000;assert.equal(JSON.parse((await lookup(f,c)).body).state,'expired')
 f.restartStore();assert.equal((await lookup(f,c)).code,401);assert.equal(f.store.stats().cleanup,1)
 assert.deepEqual(await f.provider.drain(),{completed:1,failed:0})
 const options={mode:'synthetic-loopback',registration:f.site,directory:f.storeDir,readProfile(){throw Error('unused')}}
 assert.throws(()=>openSyntheticWebIdentity({...options,mode:'production'}))
 assert.throws(()=>openSyntheticWebIdentity({...options,registration:{...f.site,synthetic:false}}))
 assert.throws(()=>openSyntheticWebIdentity({...options,registration:{...f.site,tenantId:'different-fixture'}}),/different synthetic registration/)
 assert.throws(()=>openSyntheticWebIdentity({...options,registration:{...f.site,issuer:'https://example.invalid:443'}}))
 f.disable();assert.equal((await f.request(f.origin+PAGE)).code,501)
})
test('staged fixture grant after consumed callback remains durable until abandoned; cleanup is retryable',async t=>{
 const f=await fixture(t,{durable:true}),a=await f.beginning(),cb=new URL(await f.authorize(a)),site={...f.site,host:new URL(f.origin).host}
 // Drive only the trusted fixture host operations at their handoff boundary.
 const req={headers:{cookie:a}},ctx=f.authority.context(req,{}, {site,bootstrap:false}),attempt=f.authority.takeAttempt({...ctx,state:cb.searchParams.get('state')},{site})
 assert.ok(attempt)
 await f.provider.redeem({site,code:cb.searchParams.get('code'),verifier:attempt.verifier,scopes:attempt.scopes})
 assert.equal(f.store.stats().cleanup,1);f.restartStore();assert.equal((await f.request(cb,'GET',a)).code,401)
 assert.deepEqual(await f.provider.drain(),{completed:0,failed:0});f.state.now+=35001
 assert.deepEqual(await f.provider.drain(),{completed:1,failed:0});assert.equal(f.store.stats().cleanup,0);assert.equal((await lookup(f,a)).code,401)
})

test('two independent SQLite processes can consume one matching callback state only once',async t=>{
 const f=await fixture(t,{durable:true}),a=await f.beginning(),cb=new URL(await f.authorize(a)),site={...f.site,host:new URL(f.origin).host}
 const b=f.authority.context({headers:{cookie:a}},{},{site,bootstrap:false})
 const input=JSON.stringify({registration:f.site,directory:f.storeDir,state:cb.searchParams.get('state'),b,now:f.state.now,site})
 const script=`const fs=require('node:fs'),{openSyntheticWebIdentity}=require(${JSON.stringify(path.join(__dirname,'../web-identity-synthetic-store.cjs'))});const x=JSON.parse(fs.readFileSync(0,'utf8')),db=openSyntheticWebIdentity({mode:'synthetic-loopback',registration:x.registration,directory:x.directory,clock:()=>x.now,readProfile(){}});const hit=db.authority.takeAttempt({...x.b,state:x.state},{site:x.site});db.close();process.stdout.write(hit?'1':'0')`
 const claimant=()=>new Promise((ok,reject)=>{const child=spawn(process.execPath,['-e',script],{stdio:['pipe','pipe','ignore']});let out='';child.stdout.on('data',c=>out+=c);child.on('error',reject);child.on('close',code=>code===0?ok(out):reject(Error('Fixture claimant failed')));child.stdin.end(input)})
 assert.deepEqual((await Promise.all([claimant(),claimant()])).sort(),['0','1'])
 assert.equal(f.store.stats().attempts,0);assert.equal((await f.request(cb,'GET',a)).code,401);assert.equal(f.counts.redeems,0)
})
