// Product-bundle verification; only ephemeral TLS loopback, synthetic issuer,
// disposable user profiles and SQLite. No real grants, model calls or ledgers.
'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {execFileSync}=require('node:child_process'),{createRequire}=require('node:module'),{chromium}=require('playwright')
const {fixture}=require('./fixtures/web-identity-harness.cjs')
const {createWebAccountRoutes,webSession}=require('../web-account-routes.cjs')
const {createWebProjectRoutes}=require('../web-project-routes.cjs'),{createWebAssetRoutes}=require('../web-asset-routes.cjs')
const {createProjectStore}=require('../web-project-store.cjs'),{createAssetStore}=require('../web-asset-store.cjs')
const esbuild=createRequire(require.resolve('vite'))('esbuild')
const op='11111111-2222-4333-8444-555555555555', receipt='/studio/api/session/tasks/receipt?groupId=7&operationId='+op,prof='/studio/api/session/profile'
const project='/studio/api/projects',asset='/studio/api/assets',root=path.resolve('.artifacts/web')
const title='独立合成工程 — 纸几何',file='私有合成.txt',text='一张原创纸几何放在书桌上。'
function makeHost(dir){
 const transfer=path.join(dir,'archive.cjs');esbuild.buildSync({entryPoints:[path.resolve('src/studio/ProjectTransfer.ts')],platform:'node',target:'node22',format:'cjs',bundle:true,outfile:transfer,logLevel:'silent'})
 const projects=createProjectStore({filename:path.join(dir,'projects.sqlite'),validateArchive:require(transfer).readProjectArchive}),assets=createAssetStore({filename:path.join(dir,'assets.sqlite')})
 const mutations=[],mediaReads=[],grants=new Map(),projectGrants=new Set(),assetGrants=new Set(),skips=[],profileReads=[]
 const key=b=>JSON.stringify([b.tenantId,b.issuer,b.subject,b.sessionRef,b.generation])
 const full=b=>webSession.bindingOf({...b,scopes:[...b.scopes,'models:read','media:read','media:tasks:read'],groupId:7,allowedGroupIds:[7]})
 const factory=({origin,site,adapter:base})=>{
  const registration={...site,webProjects:{registered:true},webAssets:{registered:true},webCatalog:{registered:true,models:true,mediaRead:true,mediaQuote:false,mediaTasks:true}}
  const vaultAdapter={...base,authorizeProjects:b=>({binding:b,read:projectGrants.has(key(b)),write:projectGrants.has(key(b))}),authorizeAssets:b=>({binding:b,read:assetGrants.has(key(b)),write:assetGrants.has(key(b))})}
  const accountAdapter={...base,
   async resolveSession(req,opts){const r=await base.resolveSession(req,opts);return r.state==='authenticated'&&grants.has(key(r.binding))?{...r,binding:full(r.binding)}:r},
   async isSessionCurrent(b,opts){const g=grants.get(key(b));if(g){if(!webSession.sameBinding(webSession.bindingOf(b),full(g)))return false;return base.isSessionCurrent(g,opts)}return base.isSessionCurrent(b,opts)},
   async readProfile(b,opts){const g=grants.get(key(b)),r=await base.readProfile(g||b,opts);return {...r,binding:b}},
   async readCatalog(b,q){mediaReads.push({tenant:b.tenantId,subject:b.subject,kind:q.kind});let response
    if(q.kind==='groups')response={code:0,data:{groups:[{id:7,name:'Fixture-owned group',default:true,protocol:'openai_responses',billing_mode:'wallet'}],model_catalog_path:'/v1/models',group_header:'X-KejiCode-Group',media_read:true,media_quote:false,media_invoke:false,media_tasks:true,media_task_path:'/api/v1/app-oauth/media-task'}}
    if(q.kind==='task'&&site.tenantId==='fixture-red'&&b.subject==='u_12'&&q.groupId===7&&q.operationId===op)response={code:0,data:{operation_id:op,task_id:'video_proxy_'+op,model:'doubao-seedance-2.0-fast',seconds:15,resolution:'720p',precharged_amount:'0.37500001',state:'review',status:'pending',created_at:new Date().toISOString(),automatic_retry:false,prompt:'private-synthetic-omit'}}
    return {binding:b,query:q,status:response?200:404,response}
   }}
  const account=createWebAccountRoutes({origin,sites:[registration],adapter:accountAdapter}),pr=createWebProjectRoutes({origin,sites:[registration],adapter:vaultAdapter,store:projects}),ar=createWebAssetRoutes({origin,sites:[registration],adapter:vaultAdapter,store:assets})
  return async(req,res)=>{try{const u=req.url||''
   if(u.startsWith('/studio/api/session/')){if(u===prof)profileReads.push(site.tenantId);return account(req,res)}
   if(u===project||u.startsWith(project+'/')){if(req.method!=='GET')mutations.push(['project',site.tenantId,req.method,u]);return pr(req,res)}
   if(u===asset||u.startsWith(asset+'/')){if(req.method!=='GET')mutations.push(['asset',site.tenantId,req.method,u]);return ar(req,res)}
   if(req.method!=='GET'){skips.push(req.method);res.writeHead(405).end();return}
   const name=u==='/'?'/index.html':u;if(name!=='/index.html'&&!/^\/(assets|licenses)\/[a-zA-Z0-9_.-]+$/.test(name)){res.writeHead(404).end();return}
   const f=path.join(root,name);const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.txt':'text/plain'}
   res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'}).end(fs.readFileSync(f))
  }catch{if(!res.headersSent)res.writeHead(500);res.end()}}
 }
 return {factory,mutations,mediaReads,profileReads,skips,grantProject:b=>projectGrants.add(key(b)),grantAsset:b=>assetGrants.add(key(b)),grantVault:b=>{projectGrants.add(key(b));assetGrants.add(key(b))},grantMedia:b=>grants.set(key(b),b),close(){projects.close();assets.close()}}
}
async function cookieBinding(f,c){const cookie=(await c.cookies(f.origin)).filter(x=>x.name.startsWith('__Host-studio_synthetic_')).map(x=>x.name+'='+x.value).join('; ');const r=f.adapter.resolveSession({headers:{cookie}});assert.equal(r.state,'authenticated');return r.binding}
async function show(p,f,section){await p.goto(f.origin+'/#/'+section);await p.waitForFunction(()=>document.querySelector('#root')?.textContent?.trim().length>0)}
async function click(p,name){await p.getByRole('button',{name,exact:true}).click()}
async function visible(p,value){await p.getByText(value,{exact:false}).first().waitFor({state:'visible',timeout:10000})}
async function read(p,url,context){return p.evaluate(async({url,context})=>{const r=await fetch(url,{cache:'no-store',headers:context?{'X-Studio-Context':context}:{}});return {code:r.status,body:await r.text()}},{url,context})}
async function dir(p,url){const r=await read(p,url);assert.equal(r.code,200);return JSON.parse(r.body)}
async function signIn(p,c,f,choice='A'){
 if(choice==='B')await c.addCookies([{name:'fixture_idp',value:'B',url:f.site.issuer,secure:true,sameSite:'Lax'}]);else await c.clearCookies({name:'fixture_idp'})
 await show(p,f,'profile');await p.getByRole('link',{name:'前往本站登录'}).click();await click(p,'继续到本站授权');await click(p,'同意只读授权');await p.getByRole('button',{name:'退出此会话'}).waitFor();await p.getByRole('link',{name:'返回工作台'}).click();await show(p,f,'profile');await visible(p,choice==='A'?'Fixture A':'Fixture B');const profile=JSON.parse((await read(p,prof)).body);assert.equal(profile.account.balance,choice==='A'?'21.123400':'16.000100')
 return cookieBinding(f,c)
}
async function logout(p,f){await show(p,f,'profile');await p.getByRole('link',{name:'管理本站登录会话'}).click();await click(p,'退出此会话');await p.getByRole('button',{name:'继续到本站授权'}).waitFor();await p.getByRole('link',{name:'返回工作台'}).click();await show(p,f,'profile');await visible(p,'此浏览器尚未登录本站。');assert.equal((await read(p,prof)).code,401)}
async function choose(p,label,value){await p.getByLabel(label,{exact:true}).selectOption(value)}
async function firstOption(p,label){return p.getByLabel(label,{exact:true}).locator('option').nth(1).getAttribute('value')}
test('real product: durable HTTPS login, explicit vault grants, same-account restore and other user/tenant/receipt isolation',async t=>{
 const dirPath=fs.mkdtempSync(path.join(os.tmpdir(),'studio-id-product-'));let host;t.after(()=>{host?.close();fs.rmSync(dirPath,{recursive:true,force:true})});assert.ok(fs.existsSync(path.join(root,'index.html')),'Build Studio from current branch first')
 host=makeHost(dirPath);const red=await fixture(t,{tenantId:'fixture-red',durable:true,grantTtlMs:180000,hostFactory:host.factory}),blue=await fixture(t,{tenantId:'fixture-blue',durable:true,grantTtlMs:180000,hostFactory:host.factory})
 const home=path.join(dirPath,'home');fs.mkdirSync(home);for(const sub of ['.pki/nssdb','.local/share/pki/nssdb']){const db=path.join(home,sub);fs.mkdirSync(db,{recursive:true});execFileSync('certutil',['-N','--empty-password','-d','sql:'+db]);for(const [name,f] of [['red',red],['blue',blue]])execFileSync('certutil',['-A','-d','sql:'+db,'-n','Temporary '+name,'-t','C,,','-i',f.ca])}
 const browser=await chromium.launch({executablePath:process.env.STUDIO_TEST_CHROMIUM||'/usr/bin/chromium',headless:true,env:{...process.env,HOME:home,XDG_DATA_HOME:path.join(home,'.local/share'),XDG_CONFIG_HOME:path.join(home,'.config')},args:['--disable-background-networking','--disable-component-update']})
 const unexpected=[],errors=[],allowed=new Set([red.origin,red.site.issuer,blue.origin,blue.site.issuer])
 async function context(width){const c=await browser.newContext({viewport:{width,height:850}});await c.route('**/*',r=>{if(!allowed.has(new URL(r.request().url()).origin)){unexpected.push('non-fixture origin');return r.abort()}return r.continue()});const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));return {c,p}}
 try{
  const a=await context(1280),aBinding=await signIn(a.p,a.c,red)
  // Ordinary identity grant has neither private vault permissions nor media scopes.
  assert.equal((await read(a.p,project)).code,403);assert.equal((await read(a.p,asset)).code,403);assert.equal((await read(a.p,receipt)).code,403);assert.equal(host.mediaReads.length,0)
  host.grantProject(aBinding);assert.equal((await read(a.p,asset)).code,403);host.grantAsset(aBinding);assert.equal((await read(a.p,receipt)).code,403)
  await show(a.p,red,'drama');for(const [label,value] of Object.entries({'项目名称':title,'目标受众':'创作者','创作目标':'原创几何','角色 / 核心主体':'纸张','场景与环境':'桌面','导演专属补问':'两种图形','素材与授权说明':'自制合成','导演剧本':'第一镜，白纸。\n第二镜，折起。'}))await a.p.getByLabel(label,{exact:true}).fill(value)
  await click(a.p,'按本机规则拆分并预览镜头');await visible(a.p,'2 镜');a.p.once('dialog',d=>d.accept());await click(a.p,'确认镜头并创建一个本机视频项目');await visible(a.p,'我的账户工程');await click(a.p,'读取我的账户工程');await visible(a.p,'当前账户尚未保存工程');const pid=await firstOption(a.p,'待保存的本机工程');assert.ok(pid);await choose(a.p,'待保存的本机工程',pid);await click(a.p,'预检此次上传');assert.equal(host.mutations.length,0);await click(a.p,'确认保存到当前账户');await visible(a.p,'账户已确认保存：'+title+' · 第 1 版')
  await show(a.p,red,'assets');await click(a.p,'读取我的私有素材');await visible(a.p,'已读取本人素材目录');await a.p.getByLabel('待保存的素材文件',{exact:true}).setInputFiles({name:file,mimeType:'text/plain',buffer:Buffer.from(text)});assert.equal(host.mutations.length,1);await a.p.getByLabel('确认文件权利与上传',{exact:true}).check();await click(a.p,'确认上传此素材');await visible(a.p,'账户已确认保存：'+file)
  const ad=await dir(a.p,asset),pd=await dir(a.p,project),aid=ad.assets[0].id;assert.equal(pd.projects[0].id,pid);assert.equal(host.mutations.length,2)
  host.grantMedia(aBinding);await show(a.p,red,'tasks');await click(a.p,'读取可查回执的分组');await choose(a.p,'回执原创建分组','7');await a.p.getByLabel('已有操作号',{exact:true}).fill(op);await click(a.p,'手动查询原操作回执');await visible(a.p,'0.37500001 USD');assert.ok(!(await a.p.locator('body').innerText()).includes('private-synthetic-omit'))
  // Restart authority and service mounts. Login persists; old directory context cannot follow it.
  red.restartStore();assert.equal((await read(a.p,prof)).code,200);assert.equal((await read(a.p,asset+'/'+aid,ad.context)).code,409);assert.equal((await read(a.p,project+'/'+pid+'/versions/1',pd.context)).code,409)
  const a2=await context(390),a2Binding=await signIn(a2.p,a2.c,red);host.grantVault(a2Binding)
  await show(a2.p,red,'projects');await click(a2.p,'读取我的账户工程');await visible(a2.p,'已读取本人账户的工程索引');await choose(a2.p,'待恢复的账户工程',pid);await click(a2.p,'查看可恢复版本');await choose(a2.p,'待恢复版本','1');await click(a2.p,'恢复为新的本机副本');await visible(a2.p,'已把第 1 版恢复为单独的本机工程');assert.notEqual(await firstOption(a2.p,'待保存的本机工程'),pid)
  await show(a2.p,red,'assets');await click(a2.p,'读取我的私有素材');await visible(a2.p,file);await choose(a2.p,'选择账户素材',aid);await click(a2.p,'带入可编辑提示词');await a2.p.getByLabel('创作提示词',{exact:true}).waitFor();assert.equal(await a2.p.getByLabel('创作提示词',{exact:true}).inputValue(),text)
  assert.equal(host.mutations.length,2)
  // Explicitly switch A's desktop browser to account B: old account fetches fail;
  // B cannot see A's data even after independent vault/media permission.
  await logout(a.p,red);const before=host.mediaReads.length;assert.equal((await read(a.p,asset)).code,401);assert.equal((await read(a.p,project)).code,401);assert.equal((await read(a.p,receipt)).code,401);assert.equal(host.mediaReads.length,before);assert.equal((await read(a2.p,prof)).code,200)
  const b=await signIn(a.p,a.c,red,'B');host.grantVault(b);host.grantMedia(b);const bd=await dir(a.p,asset),bp=await dir(a.p,project);assert.deepEqual(bd.assets,[]);assert.deepEqual(bp.projects,[])
  assert.equal((await read(a.p,asset+'/'+aid,bd.context)).code,404);assert.equal((await read(a.p,project+'/'+pid+'/versions/1',bp.context)).code,404);assert.equal((await read(a.p,asset+'/'+aid,ad.context)).code,409)
  await show(a.p,red,'tasks');await click(a.p,'读取可查回执的分组');await choose(a.p,'回执原创建分组','7');await a.p.getByLabel('已有操作号',{exact:true}).fill(op);await click(a.p,'手动查询原操作回执');await visible(a.p,'不能证明没有产生费用');assert.ok(!(await a.p.locator('body').innerText()).includes('0.37500001 USD'))
  // Same synthetic subject under a different registered tenant and issuer: no vault or receipts cross.
  const z=await context(390),zb=await signIn(z.p,z.c,blue);assert.equal(zb.subject,aBinding.subject);host.grantVault(zb);host.grantMedia(zb);const zd=await dir(z.p,asset),zp=await dir(z.p,project);assert.deepEqual(zd.assets,[]);assert.deepEqual(zp.projects,[]);assert.equal((await read(z.p,asset+'/'+aid,zd.context)).code,404);assert.equal((await read(z.p,project+'/'+pid+'/versions/1',zp.context)).code,404);assert.equal((await read(z.p,receipt)).code,404)
  // A visible profile with a known session deadline must stop advertising a
  // connected account when that deadline passes, even if no navigation occurs.
  await a2.p.clock.install({time:new Date(Date.now())});await show(a2.p,red,'profile');await visible(a2.p,'Fixture A')
  const readsBeforeExpiry=host.profileReads.length;await a2.p.clock.fastForward(181000);await visible(a2.p,'本站会话已过期。')
  assert.ok(!(await a2.p.locator('body').innerText()).includes('21.123400 USD'));await a2.p.getByRole('link',{name:'前往本站登录'}).waitFor();assert.equal(host.profileReads.length,readsBeforeExpiry)
  assert.equal(host.mutations.length,2);assert.deepEqual(host.skips,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[])
 }finally{await browser.close()}
})
