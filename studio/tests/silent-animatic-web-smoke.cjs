// Real Web route with installed Edge, using a disposable profile and isolated
// loopback static server. No credentials, existing user browser, or model calls.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{spawn,execFileSync}=require('node:child_process'),assert=require('node:assert/strict')
const root=path.resolve('.artifacts/web'),out=path.resolve('.artifacts/animatic-web')
const edge=process.env.STUDIO_EDGE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
fs.mkdirSync(out,{recursive:true});const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const log=s=>{console.log(s);fs.appendFileSync(path.join(out,'result.log'),s+'\n')}
function server(){
 const app=http.createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname,actual=path.resolve(root,'.'+(name==='/'?'/index.html':name))
  if(!actual.startsWith(root+path.sep)){res.writeHead(404).end();return}
  try{
   const type={'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.svg':'image/svg+xml'}[path.extname(actual)]||'application/octet-stream'
   const body=fs.readFileSync(actual);res.writeHead(200,{'Content-Type':type});res.end(body)
  }catch{res.writeHead(404).end()}
 })
 return new Promise(r=>app.listen(0,'127.0.0.1',()=>r(app)))
}
async function wait(check,label,ms=15000){const end=Date.now()+ms;while(Date.now()<end){const result=await check();if(result)return result;await sleep(80)}throw Error('timeout '+label)}
async function run(width,origin){
 const profile=fs.mkdtempSync(path.join(out,'profile-')),download=fs.mkdtempSync(path.join(out,'download-'))
 const proc=spawn(edge,['--headless=new','--disable-gpu','--disable-sync','--disable-extensions','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'})
 let socket
 try{
  const port=await wait(()=>{try{return Number(fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0])}catch{return 0}},'new isolated Edge')
  const tab=await wait(async()=>{const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();return tabs.find(t=>t.type==='page')},'test page')
  socket=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true})})
  let seq=0;const pending=new Map(),blocked=[]
  socket.addEventListener('message',e=>{
   const m=JSON.parse(e.data)
   if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}}
   if(m.method==='Fetch.requestPaused'){const {request,requestId}=m.params;if(!request.url.startsWith(origin+'/')&&!request.url.startsWith('blob:')&&!request.url.startsWith('data:')){blocked.push(request.url);void call('Fetch.failRequest',{requestId,errorReason:'Aborted'})}else void call('Fetch.continueRequest',{requestId})}
  })
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}))})
  const js=async s=>{const v=await call('Runtime.evaluate',{expression:s,returnByValue:true,awaitPromise:true,userGesture:true});if(v.exceptionDetails)throw Error(v.exceptionDetails.exception?.description||v.exceptionDetails.text);return v.result.value}
  const click=async(sel,label,part=false)=>{const f='[...document.querySelectorAll('+JSON.stringify(sel)+')].find(e=>!e.disabled&&e.getBoundingClientRect().width&&'+(part?'e.textContent.includes('+JSON.stringify(label)+')':'e.textContent.trim()==='+JSON.stringify(label))+')';await wait(()=>js('!!'+f),label);await js(f+'.click()');await sleep(130)}
  const fill=async(sel,value)=>{await wait(()=>js('!!document.querySelector('+JSON.stringify(sel)+')'),sel);await js('{const el=document.querySelector('+JSON.stringify(sel)+');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,'+JSON.stringify(value)+');el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));}');await sleep(130)}
  await call('Page.enable');await call('Fetch.enable',{patterns:[{urlPattern:'http://*'},{urlPattern:'https://*'}]})
  await call('Emulation.setDeviceMetricsOverride',{width,height:840,deviceScaleFactor:1,mobile:false})
  await call('Page.setDownloadBehavior',{behavior:'allow',downloadPath:download})
  await call('Page.navigate',{url:origin+'/'})
  await click('.ks-workflow-card','AI 视频工坊',true);await click('button','专业编辑器');await click('summary','导演台 · 从脚本拆镜')
  await fill('textarea[aria-label="拆镜原稿"]','画面：风穿过山谷｜对白：开始\n画面：最后的天空｜对白：结束')
  await fill('.ks-dir-toolbar input[type=number]','1.5');await click('button','添加所选镜头');await click('summary','审片台 · 检查镜头与交付')
  await wait(()=>js('document.querySelector(".ks-animatic-plan")?.textContent.includes("3 秒")'),'plan')
  if(width<700)await fill('select[aria-label="预演画面规格"]','portrait')
  await js('document.querySelectorAll(".ks-animatic-check input")[0].click();document.querySelectorAll(".ks-animatic-check input")[1].click()')
  await click('.ks-animatic button','生成静音预演 WebM')
  await wait(()=>js('!!document.querySelector(".ks-animatic-result video")'),'real WebM',25000)
  const duration=await wait(()=>js('Number.isFinite(document.querySelector(".ks-animatic-result video").duration)&&document.querySelector(".ks-animatic-result video").duration'),'finite WebM duration')
  assert(Math.abs(duration-3)<.5)
  await js('document.querySelector(".ks-animatic-result video").play()')
  await wait(()=>js('document.querySelector(".ks-animatic-result video").currentTime>.3'),'HTML5 plays')
  await js('document.querySelector(".ks-animatic-result video").pause();document.querySelector(".ks-animatic-result video").currentTime=2.1')
  await wait(()=>js('!document.querySelector(".ks-animatic-result video").seeking&&document.querySelector(".ks-animatic-result video").currentTime>2'),'HTML5 seeks')
  await click('.ks-animatic button','保存 WebM 文件')
  const file=await wait(()=>fs.readdirSync(download).find(n=>n.endsWith('.webm')&&fs.statSync(path.join(download,n)).size>256),'browser WebM download')
  const saved=path.join(out,width+'-web-silent.webm');fs.copyFileSync(path.join(download,file),saved)
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_format','-show_streams','-of','json',saved],{encoding:'utf8'}))
  assert.equal(probe.streams.length,1);assert.equal(probe.streams[0].codec_type,'video');assert(Math.abs(Number(probe.format.duration)-3)<.5)
  assert.equal(probe.streams[0].width,width<700?540:960);assert.equal(probe.streams[0].height,width<700?960:540)
  await js('document.querySelector(".ks-animatic").scrollIntoView({block:"start"})')
  assert(await js('document.querySelector(".ks-animatic").getBoundingClientRect().right<=innerWidth+1'))
  const png=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,width+'-web.png'),Buffer.from(png.data,'base64'))
  assert.equal(blocked.length,0,'no external page network attempted')
  log('PASS Edge Web '+width+' HTML5 play+seek+save '+probe.streams[0].width+'x'+probe.streams[0].height+' '+probe.format.duration+'s one video track/no audio')
 }finally{socket?.close();proc.kill()}
}
;(async()=>{const s=await server(),origin='http://127.0.0.1:'+s.address().port
 fs.writeFileSync(path.join(out,'result.log'),'');try{for(const width of [1280,390])await run(width,origin)}finally{s.close()}
})().catch(e=>{log(e.stack);process.exitCode=1})
