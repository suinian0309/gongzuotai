/* Standalone synthetic cross-project UI acceptance: STUDIO_BROWSER_PATH may point to a Chromium executable.
 * No account, user data, external endpoint or real saved file is used. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http')
const {spawn}=require('node:child_process'),{createRequire}=require('node:module')
const esbuild=createRequire(require.resolve('vite'))('esbuild')
const app=String.raw`import React,{useState} from 'react'
import {createRoot} from 'react-dom/client'
import {ProjectWorkspace} from './ProjectWorkspace'
import {ProjectTransferPanel} from './ProjectTransferPanel'
import {changeStageAssetReference,assetDeletionImpact} from './ProjectAssetReferences'
import {emptyWorkspace} from './workspace'
import {createStudioProject,updateProjectStage} from './workflows'
const w=emptyWorkspace(),a={...createStudioProject('gzh','原工程甲'),id:'source-local-id'},b={...createStudioProject('video','目标工程乙'),id:'target-local-id'}
const asset={id:'source-work-id',kind:3,prompt:'已有文稿',source:'只有这段本地创作会被携带',createdAt:1,link:{projectId:a.id,stageId:a.stages[0].id}}
w.works=[asset];w.projects=[updateProjectStage(a,a.stages[0].id,{workIds:[asset.id]}),b]
let observed=w,raw='',blocked=false
const noop=()=>{}
function App(){const [ws,set]=useState(w);observed=ws;return <>
 <ProjectWorkspace projects={ws.projects} works={ws.works} activeId={b.id} onAssetRef={(pid,sid,wid,mode)=>set(current=>({...current,projects:changeStageAssetReference(current.projects,current.works,pid,sid,wid,mode)}))} onOpenClip={noop} onBatch={noop} onPickMaterial={noop} onSelect={noop} onCreate={noop} onRename={noop} onPrompt={noop} onRun={noop} onMarkDone={noop} onDelete={noop} onBack={noop} onDocument={noop}/>
 <ProjectTransferPanel workspace={ws} activeProjectId={b.id} onCommit={v=>set(v)}/>
 <button onClick={()=>set(current=>({...current,projects:current.projects.map(p=>p.id===b.id?{...p,document:{content:'乙后来修改的文稿'}}:p)}))}>模拟乙的新编辑</button>
 <button onClick={()=>{blocked=assetDeletionImpact(ws,asset.id).blocked}}>尝试删除共享原件</button>
 </>}
createRoot(document.getElementById('root')).render(<App/>)
window.studio={saveEditor:async uri=>{raw=await (await fetch(uri)).text();return true}}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function act(predicate){for(let i=0;i<100;i++){let v=predicate();if(v)return v;await sleep(20)}throw Error('UI condition timed out')}
async function click(text,scope=document){(await act(()=>[...scope.querySelectorAll('button')].find(b=>!b.disabled&&b.textContent===text))).click();await sleep(35)}
function selectFile(content){const input=document.querySelector('.project-transfer input[type=file]'),dt=new DataTransfer();dt.items.add(new File([content],'sample.studio.json',{type:'application/json'}));input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))}
async function exercise(){
 const details=await act(()=>document.querySelector('.ks-stage-assets'));details.querySelector('summary').click()
 const select=await act(()=>details.querySelector('select'));if(!select.textContent.includes(a.title))throw Error('source label missing')
 select.value=asset.id;select.dispatchEvent(new Event('change',{bubbles:true}));await click('关联选中素材',details)
 await act(()=>details.textContent.includes('未复制、未调用模型'))
 if(observed.works.length!==1||observed.projects[1].stages[0].workIds[0]!==asset.id)throw Error('asset sharing missing')
 await click('尝试删除共享原件');if(!blocked)throw Error('destructive delete not guarded')
 await click('导出 .studio.json');await act(()=>raw)
 if(raw.includes(a.id)||raw.includes(asset.id)||raw.includes(a.title)||!raw.includes(asset.source))throw Error('archive projection invalid')
 selectFile(raw);await act(()=>document.querySelector('[aria-label=导入预检]'));const mode=document.querySelector('.project-transfer-preview select');mode.value='copy';mode.dispatchEvent(new Event('change',{bubbles:true}));await click('确认导入副本')
 if(observed.projects.length!==3||observed.works.length!==2)throw Error('isolated archive import missing')
 await click('模拟乙的新编辑');await click('解除引用',details)
 await act(()=>details.textContent.includes('原作品保留'))
 const origin=observed.projects.find(p=>p.id===a.id),dest=observed.projects.find(p=>p.id===b.id)
 if(origin.stages[0].workIds[0]!==asset.id||!observed.works.some(x=>x.id===asset.id)||dest.stages[0].workIds.length||dest.document.content!=='乙后来修改的文稿')throw Error('detach lost original or new editing')
 document.getElementById('result').textContent='STUDIO-ARCHIVE-PASS'
}
exercise().catch(e=>document.getElementById('result').textContent='FAIL: '+e.message).finally(()=>fetch('/result',{method:'POST',body:document.getElementById('result').textContent}))
`
async function main(){
 const build=await esbuild.build({stdin:{contents:app,resolveDir:__dirname,sourcefile:'asset-reference-test.tsx',loader:'tsx'},bundle:true,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.css':'empty'},write:false,logLevel:'silent'})
 let resolveDone;const done=new Promise(ok=>resolveDone=ok)
 const script=build.outputFiles[0].contents,server=http.createServer((req,res)=>{
 if(req.method==='POST'&&req.url==='/result'){let msg='';req.on('data',chunk=>{if(msg.length<450)msg+=chunk});req.on('end',()=>{res.end('ok');resolveDone(msg)})}
 else if(req.url==='/test.js'){res.setHeader('Content-Type','application/javascript');res.end(script)}
 else if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta charset=utf-8><main id=root></main><pre id=result></pre><script src="/test.js"></script>')}
 else{res.statusCode=404;res.end()}})
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-assets-browser-'))
 try{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
 const edge=process.env.STUDIO_BROWSER_PATH||path.join(process.env['ProgramFiles(x86)']||'','Microsoft','Edge','Application','msedge.exe')
 const child=spawn(edge,['--headless=new','--dump-dom','--virtual-time-budget=9000','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+dir,'--no-default-browser-check','http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'})
 child.once('error',e=>resolveDone(e.message))
 const timer=setTimeout(()=>resolveDone('timed out'),22000)
 let result;try{result=await done}finally{clearTimeout(timer);child.kill()}
 if(result!=='STUDIO-ARCHIVE-PASS')throw Error('UI acceptance: '+result)
 console.log('PASS: isolated source selection, sharing, delete guard, archive projection, copy, edited destination detach.')
 }finally{server.close();try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:200})}catch{/* edge may transiently hold a temp profile lock */}}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})