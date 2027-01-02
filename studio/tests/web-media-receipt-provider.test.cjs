'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto')
const {createSub2ApiWebReceiptReader,WEB_RECEIPT_RELEASE_READY}=require('../sub2api-web-receipt-reader.cjs')
const {receiptFixture}=require('./web-media-receipt-tls-fixture.cjs')
const GROUPS='/studio/api/session/catalog/groups',receipt=(op,g=7)=>'/studio/api/session/tasks/receipt?groupId='+g+'&operationId='+op
const wait=()=>new Promise(ok=>setTimeout(ok,1050))
test('real TLS BFF: default closed; normal account/catalog grants cannot get old desktop or Web receipt',async t=>{
 const f=await receiptFixture();t.after(()=>f.close())
 assert.equal(WEB_RECEIPT_RELEASE_READY,false)
 for(const site of [{...f.site,synthetic:false},{...f.site,webReceiptFixture:false},{...f.site,environment:'production'},{...f.site,clientId:'gongzuotai'},{...f.site,scopes:['profile','models:read','media:read','media:quote']}]){
  assert.throws(()=>createSub2ApiWebReceiptReader({registration:site,authority:f.authority,ca:f.ca}))
 }
 assert.equal((await f.request(GROUPS)).status,501);assert.equal((await f.request(receipt(f.operationA))).status,501)
 f.state.mode='open';f.select('acct');assert.equal((await f.request(receipt(f.operationA))).status,501)
 f.select('cat');const cat=await f.request(GROUPS);assert.equal(cat.status,200);assert.equal(cat.body.data.mediaTasks,undefined);assert.equal(cat.body.data.mediaInvoke,false)
 assert.equal((await f.request(receipt(f.operationA))).status,501);assert.equal(f.state.taskReads,0);assert.equal(f.state.meReads,0)
 f.select('a');assert.equal((await f.request(receipt(f.desktopOperation,8))).status,403);assert.equal(f.state.taskReads,0)
 assert.equal((await f.request(receipt(f.desktopOperation),{headers:{Authorization:'Bearer fake'}})).status,403)
 assert.equal((await f.request(receipt(f.operationA),{method:'POST'})).status,405)
 await wait();assert.equal((await f.request(receipt(f.desktopOperation))).status,404);assert.equal(f.state.taskReads,1)
 assert.equal(f.state.posts,0);assert.equal(f.state.other,0)
})
test('same Web origination and group only; precise local receipt, no issuer details or token, isolated foreign op',async t=>{
 const f=await receiptFixture();t.after(()=>f.close());f.state.mode='open'
 const groups=await f.request(GROUPS);assert.equal(groups.body.data.mediaTasks,true);assert.equal(groups.body.data.mediaInvoke,false);assert.equal(groups.body.data.submissionAuthorized,false)
 const result=await f.request(receipt(f.operationA));assert.equal(result.status,200);assert.equal(result.body.data.prechargedAmount,'0.12345678');assert.equal(result.body.data.state,'review');assert.equal(result.body.data.automaticRetry,false)
 assert.deepEqual(Object.keys(result.body.data).sort(),['groupId','operationId','taskId','model','seconds','resolution','prechargedAmount','state','status','createdAt','automaticRetry'].sort())
 assert(!/fixture-private|output_url|provider_task_id|fixture-provider-private|grantRef|sessionRef|aat\./.test(result.raw));for(const token of f.tokens())assert(!result.raw.includes(token))
 assert.equal((await f.request(receipt(f.operationA))).status,429);assert.equal(f.state.taskReads,1)
 f.select('b');const wrong=await f.request(receipt(f.operationA));assert.equal(wrong.status,404);assert(!('data' in wrong.body))
 await wait();const own=await f.request(receipt(f.operationB));assert.equal(own.status,200);assert.equal(own.body.data.state,'settled');assert.equal(own.body.data.prechargedAmount,'1.23456789')
 assert.equal(f.state.taskReads,3);assert.deepEqual(f.state.seen.map(x=>x.sub),['u_11','u_12','u_12'])
 assert.equal(f.state.posts,0);assert.equal(f.state.other,0);assert.equal(f.state.wrong,0)
})
test('wrong issuer subject, withdrawn directory grant, wrong group, or invoke flag never reach original operation',async t=>{
 const f=await receiptFixture();t.after(()=>f.close());f.state.mode='open'
 for(const [fault,code] of [['wrong-me',403],['no-directory-scope',403],['wrong-group',502],['invoke',502]]){
  f.state.fault=fault;const r=await f.request(receipt(f.operationA));assert.equal(r.status,code,fault);assert(!('data' in r.body));await wait()
 }
 assert.equal(f.state.taskReads,0);assert.equal(f.state.posts,0)
})
test('404, 409, timeout, mismatch, unknown state and redirect cannot manufacture amount or retry; revocation discards late snapshot',async t=>{
 const f=await receiptFixture();t.after(()=>f.close());f.state.mode='open'
 assert.equal((await f.request(receipt(randomUUID()))).status,404);await wait()
 for(const [fault,code] of [['conflict',409],['mismatch',502],['unknown-state',502],['redirect',502],['timeout',502],['revoke-after',401]]){
  f.state.fault=fault;const before=f.state.taskReads,r=await f.request(receipt(f.operationA));assert.equal(r.status,code,fault);assert(!('data' in r.body));assert(!r.raw.includes('fixture-private'));assert.equal(f.state.taskReads,before+1,'each explicit request reads exact original at most once');await wait()
 }
 assert.equal(f.state.other,0,'no follow of redirect');assert.equal(f.state.posts,0)
})
test('untrusted CA and wrong grant binding fail before data; no alternative network target or key',async t=>{
 const f=await receiptFixture();t.after(()=>f.close());f.state.mode='open'
 const second=await receiptFixture();t.after(()=>second.close())
 const wrongTls=createSub2ApiWebReceiptReader({registration:f.site,authority:f.authority,ca:second.ca})
 await assert.rejects(wrongTls.readCatalog(f.a,{kind:'groups'},{signal:new AbortController().signal}));assert.equal(f.state.meReads,0)
 const swapped=createSub2ApiWebReceiptReader({registration:f.site,authority:{...f.authority,resolveSyntheticReceiptGrant:()=>f.authority.resolveSyntheticReceiptGrant(f.b)},ca:f.ca})
 await assert.rejects(swapped.readCatalog(f.a,{kind:'task',groupId:7,operationId:f.operationA},{signal:new AbortController().signal}));assert.equal(f.state.taskReads,0)
 await assert.rejects(f.reader.readCatalog(f.cat,{kind:'task',groupId:7,operationId:f.operationA},{signal:new AbortController().signal}));assert.equal(f.state.meReads,0)
})
