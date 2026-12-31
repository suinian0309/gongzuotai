// Run against a packaged QA build. All model responses are local fixtures.
const {_electron}=require(process.env.STUDIO_PLAYWRIGHT_CORE||'playwright-core')
const assert=require('node:assert/strict'),path=require('node:path')
const profile=path.resolve('.artifacts','qa-batch-'+require('node:crypto').randomUUID())
async function launch(){
 const app=await _electron.launch({executablePath:process.env.STUDIO_ELECTRON,args:['--user-data-dir='+profile],env:{...process.env,APPDATA:profile}})
 await app.evaluate(()=>{
   global.calls=[]
   global.fetch=async url=>{
     const route=new URL(url).pathname
     global.calls.push(route)
     if(route==='/v1/models')return Response.json({data:[{id:'gpt-image-1'},{id:'gpt-4o'}]})
     if(route==='/v1/chat/completions')return Response.json({choices:[{message:{content:'## 云海\n\n生成正文'}}]})
     if(route==='/v1/images/generations')return Response.json({data:[{b64_json:global.fixture}]})
     throw Error('Unexpected route')
   }
 })
 return app
}
async function test(restart){
 const app=await launch()
 try{
  const p=await app.firstWindow()
  p.setDefaultTimeout(8000)
  const click=name=>p.getByRole('button',{name,exact:true}).click()
  const nav=name=>p.locator('.ks-sidebar nav button').filter({hasText:name}).click()
  const editor=async()=>{
   await nav('项目工坊')
   await p.locator('.ks-project-list-item').filter({hasText:'公众号'}).first().click()
   await click('专业编辑器')
  }
  const body=p.getByLabel('文章正文',{exact:true})
  if(!restart){
   const fixture=await p.evaluate(()=>document.createElement('canvas').toDataURL().split(',')[1])
   await app.evaluate((_,v)=>{global.fixture=v},fixture)
   p.on('dialog',d=>d.accept())
   await nav('设置与模型')
   await p.locator('input[type=password]').fill('offline-fixture')
   await click('验证连接')
   await p.getByText('2 个模型',{exact:true}).first().waitFor()
   await nav('首页')
   await p.locator('.ks-workflow-card').filter({hasText:'公众号'}).click()
   await click('专业编辑器')
   await p.getByLabel('文章标题',{exact:true}).fill('云海')
   await body.fill('初稿')
   for(const [label,model,count] of [['正文','gpt-4o',1],['封面','gpt-image-1',2]]){
    await click(label+'加入队列')
    await p.locator('.ks-batch-compose select').selectOption(model)
    await click('加入 1 项队列（不立即提交）')
    assert.equal(await app.evaluate(()=>global.calls.length),count)
    await click('确认并启动队列')
    await p.locator('.ks-batch-status.succeeded').nth(count-1).waitFor()
    await editor()
   }
  }else await editor()
  assert.equal(await body.inputValue(),'## 云海\n\n生成正文')
  await p.locator('img[alt="文章封面"]').first().waitFor()
  await click('从素材库选封面')
  await p.locator('.ks-material-thumb img').first().waitFor()
  if(!restart){
   await nav('任务中心')
   await p.locator('.ks-batch-compose textarea').fill('云海日出\n山间日落')
   await p.locator('.ks-batch-compose select').last().selectOption('gpt-image-1')
   await click('加入 2 项队列（不立即提交）')
   assert.equal(await app.evaluate(()=>global.calls.length),3)
   await click('确认并启动队列')
   await p.locator('.ks-batch-status.succeeded').nth(3).waitFor()
  }else{
   await nav('任务中心')
   await p.locator('.ks-batch-status.succeeded').nth(3).waitFor()
  }
  assert.deepEqual(await app.evaluate(()=>global.calls),restart?[]:['/v1/models','/v1/chat/completions','/v1/images/generations','/v1/images/generations','/v1/images/generations'])
  console.log(restart?'restart verified':'batch and material verified')
 }finally{await app.close()}
}
test(false).then(()=>test(true)).catch(e=>{console.error(e.message.slice(0,400));process.exitCode=1})
