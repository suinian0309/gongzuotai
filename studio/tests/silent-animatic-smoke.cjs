// Real renderer smoke with synthetic shapes only; blocks all network.
// Requires built Studio web and a local Electron. FFmpeg/ffprobe must be installed.
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),assert=require('node:assert/strict')
const out=path.join(process.cwd(),'.artifacts','animatic-smoke')
fs.mkdirSync(out,{recursive:true});app.setPath('userData',fs.mkdtempSync(path.join(out,'profile-')))
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const log=s=>{fs.appendFileSync(path.join(out,'result.log'),s+'\n');console.log(s)}
async function run(width){
 const w=new BrowserWindow({width,height:840,show:false,useContentSize:true,webPreferences:{partition:'persist:animatic-'+width,offscreen:true,backgroundThrottling:false}})
 let requests=0
 w.webContents.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(d,cb)=>{requests++;cb({cancel:true})})
 const js=s=>w.webContents.executeJavaScript(s)
 const wait=async(expr,label,max=100)=>{for(let i=0;i<max;i++){if(await js(expr))return;await sleep(90)}const p=await js('document.querySelector(".ks-animatic")?.textContent||""').catch(()=>null);throw Error(width+' '+label+' '+p)}
 const click=async(sel,label,part=false)=>{const f='[...document.querySelectorAll('+JSON.stringify(sel)+')].find(e=>!e.disabled&&e.getBoundingClientRect().width&&'+(part?'e.textContent.includes('+JSON.stringify(label)+')':'e.textContent.trim()==='+JSON.stringify(label))+')';await wait('!!'+f,'missing '+label);await js(f+'.click()');await sleep(120)}
 const fill=async(sel,value)=>{await wait('!!document.querySelector('+JSON.stringify(sel)+')','missing input '+sel);await js('{const el=document.querySelector('+JSON.stringify(sel)+');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,'+JSON.stringify(value)+');el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));}');await sleep(120)}
 try{
  await w.loadFile(path.join(process.cwd(),'.artifacts','web','index.html'))
  await click('.ks-workflow-card','AI 视频工坊',true);await click('button','专业编辑器');await click('summary','导演台 · 从脚本拆镜')
  await fill('textarea[aria-label="拆镜原稿"]','画面：自制蓝色矩形｜对白：镜头一\n画面：等待补画｜对白：镜头二')
  await fill('.ks-dir-toolbar input[type=number]','1.5');await click('button','添加所选镜头')
  await wait('document.querySelectorAll(".ks-sb-shot").length===2','two shots')
  // Create a PNG with a simple original blue/orange geometric design in this test.
  await js("(async()=>{const c=document.createElement('canvas');c.width=320;c.height=180;const ctx=c.getContext('2d');ctx.fillStyle='#1645b4';ctx.fillRect(0,0,320,180);ctx.fillStyle='#fa8d18';ctx.fillRect(30,30,110,90);const b=await new Promise(r=>c.toBlob(r,'image/png'));const transfer=new DataTransfer();transfer.items.add(new File([b],'fixture-original.png',{type:'image/png'}));const input=document.querySelector('.ks-sb-upload input[type=file]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()")
  await wait('!!document.querySelector(".ks-sb-shot img")','verify local synthetic picture')
  await click('summary','审片台 · 检查镜头与交付')
  await wait('document.querySelector(".ks-animatic-plan").textContent.includes("2 镜")&&document.querySelector(".ks-animatic-plan").textContent.includes("3 秒")','preflight')
  await wait('document.querySelector(".ks-animatic-plan").textContent.includes("2。")','missing second shot')
  await js('document.querySelectorAll(".ks-animatic-check input")[1].click()')
  await wait('document.querySelector(".ks-animatic .ks-sb-primary").disabled','requires placeholders consent')
  await js('document.querySelectorAll(".ks-animatic-check input")[0].click()')
  await click('.ks-animatic button','生成静音预演 WebM')
  await click('.ks-animatic button','取消生成')
  await wait('document.querySelector(".ks-animatic").textContent.includes("已取消")&&!document.querySelector(".ks-animatic-result video")','cancel no output')
  if(width<700)await fill('select[aria-label="预演画面规格"]','portrait')
  await click('.ks-animatic button','生成静音预演 WebM')
  await wait('!!document.querySelector(".ks-animatic-result video")','real WebM output',200)
  await wait('document.querySelector(".ks-animatic-result video").readyState>=2&&Number.isFinite(document.querySelector(".ks-animatic-result video").duration)','decode in renderer with finite duration')
  const saved=path.join(out,width+'-silent.webm')
  const downloaded=new Promise((resolve,reject)=>{w.webContents.session.once('will-download',(ev,item)=>{item.setSavePath(saved);item.once('done',(_,state)=>state==='completed'?resolve():reject(Error(state)))})})
  await click('.ks-animatic button','保存 WebM 文件');await downloaded
  assert(fs.statSync(saved).size>256)
  const json=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-show_packets','-of','json',saved],{encoding:'utf8',maxBuffer:2*1024*1024}))
  assert.equal(json.streams.length,1,'video stream only, no sound track')
  assert.equal(json.streams[0].codec_type,'video')
  assert.equal(json.streams[0].width,width<700?540:960);assert.equal(json.streams[0].height,width<700?960:540)
  const packets=json.packets.filter(p=>p.codec_type==='video')
  const duration=Math.max(...packets.map(p=>Number(p.pts_time)+Number(p.duration_time||'0')))
  assert(Math.abs(duration-3)<.5,'duration '+duration)
  assert(Math.abs(Number(json.format.duration)-3)<.5,'finite seekable duration metadata '+json.format.duration)
  // Decode two actual frames and compare MD5, not just file bytes/metadata.
  const hash=time=>execFileSync('ffmpeg',['-v','error','-ss',String(time),'-i',saved,'-frames:v','1','-f','md5','-'],{encoding:'utf8'}).trim()
  const hash1=hash(.5),hash2=hash(2.2);assert(/^MD5=[0-9a-f]+$/.test(hash1));assert(/^MD5=[0-9a-f]+$/.test(hash2));assert.notEqual(hash1,hash2,'shots differ visually')
  await js('document.querySelector(".ks-animatic").scrollIntoView({block:"start"})')
  fs.writeFileSync(path.join(out,width+'-preview.png'),(await w.webContents.capturePage()).toPNG())
  log('PASS '+width+' '+json.streams[0].codec_name+' '+duration.toFixed(3)+'s '+json.streams[0].width+'x'+json.streams[0].height+' tracks='+json.streams.length+' frameMD5='+hash1.slice(4,12)+'/'+hash2.slice(4,12)+' durationMetadata='+(json.format.duration||'unset')+' networkRequestsBlocked='+requests)
 }finally{w.destroy()}
}
app.on('window-all-closed',()=>{})
app.whenReady().then(async()=>{fs.writeFileSync(path.join(out,'result.log'),'');for(const width of [1280,390])await run(width);app.exit(0)}).catch(e=>{log(e.stack);app.exit(1)})
