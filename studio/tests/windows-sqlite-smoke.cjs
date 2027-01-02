// node studio/tests/windows-sqlite-smoke.cjs <stock Electron exe> <staged resources/app>
// Uses disposable profiles only; no model calls, real user data or externally reachable service.
'use strict'
const fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict')
const {join,resolve}=require('node:path')
const inspectText='SQLite 临时作品：秋日的风穿过窗台。',legacyText='迁移测试：以前保存的独立文稿。'
const textA='双开测试：甲的已保存作品。',textB='双开测试：乙的不同作品。'
function sleep(ms){return new Promise(resolve=>setTimeout(resolve,ms))}
function row(profile){
  const file=join(profile,'studio-workspace','workspace.sqlite3')
  if(!fs.existsSync(file))return null
  const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(file,{readOnly:true})
  try{return db.prepare('SELECT revision,updated_at,snapshot_json FROM studio_workspace_snapshot WHERE singleton_id=1').get()}finally{db.close()}
}
async function waitFor(check,label){
  const deadline=Date.now()+14000
  while(Date.now()<deadline){if(await check())return;await sleep(100)}
  throw Error('等待超时: '+label)
}
if(!process.versions.electron){
  async function main(){
    const electron=resolve(process.argv[2]||''),staged=resolve(process.argv[3]||'')
    assert(fs.statSync(electron).isFile()&&fs.existsSync(join(staged,'workspace-repository.cjs')),'需要已准备好的 Electron 和 Studio 应用目录')
    const scratch=fs.mkdtempSync(join(os.tmpdir(),'kejicode-winhost-test-')),profile=join(scratch,'synthetic-profile')
    fs.mkdirSync(profile)
    const env={...process.env,STUDIO_SMOKE_DIR:scratch,STUDIO_SMOKE_APP:staged}
    delete env.ELECTRON_RUN_AS_NODE
    const {spawn,spawnSync}=require('node:child_process')
    const report=phase=>{const p=join(scratch,phase+'.result');return fs.existsSync(p)?fs.readFileSync(p,'utf8'):'未结束'}
    try{
      let initial
      for(const phase of ['legacy','save','reopen']){
        const result=spawnSync(electron,[__filename],{env:{...env,STUDIO_SMOKE_PHASE:phase},encoding:'utf8',timeout:30000,windowsHide:true})
        assert.equal(result.status,0,report(phase)+(result.stderr||'')+(result.error||''))
        assert.equal(report(phase),'ok')
        const record=row(profile)
        if(phase==='legacy'){assert.equal(record,null);console.log('legacy: old renderer saved an IndexedDB work');continue}
        assert(record&&record.revision>=1)
        assert(JSON.parse(record.snapshot_json).works.some(x=>x.source===legacyText))
        assert(JSON.parse(record.snapshot_json).works.some(x=>x.source===inspectText))
        if(phase==='save'){assert.equal(record.revision,2);initial=record}
        else assert.deepEqual(record,initial,'只读重开既不写版本也不改时间')
        console.log(phase+': real Electron UI → Windows SQLite revision '+record.revision)
      }
      const launches=['dual-a','dual-b'].map(phase=>{
        const child=spawn(electron,[__filename],{env:{...env,STUDIO_SMOKE_PHASE:phase},stdio:'ignore',windowsHide:true})
        let exitCode
        const done=new Promise(resolve=>child.on('exit',code=>{exitCode=code;resolve(code)}))
        return {phase,child,done,finished:()=>exitCode!==undefined}
      })
      try{
        await waitFor(()=>launches.every(({phase})=>fs.existsSync(join(scratch,phase+'.ready'))),'两个客户端已打开同一工作区')
        assert.deepEqual(row(profile),initial,'两个应用进程同时打开无写入')
        fs.writeFileSync(join(scratch,'dual-edit'),'ok')
        await waitFor(()=>launches.every(x=>x.finished()),'两个客户端已完成')
        const exits=await Promise.all(launches.map(x=>x.done))
        assert.deepEqual(exits,[0,0],launches.map(({phase})=>phase+': '+report(phase)).join('\n'))
        const latest=row(profile)
        assert.equal(latest.revision,initial.revision+1)
        assert(latest.snapshot_json.includes(textA)&&!latest.snapshot_json.includes(textB))
        console.log('dual: simultaneous real UI opens stayed at '+initial.revision+'; actual different edits committed only winner → '+latest.revision+'; loser showed conflict')
      }finally{
        for(const x of launches)if(!x.finished())x.child.kill()
        await Promise.all(launches.map(x=>x.done))
      }
    }finally{fs.rmSync(scratch,{recursive:true,force:true,maxRetries:5,retryDelay:120})}
  }
  main().catch(e=>{console.error(e);process.exitCode=1})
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
        const legacy=phase==='legacy',dual=phase.startsWith('dual-')
        const readIdb="new Promise((resolve,reject)=>{const q=indexedDB.open('kejicode-studio-workspace',1);q.onerror=()=>reject(q.error);q.onsuccess=()=>{const r=q.result.transaction('workspace').objectStore('workspace').get('current');r.onsuccess=()=>{q.result.close();resolve(r.result)};r.onerror=()=>reject(r.error)}})"
        if(!legacy)assert.equal(await js("typeof require==='undefined'&&typeof window.studio.workspaceGet==='function'"),true)
        if(!legacy){await waitFor(()=>row(profile)?.revision>=1,'Host 初始化');if(!dual)assert((await js(readIdb)).works.some(x=>x.source===legacyText),'保留旧库')}
        const write=async text=>{
          await click('.kc-nav button','写作')
          await waitFor(()=>js("!!document.querySelector('[aria-label=正文]')"),'写作页')
          await js("(()=>{const t=document.querySelector('[aria-label=正文]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,"+JSON.stringify(text)+");t.dispatchEvent(new Event('input',{bubbles:true}));})()")
          await waitFor(()=>js("[...document.querySelectorAll('button')].some(e=>!e.disabled&&e.textContent.trim()==='另存为新作品')"),'可保存')
          await click('button','另存为新作品')
        }
        const verifySaved=async()=>{
          await click('.kc-nav button','作品')
          await waitFor(()=>js("[...document.querySelectorAll('.ks-asset-preview')].some(x=>x.textContent.includes("+JSON.stringify(inspectText)+"))"),'重新启动后作品可见')
        }
        if(phase==='legacy'||phase==='save'){
          await write(legacy?legacyText:inspectText)
          if(legacy)await waitFor(async()=>(await js(readIdb))?.works.some(x=>x.source===legacyText),'旧版已写入 IndexedDB')
          else await waitFor(()=>row(profile)?.snapshot_json.includes(inspectText),'SQLite 已写入正文')
        }else if(phase==='reopen'){
          await verifySaved()
          await js("[...document.querySelectorAll('.ks-asset-preview')].find(x=>x.textContent.includes("+JSON.stringify(inspectText)+")).click()")
          await waitFor(()=>js("document.querySelector('[aria-label=正文]')?.value==="+JSON.stringify(inspectText)),'可打开编辑已保存正文')
        }else{
          await verifySaved()
          await sleep(350) // allow any mistaken initial save to finish
          const conflict="document.body.innerText.includes('Host工作区保存冲突')||document.body.innerText.includes('Host 工作区不可用或版本冲突')"
          assert(!await js(conflict),'尚未编辑时不得出现 Host 冲突')
          fs.writeFileSync(join(scratch,phase+'.ready'),'ok')
          await waitFor(()=>fs.existsSync(join(scratch,'dual-edit')),'双方均已读到相同版本')
          if(phase==='dual-a'){
            await write(textA)
            await waitFor(()=>row(profile)?.snapshot_json.includes(textA),'甲成功保存')
            fs.writeFileSync(join(scratch,'dual-a.saved'),'ok')
            await waitFor(()=>fs.existsSync(join(scratch,'dual-b.conflict')),'乙的过期写入已处理')
          }else{
            await waitFor(()=>fs.existsSync(join(scratch,'dual-a.saved')),'甲已改变共享版本')
            await write(textB)
            await waitFor(()=>js(conflict),'乙不同内容和过期版本被拒绝')
            fs.writeFileSync(join(scratch,'dual-b.conflict'),'ok')
          }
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
