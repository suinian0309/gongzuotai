/* Large-library synthetic UI performance acceptance: STUDIO_BROWSER_PATH may point to a Chromium executable.
 * No account, user data, external endpoint or real saved file is used. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http')
const {spawn}=require('node:child_process'),{createRequire}=require('node:module')
const esbuild=createRequire(require.resolve('vite'))('esbuild')
const app=String.raw`import React,{useState} from 'react'
import {createRoot} from 'react-dom/client'
import {ProjectWorkspace} from './ProjectWorkspace'
import {changeStageAssetReference} from './ProjectAssetReferences'
import {createStudioProject} from './workflows'
import {emptyWorkspace} from './workspace'
const w=emptyWorkspace(),a={...createStudioProject('gzh','原工程甲'),id:'origin-local'},b={...createStudioProject('video','目标工程乙'),id:'target-local'}
let mediaReads=0,docReads=0,observed=w,stats=''
const large='data:image/png;base64,iVBORw0KGgoA'+'A'.repeat(1024*1024)
const asset={id:'shared-original',kind:3,prompt:'已有文稿',source:'共享文案',createdAt:1,link:{projectId:a.id,stageId:a.stages[0].id}}
const filler=Array.from({length:79},(_,i)=>({id:'fixture-'+i,kind:1,prompt:'合成素材 '+i,createdAt:i+2,get source(){mediaReads++;return large}}))
const projects=Array.from({length:23},(_,i)=>{const p=createStudioProject('graphic','合成工程 '+i);return {...p,get document(){docReads++;return {pages:Array.from({length:20},(_,j)=>({id:'p-'+j,content:'fixture text'}))}}}})
b.stages[1].workIds=[asset.id];w.works=[asset,...filler];w.projects=[a,b,...projects]
const noop=()=>{}
function App(){const [ws,set]=useState(w);observed=ws;return <ProjectWorkspace projects={ws.projects} works={ws.works} activeId={b.id} onAssetRef={(pid,sid,wid,mode)=>set(current=>({...current,projects:changeStageAssetReference(current.projects,current.works,pid,sid,wid,mode)}))} onOpenClip={noop} onBatch={noop} onPickMaterial={noop} onSelect={noop} onCreate={noop} onRename={noop} onPrompt={noop} onRun={noop} onMarkDone={noop} onDelete={noop} onBack={noop} onDocument={noop}/>}
createRoot(document.getElementById('root')).render(<App/>)
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function act(predicate){for(let i=0;i<100;i++){let v=predicate();if(v)return v;await sleep(20)}throw Error('UI condition timed out')}
async function click(text,scope){(await act(()=>[...scope.querySelectorAll('button')].find(b=>!b.disabled&&b.textContent===text))).click();await sleep(35)}
async function exercise(){
 const panels=await act(()=>{const x=[...document.querySelectorAll('.ks-stage-assets')];return x.length===b.stages.length?x:null})
 await sleep(50)
 if(document.querySelector('.ks-stage-asset-picker')||mediaReads!==0||docReads!==0)throw Error('collapsed initial view read assets/documents: '+mediaReads+'/'+docReads)
 stats='collapsed reads='+mediaReads+'/'+docReads
 const panel=panels[0];panel.querySelector('summary').click()
 const select=await act(()=>panel.querySelector('select'))
 if(select.options.length!==81||mediaReads!==79||docReads!==0||document.querySelectorAll('.ks-stage-asset-picker').length!==1)throw Error('expanded picker scope wrong')
 const afterFirst=mediaReads;select.value=asset.id;select.dispatchEvent(new Event('change',{bubbles:true}));await click('关联选中素材',panel)
 await act(()=>panel.textContent.includes('未复制、未调用模型'))
 if(observed.projects[1].stages[0].workIds[0]!==asset.id||observed.works.length!==80||docReads!==23)throw Error('single index not built: '+docReads)
 stats+='; opened one picker mediaReads='+afterFirst+'; after attach document reads='+docReads
 // A fresh stage opened on this same snapshot shares the advisory reference index.
 const two=panels[1];two.querySelector('summary').click();await act(()=>two.querySelector('select'))
 if(docReads!==23||!two.textContent.includes('2 处工程引用'))throw Error('second linked stage repeated document scan or lost index')
 two.querySelector('summary').click();await act(()=>!two.querySelector('select'))
 await click('解除引用',panel);await act(()=>panel.textContent.includes('原作品保留'))
 if(observed.works.length!==80||observed.projects[1].stages[0].workIds.length)throw Error('detach failed')
 panel.querySelector('summary').click();await act(()=>!panel.querySelector('select'))
 if(document.querySelector('.ks-stage-asset-picker'))throw Error('collapsed picker retained')
 document.getElementById('result').textContent='STUDIO-ARCHIVE-PASS '+stats
}
exercise().catch(e=>document.getElementById('result').textContent='FAIL: '+e.message).finally(()=>fetch('/result',{method:'POST',body:document.getElementById('result').textContent}))
`
async function main(){
 const build=await esbuild.build({stdin:{contents:app,resolveDir:__dirname,sourcefile:'asset-performance-test.tsx',loader:'tsx'},bundle:true,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.css':'empty'},write:false,logLevel:'silent'})
 let resolveDone;const done=new Promise(ok=>resolveDone=ok)
 const script=build.outputFiles[0].contents,server=http.createServer((req,res)=>{
 if(req.method==='POST'&&req.url==='/result'){let msg='';req.on('data',chunk=>{if(msg.length<450)msg+=chunk});req.on('end',()=>{res.end('ok');resolveDone(msg)})}
 else if(req.url==='/test.js'){res.setHeader('Content-Type','application/javascript');res.end(script)}
 else if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta charset=utf-8><main id=root></main><pre id=result></pre><script src="/test.js"></script>')}
 else{res.statusCode=404;res.end()}})
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-assets-perf-'))
 try{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
 const edge=process.env.STUDIO_BROWSER_PATH||path.join(process.env['ProgramFiles(x86)']||'','Microsoft','Edge','Application','msedge.exe')
 const child=spawn(edge,['--headless=new','--dump-dom','--virtual-time-budget=9000','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+dir,'--no-default-browser-check','http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'})
 child.once('error',e=>resolveDone(e.message))
 const timer=setTimeout(()=>resolveDone('timed out'),22000)
 let result;try{result=await done}finally{clearTimeout(timer);child.kill()}
 if(!result.startsWith('STUDIO-ARCHIVE-PASS '))throw Error('UI acceptance: '+result)
 console.log(result)
 }finally{server.close();try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:200})}catch{/* edge may transiently hold a temp profile lock */}}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})