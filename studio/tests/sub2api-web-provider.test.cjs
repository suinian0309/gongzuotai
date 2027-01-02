'use strict'
// Emulates only the documented candidate contract over local ephemeral TLS.
// There is no actual Sub2API site, actual account, key or network dependency.
const {test}=require('node:test'),assert=require('node:assert/strict'),https=require('node:https'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {randomBytes,createHash}=require('node:crypto'),{execFileSync,spawn}=require('node:child_process')
const {createSub2ApiWebProvider}=require('../sub2api-web-provider.cjs'),{openSyntheticWebIdentity}=require('../web-identity-synthetic-store.cjs')
const {createWebIdentityRoutes,IDENTITY_PATH:PAGE,IDENTITY_START:START,IDENTITY_CALLBACK:CB,IDENTITY_LOGOUT:END}=require('../web-identity-routes.cjs')
const {createWebAccountRoutes}=require('../web-account-routes.cjs')
const {fixtureLookup}=require('../web-identity-fixture-net.cjs')
const {openSyntheticEncryptedGrantVault}=require('../web-grant-vault-synthetic.cjs')
const rand=()=>randomBytes(32).toString('base64url'),hash=s=>createHash('sha256').update(s,'ascii').digest('base64url')
const prof='/studio/api/session/profile',scopes='balance:read profile usage:read',scopeList=scopes.split(' ')
async function fixture(t,{dns=false,encrypted=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-provider-'));let store,vault;t.after(()=>{store?.close();vault?.close();fs.rmSync(dir,{recursive:true,force:true})})
 const k=path.join(dir,'key'),c=path.join(dir,'cert'),ca=path.join(dir,'ca'),cak=path.join(dir,'cak'),csr=path.join(dir,'csr'),ext=path.join(dir,'ext');const run=(...a)=>execFileSync('openssl',a,{stdio:'ignore'})
 run('req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=Ephemeral provider test CA','-addext','basicConstraints=critical,CA:TRUE','-keyout',cak,'-out',ca)
 run('req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=Loopback provider test','-keyout',k,'-out',csr)
 fs.writeFileSync(ext,'subjectAltName=IP:127.0.0.1,DNS:localhost,DNS:studio.fixture.test,DNS:issuer.fixture.test\nextendedKeyUsage=serverAuth\nbasicConstraints=critical,CA:FALSE\n');run('x509','-req','-in',csr,'-CA',ca,'-CAkey',cak,'-CAcreateserial','-days','1','-extfile',ext,'-out',c)
 const cert={key:fs.readFileSync(k),cert:fs.readFileSync(c)},trust=fs.readFileSync(ca)
 async function listen(fn,hostname='127.0.0.1'){const server=https.createServer(cert,(req,res)=>{Promise.resolve(fn(req,res)).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end()})});await new Promise((ok,err)=>server.listen(0,'127.0.0.1',ok).once('error',err));t.after(()=>new Promise(ok=>{server.close(ok);server.closeAllConnections()}));return `https://${hostname}:${server.address().port}`}
 const secret=rand(),client='studio-web-fixture',basic='Basic '+Buffer.from(client+':'+secret).toString('base64'),codes=new Map(),tokens=new Map(),state={now:Date.now(),fault:null,failRevoke:false,redirect:false,meFault:null},counts={tokens:0,me:0,usage:0,revoke:0,wrong:0,redirect:0}
 const send=(res,status,value)=>res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(value))
 const envelope=data=>({code:0,message:'success',data}),denied=res=>send(res,401,{error:'invalid_client'})
 const form=async req=>{let raw='';for await(const chunk of req)raw+=chunk;return new URLSearchParams(raw)}
 const keys=(p,wanted)=>[...p.keys()].sort().join(',')===[...wanted].sort().join(',')
 const redirected=await listen((req,res)=>{counts.redirect++;send(res,500,{})})
 let reg,route,bff,provider,wrapped
 const issuer=await listen(async(req,res)=>{const url=new URL(req.url,issuer)
  if(url.pathname==='/app-oauth/authorize'&&req.method==='GET'){
   const q=url.searchParams;if(!keys(q,['client_id','response_type','redirect_uri','state','scope','code_challenge_method','code_challenge'])||q.get('client_id')!==client||q.get('response_type')!=='code'||q.get('code_challenge_method')!=='S256'||q.get('scope')!==scopes||q.get('redirect_uri')!==reg.callback){counts.wrong++;return send(res,400,{})}
   const code=rand();codes.set(code,{challenge:q.get('code_challenge'),subject:req.headers.cookie==='choose=other'?'u_13':'u_12'});const dest=new URL(reg.callback);dest.search=new URLSearchParams({code,state:q.get('state'),iss:issuer}).toString();return res.writeHead(303,{Location:dest.href}).end()
  }
  if(req.headers.origin||req.headers.cookie||req.headers['x-kejicode-group']||url.search){counts.wrong++;return send(res,400,{})}
  if(url.pathname==='/api/v1/app-oauth/token'&&req.method==='POST'){
   counts.tokens++;if(req.headers.authorization!==basic||req.headers['content-type']!=='application/x-www-form-urlencoded'){counts.wrong++;return denied(res)}
   const f=await form(req),row=codes.get(f.get('code'));codes.delete(f.get('code'))
   if(!keys(f,['grant_type','code','redirect_uri','code_verifier'])||f.get('grant_type')!=='authorization_code'||f.get('redirect_uri')!==reg.callback||!row||hash(f.get('code_verifier'))!==row.challenge){counts.wrong++;return send(res,400,{error:'invalid_grant'})}
   if(state.redirect)return res.writeHead(302,{Location:redirected+'/elsewhere'}).end()
   const token='aat.'+rand();tokens.set(token,{subject:row.subject,expiresAt:state.now+900000,revoked:false})
   return send(res,200,{access_token:token,token_type:'Bearer',expires_in:900,scope:scopes,...state.fault})
  }
  if(url.pathname==='/api/v1/app-oauth/revoke'&&req.method==='POST'){
   counts.revoke++;const f=await form(req);if(req.headers.authorization!==basic||req.headers['content-type']!=='application/x-www-form-urlencoded'||!keys(f,['token'])){counts.wrong++;return denied(res)}
   if(state.failRevoke)return send(res,503,{error:'synthetic_unavailable'});const row=tokens.get(f.get('token'));if(row)row.revoked=true;return send(res,200,{})
  }
  if(req.method==='GET'&&['/api/v1/app-oauth/me','/api/v1/app-oauth/usage'].includes(url.pathname)){
   const token=req.headers.authorization?.match(/^Bearer (aat\.[A-Za-z0-9_-]{43})$/)?.[1],row=tokens.get(token)
   if(!row||row.revoked||row.expiresAt<=state.now)return denied(res)
   if(url.pathname.endsWith('/me')){counts.me++;if(state.meDelay){state.meBegan?.();await state.meDelay}return send(res,200,envelope({issuer,client_id:client,status:'active',sub:row.subject,name:row.subject==='u_12'?'Fixture A':'Fixture B',...state.meFault}))}
   counts.usage++;if(state.revokeOnUsage)row.revoked=true
   return send(res,200,envelope({currency:'USD',billing_mode:'wallet',balance:row.subject==='u_12'?'21.123400':'16.000100',requests:3,app_actual_cost:'0.00012345',...state.usageFault}))
  }
  counts.wrong++;send(res,404,{})
 },dns?'issuer.fixture.test':'localhost')
 const origin=await listen(async(req,res)=>{if(await route(req,res))return;if(req.url===prof)return bff(req,res);res.writeHead(404).end()},dns?'studio.fixture.test':'127.0.0.1')
 reg={origin,callback:origin+CB,environment:'b-test',region:'fixture-region',tenantId:'fixture-tenant',issuer,clientId:client,clientType:'web',sub2apiClientType:'web_confidential',registrationVerified:true,authorizationEndpoint:issuer+'/app-oauth/authorize',scopes:scopeList,synthetic:true}
 const dbDir=path.join(dir,'authority'),vaultDir=path.join(dir,'vault'),vaultKey=encrypted?randomBytes(32):undefined;fs.mkdirSync(dbDir,{mode:0o700});if(encrypted)fs.mkdirSync(vaultDir,{mode:0o700})
 function mount({replaceProvider=false}={}){
  if(store)store.close()
  if(!provider||replaceProvider){if(vault)vault.close();if(encrypted)vault=openSyntheticEncryptedGrantVault({mode:'synthetic-encrypted-loopback',registration:reg,directory:vaultDir,keyId:'fixture-v1',key:vaultKey});provider=createSub2ApiWebProvider({registration:reg,clientSecret:secret,ca:trust,clock:()=>state.now,...(vault?{credentialVault:vault}:{})})}
  store=openSyntheticWebIdentity({mode:'synthetic-loopback',registration:reg,directory:dbDir,clock:()=>state.now,readProfile:provider.readProfile,grantAvailable:provider.isGrantCurrent,bindGrant:provider.bindGrant,retireGrant:provider.retireGrant})
  wrapped=store.wrapProvider(provider);route=createWebIdentityRoutes({registration:reg,authority:store.authority,provider:wrapped,clock:()=>state.now});bff=createWebAccountRoutes({origin,sites:[reg],adapter:store.adapter})
 }
 mount()
 function request(url,method='GET',cookie,headers={}){return new Promise((ok,err)=>{const req=https.request(url,{method,family:4,ca:trust,agent:false,...(new URL(url).hostname.endsWith('.fixture.test')?{lookup:fixtureLookup}:{}),headers:{...(cookie?{Cookie:cookie}:{}),...headers}},res=>{let body='';res.on('data',part=>body+=part);res.on('end',()=>ok({code:res.statusCode,body,headers:res.headers,cookie:res.headers['set-cookie']?.[0]?.split(';')[0]}))});req.on('error',err);req.end()})}
 async function login(choice='A'){const root=await request(origin+PAGE),initial=root.cookie;assert.equal(root.code,200);const start=await request(origin+START,'POST',initial,{Origin:origin});assert.equal(start.code,303);const auth=await request(start.headers.location,'GET',choice==='B'?'choose=other':'choose=one');assert.equal(auth.code,303);return {initial,callback:auth.headers.location,result:await request(auth.headers.location,'GET',initial)}}
 async function directGrant(){const verifier=rand(),u=new URL(reg.authorizationEndpoint);u.search=new URLSearchParams({client_id:client,response_type:'code',redirect_uri:reg.callback,state:rand(),scope:scopes,code_challenge_method:'S256',code_challenge:hash(verifier)}).toString();const auth=await request(u);assert.equal(auth.code,303);return {code:new URL(auth.headers.location).searchParams.get('code'),verifier,site:reg,scopes:scopeList}}
 return {origin,issuer,reg,secret,trust,state,counts,tokens,request,login,directGrant,mount,get provider(){return provider},get wrapped(){return wrapped},get store(){return store},get vault(){return vault},vaultDir,dbDir,vaultKey,disable(){route=createWebIdentityRoutes();bff=createWebAccountRoutes({origin})}}
}
const profile=(f,c)=>f.request(f.origin+prof,'GET',c)
test('actual candidate Basic/PKCE form, fixed issuer profile and wallet, independent users, logout and revoke retry',async t=>{
 const f=await fixture(t),a=await f.login(),b=await f.login('B');assert.equal(a.result.code,303);assert.equal(b.result.code,303);assert.notEqual(a.initial,a.result.cookie)
 const ac=a.result.cookie,bc=b.result.cookie
 const first=await profile(f,ac),second=await profile(f,bc);assert.equal(first.code,200);assert.equal(second.code,200);assert.equal(JSON.parse(first.body).account.balance,'21.123400');assert.equal(JSON.parse(second.body).account.balance,'16.000100');assert.equal(JSON.parse(first.body).account.appActualCost,'0.00012345')
 for(const x of [a.result,b.result,first,second]){assert.ok(!x.body.includes('aat.'));assert.ok(!x.body.includes(f.secret));assert.ok(!JSON.stringify(x.headers).includes(f.secret))}
 assert.equal((await profile(f,a.initial)).code,401);assert.equal(f.counts.wrong,0);assert.deepEqual(f.provider.stats(),{active:2,cleanup:0})
 f.mount();assert.equal((await profile(f,ac)).code,200);assert.equal(f.counts.tokens,2)
 assert.equal((await f.request(f.origin+END,'POST',ac,{Origin:f.origin})).code,303);assert.equal((await profile(f,ac)).code,401);assert.equal((await profile(f,bc)).code,200)
 f.state.failRevoke=true;assert.deepEqual(await f.wrapped.drain(),{completed:0,failed:1});assert.equal(f.provider.stats().cleanup,1)
 f.mount();f.state.failRevoke=false;assert.deepEqual(await f.wrapped.drain(),{completed:1,failed:0});assert.equal(f.provider.stats().active,1);assert.equal([...f.tokens.values()].filter(x=>x.revoked).length,1);assert.equal((await profile(f,bc)).code,200)
})
test('issuer mismatch, extra scope/refresh and redirect rejected; known malformed recovered token revoked, never forwarded',async t=>{
 const f=await fixture(t);f.state.meFault={issuer:'https://wrong.invalid'};assert.equal((await f.login()).result.code,503);assert.equal(f.counts.revoke,1);assert.equal(f.provider.stats().active,0)
 f.state.meFault=null;f.state.fault={scope:scopes+' offline_access',refresh_token:'synthetic-unexpected'};assert.equal((await f.login()).result.code,503);assert.equal(f.counts.revoke,2)
 f.state.fault=null;f.state.redirect=true;assert.equal((await f.login()).result.code,503);assert.equal(f.counts.redirect,0);assert.equal(f.counts.wrong,0)
 assert.throws(()=>createSub2ApiWebProvider({registration:{...f.reg,sub2apiClientType:'desktop_public'},clientSecret:f.secret,ca:f.trust}))
 assert.throws(()=>createSub2ApiWebProvider({registration:{...f.reg,callback:f.origin+'/oauth/callback'},clientSecret:f.secret,ca:f.trust}))
 assert.throws(()=>createSub2ApiWebProvider({registration:{...f.reg,authorizationEndpoint:f.issuer+'/other'},clientSecret:f.secret,ca:f.trust}))
 assert.throws(()=>createSub2ApiWebProvider({registration:{...f.reg,scopes:['profile','balance:read','inference:invoke']},clientSecret:f.secret,ca:f.trust}))
 f.disable();assert.equal((await f.request(f.origin+PAGE)).code,501);assert.equal((await profile(f)).code,501)
})
test('remote revocation during usage and later identity mismatch invalidate the original binding without returning private data',async t=>{
 const f=await fixture(t),a=await f.login(),ac=a.result.cookie;assert.equal(a.result.code,303);f.state.revokeOnUsage=true
 const late=await profile(f,ac);assert.equal(late.code,401);assert.equal(JSON.parse(late.body).state,'signed-out');assert.ok(!late.body.includes('21.123400'));assert.equal((await profile(f,ac)).code,401);assert.equal(f.provider.stats().active,0)
 f.state.revokeOnUsage=false;const b=await f.login('B');assert.equal(b.result.code,303);f.state.meFault={sub:'u_83'};assert.equal((await profile(f,b.result.cookie)).code,401);assert.equal(f.provider.stats().active,0)
})
test('local expiry and unavailable provider-token memory fail closed; same-store restart cannot pretend persisted token',async t=>{
 const f=await fixture(t),a=await f.login();assert.equal(a.result.code,303);f.state.now+=900001
 const expired=await profile(f,a.result.cookie);assert.equal(expired.code,401);assert.equal(JSON.parse(expired.body).state,'expired');assert.equal(f.counts.usage,0)
 const b=await f.login();assert.equal(b.result.code,303);f.mount({replaceProvider:true});assert.equal((await profile(f,b.result.cookie)).code,401);assert.equal(f.provider.stats().active,0)
 const entry=await f.request(f.origin+PAGE,'GET',b.result.cookie);assert.equal(entry.code,200);assert.match(entry.body,/继续到本站授权/);assert.ok(entry.cookie)
})
test('subscription or surplus provider fields cannot create group/scope or wallet projection; upstream TLS verification required',async t=>{
 const f=await fixture(t),a=await f.login();assert.equal(a.result.code,303);f.state.usageFault={billing_mode:'subscription',balance:null,subscription:{group_id:7}}
 assert.equal((await profile(f,a.result.cookie)).code,401);assert.equal(f.provider.stats().active,0)
 const noTrust=createSub2ApiWebProvider({registration:f.reg,clientSecret:f.secret,timeoutMs:1000});const before=f.counts.tokens
 await assert.rejects(noTrust.redeem({site:f.reg,code:rand(),verifier:rand(),scopes:scopeList}),/issuer request unavailable/);assert.equal(f.counts.tokens,before)
})

test('cancel after a known exchange revokes the staged token, and failed malformed-grant cleanup can be retried without another exchange',async t=>{
 const f=await fixture(t),args=await f.directGrant(),abort=new AbortController();let release;const began=new Promise(r=>{f.state.meBegan=r});f.state.meDelay=new Promise(r=>{release=r})
 const pending=f.provider.redeem({...args,signal:abort.signal});const outcome=assert.rejects(pending,/issuer request unavailable/);await began;abort.abort();await outcome;release();f.state.meDelay=null
 assert.equal(f.counts.tokens,1);assert.equal(f.counts.revoke,1);assert.deepEqual(f.provider.stats(),{active:0,cleanup:0})
 f.state.fault={scope:scopes+' email'};f.state.failRevoke=true;await assert.rejects(f.provider.redeem(await f.directGrant()),/issuer request unavailable/)
 assert.equal(f.counts.tokens,2);assert.equal(f.provider.stats().cleanup,1);f.state.failRevoke=false
 assert.deepEqual(await f.provider.drainCleanup(),{completed:1,failed:0});assert.equal(f.counts.tokens,2);assert.deepEqual(f.provider.stats(),{active:0,cleanup:0})
})

test('reserved DNS-only fixture pins both .test names to localhost with true TLS hostname validation',async t=>{
 const f=await fixture(t,{dns:true}),a=await f.login();assert.equal(a.result.code,303);assert.equal((await profile(f,a.result.cookie)).code,200)
 assert.throws(()=>createSub2ApiWebProvider({registration:{...f.reg,synthetic:false},clientSecret:f.secret,ca:f.trust}))
 assert.throws(()=>createSub2ApiWebProvider({registration:f.reg,clientSecret:f.secret}))
 assert.throws(()=>createSub2ApiWebProvider({registration:{...f.reg,issuer:'https://unknown.fixture.test:45555',authorizationEndpoint:'https://unknown.fixture.test:45555/app-oauth/authorize'},clientSecret:f.secret,ca:f.trust}))
 assert.equal(f.counts.wrong,0)
})

test('encrypted TLS grant vault survives full provider restart, enforces one exact generation, retries revoke and destroys token record',async t=>{
 const f=await fixture(t,{dns:true,encrypted:true}),a=await f.login(),b=await f.login('B');assert.equal(a.result.code,303);assert.equal(b.result.code,303)
 const ac=a.result.cookie,bc=b.result.cookie;const readBinding=c=>f.store.adapter.resolveSession({headers:{cookie:c}}).binding
 const ab=readBinding(ac),bb=readBinding(bc),row=f.vault.list().find(r=>r.record.binding.sessionRef===ab.sessionRef),other=f.vault.list().find(r=>r.record.binding.sessionRef===bb.sessionRef)
 assert.ok(row&&other&&row.ref!==other.ref);const calls=f.counts.me
 for(const wrong of [{...ab,generation:rand()},{...ab,sessionRef:rand()},{...ab,subject:bb.subject},{...ab,tenantId:'other-tenant'},{...ab,expiresAt:ab.expiresAt-1},{...ab,scopes:[...ab.scopes,'models:read']}]){
  assert.equal(f.provider.isGrantCurrent(row.ref,wrong),false);assert.equal(f.provider.bindGrant(row.ref,wrong),false);assert.equal(f.provider.retireGrant(row.ref,wrong),false);await assert.rejects(f.provider.readProfile(wrong,{grantRef:row.ref}))}
 assert.equal(f.counts.me,calls);assert.equal(f.provider.isGrantCurrent(row.ref,bb),false)
 const file=path.join(f.vaultDir,'web-grants-encrypted.sqlite');const raw=fs.readFileSync(file)
 for(const token of f.tokens.keys())assert.equal(raw.includes(Buffer.from(token)),false)
 assert.equal(raw.includes(Buffer.from(ab.subject)),false);assert.equal(raw.includes(Buffer.from(ab.generation)),false);assert.equal(raw.includes(Buffer.from(f.secret)),false)
 const oldProvider=f.provider;f.mount({replaceProvider:true});assert.notEqual(f.provider,oldProvider);assert.equal(JSON.parse((await profile(f,ac)).body).account.balance,'21.123400');assert.equal(JSON.parse((await profile(f,bc)).body).account.balance,'16.000100');assert.equal(f.counts.tokens,2)
 assert.equal((await f.request(f.origin+END,'POST',ac,{Origin:f.origin})).code,303);assert.equal(f.provider.isGrantCurrent(row.ref,ab),false);assert.equal(f.vault.get(row.ref).record.state,'cleanup');f.state.failRevoke=true;assert.deepEqual(await f.wrapped.drain(),{completed:0,failed:1});assert.equal(f.vault.get(row.ref).record.state,'cleanup');assert.equal(f.provider.isGrantCurrent(row.ref,ab),false)
 f.mount({replaceProvider:true});assert.equal((await profile(f,ac)).code,401);assert.equal((await profile(f,bc)).code,200);assert.equal(f.vault.get(row.ref).record.state,'cleanup');f.state.failRevoke=false
 assert.deepEqual(await f.wrapped.drain(),{completed:1,failed:0});const tombstone=f.vault.get(row.ref).record;assert.equal(tombstone.state,'revoked');assert.equal(Object.hasOwn(tombstone,'token'),false);assert.equal(f.provider.bindGrant(row.ref,ab),false)
 f.mount({replaceProvider:true});assert.deepEqual(await f.wrapped.drain(),{completed:0,failed:0});assert.equal((await profile(f,bc)).code,200);assert.equal([...f.tokens.values()].filter(x=>x.revoked).length,1)
})
test('encrypted uncommitted grant survives provider process reconstruction only for cleanup, never for profile',async t=>{
 const f=await fixture(t,{encrypted:true}),g=await f.provider.redeem(await f.directGrant());assert.ok(g.grantRef);assert.equal(f.vault.get(g.grantRef).record.state,'active');assert.equal(Object.hasOwn(f.vault.get(g.grantRef).record,'binding'),false)
 f.mount({replaceProvider:true});assert.deepEqual(f.provider.stats(),{active:0,cleanup:0});f.state.now+=60001;assert.deepEqual(f.provider.stats(),{active:0,cleanup:1});assert.deepEqual(await f.provider.drainCleanup(),{completed:1,failed:0});assert.equal(f.vault.get(g.grantRef).record.state,'revoked');assert.equal([...f.tokens.values()].filter(x=>x.revoked).length,1)
})
test('tampered encrypted record stops profile before an upstream read; ciphertext authentication is not bypassed',async t=>{
 const f=await fixture(t,{encrypted:true}),a=await f.login();assert.equal(a.result.code,303);const meBefore=f.counts.me,usageBefore=f.counts.usage
 const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(path.join(f.vaultDir,'web-grants-encrypted.sqlite'));const row=db.prepare('SELECT ref,tag FROM grants').get();const tag=Buffer.from(row.tag);tag[0]^=1;db.prepare('UPDATE grants SET tag=? WHERE ref=?').run(tag,row.ref);db.close()
 const r=await profile(f,a.result.cookie);assert.notEqual(r.code,200);assert.equal(f.counts.me,meBefore);assert.equal(f.counts.usage,usageBefore);assert.ok(!r.body.includes('21.123400'))
})

test('fresh Node process recovers the exact bound grant from encrypted SQLite and uses live HTTPS issuer without a shared JS Map',async t=>{
 const f=await fixture(t,{dns:true,encrypted:true}),a=await f.login();assert.equal(a.result.code,303)
 const modules=path.resolve(__dirname,'..'),script=`const fs=require('node:fs'),assert=require('node:assert/strict');const p=JSON.parse(fs.readFileSync(0,'utf8'));const {openSyntheticEncryptedGrantVault}=require(p.modules+'/web-grant-vault-synthetic.cjs'),{createSub2ApiWebProvider}=require(p.modules+'/sub2api-web-provider.cjs'),{openSyntheticWebIdentity}=require(p.modules+'/web-identity-synthetic-store.cjs');(async()=>{const vault=openSyntheticEncryptedGrantVault({mode:'synthetic-encrypted-loopback',registration:p.reg,directory:p.vaultDir,keyId:'fixture-v1',key:Buffer.from(p.key,'base64')});const provider=createSub2ApiWebProvider({registration:p.reg,clientSecret:p.secret,ca:Buffer.from(p.ca,'base64'),credentialVault:vault,clock:()=>p.now}),store=openSyntheticWebIdentity({mode:'synthetic-loopback',registration:p.reg,directory:p.dbDir,readProfile:provider.readProfile,grantAvailable:provider.isGrantCurrent,bindGrant:provider.bindGrant,retireGrant:provider.retireGrant,clock:()=>p.now});try{const r=store.adapter.resolveSession({headers:{cookie:p.cookie}});assert.equal(r.state,'authenticated');assert.equal(r.binding.subject,'u_12');const v=await store.adapter.readProfile(r.binding);assert.equal(v.usage.data.balance,'21.123400');process.stdout.write('ok')}finally{store.close();vault.close()}})().catch(()=>process.exitCode=1)`
 // Every credential here is random synthetic test material. Only a private
 // stdin pipe delivers it to the child; stdout is the boolean proof, stderr ignored.
 const input=JSON.stringify({modules,reg:f.reg,vaultDir:f.vaultDir,dbDir:f.dbDir,key:f.vaultKey.toString('base64'),secret:f.secret,ca:f.trust.toString('base64'),now:f.state.now,cookie:a.result.cookie})
 const output=await new Promise((resolve,reject)=>{const child=spawn(process.execPath,['-e',script],{stdio:['pipe','pipe','ignore']});let out='';const timer=setTimeout(()=>{child.kill();reject(Error('Fixture subprocess timed out'))},10000);child.stdout.on('data',part=>out+=part);child.on('error',()=>{clearTimeout(timer);reject(Error('Fixture subprocess error'))});child.on('close',code=>{clearTimeout(timer);code===0?resolve(out):reject(Error('Fixture subprocess failed'))});child.stdin.end(input)})
 assert.equal(output,'ok');assert.equal(f.counts.tokens,1);assert.equal(f.counts.usage,1)
})
