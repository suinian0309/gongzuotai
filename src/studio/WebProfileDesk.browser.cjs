/* Actual isolated Chromium (Edge) UI test, wide and 390px narrow iframe.
 * No site/account requests. All adapter input below is synthetic and local. */
'use strict'
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http')
const {spawn}=require('node:child_process'),{createRequire}=require('node:module')
const esbuild=createRequire(require.resolve('vite'))('esbuild')
const app=String.raw`
import React,{useState} from 'react'
import {createRoot} from 'react-dom/client'
import {WebProfileDesk} from './WebProfileDesk'
import {emptyWorkspace} from './workspace'
import {demoProfileSnapshot} from './webProfile'
import './studio.css'
const workspace=emptyWorkspace()
workspace.logs=[{id:'local-draft-id',kind:1,prompt:'private fixture prompt',model:'fixture-image',createdAt:1,updatedAt:2,status:'interrupted'}]
let connectedCount=0
const synthetic=demoProfileSnapshot(),resp={...synthetic,account:{...synthetic.account,name:'Adapter synthetic account',balance:'-0.00250'},receipts:[synthetic.receipts[0]]}
function App(){const [snapshot,setSnapshot]=useState();window.testAuthorize=()=>setSnapshot(resp);window.testRevoke=()=>setSnapshot({...resp,session:'signed-out'})
 return <div className="pa-root ks"><main><WebProfileDesk workspace={workspace} snapshot={snapshot} onConnect={()=>connectedCount++}/></main></div>}
createRoot(document.getElementById('root')).render(<App/>)
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function wait(fn,label){for(let i=0;i<200;i++){const v=fn();if(v)return v;await sleep(20)}throw Error(label)}
const body=text=>document.body.innerText.includes(text)
function assert(ok,label){if(!ok)throw Error(label)}
async function click(text){(await wait(()=>[...document.querySelectorAll('button')].find(b=>!b.disabled&&b.textContent.trim()===text),text)).click();await sleep(25)}
function layout(label){
 const section=document.querySelector('.web-profile'),scroll=document.querySelector('.pa-root main')
 assert(section.scrollWidth<=section.clientWidth+2,label+' section overflow')
 assert(scroll.scrollWidth<=scroll.clientWidth+2,label+' scroll overflow')
 for(const card of section.querySelectorAll('article,li,.web-profile-detail'))assert(card.getBoundingClientRect().left>=-1&&card.getBoundingClientRect().right<=innerWidth+1,label+' card bounds')
}
async function test(){
 await wait(()=>body('未登录／尚未同步'),'default unknown')
 assert(!body('100.00')&&!body('0.50 USD'),'default demo leaked')
 assert(body('尚未取得可显示的订单回执')&&body('未知不等于零'),'unknown state')
 layout('default')
 await click('本机任务记录');await click('查看本机任务')
 assert(body('全部未知；不能从本机状态推断费用')&&!body('private fixture prompt'),'local evidence')
 layout('local task')
 await click('进入本机演示')
 assert(body('所有账户、金额与回执均为虚构示例')&&body('100.00 USD')&&body('0.50 USD'),'explicit demo')
 assert(!body('fixture-image'),'demo personal mixing')
 await click('查看订单详情')
 const detail=document.querySelector('[aria-label="订单详情"]')
 assert(detail?.innerText.includes('已实扣金额')&&detail.innerText.includes('独立退款金额')&&detail.innerText.includes('未知／回执未返回'),'detail exact accounting distinction')
 layout('demo receipt')
 await click('退出演示并清空')
 assert(!body('100.00 USD')&&!body('demo-video-example')&&!document.querySelector('[aria-label="订单详情"]'),'exit clears all example data')
 assert(body('尚未取得可显示的订单回执'),'back to real unknown')
 window.testAuthorize();await wait(()=>body('Adapter synthetic account'),'adapter input')
 assert(body('-0.00250 USD')&&body('B 测试站')&&!body('本机演示模式'),'adapter rendered exactly')
 await click('查看订单详情');layout('authorized receipt')
 window.testRevoke();await wait(()=>body('未登录')&&!body('Adapter synthetic account'),'session revoke')
 assert(!body('-0.00250 USD')&&!body('demo-video-example')&&!document.querySelector('[aria-label="订单详情"]'),'revoked evidence cleared')
 await click('打开连接设置');assert(connectedCount===1,'navigation only on explicit click')
 layout('revoked')
 return 'PASS:'+innerWidth
}
test().then(result=>fetch('/result',{method:'POST',body:result}),e=>fetch('/result',{method:'POST',body:'FAIL:'+innerWidth+':'+e.message}))
`
async function main(){
 const build=await esbuild.build({stdin:{contents:app,resolveDir:__dirname,sourcefile:'profile-test.tsx',loader:'tsx'},bundle:true,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.png':'dataurl','.svg':'dataurl'},outdir:'out',write:false,logLevel:'silent'})
 const script=build.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=build.outputFiles.find(f=>f.path.endsWith('.css')).contents
 let completed;const done=new Promise(resolve=>completed=resolve),results=[]
 const server=http.createServer((req,res)=>{
  if(req.method==='POST'&&req.url==='/result'){
   let value='';req.on('data',b=>{if(value.length<300)value+=b});req.on('end',()=>{res.end('ok');results.push(value);if(results.length===2||value.startsWith('FAIL'))completed(results.slice())});return
  }
  if(req.url==='/test.js'){res.setHeader('Content-Type','application/javascript');res.end(script);return}
  if(req.url==='/test.css'){res.setHeader('Content-Type','text/css');res.end(css);return}
  if(req.url==='/frame'){res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data: blob: 'self'; connect-src 'self'; font-src 'self'");res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=stylesheet href=/test.css><div id=root></div><script src=/test.js></script>');return}
  if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<meta charset=utf-8><iframe width=1280 height=850 src=/frame></iframe><iframe width=390 height=844 src=/frame></iframe>');return}
  res.statusCode=404;res.end()
 })
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-web-profile-test-'))
 try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  const edge=process.env.STUDIO_BROWSER_PATH||path.join(process.env['ProgramFiles(x86)']||'','Microsoft','Edge','Application','msedge.exe')
  const child=spawn(edge,['--headless=new','--dump-dom','--virtual-time-budget=15000','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+dir,'--no-default-browser-check','http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'})
  child.once('error',e=>completed(['FAIL:'+e.message]))
  const timer=setTimeout(()=>completed(['FAIL: timeout']),25000)
  let result;try{result=await done}finally{clearTimeout(timer);child.kill()}
  if(result.length!==2||!result.includes('PASS:390')||!result.includes('PASS:1280'))throw Error(result.join('; '))
  console.log('PASS: 1280px and 390px Chromium. Unknown default; local task detail; explicit demo and order detail; exit clear; trusted synthetic adapter; revoke clear; no overflow; connect navigation explicit.')
 }finally{server.close();try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:150})}catch{}}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
