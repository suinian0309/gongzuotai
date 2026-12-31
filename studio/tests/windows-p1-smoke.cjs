const {_electron}=require(process.env.STUDIO_PLAYWRIGHT_CORE||'playwright-core')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const root=process.cwd(),profile=path.join(root,'.artifacts','p1-qa-'+require('node:crypto').randomUUID()),output=path.join(root,'.artifacts','p1-preview')
fs.mkdirSync(profile,{recursive:true});fs.mkdirSync(output,{recursive:true});const downloadDir=path.join(profile,'downloads');fs.mkdirSync(downloadDir,{recursive:true})
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvGyAAAAABJRU5ErkJggg==','base64')
let fixture={name:'product.png',mimeType:'image/png',buffer:png}
async function start(){
 const app=await _electron.launch({executablePath:process.env.STUDIO_ELECTRON||path.join(root,'.artifacts','p1-windows','Kejicode Studio.exe'),args:['--user-data-dir='+profile],env:{...process.env,APPDATA:profile}})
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
 try {
 a=await start();let p=a.page
 const photo=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=512;c.height=512;const x=c.getContext('2d');x.fillStyle='#f0f4f5';x.fillRect(0,0,512,512);x.fillStyle='#d8e4e8';x.beginPath();x.ellipse(256,424,130,26,0,0,Math.PI*2);x.fill();x.fillStyle='#285957';x.fillRect(170,150,172,250);x.fillStyle='#3f7c78';x.beginPath();x.arc(256,160,86,Math.PI,0);x.fill();x.fillStyle='#c4c8c5';x.fillRect(225,75,62,58);x.fillStyle='#fff';x.fillRect(194,230,124,76);x.fillStyle='#1b3935';x.font='bold 22px Arial';x.textAlign='center';x.fillText('STUDIO',256,262);x.font='12px Arial';x.fillText('QA PRODUCT',256,283);return c.toDataURL().split(',')[1]})
 fixture={name:'product.png',mimeType:'image/png',buffer:Buffer.from(photo,'base64')}
 await newProject(p,'电商')
 const ecom=p.locator('.ec-editor');await ecom.waitFor()
 await ecom.getByLabel('上传商品照片').setInputFiles(fixture)
 await ecom.getByLabel('商品名称').fill('P1 合成测试商品')
 await ecom.getByLabel('活动价格').fill('99')
 await ecom.getByRole('button',{name:/促销海报/}).click()
 await ecom.locator('canvas').waitFor({state:'visible'})
 await ecom.locator('.ec-heading').evaluate(el=>el.scrollIntoView({block:'start'}));await shot(p,'01-ecommerce-desktop.png')
 const picture=await downloaded(a,ecom.getByRole('button',{name:'下载 PNG',exact:true}),'.png')
 assert.equal(picture.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
 assert(picture.readUInt32BE(16)>=512&&picture.readUInt32BE(20)>=512);console.log('PNG dimensions '+picture.readUInt32BE(16)+'x'+picture.readUInt32BE(20))
 const catalog=JSON.parse((await downloaded(a,ecom.getByRole('button',{name:/导出档案 JSON/}),'.json')).toString('utf8'))
 assert.equal(catalog.products[0].name,'P1 合成测试商品')
 await newProject(p,'多页图文');const graphic=p.locator('.ks-graphic-editor');await graphic.waitFor()
 await field(graphic,'本页标题').fill('P1 第一页标题');await field(graphic,'本页正文').fill('验证离线内容')
 await field(graphic,'选择本地配图').setInputFiles(fixture)
 await graphic.getByRole('button',{name:/新增/}).click()
 await field(graphic,'本页标题').fill('P1 第二页标题');await field(graphic,'本页正文').fill('多页排序测试')
 await graphic.getByRole('button',{name:'上移当前页'}).click()
 await graphic.locator('.kg-heading').evaluate(el=>el.scrollIntoView({block:'start'}));await shot(p,'02-graphic-desktop.png')
 const html=(await downloaded(a,graphic.getByRole('button',{name:'导出全部 HTML'}),'.html')).toString('utf8')
 assert(html.includes('P1 第一页标题')&&html.includes('P1 第二页标题'));assert(html.indexOf('P1 第二页标题')<html.indexOf('P1 第一页标题'));assert(html.includes('data:image/'))
 const layoutDoc=JSON.parse((await downloaded(a,graphic.getByRole('button',{name:'导出项目 JSON'}),'.json')).toString('utf8'))
 assert.equal(layoutDoc.pages[0].title,'P1 第二页标题')
 await newProject(p,'公众号');const article=p.locator('section[aria-label="公众号排版编辑器"]');await article.waitFor()
 await field(article,'文章标题').fill('P1 公众号测试标题')
 await field(article,'文章正文').fill('# 本地预览\n\n**重点内容**\n\n<script>no()</script>')
 await article.getByRole('button',{name:'保存版本',exact:true}).click();await article.evaluate(el=>el.scrollIntoView({block:'start'}));await shot(p,'03-article-desktop.png')
 const articleHtml=(await downloaded(a,article.getByRole('button',{name:/导出 HTML/}),'.html')).toString('utf8')
 assert(articleHtml.includes('P1 公众号测试标题')&&articleHtml.includes('重点内容'));assert(!articleHtml.includes('<script>'));const articleDoc=JSON.parse((await downloaded(a,article.getByRole('button',{name:'导出草稿 JSON'}),'.json')).toString('utf8'));assert(JSON.stringify(articleDoc).includes('P1 公众号测试标题'))
 await newProject(p,'AI 视频');const story=p.locator('.ks-sb');await story.waitFor()
 await field(story,'镜头名称').fill('P1 开场镜头');await field(story,'时长（秒）').fill('4')
 await field(story,'画面描述').fill('本地段落一')
 await story.getByRole('button',{name:/新镜头/}).click()
 await field(story,'镜头名称').fill('P1 结尾镜头');await field(story,'时长（秒）').fill('7')
 await field(story,'选择参考图').setInputFiles(fixture);await field(story,'版本名称').fill('交付测试');await story.getByRole('button',{name:'保存当前版本'}).click()
 await story.locator('.ks-sb-head').evaluate(el=>el.scrollIntoView({block:'start'}));await shot(p,'04-storyboard-desktop.png')
 const csv=(await downloaded(a,story.getByRole('button',{name:'导出 CSV'}),'.csv')).toString('utf8')
 assert(csv.includes('P1 开场镜头')&&csv.includes('P1 结尾镜头'))
 const storyDoc=JSON.parse((await downloaded(a,story.getByRole('button',{name:'导出分镜 JSON'}),'.json')).toString('utf8'))
 assert.equal(storyDoc.shots.length,2);assert.equal(storyDoc.versions.length,1);assert(storyDoc.shots.some(x=>x.image&&x.image.startsWith('data:image/')));assert.equal(storyDoc.shots.reduce((s,x)=>s+x.seconds,0),11)
 await p.waitForTimeout(800);assert.deepEqual(a.errors,[]);assert.deepEqual(await a.app.evaluate(()=>global.qaCalls),[])
 await a.app.close();a=await start();p=a.page
 await openProject(p,'电商');assert.equal(await field(p.locator('.ec-editor'),'商品名称').inputValue(),'P1 合成测试商品')
 await openProject(p,'多页图文');assert.equal(await field(p.locator('.ks-graphic-editor'),'本页标题').inputValue(),'P1 第二页标题')
 await openProject(p,'公众号');assert.equal(await field(p.locator('section[aria-label="公众号排版编辑器"]'),'文章标题').inputValue(),'P1 公众号测试标题')
 await openProject(p,'AI 视频');assert.equal(await field(p.locator('.ks-sb'),'镜头名称').inputValue(),'P1 开场镜头')
 await p.setViewportSize({width:390,height:844});await p.waitForTimeout(300)
 assert(await noOverflow(p));await p.locator('.ks-sb-head').evaluate(el=>el.scrollIntoView({block:'start'}));await shot(p,'05-storyboard-mobile.png')
 await openProject(p,'电商',true);await p.locator('.ec-editor').waitFor();assert(await noOverflow(p));await p.locator('.ec-heading').evaluate(el=>el.scrollIntoView({block:'start'}));await shot(p,'06-ecommerce-mobile.png')
 await openProject(p,'多页图文',true);await p.locator('.ks-graphic-editor').waitFor();assert(await noOverflow(p));await p.locator('.kg-heading').evaluate(el=>el.scrollIntoView({block:'start'}));await shot(p,'07-graphic-mobile.png')
 await openProject(p,'公众号',true);await p.locator('section[aria-label="公众号排版编辑器"]').waitFor();assert(await noOverflow(p));await p.getByLabel('公众号排版编辑器',{exact:true}).evaluate(el=>el.scrollIntoView({block:'start'}));await shot(p,'08-article-mobile.png')
 assert.deepEqual(a.errors,[]);assert.deepEqual(await a.app.evaluate(()=>global.qaCalls),[])
 console.log('PASS 4 local editors: real files, reload state, mobile viewport, zero gateway calls.')
 }finally{if(a)await a.app.close().catch(()=>{})}
})().catch(e=>{console.error(e);process.exit(1)})
