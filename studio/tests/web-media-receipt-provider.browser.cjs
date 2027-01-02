'use strict'
// Real built UI -> HTTPS first-party BFF -> CA-verified synthetic issuer.
// Browser uses only a disposable private CA store; no real token or identity.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawn,execFileSync}=require('node:child_process')
const {receiptFixture}=require('./web-media-receipt-tls-fixture.cjs')
const browser=process.env.STUDIO_BROWSER||'/usr/bin/chromium',root=path.resolve('.artifacts/web'),wait=ms=>new Promise(ok=>setTimeout(ok,ms))
async function until(f,label){const start=Date.now();while(Date.now()-start<18000){try{const v=await f();if(v)return v}catch{}await wait(60)}throw Error('Timeout: '+label)}
function cdp(url){return new Promise((resolve,reject)=>{const ws=new WebSocket(url),calls=new Map(),events=new Map();let id=0;ws.onerror=reject;ws.onopen=()=>resolve({send:(method,params={})=>new Promise((ok,no)=>{const i=++id,tm=setTimeout(()=>{calls.delete(i);no(Error('CDP '+method))},15000);calls.set(i,m=>{clearTimeout(tm);if(m.error)no(Error(m.error.message));else ok(m.result)});ws.send(JSON.stringify({id:i,method,params}))}),on:(event,f)=>events.set(event,f),close:()=>ws.close()});ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){calls.get(m.id)?.(m);calls.delete(m.id)}else events.get(m.method)?.(m.params)}})}
let fixture,edge,ctl,target
;(async()=>{
 fixture=await receiptFixture({webRoot:root,timeoutMs:1500});const f=fixture,home=path.join(f.dir,'browser-home'),profile=path.join(f.dir,'profile')
 for(const sub of ['.pki/nssdb','.local/share/pki/nssdb']){const db=path.join(home,sub);fs.mkdirSync(db,{recursive:true});const exe=process.env.STUDIO_TEST_CERTUTIL||'certutil';execFileSync(exe,['-N','--empty-password','-d','sql:'+db],{stdio:'ignore'});execFileSync(exe,['-A','-d','sql:'+db,'-n','Disposable receipt CA','-t','C,,','-i',f.caPath],{stdio:'ignore'})}
 const directEnv=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/proxy/i.test(k)))
 edge=spawn(browser,['--headless=new','--no-first-run','--disable-gpu','--disable-background-networking','--disable-extensions','--disable-sync','--disable-component-update','--proxy-server=direct://','--proxy-bypass-list=*','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',env:{...directEnv,HOME:home,XDG_CONFIG_HOME:path.join(home,'.config'),XDG_DATA_HOME:path.join(home,'.local/share'),NO_PROXY:'*',no_proxy:'*'}})
 const [port,url]=await until(()=>fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').trim().split(/\r?\n/),'browser')
 ctl=await cdp('ws://127.0.0.1:'+port+url);target=await cdp((await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page').webSocketDebuggerUrl)
 for(const n of ['Network','Page','Runtime'])await target.send(n+'.enable')
 const remote=[],posts=[],leaks=[],runtime=[],tls=[]
 target.on('Network.requestWillBeSent',p=>{if(!p.request.url.startsWith(f.origin+'/')&&!/^(about:|data:|blob:)/.test(p.request.url))remote.push(p.request.url)
  if(p.request.method!=='GET')posts.push(p.request.method)
  if(/aat\./.test(JSON.stringify(p.request.headers))||Object.keys(p.request.headers).some(k=>k.toLowerCase()==='authorization'))leaks.push('authorization')})
 target.on('Network.responseReceived',p=>{if(p.response.url.startsWith(f.origin+'/studio/api/session/')){tls.push(p.response.securityState);if(p.response.securityState!=='secure')leaks.push('insecure')}})
 target.on('Runtime.exceptionThrown',()=>runtime.push('exception'))
 const js=async(expression)=>{const r=await target.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value}
 const Q=JSON.stringify,visible=s=>until(()=>js('document.body.innerText.includes('+Q(s)+')'),s),selector=k=>'[...document.querySelectorAll("button")].find(e=>e.innerText.trim()==='+Q(k)+'&&e.getClientRects().length)'
 const click=async(k)=>{const s=selector(k);await until(()=>js('!!('+s+'&&!'+s+'.disabled)'),k);await js(s+'.click()');await wait(50)}
 const load=()=>click('读取可查回执的分组')
 const selectGroup=async()=>{await until(()=>js('!!document.querySelector("[aria-label=回执原创建分组]")'),'authorized group');await js('(()=>{const e=document.querySelector("[aria-label=回执原创建分组]");e.value="7";e.dispatchEvent(new Event("change",{bubbles:true}))})()')}
 const input=async(value)=>{await until(()=>js('!!document.querySelector("[aria-label=已有操作号]")'),'operation input');await js('(()=>{const e=document.querySelector("[aria-label=已有操作号]");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,'+Q(value)+');e.dispatchEvent(new Event("input",{bubbles:true}))})()')}
 const query=()=>click('手动查询原操作回执')
 const noReceipt=()=>js('!document.querySelector("[aria-label=原操作账务回执]")')
 for(const [i,width] of [1280,390].entries()){
  f.state.mode='closed';f.select('cat');await target.send('Emulation.setDeviceMetricsOverride',{width,height:840,deviceScaleFactor:1,mobile:false});const nav=await target.send('Page.navigate',{url:f.origin+'/#/tasks'});if(nav.errorText)throw Error('TLS browser navigation: '+nav.errorText);await visible('已有视频任务 · 账务核对')
  const before=f.state.taskReads;await load();await visible('未能读取授权目录');assert.equal(f.state.taskReads,before);assert(await noReceipt())
  f.state.mode='open';await load();await visible('当前目录授权并不包含 Web 原任务回执');assert(await js('!document.querySelector("[aria-label=已有操作号]")'));assert.equal(f.state.taskReads,before)
  f.select(i===0?'a':'b');await load();await visible('可选择原创建分组');await visible('测试环境的本地账务快照仅供核对');await selectGroup()
  const op=i===0?f.operationA:f.operationB
  await input('video_proxy_'+op);await visible('操作号格式不符');assert(await js(selector('手动查询原操作回执')+'.disabled'));assert.equal(f.state.taskReads,before)
  await input(op);await query();await visible(i===0?'0.12345678 USD':'1.23456789 USD');await visible(i===0?'本地待核对':'本地账务已结算');assert.equal(f.state.taskReads,before+1)
  assert(await js('!document.body.innerText.includes("fixture-provider-private")&&!document.body.innerText.includes("aat.")&&!document.body.innerText.includes("fixture-private")'))
  assert(await js('document.documentElement.scrollWidth<=innerWidth+2'))
  await wait(1100);await input(i===0?f.desktopOperation:f.operationA);await query();await visible('不能证明没有产生费用');assert(await noReceipt());assert.equal(f.state.taskReads,before+2)
  await wait(1100);f.state.fault=i===0?'conflict':'timeout';await input(op);await query();await visible(i===0?'任务原绑定未就绪或不可用':'结果未知，请核对原站点记录');assert(await noReceipt());assert.equal(f.state.taskReads,before+3);f.state.fault=''
  // Re-read ordinary catalog grant clears original Web receipt context without any task request.
  f.select('cat');await load();await visible('当前目录授权并不包含 Web 原任务回执');assert(await noReceipt());assert.equal(f.state.taskReads,before+3)
 }
 assert(tls.length>0);assert(tls.every(x=>x==='secure'));assert.deepEqual(leaks,[]);assert.deepEqual(runtime,[]);assert.deepEqual(remote,[]);assert.deepEqual(posts,[])
 assert.equal(f.state.posts,0);assert.equal(f.state.other,0);assert.equal(f.state.taskReads,6)
 console.log('PASS built 1280/390, real CA-verified HTTPS BFF + synthetic issuer: default and catalog-only closed, original Web grant/group/UUID only, precise local receipt, desktop/foreign 404 and 409/timeout unknown, no browser token or supplier/gateway/financial write.')
})().catch(async e=>{console.error(e.stack);if(target){try{const r=await target.send('Runtime.evaluate',{expression:'location.href+" "+document.title+" "+document.body.innerText.slice(0,2600)',returnByValue:true});console.error(r.result.value)}catch{}}process.exitCode=1}).finally(async()=>{target?.close();if(ctl){try{await ctl.send('Browser.close')}catch{}ctl.close()}edge?.kill();await wait(400);if(fixture)try{await fixture.close()}catch{}})
