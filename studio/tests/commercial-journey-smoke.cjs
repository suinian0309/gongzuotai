// Full packaged renderer: authorized catalog draft -> project -> portable copy -> reopen -> undo.
// Synthetic desktop account/file bridge; all network destinations denied. Does not exercise A/B.
const {app,BrowserWindow,session}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../../.artifacts'),out=path.join(root,'commercial-journey')
fs.mkdirSync(out,{recursive:true});app.setPath('userData',fs.mkdtempSync(path.join(root,'smoke-commercial-')))
app.on('window-all-closed',()=>{})
const delay=()=>new Promise(r=>setTimeout(r,100))
const injected=`globalThis.__calls=[];globalThis.studio={
send:()=>{throw Error('Paid/generation API is forbidden in this test')},
accountLogin:async level=>{if(level!=='catalog')throw Error('Scopes not explicitly selected');return {signedIn:true,name:'合成测试用户',catalogAccess:'catalog',balance:'0',currency:'USD'}},
accountProfile:async()=>({signedIn:false}),accountLogout:async()=>({signedIn:false}),
accountCatalog:async q=>{globalThis.__calls.push(q.kind);if(q.kind==='groups')return {groups:[{id:7,name:'示例分组',default:true,protocol:'test',billingMode:'test'}],canRead:false,canQuote:false};if(q.kind==='models'&&q.groupId===7)return {models:['artificial-demo-text']};throw Error('forbidden')},
saveEditor:async uri=>{globalThis.__archive=new TextDecoder().decode(Uint8Array.from(atob(uri.split(',')[1]),c=>c.charCodeAt(0)));return true}
}`
async function check(width){
 const ses=session.fromPartition('persist:journey-'+width);let net=0;ses.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_d,cb)=>{net++;cb({cancel:true})})
 const preload=path.join(out,'synthetic-preload.cjs');fs.writeFileSync(preload,injected);
 const w=new BrowserWindow({show:false,width,height:850,useContentSize:true,webPreferences:{offscreen:true,backgroundThrottling:false,session:ses,preload,contextIsolation:false,sandbox:true}})
 const js=s=>w.webContents.executeJavaScript(s)
 const wait=async(s,m)=>{for(let n=0;n<60;n++){if(await js(s))return;await delay()}throw Error(m+' : '+await js("document.querySelector('.project-transfer [role=alert]')?.innerText||''"))}
 const click=async name=>{fs.appendFileSync(path.join(out,'steps.log'),width+' click '+name+'\n');const b="[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==="+JSON.stringify(name)+"&&!b.disabled)";await wait('!!('+b+')','missing: '+name);await js(b+'.click()');await delay()}
 const option=async val=>{fs.appendFileSync(path.join(out,'steps.log'),width+' option '+val+'\n');const sel="[...document.querySelectorAll('select')].find(e=>[...e.options].some(o=>o.value==="+JSON.stringify(val)+"))";await wait('!!('+sel+')','select missing '+val);await js('(()=>{const s='+sel+';s.value='+JSON.stringify(val)+";s.dispatchEvent(new Event('change',{bubbles:true}))})()");await delay()}
 await w.loadFile(path.join(root,'web/index.html'));await click('连接');await option('catalog');await click('使用 B 测试站账号登录');await click('读取分组目录');await option('7');await option('artificial-demo-text');await click('使用此选择填写创作草稿')
 await wait("!![...document.querySelectorAll('.ks-project-list-item')].find(b=>b.textContent.includes('目录草稿 · artificial-demo-text'))",'catalog selection did not become a real project')
 await click('交付核对');await js("document.querySelector('.kc-delivery summary').click()");await click('导出本项目核对单');await wait("typeof __archive==='string'&&__archive.includes('项目交付核对单')&&__archive.includes('未关联作品')",'missing actual report');
 assert(!await js("__archive.includes('https://')||__archive.includes('合成测试用户')"));await js('globalThis.__archive=undefined');
 await click('工程文件：备份 / 恢复');await click('导出 .studio.json');await wait("typeof __archive==='string'&&__archive.includes('授权分组：7')",'missing persisted model/group in exported project')
 const raw=await js('__archive');assert(!raw.includes('合成测试用户'));const file=async value=>{await js("(()=>{const input=document.querySelector('.project-transfer input[type=file]'),dt=new DataTransfer();dt.items.add(new File(["+JSON.stringify(value)+"],'fixture.studio.json',{type:'application/json'}));input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))})()");await delay()}
 await file(raw);await wait("!!document.querySelector('[aria-label=导入预检]')",'preview not shown');await option('copy');await click('确认导入副本');await wait("document.querySelector('.project-transfer select')?.options.length===2",'copy not committed')
 await js("document.querySelector('.project-transfer-intro').scrollIntoView({block:'start'})");assert(await js("document.querySelector('.project-transfer-intro h2').clientWidth>180"));fs.writeFileSync(path.join(out,'recovery-'+width+'.png'),(await w.webContents.capturePage()).toPNG())
 await click('撤销上次导入');await wait("document.querySelector('.project-transfer select')?.options.length===1",'undo removed wrong project')
 const calls=await js('__calls');assert.deepEqual(calls,['groups','models'])
 await w.loadFile(path.join(root,'web/index.html'));await click('连接');await wait("document.querySelector('.project-transfer select')?.options[0]?.textContent.includes('目录草稿')",'original not durable after reopening');assert.equal(net,0)
 w.destroy();return {width,draft:true,archive:true,copyAndUndo:true,deliveryChecklist:true,reopened:true,orders:0,externalRequests:net}
}
app.whenReady().then(async()=>{const r=[];for(const width of [1280,390])r.push(await check(width));fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(r));app.exit(0)}).catch(e=>{fs.writeFileSync(path.join(out,'error.log'),e.stack);app.exit(1)})
