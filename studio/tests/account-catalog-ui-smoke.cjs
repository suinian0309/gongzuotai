'use strict'
// Mounted production AccountPanel over a synthetic renderer bridge. A separate
// account-catalog.test.cjs exercises the real native Host and loopback HTTP.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{pathToFileURL}=require('node:url'),{spawnSync}=require('node:child_process')
const builder=require('node:module').createRequire(require.resolve('vite'))('esbuild')
const root=path.resolve(__dirname,'../..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-catalog-ui-')),html=path.join(dir,'test.html')
const browser=process.env.STUDIO_BROWSER||(process.platform==='win32'?path.join(process.env['ProgramFiles(x86)']||'C:/Program Files (x86)','Microsoft/Edge/Application/msedge.exe'):'chromium')
const page=`
import React from 'react'
import {createRoot} from 'react-dom/client'
import {AccountPanel} from './src/studio/AccountPanel'
const out=document.querySelector('pre'),ticks=()=>new Promise(r=>setTimeout(r,60)),calls=[]
const profile={signedIn:true,name:'仅测试账户',balance:'0',currency:'USD',billingMode:'wallet',catalogAccess:'quote'}
let picked
window.studio={accountLogin:async l=>{if(l!=='quote')throw Error('scope');return profile},accountLogout:async()=>({signedIn:false,remoteRevoked:true}),accountProfile:async()=>profile,
 accountCatalog:async q=>{calls.push(q);switch(q.kind){
 case 'groups':return {groups:[{id:7,name:'测试组'}],canRead:true,canQuote:true}
 case 'models':return {models:['fixture/video']}
 case 'spec':return {minSeconds:4,maxSeconds:12,stepSeconds:2,resolution:'720p',explicitResolution:true}
 case 'quote':return {amount:'2.34000000',currency:'USD',quotedAt:'2027-01-02T02:00:00Z'}
 default:throw Error('Unexpected request')}}}
createRoot(document.getElementById('app')).render(<AccountPanel onPickCatalog={v=>picked=v}/>)
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const btn=name=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===name)
const click=async name=>{const b=btn(name);check(b&&!b.disabled,name);b.click();await ticks()}
const select=async(el,v)=>{el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}));await ticks()}
const length=async v=>{const el=document.querySelector('input[type=number]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));await ticks()}
;(async()=>{await ticks()
 await select(document.querySelector('select'),'quote');await click('使用 B 测试站账号登录');check(calls.length===0,'no implicit requests')
 await click('读取分组目录');await select(document.querySelector('select'),'7');await select(document.querySelectorAll('select')[1],'fixture/video');await click('读取视频规格')
 await length('5');check(btn('查当前每条售价').disabled,'invalid duration');await length('8');await click('查当前每条售价')
 check(document.body.textContent.includes('2.34000000 USD / 条'),'exact decimal snapshot');check(document.documentElement.scrollWidth<=innerWidth+1,'narrow layout overflow');await click('使用此选择填写创作草稿')
 check(picked.groupId===7&&picked.model==='fixture/video'&&picked.seconds===8&&picked.resolution==='720p','manual draft refill')
 await length('10');check(!document.body.textContent.includes('2.34000000 USD / 条'),'no stale quote')
 check(calls.map(c=>c.kind).join(',')==='groups,models,spec,quote','no paid or repeat calls');await click('退出授权');check(!btn('读取分组目录'),'logout clears previous view');out.textContent='CATALOG-UI-PASS:'+calls.length
})().catch(e=>{out.textContent='CATALOG-UI-FAIL: '+e.message})
`
try{
 const result=builder.buildSync({stdin:{contents:page,resolveDir:root,sourcefile:'catalog-test.tsx',loader:'tsx'},jsx:'automatic',platform:'browser',format:'iife',bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'}})
 fs.writeFileSync(path.join(dir,'bundle.js'),result.outputFiles[0].contents);fs.writeFileSync(html,'<!doctype html><meta charset="utf-8"><main id="app"></main><pre>WAIT</pre><script src="bundle.js"></script>')
 let verdict,r
 if(process.env.STUDIO_ELECTRON_RUNTIME){
   const launcher=path.join(dir,'smoke-main.cjs'),out=path.join(dir,'verdict.txt')
   fs.writeFileSync(launcher,`const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path');app.setPath('userData',path.join(__dirname,'profile'));app.whenReady().then(async()=>{app.commandLine.appendSwitch('force-prefers-reduced-motion');const w=new BrowserWindow({show:false,useContentSize:true,width:Number(process.env.STUDIO_TEST_WIDTH||1280),height:774,webPreferences:{backgroundThrottling:false}});await w.loadFile(path.join(__dirname,'test.html'));for(let i=0;i<100;i++){const result=await w.webContents.executeJavaScript("document.querySelector('pre').textContent");if(result!=='WAIT'){fs.writeFileSync(path.join(__dirname,'verdict.txt'),result);app.exit(0);return}await new Promise(r=>setTimeout(r,100))}app.exit(1)}).catch(()=>app.exit(1))`)
   r=spawnSync(process.env.STUDIO_ELECTRON_RUNTIME,[launcher,'--disable-background-networking','--disable-component-update'],{timeout:35000,encoding:'utf8',maxBuffer:2e6})
   verdict=fs.existsSync(out)?fs.readFileSync(out,'utf8'):undefined
 }else{
 r=spawnSync(browser,['--headless','--no-first-run','--disable-gpu','--disable-extensions','--disable-background-networking','--disable-component-update','--disable-sync','--disable-default-apps','--user-data-dir='+path.join(dir,'profile'),'--virtual-time-budget=6000','--dump-dom',pathToFileURL(html).href],{timeout:35000,encoding:'utf8',maxBuffer:2e6})
 verdict=/<pre>([^<]*)<\/pre>/.exec(r.stdout||'')?.[1]
 }
 if(verdict!=='CATALOG-UI-PASS:4')throw Error('Browser smoke failed: '+(verdict||r.error?.message||r.status))
 console.log(verdict+' · login, real rendered selectors, invalid/valid duration, USD snapshot, draft refill, stale-price invalidation, logout')
}finally{try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:100})}catch{}}
