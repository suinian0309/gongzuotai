const {_electron}=require(process.env.STUDIO_PLAYWRIGHT_CORE||'playwright-core')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const root=process.cwd(),profile=path.join(root,'.artifacts','p1-qa-'+require('node:crypto').randomUUID()),output=path.join(root,'.artifacts','p1-preview')
fs.mkdirSync(profile,{recursive:true});fs.mkdirSync(output,{recursive:true});const downloadDir=path.join(profile,'downloads');fs.mkdirSync(downloadDir,{recursive:true})
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvGyAAAAABJRU5ErkJggg==','base64')
let fixture={name:'product.png',mimeType:'image/png',buffer:png}
async function start(){
 const app=await _electron.launch({executablePath:process.env.STUDIO_ELECTRON||path.join(root,'.artifacts','win56final','Kejicode Studio.exe'),args:['--user-data-dir='+profile],env:{...process.env,APPDATA:profile}})
 const data=await app.evaluate(({app})=>app.getPath('userData'));assert(path.resolve(data).toLowerCase().startsWith(profile.toLowerCase()))
 await app.evaluate(({dialog},{output})=>{
  global.qaDownloads=[];global.qaCalls=[]
  global.fetch=async(url)=>{global.qaCalls.push(String(url));throw Error('Unexpected outgoing network call')}
  dialog.showSaveDialog=async(_win,{defaultPath:name})=>{
    const target=output+'/'+name;global.qaDownloads.push({name,target,state:'completed'});return {canceled:false,filePath:target}
  }
 },{output:downloadDir})
 const page=await app.firstWindow();page.setDefaultTimeout(15000)
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 await page.setViewportSize({width:1440,height:960})
 return{app,page,errors}
}
async function shot(p,name){await p.screenshot({path:path.join(output,name)});console.log('screenshot '+name)}
async function nav(p,label){await p.locator('.ks-sidebar nav button').filter({hasText:label}).click()}
async function newProject(p,label){await nav(p,'首页');await p.locator('.ks-workflow-card').filter({hasText:label}).click();await p.getByRole('button',{name:'专业编辑器',exact:true}).click()}
async function openProject(p,label,mobile=false){const flow=p.getByRole('button',{name:'创作流程',exact:true});if(await flow.count())await flow.click();if(mobile)await p.locator('footer button').filter({hasText:'项目'}).click();else await nav(p,'项目工坊');await p.locator('.ks-project-list-item').filter({hasText:label}).click();await p.getByRole('button',{name:'专业编辑器',exact:true}).click()}
const field=(p,name)=>p.getByLabel(name,{exact:true})
async function downloaded(a,button,ext){
 const before=(await a.app.evaluate(()=>global.qaDownloads)).length
 await button.click()

 for(let i=0;i<90;i++){const all=await a.app.evaluate(()=>global.qaDownloads);if(all.length>before&&fs.existsSync(all.at(-1).target)&&fs.statSync(all.at(-1).target).size>0){const d=all.at(-1);assert.equal(d.state,'completed');assert(d.name.endsWith(ext),JSON.stringify(d));assert(fs.statSync(d.target).size>0);console.log('download '+d.name+' '+fs.statSync(d.target).size+' bytes');return fs.readFileSync(d.target)}await a.page.waitForTimeout(200)}
 throw Error('Download never completed '+ext)
}
function noOverflow(p){return p.evaluate(()=>{const el=document.querySelector('.ks-content');return el.scrollWidth<=el.clientWidth+2})}
;(async()=>{
 let a
 try{
 a=await start();let p=a.page
 for(const label of ['手绘漫画','专属童话']){
  await newProject(p,label)
  const b=p.locator('.ks-book')
  await b.getByLabel('书名').fill(label+'测试')
  await b.getByText('添加角色').click()
  await b.getByLabel('角色名').fill('小北')
  await b.getByLabel('出场角色').selectOption({label:'小北'})
  await b.getByLabel('画面描述').fill('清晨的花园')
  await b.getByLabel('对白').fill('看见光了')
  await b.getByLabel('本格插画').setInputFiles(fixture)
  await b.locator('.kb-paper img').waitFor()
  if(label==='手绘漫画'){
    await b.getByText('新增分格').click()
    await b.getByLabel('对白').fill('第二格')
  }
  await b.getByText('新增页').click()
  await b.getByLabel('本页正文').fill('下一页')
  await b.getByText('前移一页').click()
  const out=await downloaded(a,b.getByText('导出全书 HTML'),'.html')
  assert(out.includes('下一页')&&out.includes('看见光了')&&out.includes('data:image/'))
  const json=JSON.parse(await downloaded(a,b.getByText('导出 JSON'),'.json'))
  assert.equal(json.pages[1].panels.length,label==='手绘漫画'?2:1)
  await b.getByText('第 2 页').click()
  await b.scrollIntoViewIfNeeded()
  await p.screenshot({path:path.join(profile,label+'.png')})
  await p.setViewportSize({width:390,height:844})
  assert(await noOverflow(p))
  await p.setViewportSize({width:1440,height:960})
  await b.getByText('带入图片创作').click()
  await p.waitForFunction(()=>[...document.querySelectorAll('textarea')].some(e=>e.value.includes('小北')&&e.value.includes('清晨的花园')))
 }
 await a.app.close();a=await start();p=a.page
 for(const label of ['手绘漫画','专属童话']){
  await openProject(p,label)
  assert.equal(await p.locator('.ks-book').getByLabel('书名').inputValue(),label+'测试')
 }
 console.log('PASS book editors: '+profile)
 }finally{if(a)await a.app.close()}
})().catch(e=>{console.error(e);process.exit(1)})
