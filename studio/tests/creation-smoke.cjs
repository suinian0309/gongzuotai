// Run with a clean Electron runtime. Uses a temporary profile and no API key.
const {app,BrowserWindow}=require('electron')
const {join}=require('node:path')
const fs=require('node:fs')
const root=join(__dirname,'../../.artifacts')
app.setPath('userData',fs.mkdtempSync(join(root,'smoke-')))
app.commandLine.appendSwitch('force-prefers-reduced-motion')
const log=msg=>fs.appendFileSync(join(root,'creation-smoke.log'),msg+'\n')
async function exercise(width){
 const w=new BrowserWindow({show:false,useContentSize:true,width,height:774,webPreferences:{backgroundThrottling:false}})
 const js=code=>w.webContents.executeJavaScript(code)
 const pause=ms=>new Promise(r=>setTimeout(r,ms))
 const click=async(label,selector='button')=>{
   await js(`[...document.querySelectorAll('${selector}')].find(b=>b.textContent.trim()==='${label}'&&!b.disabled).click()`)
   await pause(180)
 }
 const nav=label=>click(label,'.ks-sidebar button')
 const check=async(code,label)=>{if(!await js(code))throw Error(width+' '+label);log(width+' '+label)}
 const url=join(root,'web/index.html')
 await w.loadFile(url);await pause(500)
 await nav('写作')
 const text='测试文稿'+width+'。总的来说，创作需要练习。'
 await js(`{const el=document.querySelector('[aria-label=正文]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'${text}');el.dispatchEvent(new Event('input',{bubbles:true}));}`)
 await pause(150)
 await check("document.querySelector('.ks-inspect').textContent.includes('总的来说')",'inspection')
 await check("document.querySelector('.ks-desk').getBoundingClientRect().right<=innerWidth+1",'editor width')
 await click('另存为新作品');await pause(450)
 await w.loadFile(url);await pause(500);await nav('作品')
 await js(`[...document.querySelectorAll('.ks-asset-preview')].find(el=>el.textContent.includes('${text}')).click()`);await pause(200)
 await check(`document.querySelector('[aria-label=正文]').value==='${text}'`,'reload saved text')
 for(const name of ['视频','图片','写作']){
   await nav(name)
   await check("getComputedStyle(document.querySelector('.ks')).backgroundColor==='rgb(247, 248, 252)'",name+' light')
   await click('提示词库','.ks-form button')
   await js("window.dispatchEvent(new KeyboardEvent('keydown',{key:'/'}))")
   await check("document.activeElement.type==='search'",name+' search')
   await pause(700);await click('随机抽取');await click('使用此提示词')
   await check(`document.querySelector('.ks-crumb b').textContent==='${name}'&&document.querySelector('.ks-form textarea').value.length>0`,name+' apply')
 }
 w.destroy()
}
app.on('window-all-closed',()=>{})
app.whenReady().then(async()=>{
 fs.writeFileSync(join(root,'creation-smoke.log'),'')
 for(const width of [1280,390])await exercise(width)
 log('PASS');app.exit(0)
}).catch(e=>{log(e.stack);app.exit(1)})
