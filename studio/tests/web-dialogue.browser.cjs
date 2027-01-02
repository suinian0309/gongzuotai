'use strict'
// Actual built Web application, synthetic loopback authorization only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),{spawn}=require('node:child_process')
const {createWebDialogueRoutes}=require('../web-dialogue-routes.cjs')
const root=path.resolve('.artifacts/web'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-dialogue-')),profile=path.join(tmp,'profile'),downloads=path.join(tmp,'downloads');fs.mkdirSync(downloads)
const browser=process.env.STUDIO_BROWSER||(process.platform==='linux'?'/usr/bin/chromium':path.join(process.env['ProgramFiles(x86)']||'C:/Program Files (x86)','Microsoft/Edge/Application/msedge.exe'))
const remote=[],errors=[],replies=[],badWrites=[],reads=[],wait=ms=>new Promise(r=>setTimeout(r,ms))
const site={environment:'b-test',region:'fixture',tenantId:'studio',issuer:'https://fixture.invalid',clientId:'fixture-web',webDialogue:{registered:true,synthetic:true}},binding={...site,sessionRef:'fixture-session',generation:'one',subject:'u_12',scopes:['profile'],expiresAt:Date.now()+900000}
let enabled=false,active=true,delay=0,unregistered,registered
function fixture(origin){
 unregistered=createWebDialogueRoutes({origin})
 registered=createWebDialogueRoutes({origin,sites:[site],adapter:{async resolveSession(){return active?{state:'authenticated',binding}:{state:'signed-out'}},async isSessionCurrent(){return active},async authorizeDialogue(b){if(delay)await wait(delay);return {binding:b,synthetic:true}}}})
}
async function until(f,label){const start=Date.now();while(Date.now()-start<15000){try{const v=await f();if(v)return v}catch{}await wait(50)}throw Error('Timeout: '+label)}
const server=http.createServer((q,r)=>{
 const u=new URL(q.url,'http://127.0.0.1')
 if(u.pathname==='/studio/api/dialogue/status'&&q.method==='GET'){reads.push(q.url);return void (enabled?registered:unregistered)(q,r)}
 if(u.pathname==='/studio/api/dialogue/reply'&&q.method==='POST'){replies.push(q.url);return void (enabled?registered:unregistered)(q,r)}
 if(q.method!=='GET'){badWrites.push(q.method+' '+q.url);r.writeHead(405);return r.end()}
 const p=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!p.startsWith(root+path.sep)||!fs.existsSync(p)){r.writeHead(404);return r.end()}r.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'})[path.extname(p)]||'application/octet-stream');fs.createReadStream(p).pipe(r)})
function cdp(url){return new Promise((resolve,reject)=>{const ws=new WebSocket(url),calls=new Map(),events=new Map();let id=0;ws.onerror=reject;ws.onopen=()=>resolve({send:(method,params={})=>new Promise((ok,no)=>{const i=++id,tm=setTimeout(()=>{calls.delete(i);no(Error('CDP '+method))},15000);calls.set(i,m=>{clearTimeout(tm);if(m.error)no(Error(m.error.message));else ok(m.result)});ws.send(JSON.stringify({id:i,method,params}))}),on:(event,f)=>events.set(event,f),close:()=>ws.close()});ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){calls.get(m.id)?.(m);calls.delete(m.id)}else events.get(m.method)?.(m.params)}})}
let edge,target,ctl
;(async()=>{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;fixture(origin)
 edge=spawn(browser,['--headless=new','--no-first-run','--disable-gpu','--disable-background-networking','--disable-extensions','--disable-sync','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true})
 const [port,url]=await until(()=>fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').trim().split(/\r?\n/),'isolated browser')
 ctl=await cdp('ws://127.0.0.1:'+port+url);await ctl.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});target=await cdp((await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page').webSocketDebuggerUrl)
 for(const scope of ['Network','Page','Runtime','DOM'])await target.send(scope+'.enable')
 target.on('Network.requestWillBeSent',p=>{if(!p.request.url.startsWith(origin+'/')&&!/^(blob:|data:|about:)/.test(p.request.url))remote.push(p.request.url)})
 target.on('Runtime.exceptionThrown',()=>errors.push('runtime exception'))
 target.on('Page.javascriptDialogOpening',p=>{const valid=p.type==='confirm'&&/^(手动保存当前|恢复本机已保存|当前会话或未提交|保存旧轮修改|用对话带来的待审|新建空白会话|用本技能文本替换)/.test(p.message);if(!valid)errors.push('unexpected dialog '+p.message);void target.send('Page.handleJavaScriptDialog',{accept:valid})})
 const js=async(expression)=>{const r=await target.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value}
 const label=k=>'[aria-label="'+k+'"]',Q=JSON.stringify,visible=s=>until(()=>js('document.body.innerText.includes('+Q(s)+')'),s)
 const selector=k=>'[...document.querySelectorAll("button")].find(e=>e.innerText.trim()==='+Q(k)+'&&e.getClientRects().length)'
 const click=async(k)=>{const s=selector(k);await until(()=>js('!!('+s+'&&!'+s+'.disabled)'),k);await js(s+'.click()');await wait(50)}
 const input=async(k,value)=>{const sel=label(k);await until(()=>js('!!document.querySelector('+Q(sel)+')'),k);await js('(()=>{const e=document.querySelector('+Q(sel)+');Object.getOwnPropertyDescriptor(e.tagName==="INPUT"?HTMLInputElement.prototype:HTMLTextAreaElement.prototype,"value").set.call(e,'+Q(value)+');e.dispatchEvent(new Event("input",{bubbles:true}))})()');await wait(30)}
 const select=async(k,value)=>{const sel=label(k);await until(()=>js('Array.from(document.querySelector('+Q(sel)+')?.options||[]).some(o=>o.value==='+Q(value)+')'),k);await js('(()=>{const e=document.querySelector('+Q(sel)+');e.value='+Q(value)+';e.dispatchEvent(new Event("change",{bubbles:true}))})()')}
 const count=()=>js('document.querySelectorAll(".kd-dialogue-turn").length')
 const assertCount=async(n)=>{assert.equal(await count(),n)}
 const checkRights=()=>js('document.querySelector('+Q(label('确认本机合成内容权利'))+').click()')
 async function pathTo(p){await target.send('Page.navigate',{url:origin+'/#/'+p})}
 async function openDraft(index){await js('document.querySelectorAll(".kd-dialogue-turn")[ '+index+' ].querySelector("details summary").click()')}
 for(const width of [1280,390]){
  enabled=false;active=true;delay=0;const readStart=reads.length,postStart=replies.length,title='合成对话 '+width
  await target.send('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:false});if(width!==1280){await pathTo('home');await visible('每一个镜头')}await pathTo('dialogue');await visible('AI 对话与技能');await until(()=>js("document.querySelectorAll('.kd-dialogue-turn').length===0"),'fresh conversation for each width');assert.equal(reads.length,readStart)
  await input('对话名称',title);await select('对话技能','studio-char');await input('技能 故事名','纸灯故事');await input('技能 角色','纸片');await click('将技能填入对话输入');await click('添加用户轮次');await assertCount(1)
  await click('检查本机合成授权');await visible('当前未注册本机合成对话服务');assert(await js(selector('运行本机合成回复')+'.disabled'));assert.equal(replies.length,postStart)
  await input('创作对话输入','作者手写核实：自然光和纸片');await click('添加手写回复');await assertCount(2)
  await input('创作对话输入','请继续整理原创纸灯镜头');await click('添加用户轮次');await assertCount(3)
  enabled=true;await click('检查本机合成授权');await visible('已取得本机合成环境授权');assert(await js(selector('运行本机合成回复')+'.disabled'))
  await checkRights();await click('运行本机合成回复');await visible('本机规则合成 · 第 2 轮');await assertCount(4)
  await input('创作对话输入','继续第三轮');await click('添加用户轮次');await assertCount(5)
  await wait(1050);delay=700;await checkRights();await click('运行本机合成回复');await click('取消当前操作');await visible('已取消本次操作');await wait(1600);await assertCount(5)
  delay=0;await wait(1050);await checkRights();await click('运行本机合成回复');await visible('本机规则合成 · 第 3 轮');await assertCount(6)
  await click('编辑第 6 条');await input('编辑创作台草稿','人工确认原创提示 '+width);await input('编辑对话分镜','画面：原创纸灯 '+width+'\n画面：收束。');await click('应用本轮修改')
  await click('保存会话到本机');await visible('本机已保存会话');assert(await js('document.documentElement.scrollWidth<=innerWidth+2'))
  const local=await js('localStorage.getItem("kejicode.studio.local-dialogue.v1")');assert(local.includes('人工确认原创提示'));assert(!local.includes('fixture-session')&&!local.includes('requestId')&&!local.includes('expiresAt'))
  if(width===1280){await click('导出会话 JSON');const file=await until(()=>fs.readdirSync(downloads).find(x=>x.endsWith('.json')),'dialogue JSON download');assert.equal(JSON.parse(fs.readFileSync(path.join(downloads,file))).title,title)}
  await target.send('Page.reload',{ignoreCache:true});await visible('AI 对话与技能');await assertCount(0);await click('恢复本机已保存会话');await visible('已恢复独立本机副本');await assertCount(6);await visible('尚未验证可用授权')
  await openDraft(5);await click('第 6 条草稿带到创作台');await until(()=>js('location.hash==="#/create"&&document.querySelector('+Q(label('创作提示词'))+')?.value==='+Q('人工确认原创提示 '+width)),'creator draft')
  await pathTo('dialogue');await visible('AI 对话与技能');await click('恢复本机已保存会话');await openDraft(5);await click('第 6 条剧本带到导演台');await visible('对话带来的待审剧本');assert.equal(await js('document.querySelector('+Q(label('导演剧本'))+').value'),'')
  await click('填入导演剧本');await until(()=>js('document.querySelector('+Q(label('导演剧本'))+').value.includes('+Q('原创纸灯 '+width)+')'),'director editable script')
  await pathTo('dialogue');await visible('AI 对话与技能');await click('恢复本机已保存会话')
  await input('创作对话输入','第四轮授权失效');await click('添加用户轮次');await assertCount(7);await click('检查本机合成授权');await visible('已取得本机合成环境授权');active=false;await checkRights();await click('运行本机合成回复');await visible('本机合成会话未登录或已失效');await assertCount(7);assert(await js(selector('运行本机合成回复')+'.disabled'))
  await click('恢复本机已保存会话');await click('编辑第 1 条');await input('编辑对话正文','重新开始');await click('应用本轮修改');await assertCount(1)
  assert(replies.length-postStart>=3&&replies.length-postStart<=4,'manual explicit synthetic requests only, cancellation may precede dispatch')
 }
 assert.deepEqual(remote,[]);assert.deepEqual(badWrites,[]);assert.deepEqual(errors,[]);console.log('PASS built Studio 1280/390: skill -> manual and authorized synthetic multi-turn; no registration/rights block; cancel and revoked session ignore reply; local save/restore & JSON download; edit invalidates obsolete turns; structured drafts reach editable creator and director; zero remote/provider/paid writes.')
})().catch(async e=>{console.error(e.stack);if(target){try{const r=await target.send('Runtime.evaluate',{expression:'document.body.innerText.slice(0,3000)+JSON.stringify([...document.querySelectorAll("input,select,button")].map(x=>({label:x.getAttribute("aria-label"),value:x.value,text:x.innerText,disabled:x.disabled})))',returnByValue:true});console.error(r.result.value)}catch{}}process.exitCode=1}).finally(async()=>{target?.close();if(ctl){try{await ctl.send('Browser.close')}catch{}ctl.close()}edge?.kill();server.close();await wait(400);try{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:4,retryDelay:180})}catch{}})
