/* Standalone synthetic UI acceptance: STUDIO_BROWSER_PATH may point to a Chromium executable.
 * No account, user data, external endpoint or real saved file is used. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http')
const {spawn}=require('node:child_process'),{createRequire}=require('node:module')
const esbuild=createRequire(require.resolve('vite'))('esbuild')
const app=String.raw`
import React,{useState} from 'react'
import {createRoot} from 'react-dom/client'
import {ProjectTransferPanel} from './ProjectTransferPanel'
import {emptyWorkspace} from './workspace'
import {createStudioProject} from './workflows'
const initial=emptyWorkspace(),p=createStudioProject('gzh','本机合成工程')
initial.projects=[p];p.document={note:'fixture text'}
let observed=initial,raw=''
function App(){const [ws,set]=useState(initial);observed=ws;return <ProjectTransferPanel workspace={ws} onCommit={v=>set(v)}/>}
createRoot(document.getElementById('root')).render(<App/>)
window.studio={saveEditor:async uri=>{raw=await (await fetch(uri)).text();return true}}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function act(predicate){for(let i=0;i<100;i++){let v=predicate();if(v)return v;await sleep(20)}throw Error('UI condition timed out')}
async function click(text){(await act(()=>[...document.querySelectorAll('button')].find(b=>!b.disabled&&b.textContent===text))).click();await sleep(35)}
function selectFile(content){const input=document.querySelector('input[type=file]'),dt=new DataTransfer();dt.items.add(new File([content],'sample.studio.json',{type:'application/json'}));input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))}
async function exercise(){
 await click('导出 .studio.json');await act(()=>raw)
 selectFile('{');await act(()=>document.querySelector('[role=alert]'));if(observed.projects.length!==1)throw Error('malformed changed content')
 selectFile(raw);await act(()=>document.querySelector('[aria-label=导入预检]'));if(observed.projects.length!==1)throw Error('preview mutated state')
 await click('确认保留原工程');if(observed.projects.length!==1)throw Error('keep mutated state')
 selectFile(raw);await act(()=>document.querySelector('[aria-label=导入预检]'));const select=document.querySelector('.project-transfer-preview select');select.value='copy';select.dispatchEvent(new Event('change',{bubbles:true}));await click('确认导入副本')
 if(observed.projects.length!==2||observed.projects[0].document.note!=='fixture text')throw Error('copy missing')
 await click('撤销上次导入');if(observed.projects.length!==1||observed.projects[0].id!==p.id)throw Error('undo failed')
 document.getElementById('result').textContent='STUDIO-ARCHIVE-PASS'
}
exercise().catch(e=>document.getElementById('result').textContent='FAIL: '+e.message).finally(()=>fetch('/result',{method:'POST',body:document.getElementById('result').textContent}))
`
async function main(){
 const build=await esbuild.build({stdin:{contents:app,resolveDir:__dirname,sourcefile:'project-test.tsx',loader:'tsx'},bundle:true,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.css':'empty'},write:false,logLevel:'silent'})
 let resolveDone;const done=new Promise(ok=>resolveDone=ok)
 const script=build.outputFiles[0].contents,server=http.createServer((req,res)=>{
 if(req.method==='POST'&&req.url==='/result'){let msg='';req.on('data',chunk=>{if(msg.length<450)msg+=chunk});req.on('end',()=>{res.end('ok');resolveDone(msg)})}
 else if(req.url==='/test.js'){res.setHeader('Content-Type','application/javascript');res.end(script)}
 else if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta charset=utf-8><main id=root></main><pre id=result></pre><script src="/test.js"></script>')}
 else{res.statusCode=404;res.end()}})
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-archive-browser-'))
 try{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
 const edge=process.env.STUDIO_BROWSER_PATH||path.join(process.env['ProgramFiles(x86)']||'','Microsoft','Edge','Application','msedge.exe')
 const child=spawn(edge,['--headless=new','--dump-dom','--virtual-time-budget=9000','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+dir,'--no-default-browser-check','http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'})
 child.once('error',e=>resolveDone(e.message))
 const timer=setTimeout(()=>resolveDone('timed out'),22000)
 let result;try{result=await done}finally{clearTimeout(timer);child.kill()}
 if(result!=='STUDIO-ARCHIVE-PASS')throw Error('UI acceptance: '+result)
 console.log('PASS: isolated browser export + file input + rejection + preview + keep + copy + undo.')
 }finally{server.close();try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:200})}catch{/* edge may transiently hold a temp profile lock */}}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
