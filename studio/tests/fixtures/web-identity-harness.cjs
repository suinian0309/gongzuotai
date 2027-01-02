'use strict'
// Only synthetic accounts on ephemeral TLS loopback sockets. No DNS, system cookies or provider.
const assert=require('node:assert/strict'), https=require('node:https')
const fs=require('node:fs'),os=require('node:os'),p=require('node:path'),{execFileSync}=require('node:child_process')
const {randomBytes,createHash}=require('node:crypto')
const {createWebIdentityRoutes,IDENTITY_PATH:PAGE,IDENTITY_START:START,IDENTITY_CALLBACK:CB,IDENTITY_LOGOUT:END}=require('../../web-identity-routes.cjs')
const {createWebAccountRoutes}=require('../../web-account-routes.cjs')
const rand=()=>randomBytes(24).toString('base64url')
const prof='/studio/api/session/profile'
async function fixture(t,{tenantId='fixture-tenant',durable=false,maxAttempts=3,grantTtlMs=60000,hostFactory}={}){
 const dir=fs.mkdtempSync(p.join(os.tmpdir(),'studio-id-test-'));let store;t.after(()=>{store?.close();fs.rmSync(dir,{recursive:true,force:true})})
 const key=p.join(dir,'key.pem'),cer=p.join(dir,'cert.pem'),ca=p.join(dir,'ca.pem'),cakey=p.join(dir,'ca-key.pem'),csr=p.join(dir,'fixture.csr'),ext=p.join(dir,'leaf.ext')
 const run=(...args)=>execFileSync('openssl',args,{stdio:'ignore'})
 run('req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=Ephemeral Studio Test CA','-addext','basicConstraints=critical,CA:TRUE','-keyout',cakey,'-out',ca)
 run('req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=Studio identity fixture','-keyout',key,'-out',csr)
 fs.writeFileSync(ext,'subjectAltName=IP:127.0.0.1,DNS:localhost\nextendedKeyUsage=serverAuth\nbasicConstraints=critical,CA:FALSE\n')
 run('x509','-req','-in',csr,'-CA',ca,'-CAkey',cakey,'-CAcreateserial','-days','1','-extfile',ext,'-out',cer)
 const opts={key:fs.readFileSync(key),cert:fs.readFileSync(cer)}
 async function tls(fn,host='127.0.0.1'){let s=https.createServer(opts,fn);await new Promise((ok,err)=>s.once('error',err).listen(0,'127.0.0.1',ok))
   t.after(()=>new Promise(ok=>{s.close(ok);s.closeAllConnections()}));return 'https://'+host+':'+s.address().port}
 const rows=new Map(),attempts=new Map(),codes=new Map(),discarded=[],counts={redeems:0}, state={now:Date.now(),fault:null}
 const consent=new Map()
 const issuer=await tls((req,res)=>{let u=new URL(req.url,issuer)
   if(u.pathname.startsWith('/approve/') && req.method==='POST'){
     const k=u.pathname.slice('/approve/'.length),location=consent.get(k);consent.delete(k)
     if(req.headers.origin!==issuer||!location){res.writeHead(403).end();return}
     res.writeHead(303,{Location:location}).end();return
   }
   if(u.pathname!=='/authorize'||req.method!=='GET'){res.writeHead(404).end();return}
   const q=u.searchParams;const choice=req.headers.cookie==='fixture_idp=B'?'B':'A'
   const code=rand();codes.set(code,{challenge:q.get('code_challenge'),callback:q.get('redirect_uri'),client:q.get('client_id'),choice})
   if(q.get('response_type')!=='code'||q.get('code_challenge_method')!=='S256'||q.get('redirect_uri')!==site.callback){res.writeHead(400).end();return}
   const cb=new URL(site.callback);cb.search=new URLSearchParams({state:q.get('state'),code,iss:issuer}).toString()
   if((req.headers.accept||'').includes('text/html')){
     const k=rand();consent.set(k,cb.href);res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'})
     res.end('<!doctype html><html lang="zh-CN"><title>本机模拟授权</title><form action="/approve/'+k+'" method="post"><button>同意只读授权</button></form>');return
   }
   res.writeHead(303,{Location:cb.href}).end()
 },'localhost')
 let route,bff,site,host
 const origin=await tls(async(req,res)=>{if(await route(req,res))return;if(host)return host(req,res);if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end('<!doctype html><title>本机工作台</title><a href="/studio/identity">管理会话</a>');return}if(req.url===prof)return bff(req,res);res.writeHead(404).end()})
 site={origin,callback:origin+CB,environment:'b-test',region:'fixture-region',tenantId,issuer,clientId:'studio-web-fixture',clientType:'web',
   registrationVerified:true,authorizationEndpoint:issuer+'/authorize',scopes:['profile','usage:read','balance:read'],...(durable?{synthetic:true}:{})}
 const cookie=req=>(req.headers.cookie||'').match(/(?:^|;\s*)__Host-studio_test=([A-Za-z0-9_-]+)(?:;|$)/)?.[1]
 function writeCookie(res,value){res.setHeader('Set-Cookie','__Host-studio_test='+value+'; Secure; HttpOnly; SameSite=Lax; Path=/')}
 let authority={
   context(req,res,{bootstrap}){let x=rows.get(cookie(req));if(!x&&bootstrap){const id=rand();x={browserRef:id,generation:rand()};rows.set(id,x);writeCookie(res,id)}return x},
   isSignedIn(b){const x=rows.get(b.browserRef);return !!x?.binding&&x.binding.expiresAt>state.now},
   putAttempt(a){if(rows.get(a.browserRef)?.generation!==a.generation)return false;attempts.set(a.state,a);return true},
   takeAttempt({state:s,browserRef,generation}){const a=attempts.get(s);if(a?.browserRef!==browserRef||a.generation!==generation)return null;attempts.delete(s);return a},
   commitSession(b,g,{res,signal}){const x=rows.get(b.browserRef);if(signal.aborted||!x||x.generation!==b.generation)return false
     const id=rand(),gen=rand(),binding={environment:site.environment,region:site.region,issuer,clientId:site.clientId,tenantId:site.tenantId,
       scopes:g.scopes,subject:g.subject,expiresAt:g.expiresAt,sessionRef:rand(),generation:gen}
     rows.delete(b.browserRef);rows.set(id,{browserRef:id,generation:gen,binding});writeCookie(res,id);return true},
   endSession(b,{res}){if(!rows.delete(b.browserRef))return false;res.setHeader('Set-Cookie','__Host-studio_test=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');return true}
 }
 let provider={async redeem({code,verifier,site:s,scopes}){counts.redeems++;const row=codes.get(code);codes.delete(code)
   if(!row||row.client!==s.clientId||row.callback!==s.callback||row.challenge!==createHash('sha256').update(verifier,'ascii').digest('base64url'))throw Error('Fixture exchange failed')
   if(state.delay){state.began();await state.delay}
   return {grantRef:rand(),environment:s.environment,region:s.region,tenantId:s.tenantId,issuer,clientId:s.clientId,scopes,subject:row.choice==='A'?'u_12':'u_13',expiresAt:state.now+grantTtlMs,...state.fault}},
   discard(g){if(state.discardFails)throw Error('Simulated unavailable revocation');if(!discarded.includes(g))discarded.push(g)}}
 let adapter={resolveSession(req){const binding=rows.get(cookie(req))?.binding;return binding?{state:binding.expiresAt>state.now?'authenticated':'expired',binding}:{state:'signed-out'}},
   isSessionCurrent(b){return [...rows.values()].some(x=>x.binding?.sessionRef===b.sessionRef&&x.binding.generation===b.generation&&x.binding.expiresAt>state.now)},
   async readProfile(b){if(state.readDelay){state.readBegan();await state.readDelay}return {binding:b,me:{code:0,data:{issuer,client_id:site.clientId,sub:b.subject,status:'active',name:b.subject==='u_12'?'Fixture A':'Fixture B'}},
     usage:{code:0,data:{billing_mode:'wallet',currency:'USD',balance:b.subject==='u_12'?'21.123400':'16.000100'}}}}}
 const mockProvider=provider,readProfile=adapter.readProfile,storeDir=p.join(dir,'durable')
 const mount=()=>{route=createWebIdentityRoutes({registration:site,authority,provider,clock:()=>state.now});bff=createWebAccountRoutes({origin,sites:[site],adapter});host=hostFactory?.({origin,site,adapter,state})}
 function restartStore(){if(!durable)throw Error('Fixture persistence is disabled');if(store)store.close()
   store=require('../../web-identity-synthetic-store.cjs').openSyntheticWebIdentity({mode:'synthetic-loopback',registration:site,directory:storeDir,clock:()=>state.now,readProfile,maxAttempts})
   authority=store.authority;adapter=store.adapter;provider=store.wrapProvider(mockProvider);mount()
 }
 if(durable){fs.mkdirSync(storeDir,{mode:0o700});restartStore()}else mount()
 function request(url,method='GET',token=null,h={}){return new Promise((ok,err)=>{const req=https.request(url,{method,family:4,ca:fs.readFileSync(ca),headers:{...(token?{Cookie:token}:{}),...h}},res=>{
     let body='';res.on('data',chunk=>body+=chunk);res.on('end',()=>ok({code:res.statusCode,headers:res.headers,body,cookie:res.headers['set-cookie']?.[0]?.split(';')[0]}))});req.on('error',err);req.end()})}
 async function start(token){return request(origin+START,'POST',token,{Origin:origin})}
 async function beginning(){const x=await request(origin+PAGE);assert.equal(x.code,200);assert.match(x.headers['set-cookie'][0],/Secure; HttpOnly; SameSite=Lax; Path=\//);assert.match(x.body,/继续到本站授权/);return x.cookie}
 async function authorize(token,choice='A'){let go=await start(token);assert.equal(go.code,303);let r=await request(go.headers.location,'GET','fixture_idp='+choice);assert.equal(r.code,303);return r.headers.location}
 return {origin,ca,site,state,counts,discarded,request,beginning,start,authorize,disable:()=>{route=createWebIdentityRoutes()},get authority(){return authority},get provider(){return provider},get adapter(){return adapter},get store(){return store},storeDir,restartStore}
}

module.exports={fixture}
