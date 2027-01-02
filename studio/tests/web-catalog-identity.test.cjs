'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),{fixture,prof,cat,root,groupId,model,catalogClient}=require('./fixtures/web-catalog-identity-harness.cjs')
const {disabledCatalogIdentityRoutes}=require('../web-catalog-identity.cjs')
const statusPath=cat+'status',groups=cat+'groups',models=cat+'models?groupId='+groupId,spec=cat+'spec?groupId='+groupId+'&modelId='+model,quote=cat+'quote?groupId='+groupId+'&modelId='+model+'&seconds=4&resolution=720p'
test('separate catalog consent grants new fixed local models route and precise quote; account grant stays unchanged',async t=>{
 const f=await fixture(t);assert.equal((await f.studio(root+'/catalog')).code,401);assert.equal(JSON.parse((await f.studio(statusPath)).body).state,'signed-out');const a=await f.login();assert.equal(JSON.parse((await f.studio(statusPath,'GET',a)).body).state,'grant-required');assert.equal((await f.studio(prof,'GET',a)).code,200);assert.equal((await f.studio(groups,'GET',a)).code,403);assert.equal(f.counts.catalogToken,0)
 assert.match((await f.studio(root,'GET',a)).body,/单独授权目录与报价/);assert.match((await f.studio(root+'/catalog','GET',a)).body,/不会提交生成、创建Key、扣费或读取钱包/)
 const r=await f.authorize(a);assert.equal(r.code,303);assert.equal(r.cookie,undefined);assert.equal(f.catalog.stats().grants,1);const status=JSON.parse((await f.studio(statusPath,'GET',a)).body);assert.equal(status.state,'granted');assert.ok(status.expiresAt>f.state.now);assert.equal(f.counts.catalogReads.length,0)
 const g=JSON.parse((await f.studio(groups,'GET',a)).body);assert.equal(g.data.groups[0].groupId,7);assert.equal(g.data.mediaQuote,true);assert.equal(g.data.mediaInvoke,false)
 const m=JSON.parse((await f.studio(models,'GET',a)).body);assert.deepEqual(m.data.models,[model]);assert.equal(JSON.parse((await f.studio(spec,'GET',a)).body).data.maxSeconds,45)
 const q=JSON.parse((await f.studio(quote,'GET',a)).body);assert.equal(q.data.amount,'0.12345678');assert.equal(q.data.submissionAuthorized,false)
 assert.equal((await f.studio(cat+'models?groupId=8','GET',a)).code,403);assert.equal((await f.studio(quote.replace('seconds=4','seconds=90'),'GET',a)).code,400)
 assert.equal((await f.studio('/studio/api/session/tasks/receipt?groupId=7&operationId=11111111-2222-4333-8444-555555555555','GET',a)).code,501)
 assert.equal(f.counts.accountToken,1);assert.equal(f.counts.catalogToken,1);assert.deepEqual(f.counts.unexpected,[])
 f.mount();assert.equal((await f.studio(quote,'GET',a)).code,200);assert.equal(f.counts.catalogToken,1);assert.equal(JSON.parse((await f.studio(prof,'GET',a)).body).account.balance,'25.00000000')
 assert.equal((await f.studio(root+'/catalog/logout','POST',a)).code,303);assert.equal((await f.studio(groups,'GET',a)).code,403);assert.equal((await f.studio(prof,'GET',a)).code,200);assert.equal(f.catalogProvider.stats().active,0);assert.equal(JSON.parse((await f.studio(statusPath,'GET',a)).body).state,'grant-required');f.state.failRevoke=true;assert.ok((await f.catalog.retryCleanup()).failed>=1)
 f.mount();f.state.failRevoke=false;assert.equal((await f.catalog.retryCleanup()).completed,1);assert.equal(f.counts.revokes.filter(x=>x===catalogClient).length,1)
})
test('cross-subject, cross-session, changed group, scope and issuer cannot install a catalog grant',async t=>{
 const f=await fixture(t),a=await f.login(),other=await f.login('B'),same=await f.login()
 let r=await f.authorize(a,'B');assert.equal(r.code,401);assert.equal(f.catalog.stats().grants,0)
 const callback=await f.auth(a,'catalog');assert.equal((await f.request(callback,'GET',same)).code,401);assert.equal((await f.request(callback,'GET',other)).code,401);assert.equal((await f.request(callback,'GET',a)).code,303);assert.equal((await f.request(callback,'GET',a)).code,401)
 assert.equal((await f.studio(groups,'GET',same)).code,403);assert.equal((await f.studio(groups,'GET',other)).code,403);assert.equal((await f.studio(groups,'GET',a)).code,200)
 f.state.wrongGroup=true;assert.equal((await f.authorize(same)).code,503);f.state.wrongGroup=false;f.state.extraScope=true;assert.equal((await f.authorize(same)).code,503);f.state.extraScope=false;f.state.wrongIssuer=true;assert.equal((await f.authorize(same)).code,503);f.state.wrongIssuer=false
 assert.equal((await f.studio(prof,'GET',same)).code,200);assert.equal((await f.studio(groups,'GET',same)).code,403);assert.equal(f.catalog.stats().grants,1);assert.deepEqual(f.counts.unexpected,[])
})
test('account logout retires separate grant, prevents stale callback in flight; catalog expiry does not end account',async t=>{
 const f=await fixture(t),a=await f.login(),b=await f.login('B');assert.equal((await f.authorize(a)).code,303)
 f.state.now+=121000;assert.equal((await f.studio(groups,'GET',a)).code,403);assert.equal((await f.studio(prof,'GET',a)).code,200);assert.equal((await f.catalog.retryCleanup()).completed,1)
 const callback=await f.auth(a,'catalog');let release;const began=new Promise(r=>{f.state.began=r});f.state.delay=new Promise(r=>{release=r});const pending=f.request(callback,'GET',a);await began
 assert.equal((await f.studio(root+'/logout','POST',a)).code,303);release();const result=await pending;assert.equal(result.code,409);f.state.delay=null
 assert.equal((await f.studio(groups,'GET',a)).code,401);assert.equal((await f.studio(prof,'GET',a)).code,401);assert.equal((await f.studio(prof,'GET',b)).code,200);assert.equal(f.catalog.stats().grants,0)
 assert.equal((await f.authorize(b,'B')).code,303);assert.equal((await f.studio(root+'/logout','POST',b)).code,303);assert.equal(f.catalog.stats().grants,0);assert.equal(f.catalogProvider.stats().active,0);assert.ok((await f.catalog.retryCleanup()).completed>=1)
})
test('fixed new models path rejects server attempt to advertise old generic gateway; no-registration catalog routes 501',async t=>{
 const f=await fixture(t),a=await f.login();assert.equal((await f.authorize(a)).code,303);f.state.wrongPath=true;const r=await f.studio(models,'GET',a);assert.notEqual(r.code,200);assert.deepEqual(f.counts.catalogReads,['groups']);assert.deepEqual(f.counts.unexpected,[])
 const req={url:root+'/catalog'},res={setHeader(){},end(s){this.body=s}};assert.equal(await disabledCatalogIdentityRoutes()(req,res),true);assert.equal(res.statusCode,501)
})
