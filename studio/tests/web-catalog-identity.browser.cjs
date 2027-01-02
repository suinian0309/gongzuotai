// Actual built Studio profile/models/creator against a dedicated TLS synthetic
// catalog issuer. No real account, upstream, model, payment or live B registry.
'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process'),{chromium}=require('playwright')
const {fixture,root,model}=require('./fixtures/web-catalog-identity-harness.cjs')
test('actual 1280/390 Studio profile → separate consent → local catalog model → quote; revoke independent of account',async t=>{
 const webRoot=path.resolve('.artifacts/web');assert.ok(fs.existsSync(path.join(webRoot,'index.html')),'Build Studio first');const f=await fixture(t,{webRoot}),home=fs.mkdtempSync(path.join(os.tmpdir(),'studio-catalog-browser-'));t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
 for(const sub of ['.pki/nssdb','.local/share/pki/nssdb']){const db=path.join(home,sub);fs.mkdirSync(db,{recursive:true});execFileSync('certutil',['-N','--empty-password','-d','sql:'+db]);execFileSync('certutil',['-A','-d','sql:'+db,'-n','Temporary catalog CA','-t','C,,','-i',f.ca])}
 const env=Object.fromEntries(Object.entries(process.env).filter(([n])=>!/proxy/i.test(n))),browser=await chromium.launch({executablePath:process.env.STUDIO_TEST_CHROMIUM||'/usr/bin/chromium',headless:true,env:{...env,HOME:home,XDG_CONFIG_HOME:path.join(home,'.config'),XDG_DATA_HOME:path.join(home,'.local/share'),NO_PROXY:'*',no_proxy:'*'},args:['--proxy-server=direct://','--proxy-bypass-list=*','--disable-background-networking','--disable-component-update']})
 const remote=[],errors=[],sessions=[]
 try{for(const [i,width] of [1280,390].entries()){
  const c=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});await c.route('**/*',r=>{const u=new URL(r.request().url());if([f.origin,f.issuer].includes(u.origin)||['data:','blob:','about:'].includes(u.protocol))return r.continue();remote.push(u.origin);return r.abort()});if(i)await c.addCookies([{name:'fixture_idp',value:'B',url:f.issuer,secure:true,sameSite:'Lax'}]);const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));sessions.push({c,p})
  const button=name=>p.getByRole('button',{name,exact:true}),link=name=>p.getByRole('link',{name,exact:true}),visible=async text=>p.getByText(text,{exact:false}).first().waitFor({state:'visible',timeout:10000})
  await p.goto(f.origin+'/#/profile');await link('前往本站登录').click();await button('继续到本站授权').click();await button('同意这项独立授权').click();await button('退出此会话').waitFor();await link('单独授权目录与报价').click();await button('继续到本站目录授权').click();await button('同意这项独立授权').click();await button('撤销本次目录与报价授权').waitFor();await link('返回工作台').click()
  await p.goto(f.origin+'/#/profile');await visible(i?'7.50000000 USD':'25.00000000 USD')
  await p.goto(f.origin+'/#/models');await button('读取我的授权分组').click();await p.getByLabel('已授权分组',{exact:true}).selectOption('7');await p.locator('.kc-wc-model-card').first().waitFor();assert.match(await p.locator('.kc-wc-model-card').first().innerText(),/happywan/)
  await p.locator('.kc-wc-model-card').first().locator('.kc-wc-primary').click();await p.getByLabel('待核对模型',{exact:true}).waitFor();assert.equal(await p.getByLabel('待核对模型',{exact:true}).inputValue(),model);await p.getByLabel('创作提示词',{exact:true}).fill('仅本机合成草稿')
  await button('读取其视频规格').click();await visible('45 秒');assert.equal(await p.getByLabel('本站售价快照',{exact:true}).count(),0);await p.getByLabel('获准片长',{exact:true}).fill('4');await button('查询此规格售价').click();await visible('0.12345678 USD / 条');assert.ok(await button('进入生成确认').isDisabled());assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2))
 }
 // Revoke the separate grant only. Account A stays signed in; B's independent
 // grant remains readable. Browser receives 403, not a misleading account sign-out, for A's private directory.
 const a=sessions[0].p,b=sessions[1].p;await a.goto(f.origin+root+'/catalog');await a.getByRole('button',{name:'撤销本次目录与报价授权',exact:true}).click();await a.getByRole('button',{name:'继续到本站目录授权',exact:true}).waitFor();await a.getByRole('link',{name:'返回工作台'}).click();await a.goto(f.origin+'/#/profile');await a.getByText('25.00000000 USD',{exact:true}).waitFor()
 assert.equal(await a.evaluate(async()=>(await fetch('/studio/api/session/catalog/groups')).status),403);assert.equal(await b.evaluate(async()=>(await fetch('/studio/api/session/catalog/groups')).status),200);assert.deepEqual(remote,[]);assert.deepEqual(errors,[]);assert.deepEqual(f.counts.unexpected,[]);assert.equal(f.counts.catalogToken,2);assert.equal(f.counts.accountToken,2);assert.equal((await f.catalog.retryCleanup()).completed,1)
 }finally{await browser.close()}
})
