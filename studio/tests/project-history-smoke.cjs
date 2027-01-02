// Integrated Studio smoke. Requires studio/vite.config.ts output and Electron.
// Synthetic isolated userData; no account or HTTP request allowed.
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path')
const out=path.join(process.cwd(),'.artifacts','history-smoke')
fs.mkdirSync(out,{recursive:true});app.setPath('userData',fs.mkdtempSync(path.join(out,'profile-')))
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const log=s=>fs.appendFileSync(path.join(out,'result.log'),s+'\n')
async function run(width){
 const w=new BrowserWindow({width,height:850,show:false,useContentSize:true,webPreferences:{partition:'persist:history-'+width,offscreen:true,backgroundThrottling:false}})
 let modelRequests=0
 w.webContents.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(d,cb)=>{if(/\/v1\/|\/videos|generate/.test(d.url))modelRequests++;cb({cancel:true})})
 const js=s=>w.webContents.executeJavaScript(s)
 const wait=async(expr,label)=>{for(let i=0;i<90;i++){if(await js(expr))return;await sleep(110)}throw Error(width+' '+label)}
 const click=async(sel,label,part=false)=>{const f='[...document.querySelectorAll('+JSON.stringify(sel)+')].find(e=>!e.disabled&&e.getBoundingClientRect().width&&'+(part?'e.textContent.includes('+JSON.stringify(label)+')':'e.textContent.trim()==='+JSON.stringify(label))+')';await wait('!!'+f,'missing '+label);await js(f+'.click()');await sleep(180)}
 const fill=async(sel,value)=>{await wait('!!document.querySelector('+JSON.stringify(sel)+')','missing input '+sel);await js('{const el=document.querySelector('+JSON.stringify(sel)+');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,'+JSON.stringify(value)+');el.dispatchEvent(new Event("input",{bubbles:true}));}');await sleep(150)}
 const oldText='合成测试第一版主题与场景',newText='合成测试第二版当前编辑'
 try{
  await w.loadFile(path.join(process.cwd(),'.artifacts','web','index.html'))
  await click('.ks-workflow-card','AI 视频工坊',true)
  await fill('.ks-project-stage textarea',oldText)
  await click('.ks-project-stage button','标记完成')
  await click('.kc-tool-shelf button','版本历史')
  await click('.ks-history summary','项目版本历史',true)
  await fill('.ks-history input[aria-label="检查点名称"]','客户确认第一稿')
  await click('.ks-history button','创建检查点')
  await wait('document.querySelector(".ks-history-layout").textContent.includes("客户确认第一稿")','create checkpoint')
  await fill('.ks-project-stage textarea',newText)
  await click('.ks-project-stage button','撤销完成')
  await wait('document.querySelector(".ks-history-preview").textContent.includes("提示词")&&document.querySelector(".ks-history-preview").textContent.includes("完成状态")','difference')
  await click('.ks-history button','核对恢复条件')
  await wait('document.querySelector(".ks-history-restore")?.textContent.includes("缺失历史媒体 0")','restore preview')
  await click('.ks-history button','恢复为新工程副本')
  await wait('document.querySelectorAll(".ks-project-list-item").length===2','copy created')
  await wait('document.querySelector(".ks-project-stage textarea").value==='+JSON.stringify(newText),'original not overwritten')
  await click('.ks-history button','撤销本次恢复')
  await wait('document.querySelectorAll(".ks-project-list-item").length===1','undo copy')
  await sleep(500);w.reload();await sleep(500)
  if(!await js('!!document.querySelector(".ks-project-layout")'))await click('.ks-recent button','AI 视频工坊',true)
  await click('.kc-tool-shelf button','版本历史')
  await click('.ks-history summary','项目版本历史',true)
  await click('.ks-history-layout button','客户确认第一稿',true)
  await wait('document.querySelector(".ks-history-preview").textContent.includes('+JSON.stringify(oldText)+')','checkpoint text preserved on reload')
  await wait('document.querySelector(".ks-history").getBoundingClientRect().right<=innerWidth+1','history viewport fit')
  await js('document.querySelector(".ks-history").scrollIntoView({block:"start"})')
  fs.writeFileSync(path.join(out,width+'-history.png'),(await w.webContents.capturePage()).toPNG())
  if(modelRequests)throw Error('unexpected model call')
  log('PASS '+width+' save, diff, new copy, undo, reload persisted; zero model requests')
 }finally{w.destroy()}
}
app.on('window-all-closed',()=>{})
app.whenReady().then(async()=>{fs.writeFileSync(path.join(out,'result.log'),'');for(const width of [1280,390])await run(width);app.exit(0)}).catch(e=>{log(e.stack);app.exit(1)})
