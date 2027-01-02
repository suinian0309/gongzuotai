// Run after building studio/vite.config.ts with a local Electron binary.
// A fresh synthetic profile per viewport; the renderer cannot reach any HTTP(S) host.
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path')
const out=path.join(process.cwd(),'.artifacts','director-smoke')
fs.mkdirSync(out,{recursive:true});app.setPath('userData',fs.mkdtempSync(path.join(out,'profile-')))
const log=s=>{fs.appendFileSync(path.join(out,'result.log'),s+'\n');console.log(s)}
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function exercise(width){
 const w=new BrowserWindow({width,height:840,show:false,useContentSize:true,webPreferences:{partition:'persist:test-'+width,offscreen:true,backgroundThrottling:false}})
 const network=[];w.webContents.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(d,cb)=>{network.push(d.url);cb({cancel:true})})
 const js=s=>w.webContents.executeJavaScript(s)
 const wait=async(expr,label)=>{for(let i=0;i<45;i++){if(await js(expr))return;await pause(90)}throw Error(width+' '+label)}
 const click=async(sel,label,part=false)=>{const f='[...document.querySelectorAll('+JSON.stringify(sel)+')].find(e=>!e.disabled&&e.getBoundingClientRect().width&&'+(part?'e.textContent.includes('+JSON.stringify(label)+')':'e.textContent.trim()==='+JSON.stringify(label))+')';await wait('!!'+f,'missing '+label);await js(f+'.click()');await pause(130)}
 const fill=async(sel,value)=>{await wait('!!document.querySelector('+JSON.stringify(sel)+')','missing field '+sel);await js('{const el=document.querySelector('+JSON.stringify(sel)+');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,'+JSON.stringify(value)+');el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));}');await pause(150)}
 const script='画面：路旁树影｜对白：我们出发。\n窗边停着蓝色小车\n旁白：已经到站'
 try{
  await w.loadFile(path.join(process.cwd(),'.artifacts','web','index.html'))
  await click('.ks-workflow-card','公众号工坊',true);await click('button','专业编辑器')
  await fill('textarea[aria-label="文章正文"]',script)
  await click('button','返回创作首页');await click('.ks-workflow-card','AI 视频工坊',true);await click('button','专业编辑器')
  await click('summary','导演台 · 从脚本拆镜');await wait('!!document.querySelector("select[aria-label=已有文稿] option:nth-child(2)")','article missing')
  const article=await js('document.querySelector("select[aria-label=已有文稿] option:nth-child(2)").value')
  await fill('select[aria-label="已有文稿"]',article);await click('button','使用文稿（不改原文）')
  await wait('document.querySelector("[aria-label=拆镜原稿]").value==='+JSON.stringify(script),'article body mismatch')
  await js('document.querySelectorAll(".ks-dir-cues input")[1].click()')
  await click('button','添加所选镜头');await wait('document.querySelectorAll(".ks-sb-shot").length===2','selected import')
  await fill('input[aria-label="镜头名称"]','镜头一 · 修改')
  await click('button','全选新镜');await click('button','添加所选镜头');await wait('document.querySelectorAll(".ks-sb-shot").length===3','remaining import')
  await wait('[...document.querySelectorAll(".ks-director button")].find(x=>x.textContent==="添加所选镜头").disabled','repeat guard')
  await pause(450);w.reload();await pause(450)
  if(!await js('!!document.querySelector(".ks-project-layout")'))await click('.ks-recent button','AI 视频工坊',true)
  await click('button','专业编辑器');await click('summary','导演台 · 从脚本拆镜')
  await wait('document.querySelectorAll(".ks-sb-shot").length===3&&document.querySelector(".ks-sb-list").textContent.includes("镜头一 · 修改")','reopen edit')
  await wait('document.querySelector("[aria-label=拆镜原稿]").value==='+JSON.stringify(script),'reopen original')
  await wait('document.querySelector(".ks-director").getBoundingClientRect().right<=innerWidth+1','horizontal overflow')
  let download;w.webContents.session.once('will-download',(ev,item)=>{download=path.join(out,width+'-subtitles.srt');item.setSavePath(download)})
  await click('button','导出 SRT 字幕')
  for(let i=0;i<30&&(!download||!fs.existsSync(download));i++)await pause(100)
  if(!download||!fs.readFileSync(download,'utf8').includes('00:00:05,000 --> 00:00:10,000'))throw Error('Exported subtitles missing expected timing')
  await js('document.querySelector(".ks-director").scrollIntoView({block:"start"})');await pause(150)
  fs.writeFileSync(path.join(out,width+'-director.png'),(await w.webContents.capturePage()).toPNG())
  await click('summary','审片台 · 检查镜头与交付')
  await click('button','播放分镜');await wait('Number(document.querySelector("[aria-label=分镜预览位置]").value)>100','timeline did not start');await click('button','暂停预览')
  await click('button','下一镜');await wait('document.querySelector(".ks-review-caption").textContent==="已经到站"','second caption')
  await click('button','编辑当前镜头');await wait('document.querySelector("input[aria-label=镜头名称]").value==="已经到站"','seek editor')
  let sheet;w.webContents.session.once('will-download',(ev,item)=>{sheet=path.join(out,width+'-handoff.txt');item.setSavePath(sheet)})
  await click('button','导出制作交接单')
  for(let i=0;i<30&&(!sheet||!fs.existsSync(sheet));i++)await pause(100)
  if(!sheet||!fs.readFileSync(sheet,'utf8').includes('00:05.0 → 00:10.0'))throw Error('Handoff timings incorrect')
  await js('document.querySelector(".ks-review").scrollIntoView({block:"start"})');await pause(140)
  fs.writeFileSync(path.join(out,width+'-review.png'),(await w.webContents.capturePage()).toPNG())
  if(network.some(s=>/\/v1\/|\/generate|\/videos/.test(s)))throw Error('Unexpected model request')
  log('PASS '+width+' article → select 2 + 1 shots → original/edit retained on reload → SRT → play/pause/seek → locate editor → export handoff; no model requests')
 }finally{w.destroy()}
}
app.on('window-all-closed',()=>{})
app.whenReady().then(async()=>{fs.writeFileSync(path.join(out,'result.log'),'');for(const width of [1280,390])await exercise(width);app.exit(0)}).catch(e=>{log(e.stack);app.exit(1)})
