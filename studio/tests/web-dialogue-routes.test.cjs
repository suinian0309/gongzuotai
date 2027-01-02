'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),{randomUUID}=require('node:crypto')
const {createWebDialogueRoutes}=require('../web-dialogue-routes.cjs')
const site={environment:'b-test',region:'fixture',tenantId:'studio',issuer:'https://fixture.invalid',clientId:'fixture-web',webDialogue:{registered:true,synthetic:true}}
function binding(over={}){return {...site,sessionRef:'fixture-session',generation:'one',subject:'u_12',scopes:['profile'],expiresAt:Date.now()+600000,...over}}
async function fixture(registered=true){
 let routes,active=true,allow=true,b=binding(),checks=0
 const server=http.createServer((q,r)=>void routes(q,r));await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port
 routes=createWebDialogueRoutes(registered?{origin,sites:[site],adapter:{async resolveSession(){return active?{state:'authenticated',binding:b}:{state:'signed-out'}},async isSessionCurrent(){return active},async authorizeDialogue(v){checks++;return {binding:v,synthetic:allow}}}}:{origin})
 const get=()=>fetch(origin+'/studio/api/dialogue/status')
 const send=(context,turns,extra={},headers={})=>fetch(origin+'/studio/api/dialogue/reply',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify({version:1,context,requestId:randomUUID(),turns,...extra})})
 return {origin,get,send,active:v=>{active=v},allowed:v=>{allow=v},change:v=>{b=binding(v)},checks:()=>checks,close:()=>new Promise(ok=>server.close(ok))}
}
const turns=[{role:'user',text:'合成自有第一轮'},{role:'assistant',text:'手写确认'},{role:'user',text:'继续修改画面'}]
test('no registration or non-loopback/production registration stays closed',async()=>{
 const f=await fixture(false);try{assert.equal((await f.get()).status,501);assert.equal((await f.send(randomUUID(),turns)).status,501)}finally{await f.close()}
 assert.throws(()=>createWebDialogueRoutes({origin:'https://fixture.invalid',sites:[site],adapter:{resolveSession(){},isSessionCurrent(){},authorizeDialogue(){}}}))
 assert.throws(()=>createWebDialogueRoutes({origin:'http://127.0.0.1:45678',sites:[{...site,environment:'production'}],adapter:{resolveSession(){},isSessionCurrent(){},authorizeDialogue(){}}}))
})
test('local b-test status gives scoped expiring context; reply contains only structured synthetic text',async()=>{
 const f=await fixture();try{const status=await (await f.get()).json();assert.equal(status.kind,'synthetic-local');assert(status.expiresAt>Date.now())
 const r=await f.send(status.context,turns);assert.equal(r.status,200);const j=await r.json();assert.equal(j.kind,'synthetic-local');assert.equal(j.context,status.context);assert(j.text.includes('第二')||j.text.includes('第 2 轮'));assert(j.creatorDraft.includes(turns[2].text));assert(j.directorScript.startsWith('画面：'));assert.deepEqual(Object.keys(j),['version','state','kind','context','requestId','text','creatorDraft','directorScript']);assert(f.checks()>=3)
 assert.equal((await f.send(status.context,turns)).status,429)
 }finally{await f.close()}
})
test('wrong generation, revoked grant or session, different tenant and foreign origin deny',async()=>{
 const f=await fixture();try{const c=(await (await f.get()).json()).context
 assert.equal((await f.send(c,turns,{}, {Origin:'https://wrong.invalid'})).status,403)
 f.change({generation:'two'});assert.equal((await f.send(c,turns)).status,409)
 f.change({tenantId:'other'});assert.equal((await f.get()).status,403)
 f.change({});f.allowed(false);assert.equal((await f.get()).status,403)
 f.active(false);assert.equal((await f.get()).status,401)
 }finally{await f.close()}
})
test('unsupported role, externally selected target or malformed oversized text rejected without reply',async()=>{
 const f=await fixture();try{const c=(await(await f.get()).json()).context
 for(const [v,extra] of [[[{role:'assistant',text:'wrong'}],{}],[[{role:'user',text:'字'.repeat(2501)}],{}],[turns,{apiKey:'not accepted'}]])assert.equal((await f.send(c,v,extra)).status,400)
 }finally{await f.close()}
})
