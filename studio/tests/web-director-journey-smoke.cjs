'use strict'
// Real Edge + actual WebDirectorDesk and ProjectWorkspace, with a tiny route
// harness implementing the public component props and local project collection.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),{spawn,execFileSync}=require('node:child_process'),assert=require('node:assert/strict')
const builder=require('node:module').createRequire(require.resolve('vite'))('esbuild')
const repo=path.resolve('.'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-director-web-')),root=path.join(temp,'web'),out=path.resolve('.artifacts/director-web')
const edge=process.env.STUDIO_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
fs.mkdirSync(root);fs.mkdirSync(out,{recursive:true})
const page=`
import React,{useState} from 'react'
import {createRoot} from 'react-dom/client'
import {WebDirectorDesk} from './src/studio/web/WebDirectorDesk'
import {ProjectWorkspace} from './src/studio/ProjectWorkspace'
import {updateProjectDocument} from './src/studio/workflows'
import styles from './src/studio/studio.css?raw'
window.created=0;window.modelCalls=0
function App(){
 const [projects,setProjects]=useState([]),[route,setRoute]=useState('director'),[active,setActive]=useState('')
 window.currentProject=projects.find(p=>p.id===active)
 const noModel=()=>{window.modelCalls++;throw Error('No inference is allowed in this journey')}
 return <><style>{styles}</style><div className="ks" style={{minHeight:'100vh',fontFamily:'system-ui,sans-serif'}}>{route==='director'?<WebDirectorDesk onCreateProject={p=>{window.created++;setProjects(old=>[p,...old]);setActive(p.id);return true}} onOpenWorkshop={()=>setRoute('workshop')}/>:<ProjectWorkspace projects={projects} activeId={active} onSelect={setActive} onBack={()=>setRoute('director')} onCreate={noModel} onRename={()=>{}} onPrompt={()=>{}} onRun={noModel} onMarkDone={()=>{}} onDelete={()=>{}} onBatch={noModel} onPickMaterial={noModel} onOpenClip={noModel} onDocument={(id,doc)=>setProjects(old=>old.map(p=>p.id===id?updateProjectDocument(p,doc):p))}/>}</div></>
}
createRoot(document.getElementById('app')).render(<App/>)
`
// Bundle the actual component and actual downstream workshop; no substitute
// editor, no production gateway, no credentials. CSS imports remain local.
async function bundleFixture(){await builder.build({stdin:{contents:page,resolveDir:repo,sourcefile:'web-director-journey.tsx',loader:'tsx'},jsx:'automatic',bundle:true,platform:'browser',format:'iife',outfile:path.join(root,'bundle.js'),define:{'process.env.NODE_ENV':'"production"','__STUDIO_URL__':'"https://gateway.invalid/v1"'},loader:{'.png':'dataurl','.svg':'dataurl'},plugins:[{name:'raw-css',setup(build){build.onResolve({filter:/\.css\?raw$/},args=>({path:path.resolve(args.resolveDir,args.path.replace(/\?raw$/,'')),namespace:'raw-css'}));build.onLoad({filter:/.*/,namespace:'raw-css'},args=>({contents:fs.readFileSync(args.path,'utf8'),loader:'text'}))}}]})
fs.writeFileSync(path.join(root,'index.html'),'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="bundle.css"><main id="app"></main><script src="bundle.js"></script>')}
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function wait(fn,label,timeout=16000){const end=Date.now()+timeout;while(Date.now()<end){try{const v=await fn();if(v)return v}catch{}await pause(100)}throw Error('Timeout: '+label)}
const server=http.createServer((req,res)=>{
 try{const u=new URL(req.url,'http://127.0.0.1'),f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root+path.sep)||req.method!=='GET')throw Error();const data=fs.readFileSync(f);res.writeHead(200,{'Content-Type':{'.html':'text/html','.css':'text/css','.js':'text/javascript'}[path.extname(f)]||'application/octet-stream','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'none'; object-src 'none'"});res.end(data)}catch{res.writeHead(404).end()}
})
async function run(width,origin){
 const profile=fs.mkdtempSync(path.join(temp,'profile-')),downloads=fs.mkdtempSync(path.join(temp,'downloads-'))
 const proc=spawn(edge,['--headless=new','--disable-gpu','--disable-sync','--disable-extensions','--disable-background-networking','--disable-component-update','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true})
 let socket
 try{
  const port=await wait(()=>{try{return Number(fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0])}catch{return 0}},'isolated Edge')
  const tab=await wait(async()=>{const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();return tabs.find(t=>t.type==='page')},'test page')
  socket=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true})})
  let seq=0;const pending=new Map(),blocked=[]
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method))},20000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}))})
  socket.addEventListener('message',e=>{
   const m=JSON.parse(e.data)
   if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}}
   if(m.method==='Fetch.requestPaused'){const {request,requestId}=m.params;if(!request.url.startsWith(origin+'/')&&!request.url.startsWith('blob:')&&!request.url.startsWith('data:')){blocked.push(request.url);void call('Fetch.failRequest',{requestId,errorReason:'Aborted'})}else void call('Fetch.continueRequest',{requestId})}
   if(m.method==='Page.javascriptDialogOpening')void call('Page.handleJavaScriptDialog',{accept:true})
  })
  const js=async s=>{const v=await call('Runtime.evaluate',{expression:s,returnByValue:true,awaitPromise:true,userGesture:true});if(v.exceptionDetails)throw Error(v.exceptionDetails.exception?.description||v.exceptionDetails.text);return v.result.value}
  const click=async(sel,label,part=false)=>{const f='[...document.querySelectorAll('+JSON.stringify(sel)+')].find(e=>!e.disabled&&e.getBoundingClientRect().width&&'+(part?'e.textContent.includes('+JSON.stringify(label)+')':'e.textContent.trim()==='+JSON.stringify(label))+')';await wait(()=>js('!!'+f),label);await js(f+'.click()');await pause(180)}
  const fill=async(sel,value)=>{await wait(()=>js('!!document.querySelector('+JSON.stringify(sel)+')'),sel);await js('{const el=document.querySelector('+JSON.stringify(sel)+');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,'+JSON.stringify(value)+');el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));}');await pause(150)}
  const field=(label,value)=>fill('[aria-label="'+label+'"]',value)
  const has=t=>js('document.body.innerText.includes('+JSON.stringify(t)+')')
  const check=t=>wait(()=>has(t),t)
  await call('Page.enable');await call('Fetch.enable',{patterns:[{urlPattern:'http://*'},{urlPattern:'https://*'}]});await call('Emulation.setDeviceMetricsOverride',{width,height:860,deviceScaleFactor:1,mobile:false});await call('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});await call('Page.navigate',{url:origin+'/'})
  await check('导演与短剧片场');assert.equal(await js('document.querySelectorAll(".kd-dir-categories button").length'),6)
  await click('.kd-dir-categories button','剧情短剧',true);await check('主角的核心欲望')
  assert(await js('[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="按简报生成本机规则提纲").disabled'))
  await field('项目名称','合成短剧项目');await field('目标受众','学习导演的初学者');await field('创作目标','表达简单原创故事');await field('角色 / 核心主体','虚构角色甲');await field('场景与环境','自有合成场景');await field('导演专属补问','主角先寻找线索，最后找到原有物品');await field('素材与授权说明','本文为虚构测试文本，暂无图片，不使用第三方素材')
  await click('button','按简报生成本机规则提纲');assert.equal(await js('document.querySelector("[aria-label=导演剧本]").value.split("\\n").length'),4)
  await field('导演剧本','长'.repeat(16001));await check('输入超限');assert(await js('[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="按本机规则拆分并预览镜头").disabled'))
  const story='画面：角色甲走入场景｜对白：开始\n画面：角色甲走入场景｜对白：开始\n画面：角色甲找到原有物品｜对白：结束'
  await field('导演剧本',story);await field('建议每镜时长','1.5');await click('button','按本机规则拆分并预览镜头');await check('检测到 1 个完全相同段落')
  await field('重复段落处理','omit');await click('button','手动保留本机表单');await check('已手动保留');assert.equal(await js('localStorage.length'),1)
  await field('项目名称','临时错误编辑');await click('button','恢复本机表单');assert.equal(await js('document.querySelector("[aria-label=项目名称]").value'),'合成短剧项目')
  await click('button','按本机规则拆分并预览镜头');await check('2 镜 / 3 秒')
  await field('镜 1 名称','已核对镜头');await field('镜 1 机位','8')
  assert(await js('document.querySelector(".kd-webdirector").scrollWidth<=document.querySelector(".kd-webdirector").clientWidth+1&&document.documentElement.scrollWidth<=innerWidth+1'))
  await js('document.querySelector(".kd-dir-shot-list").scrollIntoView({block:"start"})');const shot=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,width+'-director-preview.png'),Buffer.from(shot.data,'base64'))
  await click('button','确认镜头并创建一个本机视频项目');await check('专业工坊');assert.equal(await js('created'),1);assert.equal(await js('localStorage.length'),0)
  await click('button','专业编辑器');await check('视频分镜编辑器')
  assert.equal(await js('document.querySelector("[aria-label=镜头名称]").value'),'已核对镜头')
  assert(await js('document.querySelector("[aria-label=制作备注]").value.includes("侧面 90°，全身")'))
  await field('镜头名称','工坊已实编镜头');assert.equal(await js('currentProject.document.shots[0].title'),'工坊已实编镜头')
  await click('summary','审片台 · 检查镜头与交付');await wait(()=>js('document.querySelector(".ks-animatic-plan")?.textContent.includes("3 秒")'),'silent plan')
  if(width<700)await field('预演画面规格','portrait')
  await js('document.querySelectorAll(".ks-animatic-check input")[0].click();document.querySelectorAll(".ks-animatic-check input")[1].click()')
  await click('.ks-animatic button','生成静音预演 WebM')
  await wait(()=>js('!!document.querySelector(".ks-animatic-result video")'),'actual silent preview',25000)
  const duration=await wait(()=>js('Number.isFinite(document.querySelector(".ks-animatic-result video").duration)&&document.querySelector(".ks-animatic-result video").duration'),'finite duration')
  assert(Math.abs(duration-3)<.5)
  await click('.ks-animatic button','保存 WebM 文件')
  const file=await wait(()=>fs.readdirSync(downloads).find(n=>n.endsWith('.webm')&&fs.statSync(path.join(downloads,n)).size>256),'browser WebM saved')
  const saved=path.join(out,width+'-director-silent.webm');fs.copyFileSync(path.join(downloads,file),saved)
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_format','-show_streams','-of','json',saved],{encoding:'utf8'}))
  assert.equal(probe.streams.length,1);assert.equal(probe.streams[0].codec_type,'video');assert(Math.abs(Number(probe.format.duration)-3)<.5);assert.equal(probe.streams[0].width,width<700?540:960);assert.equal(probe.streams[0].height,width<700?960:540)
  await js('document.querySelector(".ks-animatic").scrollIntoView({block:"start"})');const preview=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,width+'-director-animatic.png'),Buffer.from(preview.data,'base64'))
  assert.equal(await js('modelCalls'),0);assert.equal(blocked.length,0)
  console.log('DIRECTOR-WEB-PASS '+width+'px: 6 categories, actual brief/template/long+duplicate guards, explicit draft restore, single project, AID camera handed off, actual workshop edit, silent '+probe.streams[0].width+'x'+probe.streams[0].height+' '+probe.format.duration+'s, video-only, zero model/external requests')
 }finally{socket?.close();proc.kill();await pause(500)}
}
;(async()=>{await bundleFixture();await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;for(const width of [1280,390])await run(width,origin)})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100})}catch{}})
