/* Actual isolated Windows Electron renderer, local File input and Blob download.
 * Usage: node src/studio/MaterialHandoff.browser.cjs <stock-electron-exe>
 * No account, external service, user file, live project, or paid generation. */
'use strict'
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict')
const {join,resolve}=path
const contents=String.raw`
import React from 'react'
import {createRoot} from 'react-dom/client'
import {MaterialHandoffPanel} from './MaterialHandoffPanel'
import {emptyWorkspace} from './workspace'
import {createStudioProject} from './workflows'
const ws=emptyWorkspace(),project=createStudioProject('video','Local private fixture')
project.stages[0].workIds=['original-private-id']
project.document={shots:[{clipWorkId:'missing-private-id'}]}
ws.projects=[project];ws.works=[{kind:1,id:'original-private-id',prompt:'private prompt',createdAt:1,source:'https://forbidden.invalid/asset?signature=secret'}]
const before=JSON.stringify(ws)
window.unchanged=()=>before===JSON.stringify(ws)
window.selectFile=(selector,file)=>{
 const input=document.querySelector(selector),dt=new DataTransfer()
 dt.items.add(file);input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))
}
window.pickPNG=async()=>{
 const canvas=document.createElement('canvas');canvas.width=2;canvas.height=3
 const ctx=canvas.getContext('2d');ctx.fillStyle='red';ctx.fillRect(0,0,2,3)
 const blob=await new Promise(ok=>canvas.toBlob(ok,'image/png'))
 window.selectFile('[aria-label="选择素材 1"]',new File([blob],'private-local.png',{type:'image/png'}))
}
window.pickLargeVideo=()=>{
 const header=Uint8Array.from([0,0,0,24,102,116,121,112,105,115,111,109])
 window.selectFile('[aria-label="选择素材 2"]',new File([header,new Uint8Array(26*1024*1024)],'private-local.mp4',{type:'video/mp4'}))
}
createRoot(document.getElementById('root')).render(<MaterialHandoffPanel workspace={ws}/>)
`
async function waitFor(fn,label){
 for(let n=0;n<200;n++){if(await fn())return;await new Promise(resolve=>setTimeout(resolve,30))}
 throw Error('等待超时: '+label)
}
if(!process.versions.electron){
 const electron=resolve(process.argv[2]||''),tmp=fs.mkdtempSync(join(os.tmpdir(),'studio-material-handoff-'))
 try{
  const esbuild=require('node:module').createRequire(require.resolve('vite'))('esbuild')
  esbuild.buildSync({stdin:{contents,resolveDir:__dirname,sourcefile:'handoff-test.tsx',loader:'tsx'},bundle:true,jsx:'automatic',outfile:join(tmp,'site','handoff-test.js'),define:{'process.env.NODE_ENV':'"production"'}})
  fs.writeFileSync(join(tmp,'site','index.html'),'<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'self\'; media-src blob:; img-src blob:; connect-src \'none\'"><link rel="stylesheet" href="handoff-test.css"><main id="root"></main><script src="handoff-test.js"></script>')
  const env={...process.env,STUDIO_HANDOFF_TEST_DIR:tmp};delete env.ELECTRON_RUN_AS_NODE
  const result=require('node:child_process').spawnSync(electron,[__filename],{env,timeout:30000,encoding:'utf8',windowsHide:true})
  const report=join(tmp,'result.txt'),text=fs.existsSync(report)?fs.readFileSync(report,'utf8'):'没有结果'
  assert.equal(result.status,0,text+(result.error||'')+(result.stderr||''))
  assert.equal(text,'ok')
  console.log('PASS: Windows Electron real generated manifest download + reimport + invalid file rejection + PNG preview + >24 MiB local mapping + re-export with no attached bytes/identity + disconnect + reset; workspace unchanged; no external requests.')
 }finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:150})}
}else{
 const {app,BrowserWindow}=require('electron')
 const tmp=process.env.STUDIO_HANDOFF_TEST_DIR,profile=join(tmp,'profile');fs.mkdirSync(profile)
 app.setPath('userData',profile);app.disableHardwareAcceleration()
 app.whenReady().then(async()=>{
  const win=new BrowserWindow({show:false,width:1280,height:850,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}})
  const unexpected=[]
  win.webContents.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(r,cb)=>{unexpected.push('external request');cb({cancel:true})})
  const js=code=>win.webContents.executeJavaScript(code)
  const click=async label=>{
   const q="Array.from(document.querySelectorAll('button')).find(b=>!b.disabled&&b.textContent.trim()==="+JSON.stringify(label)+")"
   await waitFor(()=>js("!!("+q+")"),label);await js(q+'.click()')
  }
  const body=(s)=>js("document.body.innerText.includes("+JSON.stringify(s)+")")
  const receive=async path=>{
   const complete=new Promise((ok,fail)=>{
    win.webContents.session.once('will-download',(_e,item)=>{
     item.setSavePath(path);item.once('done',(_e,state)=>state==='completed'?ok():fail(Error(state)))
    })
   })
   await click('下载清单（不含文件）');await complete
   return fs.readFileSync(path,'utf8')
  }
  try{
   await win.loadFile(join(tmp,'site','index.html'))
   await click('生成素材清单')
   await waitFor(()=>body('原处为外部或临时引用'),'外部素材')
   await waitFor(()=>body('原处引用已缺失'),'缺失视频')
   const raw=await receive(join(tmp,'handoff.json'))
   assert(raw.length<1500&&!raw.includes('forbidden.invalid')&&!raw.includes('private')&&!raw.includes('signature'))
   await js("window.selectFile('[aria-label=\"导入交接清单\"]',new File(["+JSON.stringify(raw)+"],'handoff.json',{type:'application/json'}))")
   await waitFor(()=>body('清单已载入'),'清单重新导入')
   await js("window.selectFile('[aria-label=\"选择素材 1\"]',new File(['<html>'],'wrong.png',{type:'image/png'}))")
   await waitFor(()=>js("!!document.querySelector('[role=alert]')"),'错误文件拒绝')
   assert(await body('本次已关联 0 项'))
   await js('window.pickPNG()')
   await waitFor(()=>body('本次已关联 1 项'),'图片手动绑定')
   await click('本地预览')
   await waitFor(()=>js("document.querySelector('[aria-label=\"本地素材预览\"] img')?.naturalWidth===2"),'本地图像真实解码预览')
   await js('window.pickLargeVideo()')
   await waitFor(()=>body('本次已关联 2 项'),'26 MiB 视频手动绑定')
   assert(await body('26.0 MiB'))
   const again=await receive(join(tmp,'handoff-again.json'))
   assert.equal(again,raw,'重新导出的元数据文件不包含 File、名称、路径或关联状态')
   await click('取消关联')
   await waitFor(()=>body('本次已关联 1 项'),'取消关联')
   const tampered=JSON.stringify({...JSON.parse(raw),path:'C:/dummy'})
   await js("window.selectFile('[aria-label=\"导入交接清单\"]',new File(["+JSON.stringify(tampered)+"],'tampered.json',{type:'application/json'}))")
   await waitFor(()=>js("!!document.querySelector('[role=alert]')"),'非法清单拒绝')
   assert(await body('本次已关联 1 项'),'非法清单不能清空现有映射')
   await js("window.selectFile('[aria-label=\"导入交接清单\"]',new File(["+JSON.stringify(raw)+"],'handoff.json',{type:'application/json'}))")
   await waitFor(()=>body('本次已关联 0 项'),'重新载入时不虚假恢复绑定')
   assert(await js('window.unchanged()'));assert.equal(unexpected.length,0)
   fs.writeFileSync(join(tmp,'result.txt'),'ok');app.quit()
  }catch(e){fs.writeFileSync(join(tmp,'result.txt'),String(e.stack||e));app.exit(1)}
 })
}
