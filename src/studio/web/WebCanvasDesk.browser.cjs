/* Isolated Chromium acceptance using only synthetic nodes and private temporary Web profile. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http')
const {spawn}=require('node:child_process'),{createRequire}=require('node:module')
const WebSocket=require('ws')
const delay=ms=>new Promise(ok=>setTimeout(ok,ms))
async function pointerDrag(profile,origin,body){
 const {x,y,dx,dy}=JSON.parse(body)
 if(![x,y,dx,dy].every(Number.isFinite)||Math.abs(dx)>300||Math.abs(dy)>300||x<0||y<0||x>1600||y>1000)throw Error('synthetic pointer outside test')
 const port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0]
 const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()
 const page=pages.find(p=>p.type==='page'&&p.url===origin+'/')
 if(!page)throw Error('isolated test tab unavailable')
 const ws=new WebSocket(page.webSocketDebuggerUrl)
 try{
  await new Promise((ok,bad)=>{ws.once('open',ok);ws.once('error',bad)})
  let next=0
  function event(type,cx,cy,buttons,button){
   return new Promise((ok,bad)=>{
    const id=++next
    function receive(chunk){const m=JSON.parse(chunk);if(m.id!==id)return;ws.off('message',receive);m.error?bad(Error(m.error.message)):ok()}
    ws.on('message',receive);ws.send(JSON.stringify({id,method:'Input.dispatchMouseEvent',params:{type,x:cx,y:cy,buttons,button,clickCount:type==='mousePressed'?1:0}}))
   })
  }
  await event('mouseMoved',x,y,0,'none');await event('mousePressed',x,y,1,'left')
  for(let i=1;i<=5;i++){await event('mouseMoved',x+dx*i/5,y+dy*i/5,1,'left');await delay(25)}
  await event('mouseReleased',x+dx,y+dy,0,'left')
 }finally{ws.close()}
}
const esbuild=createRequire(require.resolve('vite'))('esbuild')
const app=String.raw`import React from 'react'
import {createRoot} from 'react-dom/client'
import {WebCanvasDesk} from './WebCanvasDesk'
let promptUsed='',exported=''
const orig=URL.createObjectURL
URL.createObjectURL=function(blob){if(blob.type==='application/json')void blob.text().then(v=>exported=v);return orig.call(URL,blob)}
const anchorClick=HTMLAnchorElement.prototype.click
HTMLAnchorElement.prototype.click=function(){if(this.download==='Studio-canvas.json')return;return anchorClick.call(this)}
window.confirm=()=>true
createRoot(document.getElementById('root')).render(<WebCanvasDesk onUsePrompt={v=>promptUsed=v}/>)
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function act(condition,desc='UI'){for(let i=0;i<220;i++){let v=condition();if(v)return v;await sleep(20)}throw Error(desc+' timed out')}
async function click(text,scope=document){(await act(()=>[...scope.querySelectorAll('button')].find(b=>!b.disabled&&b.textContent.trim()===text),text)).click();await sleep(80)}
function textInput(e,value){Object.getOwnPropertyDescriptor(e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}))}
function chooseFile(label,file){const e=document.querySelector('[aria-label="'+label+'"]'),dt=new DataTransfer();dt.items.add(file);e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}))}
function select(label,value){const e=document.querySelector('[aria-label="'+label+'"]');e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}))}
const nodeElements=()=>[...document.querySelectorAll('.react-flow__node')]
async function drag(el,dx,dy){const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;const res=await fetch('/drag',{method:'POST',body:JSON.stringify({x,y,dx,dy})});if(!res.ok)throw Error('CDP drag failed');await sleep(100)}
function assert(condition,message){if(!condition)throw Error(message)}
async function exportDoc(){exported='';await click('导出画布');await act(()=>exported,'browser export');return JSON.parse(exported)}
async function exercise(){
 await act(()=>[...document.querySelectorAll('button')].some(b=>!b.disabled&&b.textContent==='＋ 文字节点'),'ready')
 if(window.innerWidth<600){
  assert(document.documentElement.scrollWidth<=window.innerWidth+2,'narrow canvas page overflow')
  await click('＋ 文字节点');await act(()=>nodeElements().length===1,'narrow text node')
  textInput(nodeElements()[0].querySelector('textarea'),'窄屏草稿');const doc=await exportDoc();assert(doc.nodes[0].text==='窄屏草稿','narrow edit failed')
  return fetch('/result',{method:'POST',body:'PASS'})
 }
 if(sessionStorage.getItem('canvas-phase')==='restored'){
  await act(()=>nodeElements().length===3&&document.querySelectorAll('.react-flow__edge').length===1,'reloaded local IndexedDB version')
  const doc=await exportDoc();assert(doc.nodes[0].text==='本机原创提示内容','restored text missing');assert(doc.edges.length===1&&doc.nodes.some(n=>n.kind==='image'),'restored image/edge missing')
  assert(doc.viewport.zoom>1,'restored zoom missing');assert(doc.nodes[0].position.x>48&&doc.nodes[0].width>300,'restored drag/size missing');return fetch('/result',{method:'POST',body:'PASS'})
 }
 await click('＋ 文字节点');await click('＋ 文字节点');await act(()=>nodeElements().length===2,'two nodes')
 textInput(nodeElements()[0].querySelector('textarea'),'本机原创提示内容');textInput(nodeElements()[1].querySelector('input'),'第二步');await sleep(80)
 await click('带入创作',nodeElements()[0]);assert(promptUsed==='本机原创提示内容','prompt callback missing')
 const before=nodeElements()[0].style.transform;await drag(nodeElements()[0].querySelector('.ks-canvas-node-handle'),80,46)
 await act(()=>nodeElements()[0].style.transform!==before,'node drag')
 const resize=await act(()=>nodeElements()[0].querySelector('.react-flow__resize-control.handle.bottom.right'),'resize handle');const beforeWidth=nodeElements()[0].getBoundingClientRect().width;await drag(resize,50,32);await act(()=>nodeElements()[0].getBoundingClientRect().width>beforeWidth+20,'node resize')
 const values=nodeElements().map(n=>n.dataset.id);select('起点节点',values[0]);select('终点节点',values[1]);await click('连接节点')
 await act(()=>document.querySelectorAll('.react-flow__edge').length===1,'visible edge')
 const png=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvGyAAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0))
 chooseFile('选择本机画布图片',new File([png],'sample.png',{type:'image/png'}))
 await act(()=>nodeElements().length===3,'local image node');await act(()=>document.querySelector('.ks-canvas-node img')?.src.startsWith('data:image/'),'embedded image rendered')
 const zoomIn=await act(()=>document.querySelector('.react-flow__controls-zoomin'),'zoom control');zoomIn.click()
 await act(()=>{const n=document.querySelector('.ks-canvas-connect>span')?.textContent;return n&&/1[1-9]\d%|[2-3]\d\d%/.test(n)},'viewport zoom')
 const original=await exportDoc();assert(original.nodes.length===3&&original.edges.length===1&&original.nodes[0].position.x>48&&original.nodes[0].width>300&&original.viewport.zoom>1,'exported graph missing state')
 await click('新画布');await act(()=>nodeElements().length===0,'new draft')
 const bad={...original,nodes:original.nodes.map(n=>n.kind==='image'?{...n,image:'https://example.invalid/untrusted.png'}:n)}
 chooseFile('选择画布包',new File([JSON.stringify(bad)],'bad.json',{type:'application/json'}))
 await act(()=>document.querySelector('[role=alert]'),'remote import rejection');assert(nodeElements().length===0,'bad import changed draft')
 chooseFile('选择画布包',new File([JSON.stringify(original)],'draft.json',{type:'application/json'}))
 await act(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='确认导入画布'),'import preview');assert(nodeElements().length===0,'preview wrote prematurely')
 await click('确认导入画布');await act(()=>nodeElements().length===3&&document.querySelectorAll('.react-flow__edge').length===1,'import graph')
 await click('保存本机版本');await act(()=>document.querySelector('.ks-canvas-versions h3')?.textContent.includes('1/5'),'saved version')
 await click('新画布');await act(()=>nodeElements().length===0,'cleared draft');await click('打开版本');await act(()=>nodeElements().length===3,'open version')
 sessionStorage.setItem('canvas-phase','restored');location.reload()
}
exercise().catch(e=>fetch('/result',{method:'POST',body:'FAIL: '+e.message}))
`
async function main(){
 const build=await esbuild.build({stdin:{contents:app,resolveDir:__dirname,sourcefile:'canvas-test.tsx',loader:'tsx'},bundle:true,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.css':'empty'},write:false,logLevel:'silent'})
 let finish;const done=new Promise(ok=>finish=ok)
 const css=fs.readFileSync(path.resolve(__dirname,'../../../node_modules/@xyflow/react/dist/style.css'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'WebCanvasDesk.css'),'utf8')
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-canvas-browser-'))
 let origin=''
 const server=http.createServer((req,res)=>{
  if(req.method==='POST'&&req.url==='/result'){let msg='';req.on('data',c=>{if(msg.length<500)msg+=c});req.on('end',()=>{res.end('ok');finish(msg)})}
  else if(req.method==='POST'&&req.url==='/drag'){let body='';req.on('data',c=>{if(body.length<256)body+=c});req.on('end',()=>void pointerDrag(dir,origin,body).then(()=>res.end('ok')).catch(e=>{res.statusCode=500;res.end('failed');finish(e.message)}))}
  else if(req.url==='/test.js'){res.setHeader('Content-Type','application/javascript');res.end(build.outputFiles[0].contents)}
  else if(req.url==='/test.css'){res.setHeader('Content-Type','text/css');res.end(css)}
  else if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=stylesheet href=/test.css><main id=root></main><script src=/test.js></script>')}
  else{res.statusCode=404;res.end()}
 })
 try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  origin='http://127.0.0.1:'+server.address().port
  const edge=process.env.STUDIO_BROWSER_PATH||path.join(process.env['ProgramFiles(x86)']||'','Microsoft','Edge','Application','msedge.exe')
  const child=spawn(edge,['--headless=new','--remote-debugging-port=0',(process.argv.includes('--narrow')?'--window-size=390,800':'--window-size=1280,800'),'--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+dir,'--no-default-browser-check',origin+'/'],{stdio:'ignore'})
  child.once('error',e=>finish(e.message))
  const timer=setTimeout(()=>finish('timed out'),42000)
  let result;try{result=await done}finally{clearTimeout(timer);child.kill()}
  if(result!=='PASS')throw Error(result)
  console.log(process.argv.includes('--narrow')?'PASS: narrow Web canvas viewport + add/edit/export.':'PASS: React Flow nodes + text/image + drag/resize + edge + zoom + export + import precheck + IndexedDB save/open/reload.')
 }finally{server.close();try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:200})}catch{}}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})