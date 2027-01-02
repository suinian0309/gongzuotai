/* Isolated Chromium acceptance using only synthetic nodes and private temporary Web profile. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http')
const {spawn}=require('node:child_process'),{createRequire}=require('node:module')
const esbuild=createRequire(require.resolve('vite'))('esbuild')
const app=String.raw`import React from 'react'
import {createRoot} from 'react-dom/client'
import {WebCanvasDesk} from './WebCanvasDesk'
let promptUsed='',exported='',png
const original=URL.createObjectURL
URL.createObjectURL=function(blob){if(blob.type==='application/json')void blob.text().then(v=>exported=v);if(blob.type==='image/png')void blob.arrayBuffer().then(v=>png=new Uint8Array(v));return original.call(URL,blob)}
const anchorClick=HTMLAnchorElement.prototype.click
HTMLAnchorElement.prototype.click=function(){if(this.download==='Studio-canvas.json'||this.download==='Studio-canvas.png')return;return anchorClick.call(this)}
window.confirm=()=>true
createRoot(document.getElementById('root')).render(<WebCanvasDesk draftPrompt={'独有创作台原生\n草稿'} onUsePrompt={v=>promptUsed=v}/>)
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function act(condition,desc='UI'){for(let i=0;i<220;i++){let v=condition();if(v)return v;await sleep(20)}throw Error(desc+' timed out')}
async function click(text,scope=document,prefix=false){(await act(()=>[...scope.querySelectorAll('button')].find(b=>!b.disabled&&(prefix?b.textContent.trim().startsWith(text):b.textContent.trim()===text)),text)).click();await sleep(80)}
function textInput(e,value){Object.getOwnPropertyDescriptor(e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}))}
function select(label,value){const e=document.querySelector('[aria-label="'+label+'"]');e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}))}
function chooseFile(label,file){const e=document.querySelector('[aria-label="'+label+'"]'),dt=new DataTransfer();dt.items.add(file);e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}))}
const nodeElements=()=>[...document.querySelectorAll('.react-flow__node')]
function assert(condition,message){if(!condition)throw Error(message)}
async function exportDoc(){exported='';await click('导出画布');await act(()=>exported,'browser export');return JSON.parse(exported)}
async function exercise(){
 await click('导入创作台草稿');await act(()=>nodeElements().length===1,'seed draft')
 assert(nodeElements()[0].querySelector('textarea').value==='独有创作台原生\n草稿','seed text lost')
 await click('＋ 文字节点');await act(()=>nodeElements().length===2)
 await click('撤销 (',document,true);await act(()=>nodeElements().length===1,'undo added node')
 await click('重做 (',document,true);await act(()=>nodeElements().length===2,'redo added node')
 textInput(nodeElements()[1].querySelector('textarea'),'第二步骤草稿');await sleep(100)
 await click('撤销 (',document,true);await act(()=>nodeElements()[1]?.querySelector('textarea')?.value==='','undo text edit')
 await click('重做 (',document,true);await act(()=>nodeElements()[1]?.querySelector('textarea')?.value==='第二步骤草稿','redo text edit')
 const ids=nodeElements().map(n=>n.dataset.id);select('起点节点',ids[0]);select('终点节点',ids[1]);await click('连接节点');await act(()=>document.querySelectorAll('.react-flow__edge').length===1)
 await click('自动布局');await act(()=>nodeElements().length===2&&document.querySelectorAll('.react-flow__edge').length===1)
 const graph=await exportDoc();assert(graph.nodes[0].position.x<graph.nodes[1].position.x,'layout not dependency ordered')
 await click('整理工作流提示词')
 const field=document.querySelector('[aria-label="可编辑工作流提示词"]')
 assert(field.value.includes('独有创作台原生')&&field.value.includes('第二步骤草稿')&&field.value.includes('步骤 1 → 步骤 2'),'graph prompt incomplete')
 textInput(field,'已经人工编辑的工作流提示词');await click('将提示词带回创作台');assert(promptUsed==='已经人工编辑的工作流提示词','prompt handoff not editable')
 const search=document.querySelector('[aria-label="图内搜索"]');textInput(search,'原生草稿');await act(()=>document.querySelector('.ks-canvas-search-results')?.textContent.includes('定位：创作台草稿'))
 await click('定位：创作台草稿');await act(()=>nodeElements()[0].classList.contains('selected'),'search focus selection')
 await click('清空搜索');await act(()=>!document.querySelector('.ks-canvas-search-results'))
 const mm=document.querySelector('.react-flow__minimap');assert(mm,'minimap not shown')
 await click('隐藏小地图');await act(()=>!document.querySelector('.react-flow__minimap'))
 await click('显示小地图');await act(()=>document.querySelector('.react-flow__minimap'))
 select('画布模板','video');await click('添加模板');await act(()=>nodeElements().length===6)
 const templated=await exportDoc();assert(templated.edges.length===5&&templated.nodes[0].text===graph.nodes[0].text,'template overwrote original draft')
 await click('撤销 (',document,true);await act(()=>nodeElements().length===2)
 await click('重做 (',document,true);await act(()=>nodeElements().length===6)
 const sample=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvGyAAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0))
 chooseFile('选择本机画布图片',new File([sample],'sample.png',{type:'image/png'}));await act(()=>nodeElements().length===7,'embedded image')
 await click('自动布局');await act(()=>nodeElements().length===7)
 await click('导出 PNG');await act(()=>png?.length>100,'raster PNG output')
 assert([...png.slice(0,8)].join(',')==='137,80,78,71,13,10,26,10','not real PNG')
 const dimensions=new DataView(png.buffer);assert(dimensions.getUint32(16)>0&&dimensions.getUint32(20)>0&&dimensions.getUint32(16)<=4096&&dimensions.getUint32(20)<=4096,'PNG dimensions')
 return fetch('/result',{method:'POST',body:'PASS'})
}
exercise().catch(e=>fetch('/result',{method:'POST',body:'FAIL: '+e.message}))
`
async function main(){
 const build=await esbuild.build({stdin:{contents:app,resolveDir:__dirname,sourcefile:'canvas-tools-test.tsx',loader:'tsx'},bundle:true,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.css':'empty'},write:false,logLevel:'silent'})
 let finish;const done=new Promise(ok=>finish=ok)
 const css=fs.readFileSync(path.resolve(__dirname,'../../../node_modules/@xyflow/react/dist/style.css'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'WebCanvasDesk.css'),'utf8')
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-canvas-tools-browser-'))
 let origin=''
 const server=http.createServer((req,res)=>{
  if(req.method==='POST'&&req.url==='/result'){let msg='';req.on('data',c=>{if(msg.length<500)msg+=c});req.on('end',()=>{res.end('ok');finish(msg)})}
  else if(req.url==='/test.js'){res.setHeader('Content-Type','application/javascript');res.end(build.outputFiles[0].contents)}
  else if(req.url==='/test.css'){res.setHeader('Content-Type','text/css');res.end(css)}
  else if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=stylesheet href=/test.css><main id=root></main><script src=/test.js></script>')}
  else{res.statusCode=404;res.end()}
 })
 try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  origin='http://127.0.0.1:'+server.address().port
  const edge=process.env.STUDIO_BROWSER_PATH||path.join(process.env['ProgramFiles(x86)']||'','Microsoft','Edge','Application','msedge.exe')
  const child=spawn(edge,['--headless=new',(process.argv.includes('--narrow')?'--window-size=390,800':'--window-size=1280,800'),'--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+dir,'--no-default-browser-check',origin+'/'],{stdio:'ignore'})
  child.once('error',e=>finish(e.message))
  const timer=setTimeout(()=>finish('timed out'),42000)
  let result;try{result=await done}finally{clearTimeout(timer);child.kill()}
  if(result!=='PASS')throw Error(result)
  console.log('PASS: Web canvas draft seed, undo/redo, text history, graph layout, editable prompt handoff, search locate, minimap, templates and real PNG.')
 }finally{server.close();try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:200})}catch{}}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})