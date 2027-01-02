// Actual Web browser component harness. All provided catalog rows are fixtures.
// Uses a disposable Edge profile; only its loopback static page is reachable.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{spawn}=require('node:child_process'),assert=require('node:assert/strict'),{createRequire}=require('node:module')
const out=path.resolve('.artifacts/web-creator-desk'),root=path.join(out,'component')
fs.mkdirSync(root,{recursive:true});fs.writeFileSync(path.join(out,'result.log'),'')
const edge=process.env.STUDIO_EDGE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),log=s=>{console.log(s);fs.appendFileSync(path.join(out,'result.log'),s+'\n')}
createRequire(require.resolve('vite'))('esbuild').buildSync({entryPoints:['studio/tests/web-creator-desk-fixture.tsx'],bundle:true,platform:'browser',format:'iife',jsx:'automatic',outfile:path.join(root,'app.js')})
fs.writeFileSync(path.join(root,'index.html'),'<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><style>body{margin:0;padding:10px;background:#f6f7fa;font:15px/1.6 system-ui,sans-serif}output{display:block;overflow-wrap:anywhere;max-width:100%}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>')
function server(){const app=http.createServer((req,res)=>{
 const name=new URL(req.url,'http://localhost').pathname,actual=path.resolve(root,'.'+(name==='/'?'/index.html':name))
 if(!actual.startsWith(root+path.sep)){res.writeHead(404).end();return}
 try{const type={'.js':'text/javascript','.html':'text/html','.css':'text/css'}[path.extname(actual)]||'application/octet-stream';const body=fs.readFileSync(actual);res.writeHead(200,{'Content-Type':type});res.end(body)}catch{res.writeHead(404).end()}
 });return new Promise(r=>app.listen(0,'127.0.0.1',()=>r(app)))}
async function wait(check,label,ms=15000){const end=Date.now()+ms;while(Date.now()<end){const result=await check();if(result)return result;await sleep(80)}throw Error('timeout '+label)}
async function run(width,origin){
 const profile=fs.mkdtempSync(path.join(out,'profile-'))
 const proc=spawn(edge,['--headless=new','--disable-gpu','--disable-sync','--disable-extensions','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'})
 let socket
 try{
  const port=await wait(()=>{try{return Number(fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0])}catch{return 0}},'new isolated Edge')
  const tab=await wait(async()=>{const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();return tabs.find(t=>t.type==='page')},'test page')
  socket=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true})})
  let seq=0;const pending=new Map(),blocked=[]
  socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}}
   if(m.method==='Fetch.requestPaused'){const {request,requestId}=m.params;if(!request.url.startsWith(origin+'/')){blocked.push(request.url);void call('Fetch.failRequest',{requestId,errorReason:'Aborted'})}else void call('Fetch.continueRequest',{requestId})}})
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}))})
  const js=async s=>{const v=await call('Runtime.evaluate',{expression:s,returnByValue:true,awaitPromise:true,userGesture:true});if(v.exceptionDetails)throw Error(v.exceptionDetails.exception?.description||v.exceptionDetails.text);return v.result.value}
  const click=async(sel,label,part=false)=>{const f='[...document.querySelectorAll('+JSON.stringify(sel)+')].find(e=>!e.disabled&&e.getBoundingClientRect().width&&'+(part?'e.textContent.includes('+JSON.stringify(label)+')':'e.textContent.trim()==='+JSON.stringify(label))+')';await wait(()=>js('!!'+f),label);await js(f+'.click()');await sleep(90)}
  const fill=async(sel,value)=>{await wait(()=>js('!!document.querySelector('+JSON.stringify(sel)+')'),sel);await js('{const el=document.querySelector('+JSON.stringify(sel)+');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,'+JSON.stringify(value)+');el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));}');await sleep(90)}
  const clickSelector=async sel=>{await wait(()=>js('!!document.querySelector('+JSON.stringify(sel)+')'),sel);await js('document.querySelector('+JSON.stringify(sel)+').click()');await sleep(90)}
  const check=async(s,label)=>{if(!await js(s))throw Error(label)}
  const fit=async label=>check('document.documentElement.scrollWidth<=innerWidth+1&&document.querySelector(".kc-wc").getBoundingClientRect().right<=innerWidth+1',label)
  const screenshot=async label=>{const png=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,width+'-'+label+'.png'),Buffer.from(png.data,'base64'))}
  await call('Page.enable');await call('Fetch.enable',{patterns:[{urlPattern:'http://*'},{urlPattern:'https://*'}]})
  await call('Emulation.setDeviceMetricsOverride',{width,height:920,deviceScaleFactor:1,mobile:false});await call('Page.navigate',{url:origin+'/'})
  await wait(()=>js('document.querySelectorAll(".kc-wc-model-card").length===6'),'catalog cards');await fit('model gallery width');await screenshot('models')
  await fill('input[aria-label="搜索模型"]','短片')
  await check('document.querySelectorAll(".kc-wc-model-card").length===2','search real list')
  await click('.kc-wc-model-card .kc-wc-secondary','加入对比');await click('.kc-wc-model-card .kc-wc-secondary','加入对比')
  await check('document.querySelectorAll(".kc-wc-compare-grid article").length===2','comparison')
  await clickSelector('button[aria-label="收藏 镜头短片 · 演示"]')
  await clickSelector('.kc-wc-filter-fields input[type=checkbox]')
  await check('document.querySelectorAll(".kc-wc-model-card").length===1','favorites filter')
  await clickSelector('button[aria-label="列表模式"]');await fit('list comparison width');await screenshot('favorite-list')
  await click('.kc-wc-model-card .kc-wc-primary','使用模型',true)
  await check('document.querySelector("select[aria-label=创作模型]").value==="demo-video-shot"','model prefilled')
  await check('document.querySelector("select[aria-label=片长]").value==="5"&&document.querySelector("select[aria-label=画面比例]").value==="16:9"','model parameters prefilled')
  await fill('select[aria-label="片长"]','10');await fill('select[aria-label="画面比例"]','9:16');await fill('select[aria-label="分辨率"]','720p');await fill('textarea[aria-label="创作提示词"]','合成测试创作提示词')
  await fit('creator width');await screenshot('creator')
  await click('.kc-wc-footer button','进入生成确认',true)
  let draft=JSON.parse(await js('document.getElementById("fixture-draft").textContent'))
  assert.deepEqual(draft,{modelId:'demo-video-shot',prompt:'合成测试创作提示词',ratio:'9:16',seconds:10,resolution:'720p'})
  await click('.kc-wc-kind-tabs button','图片创作')
  await fill('select[aria-label="创作厂商"]','创作演示目录');await fill('select[aria-label="创作模型"]','demo-image-detail')
  await check('!document.querySelector("select[aria-label=片长]")&&document.querySelector("select[aria-label=分辨率]").value==="512×512"','reset incompatible options')
  await click('.kc-wc-footer button','进入生成确认',true);draft=JSON.parse(await js('document.getElementById("fixture-draft").textContent'))
  assert(!('seconds' in draft));assert.equal(draft.modelId,'demo-image-detail')
  await click('.kc-wc-rail button','模型广场');await clickSelector('.kc-wc-filter-fields input[type=checkbox]');await fill('input[aria-label="搜索模型"]','未授权')
  await click('.kc-wc-model-card .kc-wc-primary','查看参数',true);await check('document.querySelector(".kc-wc-footer button").disabled','unauthorized cannot review')
  await click('.kc-wc-rail button','模型广场');await fill('input[aria-label="搜索模型"]','计价合成测试');await click('.kc-wc-model-card .kc-wc-primary','使用模型',true)
  await fill('select[aria-label="片长"]','10');await check('document.querySelector(".kc-wc-footer strong").textContent==="0.35 USD"','only supplied price calculation')
  await click('.kc-wc-footer button','进入生成确认',true);draft=JSON.parse(await js('document.getElementById("fixture-draft").textContent'));assert.deepEqual(Object.keys(draft).sort(),['modelId','prompt','ratio','resolution','seconds'])
  for(const [label,route] of [['创作记录','tasks'],['我的素材','assets'],['专业工作流','projects']]){await click('.kc-wc-rail button',label);assert.equal(await js('document.getElementById("fixture-route").textContent'),route)}
  const reviews=await js('document.getElementById("fixture-reviews").textContent')
  await click('#fixture-prefill button','回填 A')
  await check('document.querySelector("[aria-label=创作提示词]").value=== "合成测试创作提示词"&&!!document.querySelector(".kc-wc-prefill")&&document.querySelector(".kc-wc-footer button").disabled','incoming conflict not overwrite or review until choice')
  await screenshot('prefill-conflict')
  await click('.kc-wc-prefill button','保留当前提示词');await check('document.querySelector("[aria-label=创作提示词]").value==="合成测试创作提示词"','keep current')
  await click('#fixture-prefill button','回填 B');await click('.kc-wc-prefill button','替换当前提示词')
  await check('document.querySelector("[aria-label=创作提示词]").value==="来自画布的外部原稿 B"','explicit replace')
  await click('#fixture-prefill button','重复 B');await check('!document.querySelector(".kc-wc-prefill")&&document.querySelector("[aria-label=创作提示词]").value==="来自画布的外部原稿 B"','duplicate ignored')
  await fill('textarea[aria-label="创作提示词"]','');await click('.kc-wc-rail button','模型广场');await click('#fixture-prefill button','回填 C')
  await check('!document.querySelector(".kc-wc-prefill")&&document.querySelector("[aria-label=创作提示词]").value==="来自参考片段的原稿 C"','empty prompt loaded and creator opened')
  await click('#fixture-prefill button','超长回填');await check('document.querySelector("[aria-label=创作提示词]").value==="来自参考片段的原稿 C"','overlong not truncated or overwritten')
  assert.equal(await js('document.getElementById("fixture-reviews").textContent'),reviews,'prefill never invokes review')
  await fit('prefill narrow width')
  await click('.kc-wc-tools-row button','扩展编辑')
  await wait(()=>js('!!document.querySelector("dialog[open]")'),'expanded dialog')
  await fill('textarea[aria-label="扩展提示词"]','扩展编辑的草稿')
  await click('dialog button','取消并保留原稿')
  await check('document.querySelector("[aria-label=创作提示词]").value==="来自参考片段的原稿 C"','cancel expanded edit')
  await click('.kc-wc-tools-row button','扩展编辑');await fill('textarea[aria-label="扩展提示词"]','扩展编辑的草稿');await click('dialog button','应用扩展编辑')
  await check('document.querySelector("[aria-label=创作提示词]").value==="扩展编辑的草稿"','apply expanded edit')
  await click('.kc-wc-tools-row button','本地模板整理')
  await check('document.querySelector("[aria-label=原始提示词]").value==="扩展编辑的草稿"&&document.querySelector("[aria-label=整理草稿]").value.includes("扩展编辑的草稿")','local template preserves original')
  await fill('select[aria-label="本地整理模板"]','video');await click('dialog button','按模板整理')
  const proposed=await js('document.querySelector("[aria-label=整理草稿]").value')
  await fill('textarea[aria-label="整理草稿"]',proposed+'\n保持已有构图。');await screenshot('template-compare')
  await click('dialog button','采用整理草稿')
  await check('document.querySelector("[aria-label=创作提示词]").value.includes("保持已有构图。")','apply edited template')
  await click('.kc-wc-tools-row button','引用本机素材');await fill('select[aria-label="选择本机参考素材"]','fixture-local-asset-1')
  await check('[...document.querySelectorAll(".kc-wc-reference-picker button")].find(b=>b.textContent.includes("插入")).disabled','requires explicit local reference permission')
  await clickSelector('.kc-wc-reference-permission input');await click('.kc-wc-reference-picker button','插入 @编号')
  await check('document.querySelector("[aria-label=创作提示词]").value.includes("@素材1")&&!document.querySelector("[aria-label=创作提示词]").value.includes("fixture-local-asset-1")&&!document.querySelector("[aria-label=创作提示词]").value.includes("自有参考图")','number only; no id/content/label in prompt')
  assert.equal(await js('document.getElementById("fixture-reviews").textContent'),reviews,'toolbar creates no implicit review')
  await click('.kc-wc-footer button','进入生成确认',true);draft=JSON.parse(await js('document.getElementById("fixture-draft").textContent'))
  assert.deepEqual(draft.localReferences,[{index:1,assetId:'fixture-local-asset-1',label:'自有参考图',kind:'image'}]);assert(!draft.prompt.includes('fixture-local-asset-1'))
  await click('#fixture-prefill button','模拟素材已移除');await check('document.querySelector(".kc-wc-footer button").disabled&&document.querySelector(".kc-wc-reference-tags").textContent.includes("素材已缺失")','stale reference fails closed')
  await clickSelector('button[aria-label="移除引用 @素材1"]');await check('!document.querySelector("[aria-label=创作提示词]").value.includes("@素材1")','remove marker and binding')
  for(const [name,route] of [['拍片工作台','drama'],['本机参考片段','reference'],['窗口状态','status']]){await click('.kc-wc-shortcuts button',name);assert.equal(await js('document.getElementById("fixture-route").textContent'),route)}
  await check('[...document.querySelectorAll(".kc-wc-tools-row button")].find(b=>b.textContent.includes("语音")).disabled','voice not enabled')
  await click('.kc-wc-kind-tabs button','图片创作');await fill('select[aria-label="创作厂商"]','创作演示目录');await fill('select[aria-label="创作模型"]','demo-image-detail')
  await fill('textarea[aria-label="创作提示词"]','测'.repeat(2001));await check('document.querySelector(".kc-wc-footer button").disabled&&document.querySelector("[aria-label=创作提示词]").value.length===2001','demo limit preserves full draft')
  await fit('toolbars width')
  await call('Page.reload');await wait(()=>js('!!document.querySelector("button[aria-label=\\"取消收藏 镜头短片 · 演示\\"]")'),'favorites persisted within session')
  assert.equal(blocked.length,0,'no page outbound traffic')
  log('PASS Edge '+width+' catalog search, favorites/session, compare/list, model prefill, linked specs, review-only draft, denied model, source price, navigation, prefill, expanded edit, local template compare, explicit reference, no ID in prompt, revoked reference blocked, demo limit, no external request')
 }finally{socket?.close();proc.kill()}
}
;(async()=>{const s=await server(),origin='http://127.0.0.1:'+s.address().port;try{for(const width of [1280,390])await run(width,origin)}finally{s.close()}})().catch(e=>{log(e.stack);process.exitCode=1})
