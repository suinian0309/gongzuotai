'use strict'
const {test}=require('node:test'), assert=require('node:assert/strict')
const {createWebIdentityRoutes,IDENTITY_PATH:PAGE,IDENTITY_START:START,IDENTITY_LOGOUT:END}=require('../web-identity-routes.cjs')
const {fixture}=require('./fixtures/web-identity-harness.cjs')
const prof='/studio/api/session/profile'
test('TLS entry → registered issuer → original callback → BFF projection; second jar and exit isolated',async t=>{
 const f=await fixture(t),a=await f.beginning(),b=await f.beginning()
 let x=await f.request(await f.authorize(a),'GET',a);assert.equal(x.code,303);assert.notEqual(a,x.cookie);assert.equal(x.headers.location,PAGE);const ac=x.cookie
 let y=await f.request(await f.authorize(b,'B'),'GET',b);assert.equal(y.code,303);const bc=y.cookie
 const read=async c=>f.request(f.origin+prof,'GET',c)
 assert.equal((await read(a)).code,401);assert.equal(JSON.parse((await read(ac)).body).account.name,'Fixture A')
 assert.equal(JSON.parse((await read(bc)).body).account.balance,'16.000100')
 assert.match((await f.request(f.origin+PAGE,'GET',ac)).body,/退出此会话/)
 assert.equal((await f.request(f.origin+END,'POST',ac,{Origin:f.origin})).code,303)
 assert.equal((await read(ac)).code,401);assert.equal((await read(bc)).code,200)
 f.state.now+=70000;assert.equal(JSON.parse((await read(bc)).body).state,'expired')
})
test('no registration or wrong method/origin has no identity side effect; no desktop callback registration',async t=>{
 const f=await fixture(t),c=await f.beginning()
 assert.equal((await f.request(f.origin+START,'GET',c)).code,405)
 assert.equal((await f.request(f.origin+START,'POST',c,{Origin:'https://other.invalid'})).code,403)
 assert.throws(()=>createWebIdentityRoutes({registration:{...f.site,callback:'http://127.0.0.1:48151/oauth/callback'},authority:f.authority,provider:f.provider}))
 assert.throws(()=>createWebIdentityRoutes({registration:{...f.site,scopes:['profile','inference:invoke']},authority:f.authority,provider:f.provider}))
 assert.throws(()=>createWebIdentityRoutes({registration:{...f.site,origin:'https://*.invalid',callback:'https://*.invalid/studio/identity/callback'},authority:f.authority,provider:f.provider}))
 f.disable();assert.equal((await f.request(f.origin+PAGE)).code,501);assert.equal(f.counts.redeems,0)
})
test('abandoned, expired or consumed attempts; wrong verified grant discarded; no projected profile',async t=>{
 const f=await fixture(t),a=await f.beginning(),b=await f.beginning();const u=await f.authorize(a)
 assert.equal((await f.request(u,'GET',b)).code,401)
 f.state.fault={tenantId:'different-fixture'};assert.equal((await f.request(u,'GET',a)).code,401);assert.equal(f.discarded.length,1)
 assert.equal((await f.request(u,'GET',a)).code,401);assert.equal(f.counts.redeems,1)
 f.state.fault=null;const later=await f.authorize(a);f.state.now+=300001;assert.equal((await f.request(later,'GET',a)).code,401)
 const denied=new URL(await f.authorize(b));denied.searchParams.delete('code');denied.searchParams.set('error','access_denied')
 assert.equal((await f.request(denied,'GET',b)).code,403)
 assert.equal((await f.request(f.origin+prof,'GET',a)).code,401)
})
test('sign-out during exchange prevents late callback from installing a session',async t=>{
 const f=await fixture(t),a=await f.beginning(),returnUrl=await f.authorize(a)
 const began=new Promise(r=>{f.state.began=r});let done;f.state.delay=new Promise(r=>{done=r})
 const cb=f.request(returnUrl,'GET',a);await began;assert.equal((await f.request(f.origin+END,'POST',a,{Origin:f.origin})).code,303)
 done();const result=await cb;assert.equal(result.code,409);assert.equal(result.cookie,undefined)
 assert.equal(f.discarded.length,1);assert.equal((await f.request(f.origin+prof,'GET',a)).code,401)
})


test('two separate site registrations do not share attempts, grants or BFF sessions',async t=>{
 const a=await fixture(t,{tenantId:'fixture-red'}),b=await fixture(t,{tenantId:'fixture-blue'})
 const ca=await a.beginning(),cb=await b.beginning(),ua=new URL(await a.authorize(ca))
 const wrong=new URL(ua.pathname+ua.search,b.origin)
 assert.equal((await b.request(wrong,'GET',cb)).code,401);assert.equal(b.counts.redeems,0)
 const good=await a.request(ua,'GET',ca);assert.equal(good.code,303)
 assert.equal((await b.request(b.origin+prof,'GET',good.cookie)).code,401)
 assert.equal((await a.request(a.origin+prof,'GET',good.cookie)).code,200)
})
