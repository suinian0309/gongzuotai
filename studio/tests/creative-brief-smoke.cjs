// Independent synthetic profiles at two widths. No API key, external traffic, or paid operations.
const {app,BrowserWindow,session}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.join(__dirname,'../../.artifacts'),out=path.join(root,'commercial-brief-evidence')
fs.mkdirSync(out,{recursive:true});app.setPath('userData',fs.mkdtempSync(path.join(root,'smoke-brief-')))
app.on('window-all-closed',()=>{})
const pause=()=>new Promise(r=>setTimeout(r,150))
async function widthTest(width){
 const ses=session.fromPartition('brief-'+width)
 let remote=0;ses.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_d,cb)=>{remote++;cb({cancel:true})})
 const w=new BrowserWindow({show:false,width,height:850,useContentSize:true,webPreferences:{offscreen:true,session:ses,backgroundThrottling:false}})
 const js=s=>w.webContents.executeJavaScript(s)
 const click=async label=>{await js("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==="+JSON.stringify(label)+"&&!b.disabled)?.click()");await pause()}
 const wait=async(s,msg)=>{for(let i=0;i<35;i++){if(await js(s))return;await pause()}throw Error(msg)}
 await w.loadFile(path.join(root,'web/index.html'))
 await wait("!!document.querySelector('.kc-brief')",'missing real Studio homepage')
 await pause();await pause();fs.writeFileSync(path.join(out,'home-'+width+'.png'),(await w.webContents.capturePage()).toPNG())
 await click('填写创作简报');await click('预览简报')
 await wait("document.querySelector('.kc-brief [role=alert]')?.textContent.includes('受众')",'missing required-field error')
 await click('填入可编辑示例');await click('预览简报')
 await wait("document.querySelector('.kc-brief pre')?.textContent.includes('30 秒竖屏')",'missing preview')
 await js("document.querySelector('.kc-brief-actions').scrollIntoView({block:'center'})")
 assert(await js("document.querySelector('.kc-brief').getBoundingClientRect().right<=innerWidth+1"))
 fs.writeFileSync(path.join(out,'brief-'+width+'.png'),(await w.webContents.capturePage()).toPNG())
 await click('按简报建立项目')
 await wait("document.body.innerText.includes('产品演示短片') && !!document.querySelector('.ks-project-list-item')",'project not created')
 // The individual stage cards may be collapsed. Verify via the persisted, normalized local workspace after a reload.
 await pause();await w.loadFile(path.join(root,'web/index.html'));await wait("!!document.querySelector('.kc-brief')",'failed reload')
 if(width<760)await click('更多')
 const picked=await js("(()=>{const q=[...document.querySelectorAll('button')].find(e=>['项目工坊','工坊'].includes(e.textContent.trim())&&e.offsetParent!==null&&!e.disabled);if(!q)return false;q.click();return true})()")
 if(!picked){const b=await js("(()=>{let x=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='新建项目'&&e.offsetParent!==null);if(x)x.click();return !!x})()");assert(b,'navigation to saved projects')}
 await wait("!![...document.querySelectorAll('.ks-project-list-item')].find(b=>b.innerText.includes('产品演示短片'))",'project missing after reload')
 await js("[...document.querySelectorAll('.ks-project-list-item')].find(b=>b.innerText.includes('产品演示短片')).click()")
 await wait("document.body.innerText.includes('研究与素材核实')",'stages not restored')
 assert.equal(remote,0);w.destroy();return {width,preview:true,reopened:true,externalRequests:remote}
}
app.whenReady().then(async()=>{const report=[];for(const width of [1280,390])report.push(await widthTest(width));fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(report));app.exit(0)}).catch(e=>{fs.writeFileSync(path.join(out,'failure.txt'),e.stack);app.exit(1)})
