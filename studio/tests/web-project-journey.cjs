'use strict'
const path=require('node:path'),assert=require('node:assert/strict'),{createRequire}=require('node:module')
const {createProjectStore}=require('../web-project-store.cjs'),{createWebProjectRoutes}=require('../web-project-routes.cjs')
const esbuild=createRequire(require.resolve('vite'))('esbuild'),title='合成分镜：云雀纸张'
function create(origin,dir){
 const file=path.join(dir,'archivetest.cjs');esbuild.buildSync({entryPoints:[path.resolve('src/studio/ProjectTransfer.ts')],platform:'node',target:'node22',format:'cjs',bundle:true,outfile:file,logLevel:'silent'})
 const store=createProjectStore({filename:path.join(dir,'synthetic-projects.db'),validateArchive:require(file).readProjectArchive})
 const site={environment:'b-test',region:'fixture',tenantId:'studio',issuer:'https://fixture.invalid',clientId:'fixture-web',webProjects:{registered:true}}
 let generation=1;const expiresAt=Date.now()+900000,binding=()=>({...site,subject:'u_1',sessionRef:'test-'+generation,generation:String(generation),expiresAt,scopes:['profile']})
 return {mutations:[],close:()=>store.close(),newSession:()=>generation++,routes:createWebProjectRoutes({origin,sites:[site],store,adapter:{
  async resolveSession(){return {state:'authenticated',binding:binding()}},async isSessionCurrent(b){return b.generation===String(generation)},async authorizeProjects(b){return {binding:b,read:true,write:true}}
 }})}
}
async function exercise({js,t,click,input,select,shot,widthCheck,width,vault,until,reload}){
 const option=async label=>until(()=>js('document.querySelector("select[aria-label='+label+'] option:nth-child(2)")?.value'),'option '+label)
 if(width===1280){
  await t('导演');const field=(k,v)=>input('[aria-label="'+k+'"]',v)
  await field('项目名称',title);await field('目标受众','创作者');await field('创作目标','双镜头');await field('角色 / 核心主体','纸张');await field('场景与环境','桌面');await field('导演专属补问','图形展示');await field('素材与授权说明','自有合成');await field('导演剧本','第一镜，白纸。\n第二镜，折起。');await click('按本机规则拆分并预览镜头');await t('2 镜');await click('确认镜头并创建一个本机视频项目');await t('我的账户工程')
  assert.equal(vault.mutations.length,0);await click('读取我的账户工程');await t('当前账户尚未保存工程')
  const id=await option('待保存的本机工程');await select('待保存的本机工程',id);await click('预检此次上传');await t('仅完成本机预检');assert.equal(vault.mutations.length,0,'preview is local')
  await click('确认保存到当前账户');await t('账户已确认保存：'+title+' · 第 1 版');assert.deepEqual(vault.mutations,['PUT /studio/api/projects/'+id]);vault.id=id
 }else{
  await t('我的账户工程');await click('读取我的账户工程');await t('已读取本人账户的工程索引')
  assert.equal(await js('document.querySelector("[aria-label=待保存的本机工程]").options.length'),1,'fresh separate browser context has no local projects')
  await select('待恢复的账户工程',vault.id);await click('查看可恢复版本');await select('待恢复版本','1');assert.equal(vault.mutations.length,1)
  await click('恢复为新的本机副本');await t('已把第 1 版恢复为单独的本机工程')
  const imported=await option('待保存的本机工程');assert.notEqual(imported,vault.id,'private remote version was copied without local ID collision')
  await click('专业编辑器');await t('视频分镜编辑器');await until(()=>js('document.body.innerText.includes("白纸")||Array.from(document.querySelectorAll("textarea,input")).some(e=>e.value.includes("白纸"))'),'restored original first shot in editable surface');await reload();await t('我的账户工程');await t(title);assert(!await js('document.querySelector("[aria-label=待恢复的账户工程]")'),'reloaded local project without reading remote directory')
 }
 await widthCheck();await shot(width+'-account-project')
}
module.exports={create,exercise}
