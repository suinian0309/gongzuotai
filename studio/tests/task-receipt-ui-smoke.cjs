'use strict'
// Render the real account panel and local task receipt component inside an
// isolated Electron window. Native host/PKCE/HTTP are tested separately.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process')
const builder=require('node:module').createRequire(require.resolve('vite'))('esbuild')
const root=path.resolve(__dirname,'../..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-task-receipt-')),exe=process.env.STUDIO_ELECTRON_RUNTIME
if(!exe)throw Error('Set STUDIO_ELECTRON_RUNTIME to an unpackaged Electron executable.')
const page=`
import React from 'react'
import {createRoot} from 'react-dom/client'
import {AccountPanel} from './src/studio/AccountPanel'
const op='00000000-0000-4000-8000-000000000001'
let scope='profile',auth=false
window.mode='no-binding';window.calls=[]
const profile=()=>({signedIn:auth,name:'合成测试账户',balance:'0.00',currency:'USD',billingMode:'wallet',catalogAccess:scope})
window.studio={
 accountLogin:async level=>{scope=level;auth=true;window.calls.push('login:'+level);return profile()},
 accountProfile:async()=>profile(),accountLogout:async()=>{auth=false;return {signedIn:false,remoteRevoked:true}},
 accountCatalog:async q=>{window.calls.push(q);switch(q.kind){
 case 'groups':return {groups:[{id:7,name:'合成视频组',default:true},{id:8,name:'另一合成授权组'}],canRead:true,canQuote:false,canTasks:scope==='tasks'&&window.mode!=='no-binding'}
 case 'models':return {models:['doubao-seedance-2.0-fast']}
 case 'task':{
   if(q.groupId!==7||q.operationId!==op||scope!=='tasks')throw Error('unexpected')
   if(['404','409','403','401'].includes(window.mode)){if(window.mode==='401')auth=false;throw Error('测试站账户服务 HTTP '+window.mode)}
   return {operationId:op,taskId:'video_proxy_00000000-0000-4000-8000-000000000002',model:'doubao-seedance-2.0-fast',seconds:15,resolution:'720p',prechargedAmount:'3.25000000',state:window.mode==='refunded'?'refunded':'review',status:'submitted',createdAt:'2027-01-02T02:00:00Z',automaticRetry:false}
 }
 default:throw Error('unexpected request')
 }}
}
createRoot(document.getElementById('app')).render(<AccountPanel/>)
window.qaClick=name=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===name);if(!b||b.disabled)throw Error('missing control '+name);b.click()}
window.qaSelect=(i,v)=>{const el=document.querySelectorAll('select')[i];el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}))}
window.qaEdit=v=>{const el=document.querySelector('[aria-label="已有操作号"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}))}
`
const main=`
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
app.setPath('userData',path.join(__dirname,'profile'));app.commandLine.appendSwitch('force-prefers-reduced-motion')
const delay=ms=>new Promise(r=>setTimeout(r,ms)),out=path.join(__dirname,'verdict.txt'),op='00000000-0000-4000-8000-000000000001'
app.whenReady().then(async()=>{
 const w=new BrowserWindow({show:false,useContentSize:true,width:390,height:774,webPreferences:{backgroundThrottling:false}});await w.loadFile(path.join(__dirname,'test.html'));await delay(150)
 const js=t=>w.webContents.executeJavaScript(t)
 const click=async t=>{await js('qaClick('+JSON.stringify(t)+')');await delay(170)}
 const select=async(i,v)=>{await js('qaSelect('+i+','+JSON.stringify(v)+')');await delay(180)}
 const edit=async s=>{await js('qaEdit('+JSON.stringify(s)+')');await delay(160)}
 const has=t=>js('document.body.textContent.includes('+JSON.stringify(t)+')')
 const check=async t=>assert.equal(await has(t),true,t)
 const count=()=>js('calls.filter(x=>x.kind==="task").length')
 assert.equal(await js('calls.length'),0)
 await select(0,'tasks');assert.equal(await js('document.documentElement.scrollWidth<=innerWidth+1'),true,'narrow consent layout');await check('不申请报价、生成、创建或重发权限')
 await click('使用 B 测试站账号登录');assert.equal(await js('calls[0]'),'login:tasks')
 await click('读取分组目录');await check('没有可确认的既有绑定');assert.equal(await count(),0)
 await js('window.mode="review"');await click('读取分组目录');await select(0,'7')
 await edit('video_proxy_'+op);await check('操作号格式不符');assert.equal(await count(),0)
 await edit(op);assert.equal(await count(),0);await click('手动查询原操作回执');await check('本地待核对');await check('3.25000000 USD');await check('不是当前报价、实付金额或独立退款金额')
 assert.equal(await count(),1);assert.equal(await js('document.documentElement.scrollWidth<=innerWidth+1'),true,'narrow receipt layout')
 await edit('bad');assert.equal(await has('3.25000000 USD'),false)
 await edit(op);await js('window.mode="refunded"');await click('手动查询原操作回执');await check('本地已记录退款');await check('不是当前报价、实付金额或独立退款金额')
 for(const mode of ['404','409','403']){
  await js('window.mode='+JSON.stringify(mode));await click('手动查询原操作回执');await check(mode)
  assert.equal(await has('3.25000000 USD'),false,'stale receipts cleared on failure')
 }
 await js('window.mode="review"');await click('手动查询原操作回执');await check('本地待核对');await select(0,'8')
 assert.equal(await has('3.25000000 USD'),false);assert.equal(await js('document.querySelector("[aria-label=已有操作号]").value'),'')
 await select(0,'7');await edit(op);await js('window.mode="401"');await click('手动查询原操作回执');await check('授权已失效（401）')
 assert.equal(await js('Boolean(document.querySelector("[aria-label=已有操作号]"))'),false)
 assert.equal(await js('localStorage.length'),0);assert.equal(await count(),7)
 assert.equal(await js('calls.filter(x=>x.kind==="quote"||x.kind==="create").length'),0)
 fs.writeFileSync(out,'RECEIPT-UI-PASS: explicit task consent, no binding, corrupt ID rejection, review and refunded labels, 404/409/403 clear stale view, group change clears input, 401 closes session, no storage or create')
 app.exit(0)
}).catch(e=>{fs.writeFileSync(out,'RECEIPT-UI-FAIL: '+e.stack);app.exit(1)})
`
try{
 const bundle=builder.buildSync({stdin:{contents:page,resolveDir:root,sourcefile:'task-receipt-test.tsx',loader:'tsx'},jsx:'automatic',platform:'browser',format:'iife',bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'}})
 fs.writeFileSync(path.join(dir,'bundle.js'),bundle.outputFiles[0].contents);fs.writeFileSync(path.join(dir,'test.html'),'<!doctype html><meta charset="utf-8"><main id="app"></main><script src="bundle.js"></script>')
 const launcher=path.join(dir,'smoke-main.cjs'),out=path.join(dir,'verdict.txt');fs.writeFileSync(launcher,main)
 const r=spawnSync(exe,[launcher,'--disable-background-networking','--disable-component-update'],{timeout:35000,encoding:'utf8',maxBuffer:2e6})
 const verdict=fs.existsSync(out)?fs.readFileSync(out,'utf8'):'No verdict: '+(r.error?.message||r.status)
 if(!verdict.startsWith('RECEIPT-UI-PASS:'))throw Error(verdict)
 console.log(verdict)
}finally{try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:100})}catch{}}
