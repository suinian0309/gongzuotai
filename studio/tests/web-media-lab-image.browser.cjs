'use strict'
// Built UI + actual isolated SQLite, internal deterministic worker and original silent MP4.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),{spawn}=require('node:child_process'),{createHash}=require('node:crypto')
const {createMediaLabStore}=require('../web-media-lab-store.cjs'),{createMediaLabRoutes}=require('../web-media-lab-routes.cjs'),{makeFixture,makeImageFixture}=require('./web-media-lab-fixture.cjs')
const root=path.resolve('.artifacts/web'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-media-lab-browser-')),profile=path.join(tmp,'profile'),video=makeFixture(tmp),bytes=makeImageFixture(tmp)
const browser=process.env.STUDIO_BROWSER||(process.platform==='linux'?'/usr/bin/chromium':path.join(process.env['ProgramFiles(x86)']||'C:/Program Files (x86)','Microsoft/Edge/Application/msedge.exe'))
const writes=[],remote=[],errors=[],calls=[],wait=ms=>new Promise(r=>setTimeout(r,ms))
const site={environment:'b-test',region:'fixture',tenantId:'studio',issuer:'https://fixture.invalid',clientId:'fixture-web',webMediaLab:{registered:true,synthetic:true,mediaKinds:['image','video']}},binding={...site,sessionRef:'fixture',generation:'one',subject:'u_3',scopes:['profile'],expiresAt:Date.now()+900000,groupId:7,allowedGroupIds:[7,8]}
let enabled=false,store,registered,unregistered
function fixture(origin){
 store?.close();store=createMediaLabStore({filename:path.join(tmp,'fixture.db'),fixtureBytes:video,imageFixtureBytes:bytes,queueMs:1800,runMs:1500})
 const adapter={async resolveSession(){return {state:'authenticated',binding}},async isSessionCurrent(){return true},async authorizeMediaLab(b){return {binding:b,bindingRef:'synthetic-fixture-id',synthetic:true,groupIds:[7,8],mediaKinds:['image','video']}}}
 registered=createMediaLabRoutes({origin,sites:[site],adapter,store});unregistered=createMediaLabRoutes({origin})
}
async function until(f,label){const start=Date.now();while(Date.now()-start<18000){try{const v=await f();if(v)return v}catch{}await wait(50)}throw Error('Timeout: '+label)}
const server=http.createServer((q,r)=>{
 if(q.url.startsWith('/studio/api/media-lab/')){calls.push(q.method+' '+q.url);return void (enabled?registered:unregistered)(q,r)}
 if(q.method!=='GET'){writes.push(q.method+' '+q.url);r.writeHead(405);return r.end()}
 const u=new URL(q.url,'http://127.0.0.1'),p=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!p.startsWith(root+path.sep)||!fs.existsSync(p)){r.writeHead(404);return r.end()}r.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'})[path.extname(p)]||'application/octet-stream');fs.createReadStream(p).pipe(r)})
function cdp(url){return new Promise((resolve,reject)=>{const ws=new WebSocket(url),calls=new Map(),events=new Map();let id=0;ws.onerror=reject;ws.onopen=()=>resolve({send:(method,params={})=>new Promise((ok,no)=>{const i=++id,tm=setTimeout(()=>{calls.delete(i);no(Error('CDP '+method))},15000);calls.set(i,m=>{clearTimeout(tm);if(m.error)no(Error(m.error.message));else ok(m.result)});ws.send(JSON.stringify({id:i,method,params}))}),on:(event,f)=>events.set(event,f),close:()=>ws.close()});ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){calls.get(m.id)?.(m);calls.delete(m.id)}else events.get(m.method)?.(m.params)}})}
let edge,target,ctl
;(async()=>{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;fixture(origin)
 edge=spawn(browser,['--headless=new','--no-first-run','--disable-gpu','--disable-background-networking','--disable-extensions','--disable-sync','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true})
 const [port,url]=await until(()=>fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').trim().split(/\r?\n/),'isolated browser')
 ctl=await cdp('ws://127.0.0.1:'+port+url);target=await cdp((await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page').webSocketDebuggerUrl)
 for(const scope of ['Network','Page','Runtime','DOM'])await target.send(scope+'.enable')
 target.on('Network.requestWillBeSent',p=>{if(!p.request.url.startsWith(origin+'/')&&!/^(blob:|data:|about:)/.test(p.request.url))remote.push(p.request.url)})
 target.on('Runtime.exceptionThrown',()=>errors.push('runtime exception'))
 target.on('Page.javascriptDialogOpening',p=>{const valid=p.type==='confirm'&&/^(将当前已核对的 2 镜一次创建为本机视频工坊项目|确认将本机合成原创测试PNG|取消当前本机测试实例|切换到另一个已存在的测试操作)/.test(p.message);if(!valid)errors.push('unexpected dialog '+p.message);void target.send('Page.handleJavaScriptDialog',{accept:valid})})
 const js=async(expression)=>{const r=await target.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value}
 const label=k=>'[aria-label="'+k+'"]',Q=JSON.stringify,visible=s=>until(()=>js('document.body.innerText.includes('+Q(s)+')'),s)
 const selector=k=>'[...document.querySelectorAll("button")].find(e=>e.innerText.trim()==='+Q(k)+'&&e.getClientRects().length)'
 const click=async(k)=>{const s=selector(k);await until(()=>js('!!('+s+'&&!'+s+'.disabled)'),k);await js(s+'.click()');await wait(50)}
 const input=async(k,value)=>{const sel=label(k);await until(()=>js('!!document.querySelector('+Q(sel)+')'),k);await js('(()=>{const e=document.querySelector('+Q(sel)+');Object.getOwnPropertyDescriptor(e.tagName==="INPUT"?HTMLInputElement.prototype:HTMLTextAreaElement.prototype,"value").set.call(e,'+Q(value)+');e.dispatchEvent(new Event("input",{bubbles:true}))})()');await wait(30)}
 const select=async(k,value,contains=false)=>{const sel=label(k),match=contains?'o.text.includes('+Q(value)+')':'o.value==='+Q(value)
  await until(()=>js('Array.from(document.querySelector('+Q(sel)+')?.options||[]).some(o=>'+match+')'),k)
  await js('(()=>{const e=document.querySelector('+Q(sel)+');e.value=[...e.options].find(o=>'+match+').value;e.dispatchEvent(new Event("change",{bubbles:true}))})()')}
 const pathTo=async(r)=>{await target.send('Page.navigate',{url:origin+'/#/'+r})}
 const operation=()=>js('document.querySelector('+Q(label('当前本机测试操作号'))+')?.value')
 const posts=()=>calls.filter(s=>s==='POST /studio/api/media-lab/tasks').length
 const hasState=async(s)=>visible('（'+s+'）')
 async function prepare(scenario,group='7'){
  await select('合成测试分组',group);await select('合成媒体类型','image');await select('合成任务场景',scenario);await input('本机测试提示词','自有原创几何测试，固定片并非模型输出')
  assert(await js(selector('预检本机测试任务')+'.disabled'));await js('document.querySelector('+Q(label('确认测试文字权利'))+').click()')
  await click('预检本机测试任务');await visible('商业报价不适用，确认无任何真实计费')
 }
 async function create(scenario,group='7'){const start=posts();await prepare(scenario,group);assert.equal(posts(),start);await click('确认创建一次本机测试任务');await visible('已创建一个独立本机测试任务');assert.equal(posts(),start+1);return await operation()}
 for(const width of [1280,390]){
  enabled=false;await target.send('Emulation.setDeviceMetricsOverride',{width,height:840,deviceScaleFactor:1,mobile:false});await pathTo('projects');await visible('专业工坊 · 项目工作区')
  const title='测试图文工程 '+width
  await select('工坊类型','graphic');await input('项目名称',title);await click('创建项目');await visible(title)
  await pathTo('tasks');await visible('独立本机媒体任务测试');const pre=posts();await click('检查本机媒体测试授权');await visible('当前未注册本机媒体测试服务');assert.equal(posts(),pre)
  enabled=true;await click('检查本机媒体测试授权');await visible('已取得明确注册的本机合成测试授权')
  await prepare('success');await click('取消此次预检');assert.equal(posts(),pre)
  const op=await create('success');assert(/^[0-9a-f-]{36}$/.test(op));assert.equal(posts(),pre+1)
  // Restart store and route context; restore the same operation in the actual UI.
  fixture(origin);await target.send('Page.reload',{ignoreCache:true});await visible('独立本机媒体任务测试');await click('检查本机媒体测试授权')
  await select('恢复本机测试原组','7');await input('恢复本机测试操作号',op);await click('只读恢复原测试任务');await visible('已读取原测试操作');assert.equal(await operation(),op);assert.equal(posts(),pre+1)
  const active=await js('document.body.innerText.includes("（queued）")||document.body.innerText.includes("（running）")')
  if(active)await click('开始只读观察')
  await hasState('completed')
  await select('测试片归档工程',title,true);await select('测试片归档阶段','cover');await click('归档原创测试PNG到本机');await visible('本机原创测试PNG已实际归档')
  const saved=await js('new Promise((ok,no)=>{const r=indexedDB.open("kejicode-studio-workspace",1);r.onerror=()=>no(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction("workspace"),g=tx.objectStore("workspace").get("current");g.onsuccess=async()=>{const w=g.result.works.find(w=>w.id==='+Q('lab_'+op)+'),p=g.result.projects.find(p=>p.title==='+Q(title)+'),s=p?.stages.find(s=>s.id==="cover");db.close();const raw=w?.source.startsWith("data:image/png;base64,")?Uint8Array.from(atob(w.source.split(",")[1]),x=>x.charCodeAt(0)):new Uint8Array();const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",raw))).map(x=>x.toString(16).padStart(2,"0")).join("");ok({bytes:raw.length,digest,linked:!!s?.workIds.includes('+Q('lab_'+op)+')})};g.onerror=()=>no(g.error)}})')
  assert.equal(saved.bytes,bytes.length);assert.equal(saved.digest,createHash('sha256').update(bytes).digest('hex'));assert.equal(saved.linked,true,'actual persisted stage reference')
  assert.equal(posts(),pre+1);assert(await js(selector('归档原创测试PNG到本机')+'.disabled'));assert(await js('document.documentElement.scrollWidth<=innerWidth+2'))
  await pathTo('assets');await visible('本机合成原创测试 PNG')
  await pathTo('tasks');await visible('独立本机媒体任务测试');await click('检查本机媒体测试授权')
  if(width===1280){
   await create('failure');await click('开始只读观察');await hasState('failed');assert(!await js('!!'+selector('归档原创测试PNG到本机')))
   await click('准备新的独立测试');await create('unknown','8');await click('开始只读观察');await hasState('unknown');assert(await js(selector('取消当前本机测试任务')+'.disabled'));assert(!await js('!!'+selector('确认创建一次本机测试任务')))
  }else{
   await create('success');await click('取消当前本机测试任务');await hasState('cancelled');assert(!await js('!!'+selector('归档原创测试PNG到本机')))
  }
  assert(await js('document.documentElement.scrollWidth<=innerWidth+2'))
 }
 assert.deepEqual(remote,[]);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);assert.equal(posts(),5)
 assert.equal(calls.filter(s=>s.includes('/cancel?')&&s.startsWith('POST')).length,1)
 assert.equal(calls.filter(s=>s.includes('/result?')&&s.startsWith('GET')).length,2)
 console.log('PASS built Studio 1280/390: default closed, explicit confirm and original rights, same unique op across SQLite restart, only local GET polling, failed/unknown/cancelled, actual original 1024x1024 PNG archived to real workspace/project, no repeat archive, zero remote, provider or financial writes.')
})().catch(async e=>{console.error(e.stack);if(target){try{const r=await target.send('Runtime.evaluate',{expression:'location.hash+" "+document.body.innerText.slice(0,3200)',returnByValue:true});console.error(r.result.value)}catch{}}process.exitCode=1}).finally(async()=>{target?.close();if(ctl){try{await ctl.send('Browser.close')}catch{}ctl.close()}edge?.kill();server.close();store?.close();await wait(400);try{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:4,retryDelay:180})}catch{}})
