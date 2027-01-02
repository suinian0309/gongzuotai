'use strict'
// Actual rendered platform panel with synthetic bridge fixtures. For ordinary
// web the download is intercepted only to set a local test-profile destination.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process')
const builder=require('node:module').createRequire(require.resolve('vite'))('esbuild')
const root=path.resolve(__dirname,'../..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-platform-qa-')),exe=process.env.STUDIO_ELECTRON_RUNTIME
if(!exe)throw Error('Set STUDIO_ELECTRON_RUNTIME to an unpackaged Electron executable.')
const page=`
import React from 'react'
import {createRoot} from 'react-dom/client'
import {PlatformCapabilities} from './src/studio/PlatformCapabilities'
const mode=new URLSearchParams(location.search).get('mode')
window.calls=[]
const nonexistent=async()=>{window.calls.push('unexpected');throw Error('not allowed')}
const exporter=async(data,name)=>{window.calls.push({data,name});return true}
if(mode==='desktop'||mode==='ambiguous'){
 window.studio={send:nonexistent,workspaceGet:nonexistent,workspaceSave:nonexistent,saveEditor:exporter,accountLogin:nonexistent,accountProfile:nonexistent,accountLogout:nonexistent,accountCatalog:nonexistent}
}
if(mode==='android'||mode==='ambiguous')window.StudioAndroid={send:nonexistent,saveEditor:(data,name)=>exporter(data,name)}
const accountHost=mode==='dsh'?{capability:async()=>{window.calls.push('host-capability');return {available:window.probeResult===true}},start:nonexistent,profile:nonexistent,logout:nonexistent}:undefined
const workspace={loaded:true,storageReady:true,hostConfigured:mode==='desktop'||mode==='dsh',hostBlocked:false,deviceOnly:mode==='dsh',saveWarning:false}
createRoot(document.getElementById('app')).render(<PlatformCapabilities workspace={workspace} accountHost={accountHost} endpointConfigured={mode!=='web'}/>)
window.qaClick=name=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===name);if(!b||b.disabled)throw Error('missing control '+name);b.click()}
window.qaStatus=title=>[...document.querySelectorAll('dt')].find(el=>el.firstChild.textContent===title)?.querySelector('span')?.textContent
window.qaText=title=>[...document.querySelectorAll('dt')].find(el=>el.firstChild.textContent===title)?.nextSibling?.textContent
`
const main=`
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
app.on('window-all-closed',()=>{});app.setPath('userData',path.join(__dirname,'profile'));app.commandLine.appendSwitch('force-prefers-reduced-motion')
const delay=ms=>new Promise(r=>setTimeout(r,ms)),out=path.join(__dirname,'verdict.txt')
const js=(w,t)=>w.webContents.executeJavaScript(t)
const has=(w,t)=>js(w,'document.body.textContent.includes('+JSON.stringify(t)+')')
const status=(w,t)=>js(w,'window.qaStatus('+JSON.stringify(t)+')')
async function click(w,name){await js(w,'window.qaClick('+JSON.stringify(name)+')');await delay(220)}
async function launch(mode,width){const w=new BrowserWindow({show:false,useContentSize:true,width,height:774,webPreferences:{backgroundThrottling:false}});await w.loadFile(path.join(__dirname,'test.html'),{query:{mode}});await delay(160);assert.equal(await js(w,'calls.length'),0);return w}
async function verifyFixture(w){const calls=await js(w,'calls');assert.equal(calls.length,1);assert.equal(calls[0].name,'Studio-capability-test.txt');assert.equal(Buffer.from(calls[0].data.split(',')[1],'base64').toString().trim(),'Kejicode Studio: local file export test.\\r\\nNo account or project data.');}
app.whenReady().then(async()=>{
 const d=await launch('desktop',1280);assert.equal(await status(d,'站点 OAuth'),'待验证');assert.equal(await status(d,'授权组 / 模型 / 规格 / 价格'),'待验证')
 await click(d,'导出一份测试 TXT');await verifyFixture(d);assert.equal(await has(d,'桌面文件保存对话框已确认完成'),true);d.destroy()
 const a=await launch('android',390);assert.equal(await status(a,'站点 OAuth'),'不可用');await click(a,'导出一份测试 TXT');await verifyFixture(a);assert.equal(await has(a,'请在文件管理器核对是否实际写入'),true);assert.equal(await js(a,'document.documentElement.scrollWidth<=innerWidth+1'),true);a.destroy()
 const h=await launch('dsh',390);assert.equal(await status(h,'授权组 / 模型 / 规格 / 价格'),'不可用')
 await click(h,'检查 Host 授权能力');assert.equal(await status(h,'站点 OAuth'),'不可用');await js(h,'window.probeResult=true');await click(h,'检查 Host 授权能力')
 assert.equal(await status(h,'站点 OAuth'),'待验证');assert.equal(await js(h,'calls.join(",")'),'host-capability,host-capability');h.destroy()
 const x=await launch('ambiguous',390);assert.equal(await status(x,'文件导出'),'不可用');assert.equal(await js(x,'[...document.querySelectorAll("button")].find(b=>b.textContent.includes("导出一份测试")).disabled'),true);x.destroy()
 const w=await launch('web',1280);assert.equal(await status(w,'站点 OAuth'),'不可用');assert.equal(await status(w,'实际生成与计费'),'不可用')
 const saved=path.join(__dirname,'test-download.txt'),done=new Promise((resolve,reject)=>{w.webContents.session.once('will-download',(_e,item)=>{item.setSavePath(saved);item.once('done',(_e,state)=>state==='completed'?resolve():reject(Error(state)))})})
 await click(w,'导出一份测试 TXT');await Promise.race([done,delay(2500).then(()=>{throw Error('browser download timeout')})]);assert.equal(fs.readFileSync(saved,'utf8').trim(),'Kejicode Studio: local file export test.\\r\\nNo account or project data.')
 assert.equal(await js(w,'calls.length'),0)
 fs.writeFileSync(out,'PLATFORM-UI-PASS: actual rendered desktop/android/dsh/web, ambiguous bridge disabled, zero automatic probes, 2 explicit DSH checks, real browser TXT saved, fixed-text native export fixture')
 app.exit(0)
}).catch(e=>{fs.writeFileSync(out,'PLATFORM-UI-FAIL: '+e.stack);app.exit(1)})
`
try{
 const bundle=builder.buildSync({stdin:{contents:page,resolveDir:root,sourcefile:'platform-ui-test.tsx',loader:'tsx'},jsx:'automatic',platform:'browser',format:'iife',bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'}})
 fs.writeFileSync(path.join(dir,'bundle.js'),bundle.outputFiles[0].contents);fs.writeFileSync(path.join(dir,'test.html'),'<!doctype html><meta charset="utf-8"><main id="app"></main><script src="bundle.js"></script>')
 const launcher=path.join(dir,'smoke-main.cjs'),out=path.join(dir,'verdict.txt');fs.writeFileSync(launcher,main)
 const r=spawnSync(exe,[launcher,'--disable-background-networking','--disable-component-update'],{timeout:35000,encoding:'utf8',maxBuffer:2e6})
 const verdict=fs.existsSync(out)?fs.readFileSync(out,'utf8'):'No verdict: '+(r.error?.message||r.status)
 if(!verdict.startsWith('PLATFORM-UI-PASS:'))throw Error(verdict)
 console.log(verdict)
}finally{try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:100})}catch{}}
