// Actual bundled Studio renderer, test-only process/profile. No user's window is targeted.
const {app,BrowserWindow,session}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../../.artifacts'),out=path.join(root,'writing-workspace');fs.mkdirSync(out,{recursive:true})
app.setPath('userData',fs.mkdtempSync(path.join(root,'smoke-writer-')));app.on('window-all-closed',()=>{})
const pause=ms=>new Promise(r=>setTimeout(r,ms)),draft='隔离验证：草稿恢复后作为新作品保存，原来的作品不被覆盖。'
const js=(w,s)=>w.webContents.executeJavaScript(s)
async function wait(w,s,name){for(let i=0;i<65;i++){if(await js(w,s))return;await pause(120)}throw Error(name)}
async function click(w,label){const q="[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==="+JSON.stringify(label)+" && !x.disabled && x.offsetParent!==null)";await wait(w,'!!('+q+')','no button '+label);await js(w,q+'.click()');await pause(140)}
async function main(){
 const ses=session.fromPartition('persist:writer');let net=0;ses.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_d,cb)=>{net++;cb({cancel:true})})
 const win=async()=>{const w=new BrowserWindow({show:false,width:1280,height:800,webPreferences:{session:ses,backgroundThrottling:false,offscreen:true}});await w.loadFile(path.join(root,'web/index.html'));await click(w,'写作');return w}
 const a=await win();await wait(a,"!!document.querySelector('[aria-label=正文]')",'editor missing')
 const setValue="(()=>{const e=document.querySelector('[aria-label=正文]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,"+JSON.stringify(draft)+");e.dispatchEvent(new Event('input',{bubbles:true}))})()"
 await js(a,setValue);await click(a,'同意在此设备保留正文');await wait(a,"document.querySelector('[aria-label=正文恢复]').innerText.includes('本机正文恢复副本已更新')",'draft not retained')
 const gone=new Promise(resolve=>a.webContents.once('render-process-gone',resolve));a.webContents.forcefullyCrashRenderer();await gone;a.destroy()
 const b=await win();assert.equal(await js(b,"document.querySelector('[aria-label=正文]').value"),'')
 await click(b,'查看此设备的恢复副本');await wait(b,"document.querySelector('[aria-label=恢复副本]')?.options.length>1",'missing retained copy')
 await js(b,"(()=>{const e=document.querySelector('[aria-label=恢复副本]');e.selectedIndex=1;e.dispatchEvent(new Event('change',{bubbles:true}))})()")
 await wait(b,"document.querySelector('[aria-label=恢复预览]')?.value==="+JSON.stringify(draft),'preview differs')
 await click(b,'恢复为新草稿');assert.equal(await js(b,"document.querySelector('[aria-label=正文]').value"),draft)
 await click(b,'另存为新作品');await click(b,'作品');await wait(b,"document.querySelectorAll('.ks-asset-preview').length===1",'saved duplicate or missing')
 await js(b,"document.querySelector('.ks-asset-preview').click()");await wait(b,"document.querySelector('[aria-label=正文]')?.value==="+JSON.stringify(draft),'reopened saved text differs');assert.equal(net,0)
 b.destroy();return {actualRendererCrash:true,preview:true,restoredAsNewDraft:true,savedWorks:1,reopened:true,externalRequests:net}
}
app.whenReady().then(async()=>{const r=await main();fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(r));app.exit(0)}).catch(e=>{fs.writeFileSync(path.join(out,'failure.txt'),e.stack);app.exit(1)})
