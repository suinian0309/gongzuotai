'use strict'
// Actual built Web UI, isolated browser, same-origin BFF with synthetic read-only records.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),{spawn}=require('node:child_process')
const {createWebAccountRoutes}=require('../web-account-routes.cjs')
const root=path.resolve('.artifacts/web'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-media-preflight-')),profile=path.join(tmp,'profile')
const browser=process.env.STUDIO_BROWSER||(process.platform==='linux'?'/usr/bin/chromium':path.join(process.env['ProgramFiles(x86)']||'C:/Program Files (x86)','Microsoft/Edge/Application/msedge.exe'))
const writes=[],remote=[],errors=[],reads=[],wait=ms=>new Promise(r=>setTimeout(r,ms))
const modelId='doubao-seedance-2.0-fast',alternate='fixture-other-video',operation='11111111-2222-4333-8444-555555555555'
let routes,active=true,failedReceipt=false
const site={environment:'b-test',region:'fixture-region',tenantId:'fixture-org',issuer:'https://fixture.invalid',clientId:'fixture-web'}
const binding={...site,sessionRef:'fixture-session',generation:'one',subject:'u_20',scopes:['profile','models:read','media:read','media:quote','media:tasks:read'],expiresAt:Date.now()+15*60_000,groupId:7,allowedGroupIds:[7,8]}
function fixture(origin){
 const closed={submission_authorized:false}
 return createWebAccountRoutes({origin,sites:[{...site,webCatalog:{registered:true,models:true,mediaRead:true,mediaQuote:true,mediaTasks:true}}],adapter:{
  async resolveSession(){return active?{state:'authenticated',binding}:{state:'signed-out'}},async isSessionCurrent(){return active},async readProfile(){throw Error('not used')},
  async readCatalog(b,q){reads.push({...q});let response
   if(q.kind==='groups')response={code:0,data:{groups:[7,8].map(id=>({id,name:'Fixture group '+id,default:id===7,protocol:'openai_responses',billing_mode:'wallet'})),model_catalog_path:'/v1/models',group_header:'X-KejiCode-Group',media_read:true,media_quote:true,media_invoke:false,media_tasks:true,media_task_path:'/api/v1/app-oauth/media-task'}}
   if(q.kind==='models')response={object:'list',data:[{id:modelId},{id:alternate}]}
   if(q.kind==='spec')response={code:0,data:{group_id:q.groupId,model:q.modelId,media_type:'video',min_seconds:15,max_seconds:15,step_seconds:1,resolution:'720p',explicit_resolution_required:true,pricing_unit:'per_clip',quote_available:false,...closed}}
   if(q.kind==='quote')response={code:0,data:{group_id:q.groupId,model:q.modelId,seconds:q.seconds,resolution:q.resolution,pricing_unit:'per_clip',amount:q.groupId===7?'0.12500001':'9.87654321',currency:'USD',quoted_at:new Date().toISOString(),snapshot_only:true,requires_confirmation:true,...closed}}
   if(q.kind==='task'){if(failedReceipt)throw Error('synthetic unavailable');if(q.groupId!==7||q.operationId!==operation)return {binding:b,query:q,status:404};response={code:0,data:{operation_id:operation,task_id:'video_proxy_'+operation,model:modelId,seconds:15,resolution:'720p',precharged_amount:'0.37500001',state:'review',status:'pending',created_at:new Date().toISOString(),automatic_retry:false}}}
   return {binding:b,query:q,status:200,response}
  }
 }})
}
async function until(f,label){const start=Date.now();while(Date.now()-start<15000){try{const v=await f();if(v)return v}catch{}await wait(50)}throw Error('Timeout: '+label)}
const server=http.createServer((q,r)=>{if(q.method!=='GET'){writes.push(q.method);r.writeHead(405);return r.end()}const u=new URL(q.url,'http://127.0.0.1')
 if(u.pathname==='/studio/api/session/catalog/status'){
  reads.push({kind:'status'});return r.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({version:1,environment:'b-test',...(active?{state:'granted',expiresAt:binding.expiresAt}:{state:'signed-out'})}))
 }
 if(u.pathname.startsWith('/studio/api/session/'))return void routes(q,r)
 const p=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!p.startsWith(root+path.sep)||!fs.existsSync(p)){r.writeHead(404);return r.end()}r.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'})[path.extname(p)]||'application/octet-stream');fs.createReadStream(p).pipe(r)})
function cdp(url){return new Promise((resolve,reject)=>{const ws=new WebSocket(url),calls=new Map(),events=new Map();let id=0;ws.onerror=reject;ws.onopen=()=>resolve({send:(method,params={})=>new Promise((ok,no)=>{const i=++id,tm=setTimeout(()=>{calls.delete(i);no(Error('CDP '+method))},15000);calls.set(i,m=>{clearTimeout(tm);if(m.error)no(Error(m.error.message));else ok(m.result)});ws.send(JSON.stringify({id:i,method,params}))}),on:(event,f)=>events.set(event,f),close:()=>ws.close()});ws.onmessage=(e)=>{const m=JSON.parse(e.data);if(m.id){calls.get(m.id)?.(m);calls.delete(m.id)}else events.get(m.method)?.(m.params)}})}
let edge,target,ctl
;(async()=>{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;routes=fixture(origin)
 edge=spawn(browser,['--headless=new','--no-first-run','--disable-gpu','--disable-background-networking','--disable-extensions','--disable-sync','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true})
 const [port,url]=await until(()=>fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').trim().split(/\r?\n/),'isolated browser')
 ctl=await cdp('ws://127.0.0.1:'+port+url);target=await cdp((await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page').webSocketDebuggerUrl)
 for(const scope of ['Network','Page','Runtime','DOM'])await target.send(scope+'.enable')
 target.on('Network.requestWillBeSent',p=>{if(!p.request.url.startsWith(origin+'/')&&!/^(blob:|data:|about:)/.test(p.request.url))remote.push(p.request.url)})
 target.on('Runtime.exceptionThrown',()=>errors.push('runtime exception'))
 const js=async(expression)=>{const r=await target.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value}
 const label=k=>'[aria-label="'+k+'"]',Q=JSON.stringify,visible=s=>until(()=>js('document.body.innerText.includes('+Q(s)+')'),s)
 const click=async(k)=>{const s='[...document.querySelectorAll("button")].find(e=>e.innerText.trim().startsWith('+Q(k)+')&&!e.disabled&&e.getClientRects().length)';await until(()=>js('!!('+s+')'),k);await js(s+'.click()');await wait(60)}
 const select=async(k,value)=>{const sel=label(k);await until(()=>js('Array.from(document.querySelector('+Q(sel)+')?.options||[]).some(o=>o.value==='+Q(value)+')'),k);await js('(()=>{const e=document.querySelector('+Q(sel)+');e.value='+Q(value)+';e.dispatchEvent(new Event("change",{bubbles:true}))})()')}
 const input=async(k,value)=>{const sel=label(k);await until(()=>js('!!document.querySelector('+Q(sel)+')'),k);await js('(()=>{const e=document.querySelector('+Q(sel)+');Object.getOwnPropertyDescriptor(e.tagName==="INPUT"?HTMLInputElement.prototype:HTMLTextAreaElement.prototype,"value").set.call(e,'+Q(value)+');e.dispatchEvent(new Event("input",{bubbles:true}))})()');await wait(60)}
 const hasCheck=async(k,state)=>until(()=>js('document.querySelector('+Q('[data-check="'+k+'"]')+')?.dataset.state==='+Q(state)),k+' '+state)
 for(const width of [1280,390]){
  const before=reads.length;active=true;failedReceipt=false
  await target.send('Emulation.setDeviceMetricsOverride',{width,height:810,deviceScaleFactor:1,mobile:false});await target.send('Page.navigate',{url:origin+'/#/create'});await visible('创作提示词')
  await js('document.querySelector(".kw-media-readiness summary").click()');await visible('真实创建仍关闭');assert.equal(reads.length,before,'opening preflight does not read catalog')
  await hasCheck('directory','missing');await click('读取我的授权分组');await select('已授权分组','7');await select('待核对模型',modelId);await click('读取其视频规格');await hasCheck('spec','checked')
  await input('创作提示词','字'.repeat(2731));await hasCheck('prompt','blocked');await click('查询此规格售价');await visible('0.12500001 USD / 条');await hasCheck('quote','checked')
  await input('创作提示词','@素材1');await hasCheck('references','blocked');await input('创作提示词','纸板与自然光');await visible('本机可核对的前置条件已符合当前候选；真实创建仍关闭')
  assert(await js('[...document.querySelectorAll("button")].find(x=>x.innerText.includes("进入生成确认")).disabled'));assert(await js('document.documentElement.scrollWidth<=innerWidth+2'))
  await select('待核对模型',alternate);await hasCheck('candidate','blocked');await hasCheck('quote','missing')
  await select('已授权分组','8');await select('待核对模型',modelId);await click('读取其视频规格');await click('查询此规格售价');await visible('9.87654321 USD / 条');assert(!await js('document.body.innerText.includes("0.12500001")'))
  active=false;await click('查询此规格售价');await visible('未登录本站');await hasCheck('directory','missing');await hasCheck('quote','missing')
  active=true;await click('去核对已有任务回执');await visible('已有视频任务 · 账务核对');const n=reads.filter(x=>x.kind==='task').length
  await click('读取可查回执的分组');await select('回执原创建分组','7');await input('已有操作号',operation);await click('手动查询原操作回执');await visible('本地待核对')
  await wait(1050);await select('回执原创建分组','8');await input('已有操作号',operation);await click('手动查询原操作回执');await visible('不能证明没有产生费用')
  await wait(1050);failedReceipt=true;await click('手动查询原操作回执');await visible('结果未知');await wait(150)
  assert.equal(reads.filter(x=>x.kind==='task').length,n+3,'manual reads only; no auto retry')
  assert(!await js('JSON.stringify({...localStorage}).includes('+Q(operation)+')||JSON.stringify({...sessionStorage}).includes('+Q(operation)+')'))
 }
 assert.deepEqual(remote,[]);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);console.log('PASS built Web media preflight 1280/390: precise candidate fixed input and UTF-8 size, only-read quote, unsupported model/changed group/revoked session clear state, never authorized, original known receipt review/404/unavailable, no automatic lookup or any writes/remote.')
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(async()=>{target?.close();if(ctl){try{await ctl.send('Browser.close')}catch{}ctl.close()}edge?.kill();server.close();await wait(400);try{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:4,retryDelay:180})}catch{}})
