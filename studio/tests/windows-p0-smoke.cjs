const { _electron }=require(process.env.STUDIO_PLAYWRIGHT_CORE||'playwright-core')
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
const root=process.cwd(), data=path.join(root,'.artifacts','p0-qa-user-'+require('node:crypto').randomUUID())
fs.mkdirSync(data,{recursive:true})
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvGyAAAAABJRU5ErkJggg==','base64')
async function start(pendingMode=false){
 const app=await _electron.launch({executablePath:process.env.STUDIO_ELECTRON||path.join(root,'.artifacts','p0-windows','Kejicode Studio.exe'),args:['--user-data-dir='+data],env:{...process.env,APPDATA:data}})
 const userData=await app.evaluate(({app})=>app.getPath('userData'))
 if(!path.resolve(userData).toLowerCase().startsWith(data.toLowerCase())){await app.close();throw Error('QA data path not isolated: '+userData)}
 const page=await app.firstWindow()
 page.setDefaultTimeout(12000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await app.evaluate((_e,{pendingMode,png64})=>{
  global.qaCalls=[]
  global.fetch=async(url,opt={})=>{
    const p=new URL(url).pathname
    global.qaCalls.push([p,opt.method])
    if(p==='/v1/models')return Response.json({data:[{id:'kimi-k3.2-flash'},{id:'gpt-image-2'},{id:'seedance-2'},{id:'custom-model'}]})
    if(p==='/v1/chat/completions')return Response.json({choices:[{message:{content:'local reply'}}]})
    if(p==='/v1/images/generations')return Response.json({data:[{b64_json:png64}]})
    if(p==='/v1/images/edits'){
      if(!(opt.body instanceof FormData)||!opt.body.get('image')||opt.body.get('model')!=='gpt-image-2')throw Error('bad multipart')
      return Response.json({data:[{b64_json:png64}]})
    }
    if(p==='/v1/videos')return Response.json({id:pendingMode?'task-resume':'task-auto',status:'queued'})
    if(p==='/v1/videos/task-auto'||p==='/v1/videos/task-resume')return Response.json({id:p.split('/').pop(),status:'completed'})
    if(p.endsWith('/content'))return new Response('transport-test',{headers:{'Content-Type':'video/mp4'}})
    throw Error('Unexpected path '+p)
  }
 },{pendingMode,png64:png.toString('base64')})
 return{app,page,errors}
}
async function connect(p){
 await p.locator('header>button').last().click()
 assert.equal(await p.locator('input[type=password]').inputValue(),'')
 await p.locator('input[type=password]').fill('synthetic-key-not-real')
 await p.getByRole('button',{name:'验证连接',exact:true}).click()
 await p.getByRole('button',{name:'进入创作',exact:true}).click()
}
async function nav(p,label){await p.locator('nav button').filter({hasText:label}).click()}
;(async()=>{
 let a
 try{
 a=await start()
 const p=a.page
 await connect(p)
 await nav(p,'写作');await p.locator('textarea').fill('offline test writing');await p.locator('select').first().selectOption('kimi-k3.2-flash');
 assert.equal(await p.locator('select').first().locator('option[value=gpt-image-2]').count(),0)
 await p.getByRole('button',{name:'生成写作',exact:true}).click();await p.getByText('local reply').waitFor()
 await nav(p,'图片');await p.locator('textarea').fill('offline test image');await p.locator('select').first().selectOption('gpt-image-2');
 await p.getByRole('button',{name:'生成图片',exact:true}).click();await p.getByRole('img',{name:'生成作品'}).waitFor()
 await p.locator('input[type=file]').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:png})
 await p.getByRole('button',{name:'编辑图片',exact:true}).click();await p.getByText('已加入本地作品库',{exact:true}).waitFor()
 await nav(p,'视频');await p.locator('textarea').fill('offline test video');await p.locator('select').first().selectOption('seedance-2');
 await p.getByRole('button',{name:'生成视频',exact:true}).click();await p.getByRole('button',{name:'立即查询',exact:true}).waitFor()
 await p.locator('video').waitFor({timeout:18000})
 const first=await a.app.evaluate(()=>global.qaCalls)
 assert.equal(first.filter(x=>x[0]==='/v1/videos'&&x[1]==='POST').length,1)
 assert.ok(first.some(x=>x[0]==='/v1/videos/task-auto'))
 assert.ok(first.some(x=>x[0]==='/v1/images/edits'))
 await nav(p,'作品');await p.locator('.ks-work-row').nth(3).waitFor()
 assert.equal(await p.locator('.ks-work-row').count(),4)
 await p.waitForTimeout(400)
 assert.deepEqual(a.errors,[])
 console.log('FLOW1 PASS: classify, writing/image/edit, automatic video GET, four durable works, no renderer errors')
 await a.app.close()
 a=await start(true)
 await nav(a.page,'作品');await a.page.locator('.ks-work-row').nth(3).waitFor();assert.equal(await a.page.locator('.ks-work-row').count(),4)
 await connect(a.page);await nav(a.page,'视频');await a.page.locator('textarea').fill('persist pending task');await a.page.locator('select').first().selectOption('seedance-2')
 await a.page.getByRole('button',{name:'生成视频',exact:true}).click();await a.page.getByRole('button',{name:'立即查询',exact:true}).waitFor()
 await a.page.getByRole('button',{name:'暂停自动查询',exact:true}).click();await a.page.waitForTimeout(400)
 await a.app.close()
 a=await start()
 await nav(a.page,'视频');await a.page.getByText('任务 task-resume · queued').waitFor()
 assert.equal(await a.page.getByRole('button',{name:'恢复查询',exact:true}).isDisabled(),true)
 await connect(a.page)
 await a.page.getByRole('button',{name:'恢复查询',exact:true}).click();await a.page.locator('video').waitFor()
 await nav(a.page,'作品');await a.page.locator('.ks-work-row').nth(4).waitFor();assert.equal(await a.page.locator('.ks-work-row').count(),5)
 const last=await a.app.evaluate(()=>global.qaCalls)
 assert.equal(last.filter(x=>x[0]==='/v1/videos'&&x[1]==='POST').length,0)
 assert.ok(last.some(x=>x[0]==='/v1/videos/task-resume'))
 assert.deepEqual(a.errors,[])
 console.log('FLOW2 PASS: restart restored 4 works + pending video task, no persisted API key; explicit resume uses GET only; 5 works, no renderer errors')
 }finally{if(a)await a.app.close().catch(()=>{})}
})().catch(e=>{console.error(e);process.exit(1)})
