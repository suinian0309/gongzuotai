// Real localhost HTTP with server-owned synthetic session authority only.
// No cookies, existing credentials, production endpoints or model requests.
'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http')
const {PROFILE_PATH,createWebAccountRoutes}=require('../web-account-routes.cjs')
function site(n){return {environment:'b-test',region:'fixture-region-'+n,tenantId:'fixture-tenant-'+n,issuer:'https://fixture-'+n+'.invalid',clientId:'web-fixture-'+n}}
function binding(n,scopes=['profile','balance:read','usage:read']){
 return {...site(n),sessionRef:'fixture-session-'+n,generation:'generation-1',subject:'u_'+n,expiresAt:Date.now()+60000,
  groupId:n,allowedGroupIds:[n],scopes}
}
function providerData(b){
 return {binding:b,me:{code:0,data:{issuer:b.issuer,client_id:b.clientId,sub:b.subject,status:'active',group_id:b.groupId,
  name:'Fixture '+b.subject,email:'hidden-fixture@example.invalid',token:'fixture-token-not-a-credential'}},
  usage:{code:0,data:{billing_mode:'wallet',currency:'USD',balance:b.subject==='u_101'?'10.0001':'20.0002',requests:1,
   app_actual_cost:'0.123456789012345678',api_key:'fixture-secret-never-forward'}}}
}
async function fixture(t,{configured=true,timeoutMs=2000}={}){
 const A=binding(101),B=binding(102),C=binding(103,['profile'])
 const states=new Map([[A.sessionRef,A],[B.sessionRef,B],[C.sessionRef,C]])
 const assignments=[],sockets=new WeakMap(),agents=[]
 const counts={resolve:0,profile:0,current:0}
 let readProfile=async b=>providerData(b)
 const adapter={
  async resolveSession(req){
   counts.resolve++
   const ref=sockets.get(req.socket),value=states.get(ref)
   return value?{state:'authenticated',binding:value}:{state:'signed-out'}
  },
  async readProfile(b,options){counts.profile++;return readProfile(b,options)},
  async isSessionCurrent(b){
   counts.current++
   const current=states.get(b.sessionRef)
   return !!current&&current.generation===b.generation&&current.subject===b.subject&&current.expiresAt===b.expiresAt
  }
 }
 let route
 const server=http.createServer((req,res)=>void route(req,res))
 // Fixture only: the pre-assigned server-side connection context stands in
 // for the existing app's session middleware. No HTTP header/URL identity.
 server.on('connection',socket=>sockets.set(socket,assignments.shift()))
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
 const origin='http://127.0.0.1:'+server.address().port
 route=createWebAccountRoutes({origin,timeoutMs,...(configured?{sites:[site(101),site(102),site(103)],adapter}:{})})
 t.after(async()=>{for(const agent of agents)agent.destroy();server.closeAllConnections();await new Promise(ok=>server.close(ok))})
 function client(ref){
  assignments.push(ref)
  const agent=new http.Agent({keepAlive:true,maxSockets:1});agents.push(agent)
  return (path=PROFILE_PATH,headers={},method='GET')=>new Promise((resolve,reject)=>{
   const req=http.request(origin+path,{agent,method,headers:{Accept:'application/json','Sec-Fetch-Site':'same-origin','Sec-Fetch-Dest':'empty',...headers}},res=>{
    let raw='';res.setEncoding('utf8');res.on('data',v=>raw+=v);res.on('end',()=>resolve({code:res.statusCode,headers:res.headers,raw,body:JSON.parse(raw)}))
   });req.on('error',reject);req.end()
  })
 }
 return {A,B,C,states,counts,client,setProvider:f=>{readProfile=f}}
}
test('unregistered Web account route explicitly returns unavailable, not an anonymous account',async t=>{
 const f=await fixture(t,{configured:false}),request=f.client(undefined)
 const result=await request()
 assert.equal(result.code,501);assert.deepEqual(result.body,{version:1,state:'unavailable'})
 assert.equal(f.counts.resolve,0);assert.equal(f.counts.profile,0)
 assert.match(result.headers['cache-control'],/no-store/);assert.equal(result.headers['access-control-allow-origin'],undefined)
})
test('two independent synthetic sessions isolate region/tenant/group/account evidence; no secret forwarding; logout and expiry clear access',async t=>{
 const f=await fixture(t),alpha=f.client(f.A.sessionRef),beta=f.client(f.B.sessionRef)
 const a=await alpha(),b=await beta()
 assert.equal(a.code,200);assert.equal(b.code,200)
 assert.equal(a.body.account.name,'Fixture u_101');assert.equal(b.body.account.name,'Fixture u_102')
 assert.equal(a.body.account.balance,'10.0001');assert.equal(b.body.account.balance,'20.0002')
 assert.equal(a.body.account.appActualCost,'0.123456789012345678')
 for(const result of [a,b]){
  assert.match(result.headers['cache-control'],/private, no-store/)
  assert.equal(result.headers['set-cookie'],undefined)
  for(const s of ['token','fixture-secret','tenantId','fixture-region','sessionRef','group_id','example.invalid','client_id','issuer','subject'])assert(!result.raw.includes(s))
 }
 // Browser-supplied selectors have no identity authority, even for the same site.
 assert.equal((await alpha(PROFILE_PATH,{'x-user-id':'u_102'})).code,403)
 assert.equal((await alpha(PROFILE_PATH+'?user=u_102')).code,404)
 assert.equal((await alpha(PROFILE_PATH,{Authorization:'Bearer fixture'})).code,403)
 assert.equal((await alpha(PROFILE_PATH,{Origin:'https://different.invalid'})).code,403)
 assert.equal((await alpha(PROFILE_PATH,{'Sec-Fetch-Site':'cross-site'})).code,403)
 assert.equal((await alpha(PROFILE_PATH,{},'POST')).code,405)
 assert.equal(f.counts.profile,2,'invalid requests did not start profile provider')
 f.states.delete(f.A.sessionRef)
 const revoked=await alpha()
 assert.equal(revoked.code,401);assert.equal(revoked.body.state,'signed-out');assert(!('account' in revoked.body))
 assert.equal((await beta()).body.account.balance,'20.0002','other session unaffected')
 f.states.set(f.B.sessionRef,{...f.B,expiresAt:Date.now()-1})
 const expired=await beta()
 assert.equal(expired.code,401);assert.equal(expired.body.state,'expired');assert(!('account' in expired.body))
 const anonymous=f.client(undefined),noAccount=await anonymous()
 assert.equal(noAccount.code,401);assert(!('account' in noAccount.body))
})
test('profile-only consent does not expose usage/balance; mismatching raw binding, subject or group fails closed',async t=>{
 const f=await fixture(t),limited=f.client(f.C.sessionRef),alpha=f.client(f.A.sessionRef)
 const profile=await limited()
 assert.equal(profile.code,200);assert.deepEqual(Object.keys(profile.body.account).sort(),['expiresAt','name','signedIn'])
 f.setProvider(async b=>({...providerData(b),binding:f.B}))
 const crossBinding=await alpha()
 assert.equal(crossBinding.code,502);assert(!('account' in crossBinding.body))
 f.setProvider(async b=>{const data=providerData(b);data.me.data.sub=f.B.subject;return data})
 assert.equal((await alpha()).code,502)
 f.setProvider(async b=>{const data=providerData(b);data.usage.data.group_id=f.B.groupId;return data})
 assert.equal((await alpha()).code,502)
 f.setProvider(async b=>{const data=providerData(b);data.usage.data.balance=10.2;return data})
 assert.equal((await alpha()).code,502,'never convert imprecise currency numbers')
 f.states.set(f.A.sessionRef,{...f.A,issuer:'https://not-registered.invalid'})
 assert.equal((await alpha()).code,403)
})
test('revocation during an asynchronous profile read rejects late data and service timeouts are explicit',async t=>{
 const f=await fixture(t,{timeoutMs:120}),alpha=f.client(f.A.sessionRef)
 let began,release
 const started=new Promise(ok=>began=ok),gate=new Promise(ok=>release=ok)
 f.setProvider(async b=>{began();await gate;return providerData(b)})
 const pending=alpha();await started;f.states.delete(f.A.sessionRef);release()
 const late=await pending
 assert.equal(late.code,401);assert.equal(late.body.state,'signed-out');assert(!('account' in late.body))
 f.states.set(f.A.sessionRef,f.A)
 let aborted=false
 f.setProvider((_b,{signal})=>new Promise(()=>{signal.addEventListener('abort',()=>{aborted=true},{once:true})}))
 const timeout=await alpha()
 assert.equal(timeout.code,503);assert.deepEqual(timeout.body,{version:1,state:'service-error'})
 assert(aborted)
})
