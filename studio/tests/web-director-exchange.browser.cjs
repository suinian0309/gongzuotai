'use strict'
// Built Studio + fresh Microsoft Edge or Chromium profile, loopback only, synthetic author data.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),{spawn}=require('node:child_process')
const root=path.resolve('.artifacts/web'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-director-exchange-')),downloads=path.join(tmp,'downloads')
fs.mkdirSync(downloads)
const browser=process.env.STUDIO_BROWSER||(process.platform==='linux'?'/usr/bin/chromium':path.join(process.env['ProgramFiles(x86)']||'C:/Program Files (x86)','Microsoft/Edge/Application/msedge.exe'))
const writes=[],remote=[],errors=[],wait=ms=>new Promise(r=>setTimeout(r,ms))
async function until(f,label){const start=Date.now();while(Date.now()-start<12000){try{const v=await f();if(v)return v}catch{}await wait(45)}throw Error('Timeout: '+label)}
const server=http.createServer((q,r)=>{if(q.method!=='GET'){writes.push(q.method);r.writeHead(405);return r.end()}const u=new URL(q.url,'http://127.0.0.1'),p=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!p.startsWith(root+path.sep)||!fs.existsSync(p)){r.writeHead(404);return r.end()}r.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'})[path.extname(p)]||'application/octet-stream');fs.createReadStream(p).pipe(r)})
function cdp(url){return new Promise((resolve,reject)=>{const ws=new WebSocket(url),calls=new Map(),events=new Map();let id=0;ws.onerror=reject;ws.onopen=()=>resolve({send:(method,params={})=>new Promise((ok,no)=>{const i=++id,tm=setTimeout(()=>{calls.delete(i);no(Error('CDP '+method))},12000);calls.set(i,m=>{clearTimeout(tm);if(m.error)no(Error(m.error.message));else ok(m.result)});ws.send(JSON.stringify({id:i,method,params}))}),on:(event,f)=>events.set(event,f),close:()=>ws.close()});ws.onmessage=(e)=>{const m=JSON.parse(e.data);if(m.id){calls.get(m.id)?.(m);calls.delete(m.id)}else events.get(m.method)?.(m.params)}})}
let edge,target,ctl
;(async()=>{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port,profile=path.join(tmp,'edge')
 edge=spawn(browser,['--headless=new','--no-first-run','--disable-gpu','--disable-background-networking','--disable-extensions','--disable-sync','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true})
 const [port,url]=await until(()=>fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').trim().split(/\r?\n/),'isolated browser')
 ctl=await cdp('ws://127.0.0.1:'+port+url);await ctl.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});target=await cdp((await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page').webSocketDebuggerUrl)
 for(const scope of ['Network','Page','Runtime','DOM'])await target.send(scope+'.enable')
 target.on('Network.requestWillBeSent',p=>{if(!p.request.url.startsWith(origin+'/')&&!/^(blob:|data:|about:)/.test(p.request.url))remote.push(p.request.url)})
 target.on('Runtime.exceptionThrown',()=>errors.push('runtime exception'))
 target.on('Page.javascriptDialogOpening',p=>{const expected=p.type==='confirm'&&/^(将核对后的 2 镜带入本页可编辑预览|将当前已核对的 2 镜一次创建为本机视频工坊项目)/.test(p.message);if(!expected)errors.push('unexpected dialog');void target.send('Page.handleJavaScriptDialog',{accept:expected})})
 const js=async(expression)=>{const r=await target.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value}
 const label=k=>'[aria-label="'+k+'"]',Q=JSON.stringify
 const textIn=(s)=>until(()=>js('document.body.innerText.includes('+Q(s)+')'),s)
 const click=async(k)=>{const s='[...document.querySelectorAll("button")].find(e=>e.innerText.trim()==='+Q(k)+'&&!e.disabled&&e.getClientRects().length)';await until(()=>js('!!('+s+')'),k);await js(s+'.click()');await wait(50)}
 const input=async(k,value)=>{const selector=label(k);await until(()=>js('!!document.querySelector('+Q(selector)+')'),k);await js('(()=>{const e=document.querySelector('+Q(selector)+');Object.getOwnPropertyDescriptor(e.tagName==="INPUT"?HTMLInputElement.prototype:HTMLTextAreaElement.prototype,"value").set.call(e,'+Q(value)+');e.dispatchEvent(new Event("input",{bubbles:true}))})()');await wait(25)}
 for(const width of [1280,390]){
  await target.send('Emulation.setDeviceMetricsOverride',{width,height:810,deviceScaleFactor:1,mobile:false});await target.send('Page.navigate',{url:origin+'/#/drama'});await textIn('剧本编辑')
  const title='纸灯 '+width;for(const [k,v] of Object.entries({'项目名称':title,'目标受众':'原创作者','创作目标':'纸片的移动','角色 / 核心主体':'折纸','场景与环境':'桌面','导演专属补问':'一次自然光变化','素材与授权说明':'不外传fixture'+width,'导演剧本':'原始手写稿'}))await input(k,v)
  await js('document.querySelector(".kd-dir-ai summary").click()');await click('准备本轮编导简报');await click('导出本轮简报 JSON')
  const pack=await js('JSON.parse(document.querySelector('+Q(label('编导模型输入预览'))+').value)');const file=await until(()=>fs.readdirSync(downloads).find(f=>f==='director-request-'+pack.requestId+'.json'),'actual JSON download');assert.deepEqual(JSON.parse(fs.readFileSync(path.join(downloads,file))),pack);assert(!JSON.stringify(pack).includes('不外传fixture'))
  const row={title:'晨光',visual:'纸灯在桌面展开。',dialogue:'',seconds:2.5,shotType:'近景',movement:'推进',cameraIndex:4},result={schema:'kejicode.director.plan.v1',requestId:pack.requestId,shots:[row,{...row,title:'收束',visual:'折痕映入窗上。',dialogue:'现在回到纸上。'}]}
  await input('待审分镜回复',JSON.stringify({...result,requestId:'stale'}));await click('核对并导入分镜预览');await textIn('交接编号不匹配');assert.equal(await js('document.querySelector('+Q(label('导演剧本'))+').value'),'原始手写稿')
  if(width===390){const filename=path.join(tmp,'owned-result.json');fs.writeFileSync(filename,JSON.stringify(result));const d=await target.send('DOM.getDocument'),e=await target.send('DOM.querySelector',{nodeId:d.root.nodeId,selector:label('选择分镜回复文件')});await target.send('DOM.setFileInputFiles',{nodeId:e.nodeId,files:[filename]});await textIn('已读取本机文本文件')}else await input('待审分镜回复',JSON.stringify(result))
  await click('核对并导入分镜预览');await textIn('已导入 2 镜');await input('镜 1 名称','人工修订'+width);assert(await js('document.documentElement.scrollWidth<=innerWidth+2'));await click('确认镜头并创建一个本机视频项目');await textIn(title);await click('专业编辑器');await textIn('视频分镜编辑器');await until(()=>js('[...document.querySelectorAll("input,textarea")].some(e=>e.value.includes("人工修订'+width+'"))||document.body.innerText.includes("人工修订'+width+'")'),'persisted edited result')
  await click('选择本机分镜镜头')
  async function pick(name,contains){const sel=label(name);await until(()=>js('Array.from(document.querySelector('+Q(sel)+')?.options||[]).some(o=>o.text.includes('+Q(contains)+'))'),contains);await js('(()=>{const s=document.querySelector('+Q(sel)+');s.value=[...s.options].find(o=>o.text.includes('+Q(contains)+')).value;s.dispatchEvent(new Event("change",{bubbles:true}))})()')}
  await pick('单镜创作工程',title);await pick('单镜创作分镜','收束')
  const promptBefore=await js('document.querySelector('+Q(label('单镜创作提示词预览'))+').value');assert(promptBefore.includes('折痕映入窗上'));assert(!promptBefore.includes('现在回到纸上'));assert(!promptBefore.includes('2.5'))
  if(width===390){await js('document.querySelector(".kw-shot-draft-check input").click()');await until(()=>js('document.querySelector('+Q(label('单镜创作提示词预览'))+').value.includes("现在回到纸上")'),'explicit dialogue')}
  const expected=await js('document.querySelector('+Q(label('单镜创作提示词预览'))+').value')
  await click('带此镜头到统一创作台');await until(()=>js('location.hash==="#/create" && document.querySelector('+Q(label('创作提示词'))+')?.value==='+Q(expected)),'editable creator prompt');await textIn('当前没有生成授权');assert(await js('[...document.querySelectorAll("button")].find(e=>e.innerText.includes("进入生成确认")).disabled'))
  await input('创作提示词','另行编辑 '+width);await until(()=>js('document.querySelector('+Q(label('创作提示词'))+').value.includes("另行编辑")'),'user can edit')
  await target.send('Page.navigate',{url:origin+'/#/projects'});await textIn(title);await click('选择本机分镜镜头');await pick('单镜创作工程',title);await pick('单镜创作分镜','收束');assert.equal(await js('document.querySelector('+Q(label('单镜创作提示词预览'))+').value'),promptBefore)

 }
 assert.deepEqual(remote,[]);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);console.log('PASS built Studio 1280/390: actual JSON download, stale reply rejected without modifying script, paste/file reply review, editable shot to persistent project; chosen shot to editable creator prompt without submission and original project remains unchanged; no remote requests or writes.')
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(async()=>{target?.close();if(ctl){try{await ctl.send('Browser.close')}catch{}ctl.close()}edge?.kill();server.close();await wait(400);try{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:4,retryDelay:180})}catch{}})
