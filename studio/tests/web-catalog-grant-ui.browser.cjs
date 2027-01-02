// Actual built Model Market and Creator against the independent local TLS
// identity/catalog authority. No real user, paid call or third-party assets.
'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process'),{chromium}=require('playwright')
const {fixture,root,model,prof}=require(process.env.STUDIO_CATALOG_IDENTITY_FIXTURE||'./fixtures/web-catalog-identity-harness.cjs')
test('actual 1280/390 catalog grant status, consent, quote, revoke and expiry preserve local draft',async t=>{
 const webRoot=path.resolve('.artifacts/web');assert.ok(fs.existsSync(path.join(webRoot,'index.html')),'Build Studio first')
 const f=await fixture(t,{webRoot}),home=fs.mkdtempSync(path.join(os.tmpdir(),'studio-catalog-grant-ui-'));t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
 const evidence=path.resolve('.artifacts/web-catalog-grant-ui');fs.mkdirSync(evidence,{recursive:true})
 for(const sub of ['.pki/nssdb','.local/share/pki/nssdb']){const db=path.join(home,sub);fs.mkdirSync(db,{recursive:true});execFileSync('certutil',['-N','--empty-password','-d','sql:'+db]);execFileSync('certutil',['-A','-d','sql:'+db,'-n','Temporary catalog UI CA','-t','C,,','-i',f.ca])}
 const env=Object.fromEntries(Object.entries(process.env).filter(([n])=>!/proxy/i.test(n))),browser=await chromium.launch({executablePath:process.env.STUDIO_TEST_CHROMIUM||'/usr/bin/chromium',headless:true,env:{...env,HOME:home,XDG_CONFIG_HOME:path.join(home,'.config'),XDG_DATA_HOME:path.join(home,'.local/share'),NO_PROXY:'*',no_proxy:'*'},args:['--proxy-server=direct://','--proxy-bypass-list=*','--disable-background-networking','--disable-component-update']})
 const remote=[],errors=[],unexpectedWrites=[]
 try{for(const [i,width] of [1280,390].entries()){
  f.state.now=Date.now();f.state.catalogTtl=120
  const c=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});let statusReads=0
  await c.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(![f.origin,f.issuer].includes(u.origin)&&!['data:','blob:','about:'].includes(u.protocol)){remote.push(u.origin);return r.abort()}
   if(req.method()!=='GET'&&!(req.method()==='POST'&&(u.origin===f.origin&&[root+'/start',root+'/catalog/start',root+'/catalog/logout'].includes(u.pathname)||u.origin===f.issuer&&u.pathname.startsWith('/consent/')))){unexpectedWrites.push(u.pathname);return r.abort()}
   if(u.pathname==='/studio/api/session/catalog/status')statusReads++
   assert.ok(!req.url().includes('local-owned.png')&&!req.url().includes(encodeURIComponent('本机授权验收草稿')))
   return r.continue()})
  if(i)await c.addCookies([{name:'fixture_idp',value:'B',url:f.issuer,secure:true,sameSite:'Lax'}])
  const p=await c.newPage();c.on('page',page=>page.on('pageerror',e=>errors.push(e.message)));p.on('pageerror',e=>errors.push(e.message))
  const button=(name,page=p)=>page.getByRole('button',{name,exact:true}),link=(name,page=p)=>page.getByRole('link',{name,exact:true}),label=name=>p.getByLabel(name,{exact:true}),access=p.locator('.kw-catalog-access'),out=label('本站售价快照')
  async function state(s){await p.locator('.kw-catalog-access[data-access-state="'+s+'"]').waitFor({state:'visible',timeout:10000})}
  async function popup(name){const opened=p.waitForEvent('popup');await link(name).click();return opened}
  async function closePopup(a){await a.close();await p.bringToFront()}
  function draft(){return Promise.all([label('创作提示词').inputValue(),p.locator('.kc-irs-slot').count()]).then(([v,n])=>{assert.equal(v,'本机授权验收草稿');assert.equal(n,1)})}
  async function authorize(){const a=await popup('单独授权目录与报价（新窗口）');await button('继续到本站目录授权',a).click();await button('同意这项独立授权',a).click();await button('撤销本次目录与报价授权',a).waitFor();await closePopup(a)}
  async function quote(){await button('读取其视频规格').click();await label('获准片长').fill('4');await button('查询此规格售价').click();await out.waitFor();assert.match(await out.innerText(),/0\.12345678 USD \/ 条/);assert.ok(await button('进入生成确认').isDisabled())}
  const before=f.counts.catalogReads.length
  await p.goto(f.origin+'/#/create');await state('unchecked');assert.equal(statusReads,0);assert.equal(f.counts.catalogReads.length,before)
  await label('创作提示词').fill('本机授权验收草稿')
  await button('参考素材角色装配').click()
  await p.getByLabel('我有权将本次选中的文件作为本机参考使用').check()
  const fixturePng=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=80;c.height=60;const ctx=c.getContext('2d');ctx.fillStyle='#186a9a';ctx.fillRect(0,0,80,60);ctx.fillStyle='#ffa344';ctx.fillRect(0,0,40,30);return c.toDataURL('image/png').split(',')[1]})
  await label('选择本机参考原件').setInputFiles({name:'local-owned.png',mimeType:'image/png',buffer:Buffer.from(fixturePng,'base64')})
  await p.locator('.kc-irs-slot').filter({hasText:'local-owned.png'}).waitFor()
  await button('检查目录授权').click();await state('signed-out');assert.equal(f.counts.catalogReads.length,before)
  let a=await popup('前往本站登录（新窗口）');await button('继续到本站授权',a).click();await button('同意这项独立授权',a).click();await button('退出此会话',a).waitFor();await closePopup(a)
  await button('读取我的授权分组').click();await state('grant-required');assert.equal(f.counts.catalogReads.length,before);assert.match(await access.innerText(),/账户已登录 · 独立目录未授权/)
  await p.screenshot({path:path.join(evidence,width+'-grant-required.png')})
  await authorize()
  await button('检查目录授权').click();await state('granted');assert.equal(f.counts.catalogReads.length,before,'status never reads issuer catalog');await draft()
  await button('模型广场').first().click();await button('读取我的授权分组').click();await label('已授权分组').selectOption('7')
  const card=p.locator('.kc-wc-model-card').filter({hasText:model})
  await card.waitFor();assert.match(await card.innerText(),/待核实|仅可浏览/)
  await card.locator('.kc-wc-primary').click();assert.equal(await label('待核对模型').inputValue(),model);await quote();await draft()
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));await out.scrollIntoViewIfNeeded();await p.screenshot({path:path.join(evidence,width+'-quote.png')})
  a=await popup('管理或撤销独立授权（新窗口）');assert.equal(await out.count(),0);assert.equal(await label('待核对模型').count(),0)
  await button('撤销本次目录与报价授权',a).click();await button('继续到本站目录授权',a).waitFor();await closePopup(a)
  let n=f.counts.catalogReads.length;await button('读取我的授权分组').click();await state('grant-required');assert.equal(f.counts.catalogReads.length,n);await draft()
  assert.equal(await p.evaluate(async url=>(await fetch(url)).status,prof),200,'original account stays signed in')
  await authorize()
  await p.clock.install({time:new Date(Date.now())});await button('读取我的授权分组').click();await label('已授权分组').selectOption('7');await label('待核对模型').selectOption(model);await quote()
  n=statusReads;const issuerReads=f.counts.catalogReads.length;await p.clock.fastForward(121_000);await state('grant-expired');assert.equal(await out.count(),0);assert.equal(await label('待核对模型').count(),0);assert.equal(statusReads,n);assert.equal(f.counts.catalogReads.length,issuerReads);await draft()
  assert.ok(await button('进入生成确认').isDisabled());await access.scrollIntoViewIfNeeded();await p.screenshot({path:path.join(evidence,width+'-grant-expired.png')})
  f.state.now+=121000;await button('检查目录授权').click();await state('grant-required');assert.equal(f.counts.catalogReads.length,issuerReads)
  await c.close();console.log('PASS '+width+': zero automatic status/catalog, separate login and grant, original model/group/spec/quote, revoke and local expiry erase cache only, local prompt/owned image retained')
 }
 assert.deepEqual(remote,[]);assert.deepEqual(unexpectedWrites,[]);assert.deepEqual(errors,[]);assert.deepEqual(f.counts.unexpected,[])
 }finally{await browser.close()}
})
