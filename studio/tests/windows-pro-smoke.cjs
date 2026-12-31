const { _electron }=require(process.env.STUDIO_PLAYWRIGHT_CORE||'playwright-core')
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
const root=process.cwd(), data=path.join(root,'.artifacts','pro-qa-user-'+require('node:crypto').randomUUID())
const shots=path.join(root,'.artifacts','professional-preview')
fs.mkdirSync(data,{recursive:true});fs.mkdirSync(shots,{recursive:true})
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvGyAAAAABJRU5ErkJggg=='
async function start(){
 const app=await _electron.launch({executablePath:process.env.STUDIO_ELECTRON||path.join(root,'.artifacts','professional-windows-r2','Kejicode Studio.exe'),args:['--user-data-dir='+data],env:{...process.env,APPDATA:data}})
 const userData=await app.evaluate(({app})=>app.getPath('userData'))
 if(!path.resolve(userData).toLowerCase().startsWith(data.toLowerCase())){await app.close();throw Error('QA data not isolated')}
 const p=await app.firstWindow();p.setDefaultTimeout(15000)
 const errs=[];p.on('pageerror',e=>errs.push(e.message))
 await app.evaluate((_e,{png})=>{
  global.qaCalls=[]
  global.fetch=async(url,opt={})=>{
   const p=new URL(url).pathname;global.qaCalls.push([p,opt.method])
   if(p==='/v1/models')return Response.json({data:[{id:'kimi-k3.2-flash'},{id:'gpt-image-2'},{id:'seedance-2'},{id:'custom-model'}]})
   if(p==='/v1/chat/completions')return Response.json({choices:[{message:{content:'示例选题：用清晰的案例说明工业泵选型。\n目标读者：设备采购与工程人员。\n建议结构：问题、比较、验证和行动。'}}]})
   if(p==='/v1/images/generations'||p==='/v1/images/edits')return Response.json({data:[{b64_json:png}]})
   if(p==='/v1/videos')return Response.json({id:'mock-video-1',status:'queued'})
   if(p==='/v1/videos/mock-video-1')return Response.json({id:'mock-video-1',status:'completed'})
   if(p.endsWith('/content'))return new Response('fixture-video',{headers:{'Content-Type':'video/mp4'}})
   throw Error('Unexpected route '+p)
  }
 },{png})
 await p.setViewportSize({width:1440,height:960})
 return{app,p,errs}
}
async function nav(p,label){await p.locator('.ks-sidebar nav button').filter({hasText:label}).click()}
async function shot(p,name){await p.screenshot({path:path.join(shots,name)});console.log('screenshot '+name)}
async function connect(p){await p.locator('header.ks-top>button').last().click();await p.locator('input[type=password]').fill('synthetic-test-key');await p.getByRole('button',{name:'验证连接',exact:true}).click();await p.getByRole('button',{name:'进入创作',exact:true}).click()}
;(async()=>{
 let a
 try{
  a=await start();const p=a.p
  await p.locator('.ks-workflow-card').nth(6).waitFor();assert.equal(await p.locator('.ks-workflow-card').count(),7)
  await shot(p,'01-dashboard-desktop.png')
  await p.locator('.ks-workflow-card').filter({hasText:'公众号工坊'}).click()
  await p.locator('.ks-project-stage').first().waitFor()
  const prompt='测试项目：工业产品选题策划，不包含真实客户信息。'
  await p.locator('.ks-project-stage textarea').first().fill(prompt)
  await p.locator('.ks-project-stage .ks-action').first().click()
  await p.locator('.ks-context').waitFor();assert.equal(await p.locator('.ks-form textarea').inputValue(),prompt)
  await connect(p);await p.locator('.ks-form select').first().selectOption('kimi-k3.2-flash')
  await p.getByRole('button',{name:'生成写作',exact:true}).click()
  await p.locator('.ks-write article').waitFor();await shot(p,'02-writing-desktop.png')
  await nav(p,'项目工坊');await p.locator('.ks-project-stage-done').first().waitFor()
  assert.equal(await p.locator('.ks-project-stage-done').count(),1)
  await shot(p,'03-project-desktop.png')
  await nav(p,'作品');await p.locator('.ks-work-row').first().waitFor();assert.equal(await p.locator('.ks-work-row').count(),1)
  await p.getByRole('textbox',{name:'搜索作品'}).fill('不存在的关键词');assert.equal(await p.locator('.ks-work-row').count(),0)
  await p.getByRole('textbox',{name:'搜索作品'}).fill('工业产品');await p.locator('.ks-work-row').first().waitFor()
  await shot(p,'04-assets-desktop.png')
  await nav(p,'任务中心');await p.locator('.ks-log-row .ks-tag.done').waitFor();await shot(p,'05-tasks-desktop.png')
  await p.waitForTimeout(500)
  assert.equal((await a.app.evaluate(()=>global.qaCalls)).filter(x=>x[0]==='/v1/chat/completions').length,1)
  assert.deepEqual(a.errs,[])
  await a.app.close();a=await start()
  await nav(a.p,'项目工坊');await a.p.locator('.ks-project-list-item').first().click();await a.p.locator('.ks-project-stage-done').waitFor()
  const s=await a.p.locator('.ks-project-stage textarea').first().inputValue();assert.equal(s,prompt)
  await nav(a.p,'任务中心');await a.p.locator('.ks-log-row .ks-tag.done').waitFor()
  assert.equal((await a.app.evaluate(()=>global.qaCalls)).length,0)
  await nav(a.p,'首页')
  await a.p.setViewportSize({width:390,height:844});await a.p.waitForTimeout(300)
  assert.equal(await a.p.evaluate(()=>innerWidth),390)
  assert.equal(await a.p.evaluate(()=>document.querySelector('.ks-content').scrollWidth<=document.querySelector('.ks-content').clientWidth+1),true)
  await shot(a.p,'06-dashboard-mobile.png')
  await a.p.locator('footer button').filter({hasText:'项目'}).click()
  await a.p.locator('.ks-project-list-item').first().click();await a.p.locator('.ks-project-stage-done').waitFor()
  assert.equal(await a.p.evaluate(()=>document.querySelector('.ks-content').scrollWidth<=document.querySelector('.ks-content').clientWidth+1),true)
  await a.p.evaluate(()=>{document.querySelector('main').scrollTop=0});await shot(a.p,'07-project-mobile.png')
  assert.deepEqual(a.errs,[])
  console.log('PASS: 7 workflows, stage edit→confirmed mock generation→stage completion→linked asset→task log; restart preserves project, actual no requests on restart, mobile viewport and renderer checks.')
 }finally{if(a)await a.app.close().catch(()=>{})}
})().catch(e=>{console.error(e);process.exit(1)})
