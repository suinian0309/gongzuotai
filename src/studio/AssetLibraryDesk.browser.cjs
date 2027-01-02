/* Standalone synthetic asset library browser acceptance: STUDIO_BROWSER_PATH may point to a Chromium executable.
 * No account, user data, external endpoint or real saved file is used. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http')
const {spawn}=require('node:child_process'),{createRequire}=require('node:module')
const esbuild=createRequire(require.resolve('vite'))('esbuild')
const app=String.raw`import React from 'react'
import {createRoot} from 'react-dom/client'
import {AssetLibraryDesk} from './AssetLibraryDesk'
import {assetDeletionImpact} from './ProjectAssetReferences'
import {createStudioProject,updateProjectStage} from './workflows'
import {emptyWorkspace} from './workspace'
const a={...createStudioProject('gzh','来源甲'),id:'source'},b={...createStudioProject('video','引用乙'),id:'target'}
const text={id:'asset-text',kind:3,createdAt:20,prompt:'商品简介',source:'另一段不一样的资料。Unique\nPaper 是正文关键词',link:{projectId:a.id,stageId:a.stages[0].id}}
const image={id:'asset-image',kind:1,createdAt:10,prompt:'已有配图',source:'data:image/png;base64,UniquePaperMediaOnly'}
const remote={id:'asset-video',kind:2,createdAt:30,prompt:'宣传视频',source:'https://example.invalid/path?key=UniquePaper'}
const extra=Array.from({length:70},(_,i)=>({id:'large-'+i,kind:3,createdAt:40+i,prompt:'大型合成素材 '+i,source:'其他文字'.repeat(250000)+'TailOutsideLimit'}))
const ws={...emptyWorkspace(),works:[text,image,remote,...extra],projects:[a,updateProjectStage(b,b.stages[0].id,{workIds:[text.id]})]}
let opened,exported,protectedDelete=false,ticks=0
const ticker=setInterval(()=>ticks++,8)
createRoot(document.getElementById('root')).render(<AssetLibraryDesk works={ws.works} projects={ws.projects} loaded={true} onOpen={w=>opened=w} onExport={w=>exported=w} onDelete={w=>{protectedDelete=assetDeletionImpact(ws,w.id).blocked}}/>)
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function act(predicate){for(let i=0;i<180;i++){let v=predicate();if(v)return v;await sleep(20)}throw Error('UI condition timed out')}
function input(value){const e=document.querySelector('[aria-label="搜索作品"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}))}
function select(label,value){const e=document.querySelector('[aria-label="'+label+'"]');e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}))}
const resultRows=()=>[...document.querySelectorAll('.ks-library-row')]
async function click(label,scope=document){(await act(()=>[...scope.querySelectorAll('button')].find(b=>!b.disabled&&(b.textContent.trim()===label||b.getAttribute('aria-label')===label)))).click();await sleep(25)}
async function exercise(){
 await act(()=>resultRows().length===73)
 if(document.documentElement.scrollWidth>window.innerWidth+2)throw Error('narrow Web layout overflow')
 if(!document.querySelector('.ks-library-hint').textContent.includes('70 项超出'))throw Error('capped range hint missing')
 const startTicks=ticks
 input('uniquepaper')
 const only=await act(()=>{const rows=resultRows();return rows.length===1&&rows[0].textContent.includes('正文匹配')?rows[0]:null})
 if(only.dataset.assetId!==text.id||!only.textContent.includes('Unique Paper')||!only.textContent.includes('来源甲')||!only.textContent.includes('引用乙'))throw Error('wrong search result or origin')
 if(ticks-startTicks<2)throw Error('index did not yield to the event loop')
 await click('打开作品 商品简介',only);await click('导出',only);await click('删除',only)
 if(opened!==text||exported!==text||!protectedDelete||ws.works.length!==73)throw Error('delegated action/in-use guard missing')
 select('关联工程',b.id);select('作品类型','3');select('素材形态','text')
 await act(()=>resultRows().length===1)
 select('素材形态','remote');await act(()=>document.querySelector('.ks-empty')?.textContent.includes('没有符合条件'))
 await click('清空筛选');await act(()=>resultRows().length===73)
 select('素材形态','embedded');await act(()=>resultRows().length===1&&resultRows()[0].dataset.assetId===image.id)
 await click('清空筛选');await act(()=>resultRows().length===73)
 select('时间排序','oldest');await act(()=>resultRows()[0]?.dataset.assetId===image.id)
 input('TailOutsideLimit');await act(()=>document.querySelector('.ks-empty')?.textContent.includes('没有符合条件'))
 if(!document.querySelector('.ks-library-hint').textContent.includes('未全文检索'))throw Error('limited coverage not visible')
 input('nonexistent');input('uniquepaper');await act(()=>resultRows().length===1&&resultRows()[0].dataset.assetId===text.id)
 await click('清空筛选');await act(()=>resultRows().length===73&&resultRows()[0].dataset.assetId===extra[69].id)
 clearInterval(ticker);document.getElementById('result').textContent='STUDIO-ARCHIVE-PASS'
}
exercise().catch(e=>{clearInterval(ticker);document.getElementById('result').textContent='FAIL: '+e.message}).finally(()=>fetch('/result',{method:'POST',body:document.getElementById('result').textContent}))
`
async function main(){
 const build=await esbuild.build({stdin:{contents:app,resolveDir:__dirname,sourcefile:'asset-library-test.tsx',loader:'tsx'},bundle:true,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.css':'empty'},write:false,logLevel:'silent'})
 let resolveDone;const done=new Promise(ok=>resolveDone=ok)
 const script=build.outputFiles[0].contents,server=http.createServer((req,res)=>{
 if(req.method==='POST'&&req.url==='/result'){let msg='';req.on('data',chunk=>{if(msg.length<450)msg+=chunk});req.on('end',()=>{res.end('ok');resolveDone(msg)})}
 else if(req.url==='/desk.css'){res.setHeader('Content-Type','text/css');res.end(fs.readFileSync(path.join(__dirname,'AssetLibraryDesk.css')))}
 else if(req.url==='/test.js'){res.setHeader('Content-Type','application/javascript');res.end(script)}
 else if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=stylesheet href=/desk.css><main id=root></main><pre id=result></pre><script src="/test.js"></script>')}
 else{res.statusCode=404;res.end()}})
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-asset-library-'))
 try{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
 const edge=process.env.STUDIO_BROWSER_PATH||path.join(process.env['ProgramFiles(x86)']||'','Microsoft','Edge','Application','msedge.exe')
 const child=spawn(edge,['--headless=new','--window-size=390,800','--dump-dom','--virtual-time-budget=9000','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+dir,'--no-default-browser-check','http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'})
 child.once('error',e=>resolveDone(e.message))
 const timer=setTimeout(()=>resolveDone('timed out'),22000)
 let result;try{result=await done}finally{clearTimeout(timer);child.kill()}
 if(result!=='STUDIO-ARCHIVE-PASS')throw Error('UI acceptance: '+result)
 console.log('PASS: isolated browser 73 works, bounded text search + snippet + origin + open/export/delete guard + combined filters + zero + reset + sorting.')
 }finally{server.close();try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:200})}catch{/* edge may transiently hold a temp profile lock */}}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})