'use strict'
// Actual Electron windows sharing a synthetic file-origin storage partition.
// No user profile, real account, paid network or real creative text is used.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process')
const builder=require('node:module').createRequire(require.resolve('vite'))('esbuild')
const root=path.resolve(__dirname,'../..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-writing-qa-')),exe=process.env.STUDIO_ELECTRON_RUNTIME
if(!exe)throw Error('Set STUDIO_ELECTRON_RUNTIME to an unpackaged Electron executable.')
const page=`
import React,{useState} from 'react'
import {createRoot} from 'react-dom/client'
import {useDraftRecovery,DraftRecoveryPanel} from './src/studio/DraftRecovery'
function App(){
 const [body,setBody]=useState(''),[scope,setScope]=useState('device')
 const recovery=useDraftRecovery({text:body,dirty:!!body,scope})
 return <><textarea aria-label="合成正文" value={body} onChange={e=>setBody(e.target.value)}/><button onClick={()=>setScope('isolated-test-scope')}>切换隔离空间</button><DraftRecoveryPanel recovery={recovery} onRestore={setBody}/></>
}
createRoot(document.getElementById('app')).render(<App/>)
window.confirm=()=>window.qaConfirm!==false
window.qaEdit=value=>{const el=document.querySelector('textarea[aria-label="合成正文"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))}
window.qaSelect=()=>{const el=document.querySelector('select[aria-label="恢复副本"]');if(!el||el.options.length<2)throw Error('no recovery copy');el.value=el.options[1].value;el.dispatchEvent(new Event('change',{bubbles:true}))}
window.qaClick=name=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===name);if(!b||b.disabled)throw Error('missing control '+name);b.click()}
window.qaCount=()=>Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(k=>k&&k.includes('writing.recovery.v1:copy:')).length
`
const main=`
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
app.on('window-all-closed',()=>{});app.setPath('userData',path.join(__dirname,'profile'));app.commandLine.appendSwitch('force-prefers-reduced-motion')
const delay=ms=>new Promise(r=>setTimeout(r,ms));const windows=[]
const win=async(width=1280)=>{const w=new BrowserWindow({show:false,useContentSize:true,width,height:774,webPreferences:{backgroundThrottling:false}});windows.push(w);await w.loadFile(path.join(__dirname,'test.html'));await delay(160);return w}
const js=(w,t)=>w.webContents.executeJavaScript(t)
const click=async(w,name)=>{await js(w,'window.qaClick('+JSON.stringify(name)+')');await delay(230)}
const edit=async(w,v)=>{await js(w,'window.qaEdit('+JSON.stringify(v)+')');await delay(230)}
const has=(w,t)=>js(w,'document.body.textContent.includes('+JSON.stringify(t)+')')
async function check(w,t,msg){assert.equal(await has(w,t),true,msg||t)}
const verdict=path.join(__dirname,'verdict.txt')
app.whenReady().then(async()=>{
 const a=await win(),b=await win(390)
 assert.equal(await js(a,'!!navigator.locks'),true,'Chromium Web Locks')
 await edit(a,'未同意时的合成正文');assert.equal(await js(a,'qaCount()'),0)
 await click(a,'同意在此设备保留正文');await check(a,'恢复副本已更新')
 await edit(a,'合成窗口A：未另存正文');assert.equal(await js(a,'qaCount()'),1)
 await click(b,'查看此设备的恢复副本');await check(b,'暂无其他已关闭窗口')
 await click(b,'刷新恢复副本');await check(b,'暂无其他已关闭窗口')
 a.destroy();await delay(300)
 await click(b,'刷新恢复副本')
 await js(b,'qaSelect()');await delay(200)
 const preview=()=>js(b,'document.querySelector("[aria-label=恢复预览]").value')
 assert.equal(await preview(),'合成窗口A：未另存正文')
 await edit(b,'窗口B自己的未另存正文');await js(b,'window.qaConfirm=false')
 await click(b,'恢复为新草稿')
 assert.equal(await js(b,'document.querySelector("[aria-label=合成正文]").value'),'窗口B自己的未另存正文')
 await js(b,'window.qaConfirm=true');await click(b,'恢复为新草稿')
 assert.equal(await js(b,'document.querySelector("[aria-label=合成正文]").value'),'合成窗口A：未另存正文')
 assert.equal(await js(b,'qaCount()'),1,'restore does not consume old copy')
 await click(b,'同意在此设备保留正文')
 await edit(b,'窗口B的新合成草稿')
 assert.equal(await js(b,'qaCount()'),2)
 await edit(b,'x'.repeat(250001));await check(b,'超过恢复空间单份长度上限')
 const prior=await js(b,'Object.keys(localStorage).some(k=>localStorage.getItem(k)?.includes("窗口B的新合成草稿"))');assert(prior)
 await click(b,'停止保留并清除本窗口副本');assert.equal(await js(b,'qaCount()'),1)
 await click(b,'切换隔离空间');await click(b,'查看此设备的恢复副本');await check(b,'暂无其他已关闭窗口')
 assert.equal(await js(b,'Boolean(document.querySelector("[aria-label=恢复预览]"))'),false)
 const c=await win(390);await click(c,'查看此设备的恢复副本');await js(c,'qaSelect()');await delay(150);await click(c,'删除选中副本');assert.equal(await js(c,'qaCount()'),0)
 // A separate new window with a disabled storage writer must show failure,
 // without claiming success or erasing a previous stored draft.
 await js(c,'void(Storage.prototype.setItem=function(){throw new DOMException("fixture quota","QuotaExceededError")})')
 await edit(c,'故障保存正文');await click(c,'同意在此设备保留正文');await check(c,'本机保存失败')
 assert.equal(await js(c,'qaCount()'),0)
 b.destroy();c.destroy()
 const crash=await win();await edit(crash,'损坏模拟前已写入的合成正文');await click(crash,'同意在此设备保留正文');await check(crash,'恢复副本已更新')
 crash.webContents.forcefullyCrashRenderer();await delay(650);crash.destroy()
 const afterCrash=await win();await click(afterCrash,'查看此设备的恢复副本');await js(afterCrash,'qaSelect()');await delay(180)
 assert.equal(await js(afterCrash,'document.querySelector("[aria-label=恢复预览]").value'),'损坏模拟前已写入的合成正文')
 fs.writeFileSync(verdict,'RECOVERY-UI-PASS: consent, two windows, prior-window close, explicit preview/restore, current body protection, capacity, opt-out, isolated scope, discard, storage failure, forced isolated renderer crash')
 app.exit(0)
}).catch(e=>{fs.writeFileSync(verdict,'RECOVERY-UI-FAIL: '+e.stack);app.exit(1)})
`
try{
 const bundle=builder.buildSync({stdin:{contents:page,resolveDir:root,sourcefile:'recovery-ui-test.tsx',loader:'tsx'},jsx:'automatic',platform:'browser',format:'iife',bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'}})
 fs.writeFileSync(path.join(dir,'bundle.js'),bundle.outputFiles[0].contents);fs.writeFileSync(path.join(dir,'test.html'),'<!doctype html><meta charset="utf-8"><main id="app"></main><script src="bundle.js"></script>')
 const launcher=path.join(dir,'smoke-main.cjs'),out=path.join(dir,'verdict.txt');fs.writeFileSync(launcher,main)
 const r=spawnSync(exe,[launcher,'--disable-background-networking','--disable-component-update'],{timeout:45000,encoding:'utf8',maxBuffer:2e6})
 const verdict=fs.existsSync(out)?fs.readFileSync(out,'utf8'):'No verdict: '+(r.error?.message||r.status)
 if(!verdict.startsWith('RECOVERY-UI-PASS:'))throw Error(verdict)
 console.log(verdict)
}finally{try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:100})}catch{}}
