'use strict'
// Built UI + actual isolated SQLite/IndexedDB batch lifecycle, original fixtures.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),{spawn}=require('node:child_process'),{createHash}=require('node:crypto')
const {createMediaLabStore}=require('../web-media-lab-store.cjs'),{createMediaLabRoutes}=require('../web-media-lab-routes.cjs'),{makeFixture,makeImageFixture}=require('./web-media-lab-fixture.cjs')
const root=path.resolve('.artifacts/web'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-media-lab-browser-')),profile=path.join(tmp,'profile'),video=makeFixture(tmp),bytes=makeImageFixture(tmp),otherBytes=makeImageFixture(tmp,'0x785143'),downloads=path.join(tmp,'downloads');fs.mkdirSync(downloads)
const browser=process.env.STUDIO_BROWSER||(process.platform==='linux'?'/usr/bin/chromium':path.join(process.env['ProgramFiles(x86)']||'C:/Program Files (x86)','Microsoft/Edge/Application/msedge.exe'))
const writes=[],remote=[],errors=[],calls=[],wait=ms=>new Promise(r=>setTimeout(r,ms))
const site={environment:'b-test',region:'fixture',tenantId:'studio',issuer:'https://fixture.invalid',clientId:'fixture-web',webMediaLab:{registered:true,synthetic:true,mediaKinds:['image','video']}},binding={...site,sessionRef:'fixture',generation:'one',subject:'u_3',scopes:['profile'],expiresAt:Date.now()+900000,groupId:7,allowedGroupIds:[7,8]}
let enabled=false,store,registered,unregistered,holdNext=false,held=0
function fixture(origin,image=bytes){
 store?.close();store=createMediaLabStore({filename:path.join(tmp,'fixture.db'),fixtureBytes:video,imageFixtureBytes:image,queueMs:3200,runMs:1700})
 const adapter={async resolveSession(){return {state:'authenticated',binding}},async isSessionCurrent(){return true},async authorizeMediaLab(b){return {binding:b,bindingRef:'synthetic-fixture-id',synthetic:true,groupIds:[7,8],mediaKinds:['image','video']}}}
 registered=createMediaLabRoutes({origin,sites:[site],adapter,store});unregistered=createMediaLabRoutes({origin})
}
async function until(f,label){const start=Date.now();while(Date.now()-start<18000){try{const v=await f();if(v)return v}catch{}await wait(50)}throw Error('Timeout: '+label)}
const server=http.createServer((q,r)=>{
 if(q.url.startsWith('/studio/api/media-lab/')){calls.push(q.method+' '+q.url)
  if(holdNext&&q.method==='POST'&&q.url==='/studio/api/media-lab/tasks'){holdNext=false;const end=r.end.bind(r);r.end=(...args)=>{held++;setTimeout(()=>{if(!r.destroyed)end(...args)},1800);return r}}
  return void (enabled?registered:unregistered)(q,r)}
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
 await ctl.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads,eventsEnabled:true})
 target.on('Network.requestWillBeSent',p=>{if(!p.request.url.startsWith(origin+'/')&&!/^(blob:|data:|about:)/.test(p.request.url))remote.push(p.request.url)})
 target.on('Runtime.exceptionThrown',()=>errors.push('runtime exception'))
 target.on('Page.javascriptDialogOpening',p=>{const valid=p.type==='confirm'&&/^(将当前已核对的 2 镜一次创建为本机视频工坊项目|确认仅创建 |仅取消这一项原本机测试|确认仅归档此本机固定测试文件|下载已校验的本机合成|切换到另一个已存在的测试操作)/.test(p.message);if(!valid)errors.push('unexpected dialog '+p.message);void target.send('Page.handleJavaScriptDialog',{accept:valid})})
 const js=async(expression)=>{const r=await target.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value}
 const label=k=>'[aria-label="'+k+'"]',Q=JSON.stringify,visible=s=>until(()=>js('document.body.innerText.includes('+Q(s)+')'),s)
 const selector=k=>'[...document.querySelectorAll("button")].find(e=>e.innerText.trim()==='+Q(k)+'&&e.getClientRects().length)'
 const click=async(k)=>{const s=selector(k);await until(()=>js('!!('+s+'&&!'+s+'.disabled)'),k);await js(s+'.click()');await wait(50)}
 const input=async(k,value)=>{const sel=label(k);await until(()=>js('!!document.querySelector('+Q(sel)+')'),k);await js('(()=>{const e=document.querySelector('+Q(sel)+');Object.getOwnPropertyDescriptor(e.tagName==="INPUT"?HTMLInputElement.prototype:HTMLTextAreaElement.prototype,"value").set.call(e,'+Q(value)+');e.dispatchEvent(new Event("input",{bubbles:true}))})()');await wait(30)}
 const select=async(k,value,contains=false)=>{const sel=label(k),match=contains?'o.text.includes('+Q(value)+')':'o.value==='+Q(value)
  await until(()=>js('Array.from(document.querySelector('+Q(sel)+')?.options||[]).some(o=>'+match+')'),k)
  await js('(()=>{const e=document.querySelector('+Q(sel)+');e.value=[...e.options].find(o=>'+match+').value;e.dispatchEvent(new Event("change",{bubbles:true}))})()')}
 const pathTo=async(r)=>{await target.send('Page.navigate',{url:origin+'/#/'+r})}
 const posts=()=>calls.filter(s=>s==='POST /studio/api/media-lab/tasks').length
 const operation=n=>js('document.querySelector('+Q(label('批量原操作号 '+n))+')?.value')
 const state=n=>js('document.querySelector('+Q(label('批量状态 '+n))+')?.innerText')
 const count=()=>js('document.querySelectorAll(".kw-lab-batch .kw-lab-row").length')
 const historyRows=()=>js('document.querySelectorAll(".kw-lab-history [aria-label=历史原操作号]").length')
 const readHistory=async()=>{await click('读取当前合成本机历史');await visible('个本机原操作，只读快照')}
 const historyRecover=async op=>{
  await input('合成历史搜索原操作号',op);assert.equal(await historyRows(),1)
  await js('document.querySelector('+Q(label('核对此历史原操作 '+op))+').click()');await visible('已读取原测试操作')
  assert.equal(await js('document.querySelector('+Q(label('当前本机测试操作号'))+').value'),op)
 }
 async function verifyDelivery(op,kind,original,n){
  const suffix=n?' · 第 '+n+' 项':'',expected=createHash('sha256').update(original).digest('hex'),media=kind==='image'?'原创合成PNG原件':'固定合成MP4原件',sel=label(media+suffix)
  await click('校验并预览原件'+suffix);await visible('已取得并校验原始测试文件')
  if(kind==='image')await until(()=>js('document.querySelector('+Q(sel)+')?.naturalWidth===1024&&document.querySelector('+Q(sel)+')?.naturalHeight===1024'),'actual PNG preview')
  else await until(()=>js('document.querySelector('+Q(sel)+')?.videoWidth===1280&&document.querySelector('+Q(sel)+')?.videoHeight===720&&Math.abs(document.querySelector('+Q(sel)+').duration-15)<.2'),'actual MP4 preview metadata')
  // CSP intentionally forbids fetch(blob:). Verify the actual decoded media
  // and the digest of bytes verified immediately before its blob URL was made;
  // independently compare the actual downloaded original byte for byte below.
  const received=await js('document.querySelector('+Q(sel)+').closest(".kw-lab-preview").innerText')
  assert(received.includes(original.length+' 字节'));assert(received.includes(expected))
  await click('关闭原件预览'+suffix);assert(!await js('!!document.querySelector('+Q(sel)+')'))
  await click('下载已校验原件'+suffix);await visible('已发起原件下载')
  const filename=path.join(downloads,'Studio-合成测试-'+op+(kind==='image'?'.png':'.mp4'))
  await until(()=>fs.existsSync(filename)&&fs.statSync(filename).size===original.length,'actual downloaded original')
  assert.deepEqual(fs.readFileSync(filename),original)
  const archived=await js('new Promise((ok,no)=>{const r=indexedDB.open("kejicode-studio-workspace",1);r.onerror=()=>no(r.error);r.onsuccess=()=>{const db=r.result,g=db.transaction("workspace").objectStore("workspace").get("current");g.onsuccess=()=>{ok(!!g.result?.works.some(w=>w.id==='+Q('lab_'+op)+'));db.close()};g.onerror=()=>no(g.error)}})')
  assert.equal(archived,false,'preview and direct download do not archive or modify actual workspace')
 }
 const activate=async()=>{await click('检查本机媒体测试授权');await visible('已取得明确注册的本机合成测试授权');await until(()=>js('!!document.querySelector('+Q(label('批量测试来源工程'))+')'),'batch namespace')}
 const prepare=async(n,scenario,group='7')=>{
  await select('批量测试分组 '+n,group);await select('批量测试场景 '+n,scenario)
  await js('document.querySelector('+Q(label('批量确认文字权利 '+n))+').click()');await click('预检第 '+n+' 项');await visible('该项已完成逐行预检')
 }
 const chooseSources=async(title)=>{
  await select('批量测试来源工程',title,true)
  const selected=await js('Array.from(document.querySelectorAll(".kw-lab-batch > fieldset input[type=checkbox]")).filter(e=>!e.disabled).map(e=>e.getAttribute("aria-label"))')
  assert.equal(selected.length,2)
  for(const k of selected)await js('document.querySelector('+Q(label(k))+').click()')
  await click('添加所选为独立待办');await visible('已保存所选本机草稿')
 }
 const waitState=async(n,expected)=>until(async()=>String(await state(n)).includes('（'+expected+'）'),n+' '+expected)
 async function verifyArchive(n,title,stage,original,mime){
  const op=await operation(n);await click('归档第 '+n+' 项测试文件');await visible('单项固定测试文件已归档到原工程阶段')
  const saved=await js('new Promise((ok,no)=>{const r=indexedDB.open("kejicode-studio-workspace",1);r.onerror=()=>no(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction("workspace"),g=tx.objectStore("workspace").get("current");g.onsuccess=async()=>{const w=g.result.works.find(w=>w.id==='+Q('lab_'+op)+'),p=g.result.projects.find(p=>p.title==='+Q(title)+'),s=p?.stages.find(s=>s.id==='+Q(stage)+');db.close();const raw=w?.source.startsWith('+Q('data:'+mime+';base64,')+')?Uint8Array.from(atob(w.source.split(",")[1]),x=>x.charCodeAt(0)):new Uint8Array();const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",raw))).map(x=>x.toString(16).padStart(2,"0")).join("");ok({bytes:raw.length,digest,linked:!!s?.workIds.includes('+Q('lab_'+op)+')})};g.onerror=()=>no(g.error)}})')
  assert.equal(saved.bytes,original.length);assert.equal(saved.digest,createHash('sha256').update(original).digest('hex'));assert.equal(saved.linked,true)
  assert(await js(selector('归档第 '+n+' 项测试文件')+'.disabled'))
 }
 for(const [iteration,width] of [1280,390].entries()){
  const offset=iteration*4,one=offset+1,two=offset+2,three=offset+3,four=offset+4
  enabled=false;await target.send('Emulation.setDeviceMetricsOverride',{width,height:840,deviceScaleFactor:1,mobile:false});await pathTo('drama');await visible('剧本编辑')
  const videoTitle='批量视频工程 '+width,graphicTitle='批量图文工程 '+width
  for(const [k,v] of Object.entries({'项目名称':videoTitle,'目标受众':'原创作者','创作目标':'原创纸灯双镜头验证','角色 / 核心主体':'纸灯','场景与环境':'桌面','导演专属补问':'折纸演示','素材与授权说明':'自有合成文字','导演剧本':'画面：纸灯展开。\n画面：光照在桌面。'}))await input(k,v)
  await click('按本机规则拆分并预览镜头');await click('确认镜头并创建一个本机视频项目');await visible(videoTitle)
  await pathTo('projects');await visible('专业工坊 · 项目工作区');await select('工坊类型','graphic');await input('项目名称',graphicTitle);await click('创建项目');await visible(graphicTitle)
  await click('专业编辑器');await visible('多页图文排版编辑器');await input('本页标题','自有原创封面 '+width);await input('本页正文','原创封面正文');await click('＋ 新增');await input('本页标题','自有原创第二页 '+width);await input('本页正文','原创第二页正文');await wait(400)
  await pathTo('tasks');await visible('独立本机媒体任务测试');const pre=posts();await click('检查本机媒体测试授权');await visible('当前未注册本机媒体测试服务')
  assert.equal(await count(),0);assert.equal(posts(),pre)
  enabled=true;await activate();assert.equal(await count(),offset)
  await chooseSources(videoTitle);await chooseSources(graphicTitle);assert.equal(await count(),offset+4);assert.equal(posts(),pre)
  await input('批量测试文字 '+one,'自有原创编辑后的纸灯文本 '+width)
  await select('批量测试分组 '+one,'7');await click('保存第 '+one+' 项草稿');await visible('已保存未确认草稿')
  await target.send('Page.reload',{ignoreCache:true});await visible('独立本机媒体任务测试');await activate();await visible('已恢复当前合成绑定的本机待办');assert.equal(await count(),offset+4)
  assert.equal(await js('document.querySelector('+Q(label('批量测试文字 '+one))+').value'),'自有原创编辑后的纸灯文本 '+width)
  assert(await js(selector('预检第 '+one+' 项')+'.disabled'));assert.equal(await operation(one),undefined);assert.equal(posts(),pre)
  await prepare(one,'success');await prepare(two,'failure');await prepare(three,'success','8');await prepare(four,width===1280?'unknown':'success','8')
  assert.equal(posts(),pre);assert(await js('!!'+selector('确认创建已预检项（4）')))
  await select('批量测试筛选工程',videoTitle,true);assert.equal(await count(),2);assert(await js('!!'+selector('确认创建筛选内已预检项（2）')))
  await click('清除批量筛选');assert.equal(await count(),offset+4);assert.equal(posts(),pre)
  // No POST before the explicit batch confirmation. At narrow width hold the first accepted response and pause.
  if(width===390){
   holdNext=true;const startHeld=held
   await click('确认创建已预检项（4）');await until(()=>held===startHeld+1,'first committed but response held')
   await click('停止批量等待和剩余创建');await visible('已停止等待与剩余批量确认')
   await until(()=>operation(one),'original operation durable');const original=await operation(one)
   assert.equal(posts(),pre+1);assert.equal(await operation(two),undefined)
   fixture(origin);await target.send('Page.reload',{ignoreCache:true});await visible('独立本机媒体任务测试');await activate();await visible('已恢复当前合成绑定的本机待办')
   assert.equal(await operation(one),original);assert.equal(await operation(two),undefined);assert.equal(posts(),pre+1)
   await click('只读核对第 '+one+' 项');await visible('已只读核对选定原操作')
   await prepare(two,'failure');await prepare(three,'success','8');await prepare(four,'success','8')
   await click('确认创建已预检项（3）');await visible('已明确受理 3 项本机测试')
   await click('取消第 '+four+' 项原测试');await waitState(four,'cancelled')
  }else{
   await click('确认创建已预检项（4）');await visible('已明确受理 4 项本机测试')
  }
  const originalOps=await Promise.all([one,two,three,four].map(operation));assert.equal(new Set(originalOps).size,4);assert(originalOps.every(x=>/^[0-9a-f-]{36}$/.test(x)))
  assert.equal(posts(),pre+4);assert(await js(selector('确认创建已预检项（0）')+'.disabled'))
  fixture(origin);await target.send('Page.reload',{ignoreCache:true});await visible('独立本机媒体任务测试');await activate();await visible('已恢复当前合成绑定的本机待办')
  assert.deepEqual(await Promise.all([one,two,three,four].map(operation)),originalOps);assert.equal(posts(),pre+4)
  await wait(5200);await click('核对全部已确认原操作');await visible('已只读核对选定原操作')
  await waitState(one,'completed');await waitState(two,'failed');await waitState(three,'completed');await waitState(four,width===1280?'unknown':'cancelled')
  assert(await js(selector('归档第 '+two+' 项测试文件')+'.disabled'));assert(await js(selector('归档第 '+four+' 项测试文件')+'.disabled'))
  await select('批量测试筛选状态','failed');assert.equal(await count(),iteration+1)
  await click('清除批量筛选');await input('批量测试搜索',originalOps[2]);assert.equal(await count(),1);assert.equal(await operation(three),originalOps[2]);await click('清除批量筛选')
  // Both real result entry points, four verified actual original downloads; no archive until separately confirmed.
  if(width===1280){await verifyDelivery(originalOps[0],'video',video,one);await readHistory();assert.equal(await historyRows(),4);await historyRecover(originalOps[2]);await verifyDelivery(originalOps[2],'image',bytes)}
  else{await verifyDelivery(originalOps[2],'image',bytes,three);await readHistory();assert.equal(await historyRows(),8);await historyRecover(originalOps[0]);await verifyDelivery(originalOps[0],'video',video)}
  await click('隐藏本机合成历史')
  await verifyArchive(one,videoTitle,'clip',video,'video/mp4');await verifyArchive(three,graphicTitle,'cover',bytes,'image/png')
  await select('批量测试筛选状态','archived');assert.equal(await count(),(iteration+1)*2);await click('清除批量筛选')
  assert.equal(posts(),pre+4);assert(await js('document.documentElement.scrollWidth<=innerWidth+2'))
 }
 // Same completed PNG task with replaced fixture digest: neither original result nor refund can be inferred.
 fixture(origin,otherBytes);await target.send('Page.reload',{ignoreCache:true});await visible('独立本机媒体任务测试');await activate()
 await readHistory();await select('合成历史筛选状态','missing');assert.equal(await historyRows(),2)
 const missing=await js('document.querySelector(".kw-lab-history [aria-label=历史原操作号]").value')
 await historyRecover(missing);await visible('已完成但原测试文件不可用');assert(!await js('!!'+selector('下载已校验原件')))
 await click('核对全部已确认原操作');await visible('已只读核对选定原操作');await select('批量测试筛选状态','missing');await until(async()=>await count()===2,'both changed fixture rows');assert.equal(posts(),8)
 binding.subject='u_9';await activate();await visible('可从真实本机工程添加待办');assert.equal(await count(),0);await readHistory();assert.equal(await historyRows(),0)
 binding.subject='u_3';await activate();await visible('已恢复当前合成绑定的本机待办');assert.equal(await count(),8);await readHistory();assert.equal(await historyRows(),8)
 assert.deepEqual(remote,[]);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);assert.equal(posts(),8)
 assert.equal(calls.filter(s=>s.includes('/cancel?')&&s.startsWith('POST')).length,1)
 assert.equal(calls.filter(s=>s.includes('/result?')&&s.startsWith('GET')).length,12)
 assert.equal(fs.readdirSync(downloads).length,4)
 console.log('PASS built Studio 1280/390: real multi-shot + authored graphic page selection, editable durable drafts; per-row rights, explicit batch confirmation, original IDs committed before POST, paused accepted response recovery, independent success/failure/unknown/cancel, four exact original artifacts linked to actual stages; explicit history and filters, same-operation recovery, real PNG/MP4 preview and exact original downloads, changed fixture unavailable, no replay, account recovery isolation or external/financial requests.')
})().catch(async e=>{console.error(e.stack);if(target){try{const r=await target.send('Runtime.evaluate',{expression:'location.hash+" "+document.body.innerText.slice(0,3200)',returnByValue:true});console.error(r.result.value)}catch{}}process.exitCode=1}).finally(async()=>{target?.close();if(ctl){try{await ctl.send('Browser.close')}catch{}ctl.close()}edge?.kill();server.close();store?.close();await wait(400);try{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:4,retryDelay:180})}catch{}})
