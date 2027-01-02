// node studio/tests/windows-sqlite-smoke.cjs <stock Electron exe> <staged resources/app>
// Always uses disposable profiles; no model calls, externally reachable service or real data.
'use strict'
const fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict')
const {join,resolve}=require('node:path')
const inspectText='SQLite 临时作品：秋日的风穿过窗台。',legacyText='迁移测试：以前保存的独立文稿。'
function sleep(ms){return new Promise(resolve=>setTimeout(resolve,ms))}
function row(profile){
  const file=join(profile,'studio-workspace','workspace.sqlite3')
  if(!fs.existsSync(file))return null
  const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(file,{readOnly:true})
  try{return db.prepare('SELECT revision,snapshot_json FROM studio_workspace_snapshot WHERE singleton_id=1').get()}finally{db.close()}
}
async function waitFor(check,label){
  const deadline=Date.now()+14000
  while(Date.now()<deadline){if(await check())return;await sleep(100)}
  throw Error('等待超时: '+label)
}
if(!process.versions.electron){
  const electron=resolve(process.argv[2]||''),staged=resolve(process.argv[3]||'')
  assert(fs.statSync(electron).isFile()&&fs.existsSync(join(staged,'workspace-repository.cjs')),'需要已准备好的 Electron 和 Studio 应用目录')
  const scratch=fs.mkdtempSync(join(os.tmpdir(),'kejicode-winhost-test-')),profile=join(scratch,'synthetic-profile')
  fs.mkdirSync(profile)
  const env={...process.env,STUDIO_SMOKE_DIR:scratch,STUDIO_SMOKE_APP:staged}
  delete env.ELECTRON_RUN_AS_NODE
  try{
    for(const phase of ['legacy','save','reopen']){
      const result=require('node:child_process').spawnSync(electron,[__filename],{env:{...env,STUDIO_SMOKE_PHASE:phase},encoding:'utf8',timeout:30000,windowsHide:true})
      const report=join(scratch,phase+'.result')
      assert.equal(result.status,0,(fs.existsSync(report)?fs.readFileSync(report,'utf8'):'')+(result.stderr||'')+(result.error||''))
      assert.equal(fs.readFileSync(report,'utf8'),'ok')
      const record=row(profile)
      if(phase==='legacy'){assert.equal(record,null);console.log('legacy: old renderer saved an IndexedDB work');continue}
      assert(record&&record.revision>=1)
      assert(JSON.parse(record.snapshot_json).works.some(x=>x.source===legacyText))
      assert(JSON.parse(record.snapshot_json).works.some(x=>x.source===inspectText))
      console.log(phase+': real Electron UI → Windows SQLite revision '+record.revision)
    }
  }finally{fs.rmSync(scratch,{recursive:true,force:true,maxRetries:5,retryDelay:120})}
}else{
  const {app}=require('electron')
  const scratch=process.env.STUDIO_SMOKE_DIR,phase=process.env.STUDIO_SMOKE_PHASE
  const profile=join(scratch,'synthetic-profile'),staged=process.env.STUDIO_SMOKE_APP
  const finish=msg=>fs.writeFileSync(join(scratch,phase+'.result'),msg)
  app.setPath('userData',profile)
  app.disableHardwareAcceleration()
  app.on('browser-window-created',(_event,win)=>{
    // Test harness only. Production renderer still has no Node and sandbox on.
    win.hide()
    win.webContents.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_req,cb)=>cb({cancel:true}))
    win.webContents.once('did-finish-load',async()=>{
      try{
        const js=s=>win.webContents.executeJavaScript(s)
        const click=(s,label)=>js('Array.from(document.querySelectorAll('+JSON.stringify(s)+')).find(x=>x.textContent.trim()==='+JSON.stringify(label)+'&&!x.disabled)?.click()')
        await waitFor(()=>js("document.querySelector('.kc-nav')!==null"),'主页加载')
        const legacy=phase==='legacy'
        const text=legacy?legacyText:inspectText
        const readIdb="new Promise((resolve,reject)=>{const q=indexedDB.open('kejicode-studio-workspace',1);q.onerror=()=>reject(q.error);q.onsuccess=()=>{const r=q.result.transaction('workspace').objectStore('workspace').get('current');r.onsuccess=()=>{q.result.close();resolve(r.result)};r.onerror=()=>reject(r.error)}})"
        if(!legacy)assert.equal(await js("typeof require==='undefined'&&typeof window.studio.workspaceGet==='function'"),true)
        if(!legacy){await waitFor(()=>row(profile)?.revision>=1,'Host 初始化');assert((await js(readIdb)).works.some(x=>x.source===legacyText),'保留旧库')}
        if(phase!=='reopen'){
          await click('.kc-nav button','写作')
          await waitFor(()=>js("!!document.querySelector('[aria-label=正文]')"),'写作页')
          await js("(()=>{const t=document.querySelector('[aria-label=正文]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,"+JSON.stringify(text)+");t.dispatchEvent(new Event('input',{bubbles:true}));})()")
          await waitFor(()=>js("[...document.querySelectorAll('button')].some(e=>!e.disabled&&e.textContent.trim()==='另存为新作品')"),'可保存')
          await click('button','另存为新作品')
          if(legacy)await waitFor(async()=>(await js(readIdb))?.works.some(x=>x.source===legacyText),'旧版已写入 IndexedDB')
          else await waitFor(()=>row(profile)?.snapshot_json.includes(inspectText),'SQLite 已写入正文')
        }else{
          await click('.kc-nav button','作品')
          await waitFor(()=>js("[...document.querySelectorAll('.ks-asset-preview')].some(x=>x.textContent.includes("+JSON.stringify(inspectText)+"))"),'重新启动后作品可见')
          await js("[...document.querySelectorAll('.ks-asset-preview')].find(x=>x.textContent.includes("+JSON.stringify(inspectText)+")).click()")
          await waitFor(()=>js("document.querySelector('[aria-label=正文]')?.value==="+JSON.stringify(inspectText)),'可打开编辑已保存正文')
        }
        finish('ok');app.quit()
      }catch(e){finish(String(e.stack||e));app.exit(1)}
    })
  })
  if(phase==='legacy'){
    // Same file origin and profile as the next phase; no Host bridge, like the previous client.
    app.whenReady().then(()=>{
      const win=new (require('electron').BrowserWindow)({show:false,width:1380,height:890,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}})
      win.loadFile(join(staged,'web','index.html'))
    })
  }else require(join(staged,'electron.cjs'))
}
