// Optional Linux browser journey. Fresh home/profile, trusts only its disposable test CA in NSS.
// Does not use ignoreHTTPSErrors, a persistent account, a real provider or real browser data.
'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),p=require('node:path')
const {execFileSync}=require('node:child_process'),{chromium}=require('playwright'),{fixture}=require('./fixtures/web-identity-harness.cjs')
const {IDENTITY_PATH:PAGE}=require('../web-identity-routes.cjs')
for(const durable of [false,true])test('two real Chromium contexts: confirm separate grants, projected accounts, sign out and fresh-page proof'+(durable?' with durable authority restart':''),async t=>{
 const f=await fixture(t,{durable}), home=fs.mkdtempSync(p.join(os.tmpdir(),'studio-browser-ca-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
 for(const sub of ['.pki/nssdb','.local/share/pki/nssdb']){
   const db=p.join(home,sub);fs.mkdirSync(db,{recursive:true})
   execFileSync('certutil',['-N','--empty-password','-d','sql:'+db])
   execFileSync('certutil',['-A','-d','sql:'+db,'-n','Ephemeral Studio test CA','-t','C,,','-i',f.ca])
 }
 const browser=await chromium.launch({executablePath:process.env.STUDIO_TEST_CHROMIUM||'/usr/bin/chromium',headless:true,env:{...process.env,HOME:home,
  XDG_DATA_HOME:p.join(home,'.local/share'),XDG_CONFIG_HOME:p.join(home,'.config')},args:['--disable-background-networking','--disable-component-update']})
 try{
  const calls=[], allowed=new Set([f.origin,f.site.issuer])
  for(const [i,label] of ['Fixture A','Fixture B'].entries()){
   const context=await browser.newContext({viewport:i?{width:390,height:844}:{width:1280,height:800}})
   await context.route('**/*',route=>{const origin=new URL(route.request().url()).origin;if(!allowed.has(origin)){calls.push('unexpected');return route.abort()}return route.continue()})
   if(i) await context.addCookies([{name:'fixture_idp',value:'B',url:f.site.issuer,secure:true,sameSite:'Lax'}])
   const page=await context.newPage();await page.goto(f.origin+PAGE)
   await page.getByRole('button',{name:'继续到本站授权'}).click();await page.getByRole('button',{name:'同意只读授权'}).waitFor({timeout:5000}).catch(async e=>{throw Error('Consent not reached: '+(await page.locator('body').innerText()).slice(0,160))});assert.equal(new URL(page.url()).origin,f.site.issuer)
   if(durable)f.restartStore() // provider UI remains open; the first-party attempt must survive.
   await page.getByRole('button',{name:'同意只读授权'}).click()
   await page.getByRole('button',{name:'退出此会话'}).waitFor();assert.equal(page.url(),f.origin+PAGE)
   if(durable)f.restartStore() // retain only first-party binding in SQLite, not an in-memory login.
   await page.getByRole('link',{name:'返回工作台'}).click(); const r=await page.evaluate(async()=>{const v=await fetch('/studio/api/session/profile',{cache:'no-store'});return {status:v.status,profile:await v.json()}})
   assert.equal(r.status,200);assert.equal(r.profile.account.name,label);assert.equal(await page.evaluate(()=>document.cookie),'')
   assert.equal(r.profile.account.balance,i?'16.000100':'21.123400')
  }
  const [a,b]=browser.contexts(),pa=a.pages()[0],pb=b.pages()[0]
  await pa.getByRole('link',{name:'管理会话'}).click(); await pa.getByRole('button',{name:'退出此会话'}).click();await pa.getByRole('button',{name:'继续到本站授权'}).waitFor()
  if(durable){f.restartStore();assert.deepEqual(await f.provider.drain(),{completed:1,failed:0})}
  await pa.getByRole('link',{name:'返回工作台'}).click(); assert.equal(await pa.evaluate(async()=>(await fetch('/studio/api/session/profile')).status),401)
  assert.equal(await pb.evaluate(async()=>(await fetch('/studio/api/session/profile')).status),200)
  await pb.reload();await pb.getByRole('link',{name:'管理会话'}).click();await pb.getByRole('button',{name:'退出此会话'}).waitFor()
  assert.deepEqual(calls,[])
 }finally{await browser.close()}
})

