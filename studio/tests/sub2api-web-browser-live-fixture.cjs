// Actual two-product UI journey: private synthetic Go fixture and built Studio.
// No token injection, no API consent shortcut, no production credentials.
'use strict'
const fs=require('node:fs'),path=require('node:path'),https=require('node:https'),{execFileSync}=require('node:child_process')
const {fixturePair}=require('../web-identity-fixture-net.cjs')
const {createSub2ApiWebProvider}=require('../sub2api-web-provider.cjs'),{openSyntheticWebIdentity}=require('../web-identity-synthetic-store.cjs')
const {randomBytes}=require('node:crypto'),{openSyntheticEncryptedGrantVault}=require('../web-grant-vault-synthetic.cjs')
const {createWebIdentityRoutes,IDENTITY_PATH:PAGE,IDENTITY_LOGOUT:END}=require('../web-identity-routes.cjs')
const {createWebAccountRoutes}=require('../web-account-routes.cjs')
const scopes=['balance:read','profile','usage:read'],prof='/studio/api/session/profile'
let stage='configuration'
const check=(value)=>{if(!value)throw Error('Fixture check failed')}
function ownerFile(file,dir,privateMode=false){const f=path.resolve(dir,file),st=fs.lstatSync(f),real=fs.realpathSync(f);check(st.isFile()&&!st.isSymbolicLink()&&path.dirname(real)===dir);if(privateMode)check(st.uid===process.getuid()&&(st.mode&0o077)===0);return fs.readFileSync(real)}
function wrapper(){try{return require('playwright-core').chromium}catch{return require('playwright').chromium}}
async function main(){
 const filename=path.resolve(process.argv[2]||'');check(path.basename(filename)==='ready.json');const dir=fs.realpathSync(path.dirname(filename)),d=fs.lstatSync(dir);check(d.isDirectory()&&d.uid===process.getuid()&&(d.mode&0o077)===0)
 const v=JSON.parse(ownerFile(filename,dir,true));check(v.synthetic===true&&fixturePair(v.origin,v.issuer)==='dns'&&v.origin==='https://studio.fixture.test:55489'&&v.issuer==='https://issuer.fixture.test:55519')
 check(Array.isArray(v.users)&&v.users.length===2&&v.users[0].expectedSubject!==v.users[1].expectedSubject&&v.users.every(u=>typeof u.email==='string'&&u.email.length<160&&typeof u.password==='string'&&u.password.length>=6&&u.password.length<256&&/^u_[1-9]\d*$/.test(u.expectedSubject)&&typeof u.expectedBalance==='string'))
 const root=path.resolve(process.env.STUDIO_TEST_WEB_ROOT||'.artifacts/web'),browserPath=process.env.STUDIO_TEST_CHROMIUM,certutil=process.env.STUDIO_TEST_CERTUTIL||'certutil'
 check(fs.statSync(path.join(root,'index.html')).isFile()&&typeof browserPath==='string'&&path.isAbsolute(browserPath)&&fs.statSync(browserPath).isFile())
 const ca=ownerFile(v.caPath,dir),cert=ownerFile(v.certPath,dir),key=ownerFile(v.keyPath,dir,true),caPath=path.resolve(dir,v.caPath)
 const registration={origin:v.origin,issuer:v.issuer,callback:v.origin+'/studio/identity/callback',authorizationEndpoint:v.issuer+'/app-oauth/authorize',environment:'b-test',region:v.region,tenantId:v.tenantId,clientId:v.clientId,clientType:'web',sub2apiClientType:'web_confidential',registrationVerified:true,synthetic:true,scopes}
 const encrypted=process.env.STUDIO_TEST_ENCRYPTED_VAULT==='1',keyForFixture=encrypted?randomBytes(32):undefined,vaultDir=encrypted?fs.mkdtempSync(path.join(dir,'studio-browser-vault-')):undefined,storeDir=fs.mkdtempSync(path.join(dir,'studio-browser-sessions-')),home=fs.mkdtempSync(path.join(dir,'studio-browser-home-')),evidence=path.join(dir,'studio-browser-evidence')
 let provider,vault,store,wrapped,route,bff,server,browser
 const observed={login:0,preview:0,decision:0,callback:0,profile:0,blocked:0,pageErrors:0,unexpectedWrite:0}
 function mount(reopen=false){if(store)store.close();if(!provider||reopen&&encrypted){vault?.close();if(encrypted)vault=openSyntheticEncryptedGrantVault({mode:'synthetic-encrypted-loopback',registration,directory:vaultDir,keyId:'fixture-runner-v1',key:keyForFixture});provider=createSub2ApiWebProvider({registration,clientSecret:v.clientSecret,ca,...(vault?{credentialVault:vault}:{})})}store=openSyntheticWebIdentity({mode:'synthetic-loopback',registration,directory:storeDir,readProfile:provider.readProfile,grantAvailable:provider.isGrantCurrent,bindGrant:provider.bindGrant,retireGrant:provider.retireGrant});wrapped=store.wrapProvider(provider);route=createWebIdentityRoutes({registration,authority:store.authority,provider:wrapped});bff=createWebAccountRoutes({origin:v.origin,sites:[registration],adapter:store.adapter})}
 const allowed=new Set([v.origin,v.issuer]);const MIME={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8','.woff2':'font/woff2','.png':'image/png'}
 async function serve(req,res){if(await route(req,res))return;if(req.url===prof)return bff(req,res);if(req.method!=='GET'){observed.unexpectedWrite++;return res.writeHead(405).end()}
  const name=req.url==='/'?'index.html':req.url.slice(1);if(name!=='index.html'&&!/^(assets|licenses)\/[A-Za-z0-9_.-]+$/.test(name))return res.writeHead(404).end()
  const file=path.join(root,name);if(!fs.existsSync(file))return res.writeHead(404).end();res.writeHead(200,{'Content-Type':MIME[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(fs.readFileSync(file))}
 async function context(width){const c=await browser.newContext({viewport:{width,height:850},locale:'zh-CN',serviceWorkers:'block'});c.setDefaultTimeout(18000)
  await c.route('**/*',async r=>{const u=new URL(r.request().url());if(allowed.has(u.origin)||['data:','blob:','about:'].includes(u.protocol))return r.continue();observed.blocked++;return r.abort()})
  const p=await c.newPage();p.on('pageerror',()=>observed.pageErrors++);p.on('request',r=>{const u=new URL(r.url()),method=r.method()
   if(u.origin===v.issuer&&method==='POST'){if(u.pathname==='/api/v1/auth/login')observed.login++;if(u.pathname==='/api/v1/app-oauth/preview')observed.preview++;if(u.pathname==='/api/v1/app-oauth/decision')observed.decision++}
   if(u.origin===v.origin&&u.pathname===registration.callback.slice(v.origin.length))observed.callback++
   if(u.origin===v.origin&&method==='GET'&&u.pathname===prof)observed.profile++
  });return {c,p}}
 async function showProfile(p){await p.goto(v.origin+'/#/profile',{waitUntil:'domcontentloaded'});await p.getByRole('heading',{name:'个人中心',exact:true}).waitFor()}
 async function currentBinding(c){const cookie=(await c.cookies(v.origin)).filter(x=>x.name.startsWith('__Host-studio_synthetic_')).map(x=>x.name+'='+x.value).join('; ');return store.adapter.resolveSession({headers:{cookie}})}
 async function profile(item,user){stage='Studio profile projection';await showProfile(item.p);await item.p.getByText('已按当前本站会话读取账户。',{exact:true}).waitFor();await item.p.locator('.web-profile-cards').getByText(user.expectedBalance+' USD',{exact:true}).waitFor()
  const r=await currentBinding(item.c);check(r.state==='authenticated'&&r.binding.subject===user.expectedSubject)
  check(await item.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));check(!(await item.p.evaluate(()=>Object.values(localStorage).concat(Object.values(sessionStorage)).some(v=>/aat\.[A-Za-z0-9_-]{43}|art_[A-Za-z0-9_-]{43}/.test(v)))))
 }
 async function login(item,user,index){const {p}=item;stage='Studio signed-out entry';await showProfile(p);await p.getByRole('link',{name:'前往本站登录',exact:true}).click();await p.getByRole('button',{name:'继续到本站授权',exact:true}).click()
  stage='Go real login form';await p.waitForURL(u=>u.origin===v.issuer&&u.pathname==='/login');const email=p.locator('input[autocomplete=email]'),pass=p.locator('input[autocomplete=current-password]');await email.fill(user.email);await pass.fill(user.password);await p.locator('form button[type=submit]').click()
  stage='Go real explicit consent';await p.waitForURL(u=>u.origin===v.issuer&&u.pathname==='/app-oauth/authorize');const section=p.locator('main section').filter({has:p.locator('button.btn-primary')});await section.locator('h1').waitFor();check((await section.locator('ul li').count())===3);const content=await section.innerText();check(content.includes(user.email)&&content.includes(registration.callback));await section.locator('button.btn-primary').click()
  stage='Studio callback and rotated cookie';await p.waitForURL(u=>u.origin===v.origin&&u.pathname===PAGE);await p.getByRole('button',{name:'退出此会话',exact:true}).waitFor();await p.getByRole('link',{name:'返回工作台',exact:true}).click();await profile(item,user);await p.screenshot({path:path.join(evidence,'studio-profile-'+index+'.png')})
 }
 async function logout(item){stage='Studio explicit logout';await showProfile(item.p);await item.p.getByRole('link',{name:'管理本站登录会话',exact:true}).click();await item.p.getByRole('button',{name:'退出此会话',exact:true}).click();await item.p.getByRole('button',{name:'继续到本站授权',exact:true}).waitFor();await item.p.getByRole('link',{name:'返回工作台',exact:true}).click();await showProfile(item.p);await item.p.getByText('此浏览器尚未登录本站。',{exact:true}).waitFor();check((await currentBinding(item.c)).state==='signed-out')
  const r=await wrapped.drain();check(r.completed===1&&r.failed===0)
 }
 try{
  stage='local TLS Studio listener';fs.mkdirSync(evidence,{mode:0o700});mount();server=https.createServer({cert,key},(req,res)=>{void serve(req,res).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end()})});await new Promise((ok,err)=>server.once('error',err).listen(55489,'127.0.0.1',ok))
  stage='temporary browser CA trust';for(const sub of ['.pki/nssdb','.local/share/pki/nssdb']){const db=path.join(home,sub);fs.mkdirSync(db,{recursive:true});execFileSync(certutil,['-N','--empty-password','-d','sql:'+db],{stdio:'ignore'});execFileSync(certutil,['-A','-d','sql:'+db,'-n','Disposable Go Studio test CA','-t','C,,','-i',caPath],{stdio:'ignore'})}
  stage='fresh Chromium';const directEnv=Object.fromEntries(Object.entries(process.env).filter(([name])=>!/proxy/i.test(name)));browser=await wrapper().launch({executablePath:browserPath,headless:true,env:{...directEnv,HOME:home,XDG_CONFIG_HOME:path.join(home,'.config'),XDG_DATA_HOME:path.join(home,'.local/share'),NO_PROXY:'*',no_proxy:'*'},args:['--proxy-server=direct://','--proxy-bypass-list=*','--host-resolver-rules=MAP studio.fixture.test 127.0.0.1, MAP issuer.fixture.test 127.0.0.1, MAP * ~NOTFOUND','--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions']})
  const a=await context(1280),b=await context(390);await login(a,v.users[0],1280);await login(b,v.users[1],390)
  stage='reload persisted authority';mount(encrypted);await profile(a,v.users[0]);await profile(b,v.users[1]);await logout(a);await profile(b,v.users[1]);await logout(b)
  stage='verification';check(observed.login===2&&observed.preview===2&&observed.decision===2&&observed.callback===2&&observed.profile>=4&&observed.unexpectedWrite===0&&observed.pageErrors===0);check(provider.stats().active===0&&provider.stats().cleanup===0&&store.stats().sessions===0&&store.stats().cleanup===0)
  // No addresses, credentials, code or tokens in the marker or output; the Go
  // fixture independently checks real SQL only after this success marker.
  fs.writeFileSync(path.join(dir,'done'),'studio real browser fixture pass\n',{mode:0o600,flag:'wx'});
  console.log('PASS actual Go login and consent UI + built Studio Web profile (1280/390), two distinct synthetic users, authority reopen, isolated logout, two real issuer revocations. encrypted provider reopen='+encrypted+', blocked non-fixture requests='+observed.blocked)
 }finally{if(browser)await browser.close();if(server)await new Promise(ok=>{server.close(ok);server.closeAllConnections()});store?.close();vault?.close();keyForFixture?.fill(0);if(vaultDir)fs.rmSync(vaultDir,{recursive:true,force:true});fs.rmSync(storeDir,{recursive:true,force:true});fs.rmSync(home,{recursive:true,force:true})}
}
main().catch(()=>{console.error('FAIL joint browser fixture: '+stage);process.exitCode=1})
