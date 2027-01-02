'use strict'
// Real Edge/Chromium web entry on a private loopback static server, with an
// isolated temporary browser profile and synthetic image/text. No real gateway.
const fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),http=require('node:http'),zlib=require('node:zlib'),assert=require('node:assert/strict'),{spawn}=require('node:child_process')
const web=path.resolve('.artifacts/web'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-graphic-web-')),profile=path.join(dir,'browser'),downloads=path.join(dir,'downloads'),evidence=path.resolve('.artifacts/graphic-web-evidence')
const browser=process.env.STUDIO_BROWSER||path.join(process.env['ProgramFiles(x86)']||'C:/Program Files (x86)','Microsoft/Edge/Application/msedge.exe')
fs.mkdirSync(downloads);fs.mkdirSync(profile)
function crc32(data){let a=0xffffffff;for(const b of data){a^=b;for(let j=0;j<8;j++)a=(a&1)?(a>>>1)^0xedb88320:a>>>1}return (a^0xffffffff)>>>0}
function chunk(name,data){const tag=Buffer.from(name),head=Buffer.alloc(8),tail=Buffer.alloc(4);head.writeUInt32BE(data.length);tag.copy(head,4);tail.writeUInt32BE(crc32(Buffer.concat([tag,data])));return Buffer.concat([head,data,tail])}
function fixturePng(){
 const w=180,h=120,ihdr=Buffer.alloc(13),rows=Buffer.alloc((w*3+1)*h);ihdr.writeUInt32BE(w);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const p=y*(w*3+1)+1+x*3;rows[p]=x<90?36:150;rows[p+1]=y<60?160:90;rows[p+2]=x<90?120:205}
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(rows)),chunk('IEND',Buffer.alloc(0))])
}
const fixture=path.join(dir,'synthetic.png');fs.writeFileSync(fixture,fixturePng());const overlong=path.join(dir,'overlong.json');fs.writeFileSync(overlong,JSON.stringify({kind:'graphic',version:1,pages:[{title:'不应替换原稿',body:'长'.repeat(1501)}]}))
const external=[],unexpected=[],dialogs=[]
const server=http.createServer(async(req,res)=>{
 let file
 try{
  const u=new URL(req.url,'http://127.0.0.1')
  file=path.resolve(web,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)))
  if(!file.startsWith(web+path.sep)||req.method!=='GET')throw Error()
  const data=await fsp.readFile(file),ext=path.extname(file),types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'}
  res.writeHead(200,{'Content-Type':types[ext]||'application/octet-stream','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'none'; object-src 'none'; frame-src 'none'"})
  res.end(data)
 }catch{unexpected.push(req.method+' '+req.url);res.writeHead(404);res.end('not found')}
})
const delay=ms=>new Promise(r=>setTimeout(r,ms))
async function until(fn,desc,timeout=12000){const start=Date.now();while(Date.now()-start<timeout){try{const v=await fn();if(v)return v}catch{}await delay(100)}throw Error('Timeout: '+desc)}
function cdp(url){
 return new Promise((resolve,reject)=>{
  const ws=new WebSocket(url),waiting=new Map(),events=new Map();let n=0
  const call=(method,params={})=>new Promise((ok,fail)=>{const id=++n;const timer=setTimeout(()=>{waiting.delete(id);fail(Error('CDP timeout '+method))},15000);waiting.set(id,{ok,fail,timer});ws.send(JSON.stringify({id,method,params}))})
  const on=(method,cb)=>{events.set(method,cb)}
  ws.addEventListener('open',()=>resolve({call,on,close:()=>ws.close()}),{once:true})
  ws.addEventListener('error',reject,{once:true})
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&waiting.has(m.id)){const w=waiting.get(m.id);waiting.delete(m.id);clearTimeout(w.timer);if(m.error)w.fail(Error(m.error.message));else w.ok(m.result)}else if(m.method&&events.has(m.method))events.get(m.method)(m.params)})
 })
}
function inspectPng(buf,w,h){assert.equal(buf.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(buf.readUInt32BE(16),w);assert.equal(buf.readUInt32BE(20),h);assert(buf.length>1000)}
function inspectZip(buf){
 const files=[];let pos=0
 while(buf.readUInt32LE(pos)===0x04034b50){
  assert.equal(buf.readUInt16LE(pos+8),0);const crc=buf.readUInt32LE(pos+14),size=buf.readUInt32LE(pos+18),nameLen=buf.readUInt16LE(pos+26),ext=buf.readUInt16LE(pos+28),name=buf.subarray(pos+30,pos+30+nameLen).toString('utf8')
  const begin=pos+30+nameLen+ext,entry=buf.subarray(begin,begin+size);assert.equal(crc32(entry),crc);inspectPng(entry,1440,1920);files.push({name,entry});pos=begin+size
 }
 assert.equal(buf.readUInt32LE(pos),0x02014b50);const end=buf.length-22;assert.equal(buf.readUInt32LE(end),0x06054b50);assert.equal(buf.readUInt16LE(end+10),2);assert.equal(buf.readUInt32LE(end+16),pos)
 assert.deepEqual(files.map(f=>f.name),['page-01.png','page-02.png']);return files
}
let proc,root,target
;(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port
 proc=spawn(browser,['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions','--disable-gpu','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,920','about:blank'],{stdio:'ignore',windowsHide:true})
 const file=path.join(profile,'DevToolsActivePort');const portFile=await until(()=>{const t=fs.readFileSync(file,'utf8').trim().split(/\r?\n/);return t.length===2?t:null},'browser DevTools')
 root=await cdp('ws://127.0.0.1:'+portFile[0]+portFile[1]);await root.call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads,eventsEnabled:true})
 const pages=await (await fetch('http://127.0.0.1:'+portFile[0]+'/json/list')).json(),page=pages.find(p=>p.type==='page');assert(page)
 target=await cdp(page.webSocketDebuggerUrl);await target.call('Page.enable');await target.call('Network.enable');await target.call('Runtime.enable')
 let acceptDialog=true
 target.on('Page.javascriptDialogOpening',d=>{dialogs.push(d.message);void target.call('Page.handleJavaScriptDialog',{accept:acceptDialog})})
 target.on('Network.requestWillBeSent',e=>{const u=e.request.url;if(!u.startsWith(origin+'/')&&!u.startsWith('data:')&&!u.startsWith('blob:')&&u!=='about:blank')external.push(u)})
 const js=async code=>{const r=await target.call('Runtime.evaluate',{expression:code,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value}
 const waitText=t=>until(()=>js('document.body.innerText.includes('+JSON.stringify(t)+')'),t)
 const click=async name=>{await until(()=>js('[...document.querySelectorAll("button")].some(b=>b.textContent.trim()=== '+JSON.stringify(name)+'&&!b.disabled)'),name);await js('[...document.querySelectorAll("button")].find(b=>b.textContent.trim()=== '+JSON.stringify(name)+'&&!b.disabled).click()');await delay(260)}
 const field=async(label,value)=>{const selector='[aria-label="'+label+'"]';await js('(()=>{const el=document.querySelector('+JSON.stringify(selector)+');const s=Object.getOwnPropertyDescriptor(el.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,"value").set;s.call(el,'+JSON.stringify(value)+');el.dispatchEvent(new Event("input",{bubbles:true}));})()');await delay(260)}
 const select=async(label,value)=>{await js('(()=>{const el=document.querySelector('+JSON.stringify('[aria-label="'+label+'"]')+');el.value='+JSON.stringify(value)+';el.dispatchEvent(new Event("change",{bubbles:true}));})()');await delay(200)}
 const download=async ext=>until(()=>fs.readdirSync(downloads).find(f=>f.endsWith(ext)&&!f.endsWith('.crdownload')),'saved '+ext)
 await target.call('Page.navigate',{url:origin+'/'});await until(()=>js('[...document.querySelectorAll(".ks-workflow-card")].some(c=>c.textContent.includes("多页图文")&&!c.disabled)'),'home workflow')
 await js('[...document.querySelectorAll(".ks-workflow-card")].find(c=>c.textContent.includes("多页图文")&&!c.disabled).click()');await click('专业编辑器');await waitText('多页图文排版编辑器')
 await until(()=>js('Boolean(document.querySelector("[aria-label=图文高清交付]"))'),'delivery panel')
 const disabled=name=>js('[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==='+JSON.stringify(name)+').disabled')
 assert(await disabled('检查并预览当前页 PNG'));await field('图文系列名称','合成高清图文验收');await field('本页标题','中文交付 👩🏽‍💻');await field('本页正文','第一段：中文内容完整。\\n最后一句：图文预览保留结尾 ✅'.replace('\\n','\n'))
 await select('页面比例','3:4')
 const doc=await target.call('DOM.getDocument'),input=await target.call('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'input[aria-label="选择本地配图"]'});assert(input.nodeId)
 await target.call('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[fixture]});await waitText('本地图像已保存。');await select('高清导出尺寸','1440')
 await click('检查并预览当前页 PNG');await waitText('预览已就绪');await until(()=>js('!([...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="下载已预览 PNG")?.disabled??true)'),'preview decoded')
 acceptDialog=false;await click('下载已预览 PNG');assert.equal(fs.readdirSync(downloads).length,0)
 acceptDialog=true;await click('下载已预览 PNG');const png=fs.readFileSync(path.join(downloads,await download('.png')));inspectPng(png,1440,1920)
 assert.equal(await js('document.querySelector("[aria-label=本页标题]").value'),'中文交付 👩🏽‍💻')
 await click('＋ 新增');await field('本页标题','第二页 · 图文结尾');await field('本页正文','中文排版 🌿 合成正文。');assert(await disabled('检查并预览整组 PNG'))
 await js('(()=>{const c=[...document.querySelectorAll("section[aria-label=图文高清交付] input")].find(e=>e.type==="checkbox");c.click()})()');await delay(250);await click('检查并预览整组 PNG');await waitText('已验证 2 页')
 await until(()=>js('!([...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="下载整组 ZIP")?.disabled??true)'),'ZIP preview')
 await click('第 2 页（占位）');await until(()=>js('!([...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="下载整组 ZIP")?.disabled??true)'),'page switch preview')
 await click('下载已预览 PNG');const page2Name=await until(()=>fs.readdirSync(downloads).find(f=>f.endsWith('page-02.png')),'saved preview page 2'),page2=fs.readFileSync(path.join(downloads,page2Name));inspectPng(page2,1440,1920)
 await click('下载整组 ZIP');const zip=fs.readFileSync(path.join(downloads,await download('.zip'))),files=inspectZip(zip);assert.deepEqual(files[1].entry,page2,'ZIP entry is exact preview PNG')
 await js('document.querySelector("[aria-label=选择第1页]").click()');await delay(200);await field('本页正文','超长中文正文'.repeat(210));await click('检查并预览当前页 PNG');await waitText('文字在此版式中会溢出');assert.equal(await js('Boolean([...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="下载已预览 PNG"))'),false)
 const raw=await target.call('DOM.getDocument'),jsonInput=await target.call('DOM.querySelector',{nodeId:raw.root.nodeId,selector:'input[aria-label="导入图文项目"]'});await target.call('DOM.setFileInputFiles',{nodeId:jsonInput.nodeId,files:[overlong]});await waitText('未截断、未导入');assert.equal(await js('document.querySelector("[aria-label=本页正文]").value.length'),1260)
 assert.deepEqual(external,[]);assert.equal(unexpected.some(x=>!x.endsWith('favicon.ico')),false);assert(dialogs.length>=4)
 fs.mkdirSync(evidence,{recursive:true});fs.writeFileSync(path.join(evidence,'page-01.png'),png);fs.writeFileSync(path.join(evidence,'two-pages.zip'),zip);fs.writeFileSync(path.join(evidence,'page-02.png'),files[1].entry)
 console.log('GRAPHIC-WEB-PASS: actual browser full Studio → graphic project → local image upload → 1440x1920 PNG → two-page ZIP CRC/identical preview bytes verified → missing image consent / long text + invalid import blocked; cancel created no file; zero external requests')
 console.log('PNG_BYTES='+png.length+' ZIP_BYTES='+zip.length)
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
 try{if(root)await root.call('Browser.close')}catch{}
 target?.close();root?.close();proc?.kill();server.closeAllConnections();await new Promise(r=>server.close(r));await delay(500);try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:100})}catch{}
})
