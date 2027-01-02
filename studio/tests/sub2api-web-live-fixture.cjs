// Joint development runner: actual Go candidate fixture with synthetic PG/JWT,
// never a production OAuth client. Run only against the two reserved local DNS names.
'use strict'
const fs=require('node:fs'),path=require('node:path'),https=require('node:https')
const {fixturePair,fixtureLookup}=require('../web-identity-fixture-net.cjs')
const {createSub2ApiWebProvider}=require('../sub2api-web-provider.cjs'),{openSyntheticWebIdentity}=require('../web-identity-synthetic-store.cjs')
const {randomBytes}=require('node:crypto'),{openSyntheticEncryptedGrantVault}=require('../web-grant-vault-synthetic.cjs')
const {createWebIdentityRoutes,IDENTITY_PATH:PAGE,IDENTITY_START:START,IDENTITY_CALLBACK:CB,IDENTITY_LOGOUT:END}=require('../web-identity-routes.cjs')
const {createWebAccountRoutes}=require('../web-account-routes.cjs')
const scopes=['balance:read','profile','usage:read'],prof='/studio/api/session/profile'
const check=(v,msg='Fixture contract check failed')=>{if(!v)throw Error(msg)}
const exactKeys=(v,wanted)=>[...v].sort().join(',')===[...wanted].sort().join(',')
function readOwnerFile(file,dir,privateMode=false){
 check(path.isAbsolute(file),'Absolute fixture file required');const st=fs.lstatSync(file),real=fs.realpathSync(file)
 check(st.isFile()&&!st.isSymbolicLink()&&path.dirname(real)===dir,'Fixture file must be directly inside private directory')
 if(privateMode)check((st.mode&0o077)===0&&st.uid===process.getuid(),'Fixture config/key permissions must be owner-only')
 return fs.readFileSync(real)
}
function json(value){try{return JSON.parse(value)}catch{throw Error('Fixture JSON invalid')}}
function request(url,{ca,method='GET',headers={},body}={}){return new Promise((resolve,reject)=>{
 const u=new URL(url);check(['studio.fixture.test','issuer.fixture.test'].includes(u.hostname)&&u.protocol==='https:'&&u.port,'Unexpected fixture target')
 let timer,done=false,req;const finish=(err,result)=>{if(done)return;done=true;clearTimeout(timer);err?reject(err):resolve(result)}
 try{req=https.request(u,{method,headers:{...headers,...(body===undefined?{}:{'Content-Length':Buffer.byteLength(body)})},ca,rejectUnauthorized:true,family:4,lookup:fixtureLookup,agent:false},res=>{const chunks=[];let bytes=0
  res.on('data',part=>{bytes+=part.length;if(bytes>65536){res.destroy();finish(Error('Fixture response too large'));return}chunks.push(part)});res.on('error',()=>finish(Error('Fixture request failed')));res.on('aborted',()=>finish(Error('Fixture request aborted')))
  res.on('end',()=>finish(null,{status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString('utf8')}))});req.on('error',()=>finish(Error('Fixture TLS request failed')));timer=setTimeout(()=>{req.destroy();finish(Error('Fixture request timed out'))},12000);req.end(body)}catch{req?.destroy();finish(Error('Fixture TLS request failed'))}
 })}
function cookie(res){const raw=res.headers['set-cookie']?.[0];check(typeof raw==='string'&&raw.includes('HttpOnly')&&raw.includes('Secure')&&raw.includes('SameSite=Lax'),'Missing private fixture cookie');return raw.split(';')[0]}
function data(response){check(response.status===200,'Go fixture API rejected');const v=json(response.body);check(v.code===0&&v.data,'Go fixture envelope invalid');return v.data}
async function main(){
 const file=path.resolve(process.argv[2]||'');check(file.endsWith('/ready.json'),'Pass absolute private ready.json');const dir=fs.realpathSync(path.dirname(file)),d=fs.lstatSync(dir)
 check(d.isDirectory()&&(d.mode&0o077)===0&&d.uid===process.getuid(),'Private fixture directory required')
 const v=json(readOwnerFile(file,dir,true));check(v.synthetic===true&&fixturePair(v.origin,v.issuer)==='dns'&&v.origin==='https://studio.fixture.test:55489'&&v.issuer==='https://issuer.fixture.test:55519','Invalid reserved fixture registration')
 check(Array.isArray(v.users)&&v.users.length===2&&v.users.every(u=>typeof u.jwt==='string'&&/^[A-Za-z0-9_.-]{20,8192}$/.test(u.jwt)&&typeof u.expectedBalance==='string'&&typeof u.expectedSubject==='string'&&/^u_[1-9]\d*$/.test(u.expectedSubject))&&v.users[0].expectedSubject!==v.users[1].expectedSubject,'Invalid synthetic users')
 const ca=readOwnerFile(path.resolve(dir,v.caPath),dir),cert=readOwnerFile(path.resolve(dir,v.certPath),dir),key=readOwnerFile(path.resolve(dir,v.keyPath),dir,true)
 const registration={origin:v.origin,issuer:v.issuer,callback:v.origin+CB,authorizationEndpoint:v.issuer+'/app-oauth/authorize',environment:'b-test',region:v.region,tenantId:v.tenantId,clientId:v.clientId,clientType:'web',sub2apiClientType:'web_confidential',registrationVerified:true,synthetic:true,scopes}
 const encrypted=process.env.STUDIO_TEST_ENCRYPTED_VAULT==='1',keyForFixture=encrypted?randomBytes(32):undefined,vaultDir=encrypted?fs.mkdtempSync(path.join(dir,'studio-token-vault-')):undefined,storeDir=fs.mkdtempSync(path.join(dir,'studio-sessions-'))
 let provider,vault,store,wrapped,route,bff,server
 function mount(reopen=false){if(store)store.close();if(!provider||reopen&&encrypted){vault?.close();if(encrypted)vault=openSyntheticEncryptedGrantVault({mode:'synthetic-encrypted-loopback',registration,directory:vaultDir,keyId:'fixture-runner-v1',key:keyForFixture});provider=createSub2ApiWebProvider({registration,clientSecret:v.clientSecret,ca,...(vault?{credentialVault:vault}:{})})}store=openSyntheticWebIdentity({mode:'synthetic-loopback',registration,directory:storeDir,readProfile:provider.readProfile,grantAvailable:provider.isGrantCurrent,bindGrant:provider.bindGrant,retireGrant:provider.retireGrant});wrapped=store.wrapProvider(provider);route=createWebIdentityRoutes({registration,authority:store.authority,provider:wrapped});bff=createWebAccountRoutes({origin:v.origin,sites:[registration],adapter:store.adapter})}
 const studio=(suffix,method='GET',c)=>request(v.origin+suffix,{ca,method,headers:{...(c?{Cookie:c}:{}),...(method==='POST'?{Origin:v.origin}:{})}})
 const go=async(suffix,jwt,payload)=>data(await request(v.issuer+suffix,{ca,method:'POST',headers:{Authorization:'Bearer '+jwt,'Content-Type':'application/json'},body:JSON.stringify(payload)}))
 async function login(user){const initial=await studio(PAGE),first=cookie(initial);check(initial.status===200,'Studio entry failed');const started=await studio(START,'POST',first);check(started.status===303,'Studio start failed')
  const u=new URL(started.headers.location),fields=['client_id','response_type','redirect_uri','scope','state','code_challenge','code_challenge_method'];check(u.origin===v.issuer&&u.pathname==='/app-oauth/authorize'&&exactKeys(u.searchParams.keys(),fields)&&u.searchParams.get('client_id')===v.clientId&&u.searchParams.get('redirect_uri')===registration.callback&&u.searchParams.get('scope')===scopes.join(' ')&&u.searchParams.get('code_challenge_method')==='S256','Unexpected Studio authorization request')
  // Test fixture has two real authenticated synthetic Go users; these calls
  // reproduce explicit consent without bypassing either Go JWT or OAuth checks.
  const preview=await go('/api/v1/app-oauth/preview',user.jwt,Object.fromEntries(u.searchParams));check(preview.needs_confirmation===true&&preview.client_id===v.clientId&&typeof preview.request_id==='string','Go fixture consent not explicit')
  const decision=await go('/api/v1/app-oauth/decision',user.jwt,{request_id:preview.request_id,approved:true}),callback=new URL(decision.callback_url)
  check(callback.origin===v.origin&&callback.pathname===CB&&callback.searchParams.get('state')===u.searchParams.get('state')&&callback.searchParams.get('code'),'Go fixture callback mismatch')
  const result=await request(callback,{ca,headers:{Cookie:first}});check(result.status===303,'Studio exchange failed');const signed=cookie(result);check(signed!==first,'Studio cookie did not rotate');check((await studio(prof,'GET',first)).status===401,'Old cookie accepted')
  const b=store.adapter.resolveSession({headers:{cookie:signed}});check(b.state==='authenticated'&&b.binding.subject===user.expectedSubject,'Studio binding did not match real synthetic Go subject')
  return signed
 }
 async function profile(c,user){const r=await studio(prof,'GET',c);check(r.status===200,'Studio profile failed');const b=json(r.body)
  check(b.state==='signed-in'&&b.account?.balance===user.expectedBalance&&b.account.currency==='USD'&&b.account.billingMode==='wallet'&&/^0(?:\.0+)?$/.test(b.account.appActualCost),'Go synthetic balance/cost not preserved')
  check(b.account.requests===0&&!r.body.includes('aat.')&&!r.body.includes(v.clientSecret),'Studio profile not strictly read-only');return r
 }
 try{
  mount();server=https.createServer({cert,key},(req,res)=>{void(async()=>{if(await route(req,res))return;if(req.url===prof)return bff(req,res);res.writeHead(404).end()})().catch(()=>{if(!res.headersSent)res.writeHead(500);res.end()})})
  await new Promise((ok,err)=>server.once('error',err).listen(55489,'127.0.0.1',ok))
  check((await studio(prof)).status===401,'Unregistered session not denied')
  const a=await login(v.users[0]),b=await login(v.users[1]);await profile(a,v.users[0]);await profile(b,v.users[1]);mount(encrypted);await profile(a,v.users[0]);await profile(b,v.users[1])
  check((await studio(END,'POST',a)).status===303,'First logout failed');check((await studio(prof,'GET',a)).status===401,'First logout retained session');await profile(b,v.users[1])
  const r=await wrapped.drain();check(r.completed===1&&r.failed===0,'First Go revoke failed');check((await studio(END,'POST',b)).status===303,'Second logout failed');check((await studio(prof,'GET',b)).status===401,'Second logout retained session')
  const final=await wrapped.drain();check(final.completed===1&&final.failed===0&&provider.stats().active===0&&provider.stats().cleanup===0,'Second Go revoke failed')
  check(store.stats().sessions===0&&store.stats().cleanup===0,'Local cleanup not complete')
  // B fixture observes this marker, then independently checks PostgreSQL balances,
  // actual sessions revoked, no API keys/usage. Never include JWT or token values.
  fs.writeFileSync(path.join(dir,'done'),'studio real fixture pass\n',{flag:'wx',mode:0o600})
  console.log('PASS actual local Go PG/Gin + Studio HTTPS BFF: two consented synthetic subjects, stable own decimal wallet snapshots, restart, isolated logout, both issuer revocations; no model or payment requests; encrypted provider reopen='+encrypted)
 }finally{if(server)await new Promise(ok=>{server.close(ok);server.closeAllConnections()});store?.close();vault?.close();keyForFixture?.fill(0);if(vaultDir)fs.rmSync(vaultDir,{recursive:true,force:true});fs.rmSync(storeDir,{recursive:true,force:true})}
}
main().catch(e=>{console.error('FAIL joint synthetic fixture: '+(e.message&&/^[A-Za-z0-9 ,./_-]{1,140}$/.test(e.message)?e.message:'contract check failed'));process.exitCode=1})
