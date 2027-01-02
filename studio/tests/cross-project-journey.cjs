// Integrated smoke with manufactured offline projects in a disposable profile.
const {app,BrowserWindow,session}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../../.artifacts'),out=path.join(root,'cross-project-journey');fs.mkdirSync(out,{recursive:true});app.setPath('userData',fs.mkdtempSync(path.join(root,'smoke-assets-')))
app.on('window-all-closed',()=>{});const delay=()=>new Promise(r=>setTimeout(r,100))
async function main(){const ses=session.fromPartition('persist:assets');let external=0;ses.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_d,cb)=>{external++;cb({cancel:true})})
 const fixture=(id,title,ids=[])=>({id,title,type:'gzh',createdAt:1,updatedAt:1,stages:[{id:'topic',title:'选题',kind:3,prompt:'工作阶段 '+title,status:'todo',workIds:ids}]})
 const A=fixture('source-a','甲源工程',['source-asset']),B=fixture('target-b','乙交付工程')
 const ws={projects:[A,B],works:[{kind:3,id:'source-asset',createdAt:1,prompt:'可复用合成素材',source:'自有示例，允许复用。',link:{projectId:A.id,stageId:'topic'}}],logs:[],task:null,batchQueue:[]}
 const preload=path.join(out,'file-bridge.cjs');fs.writeFileSync(preload,"globalThis.studio={saveEditor:async u=>{globalThis.__exported=new TextDecoder().decode(Uint8Array.from(atob(u.split(',')[1]),c=>c.charCodeAt(0)));return true}}")
 const w=new BrowserWindow({show:false,width:1280,height:850,useContentSize:true,webPreferences:{session:ses,preload,contextIsolation:false,sandbox:true,backgroundThrottling:false,offscreen:true}})
 const js=s=>w.webContents.executeJavaScript(s),wait=async(s,msg)=>{for(let i=0;i<75;i++){if(await js(s))return;await delay()}throw Error(msg)}
 const click=async(q,txt)=>{const expr='[...document.querySelectorAll('+JSON.stringify(q)+')].find(e=>e.textContent.includes('+JSON.stringify(txt)+')&&!e.disabled&&e.offsetParent!==null)';await wait('!!('+expr+')','button '+txt);await js(expr+'.click()');await delay()}
 const f=path.join(root,'web/index.html');await w.loadFile(f);await wait("!!document.querySelector('.kc-brief')",'startup');await delay();await delay()
 await js('new Promise((ok,no)=>{const r=indexedDB.open("kejicode-studio-workspace",1);r.onsuccess=()=>{const d=r.result,t=d.transaction("workspace","readwrite");t.objectStore("workspace").put('+JSON.stringify(ws)+',"current");t.oncomplete=()=>{d.close();ok(true)};t.onerror=()=>no(t.error)};r.onerror=()=>no(r.error)})')
 const openTarget=async()=>{await click('.kc-nav button','项目工坊');await click('.ks-project-list-item','乙交付工程');await wait("document.querySelectorAll('.ks-stage-assets').length>0",'missing asset form')}
 await w.loadFile(f);await openTarget();await js("document.querySelector('.ks-stage-assets summary').click()");await delay()
 await js("(()=>{const x=document.querySelector('.ks-stage-assets select');x.value='source-asset';x.dispatchEvent(new Event('change',{bubbles:true}))})()")
 await click('.ks-stage-assets button','关联选中素材');await wait("document.querySelector('.ks-stage-assets-list').innerText.includes('甲源工程')",'source link missing')
 await click('.kc-tool-shelf button','工程文件');await click('.project-transfer button','导出 .studio.json')
 await wait("typeof __exported==='string'",'no archive');const raw=await js('__exported'),archive=JSON.parse(raw);assert.equal(archive.project.id,'target-b');assert.equal(archive.works.length,1);assert.equal(archive.works[0].source,ws.works[0].source);assert(!raw.includes('source-a'));assert(!raw.includes('甲源工程'));assert(!raw.includes('source-asset'));assert.equal(archive.project.stages[0].workIds[0],archive.works[0].id)
 await click('.ks-stage-assets button','解除引用');await wait("document.querySelector('.ks-stage-assets summary').textContent.includes('0 项')",'unlink failed')
 await click('.ks-project-list-item','甲源工程');await wait("document.querySelector('.ks-stage-assets summary').textContent.includes('1 项')",'source reference disappeared')
 await click('.kc-tool-shelf button','大素材交接');await click('.material-handoff button','生成素材清单');await click('.material-handoff button','下载清单（不含文件）');await wait("typeof __exported==='string'&&!__exported.includes('target-b')&&!__exported.includes('甲源工程')&&!__exported.includes('自有示例')",'media-only handoff leaked project data')
 await click('.kc-nav button','作品');await wait("document.querySelectorAll('.ks-asset-preview').length===1",'unexpected duplicate');await js("document.querySelector('.ks-asset-preview').click()");await wait("document.querySelector('[aria-label=正文]')?.value==="+JSON.stringify(ws.works[0].source),'source content differs')
 assert.equal(external,0);w.destroy();return {referenced:true,sourcePrivateInArchive:true,detached:true,sourceDocumentIntact:true,lazyHandoff:true,externalRequests:external}
}
app.whenReady().then(async()=>{fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(await main()));app.exit(0)}).catch(e=>{fs.writeFileSync(path.join(out,'error.log'),e.stack);app.exit(1)})
