'use strict'
// Cross-surface product journey. No real account, media provider, or remote storage.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createRequire}=require('node:module')
const {createProjectStore}=require('../web-project-store.cjs'),{createAssetStore}=require('../web-asset-store.cjs')
const {createWebAssetRoutes}=require('../web-asset-routes.cjs'),{createWebProjectRoutes}=require('../web-project-routes.cjs')
const {createSnapshot}=require('../web-vault-snapshot.cjs')
const {review,stageReviewed}=require('../web-vault-deletion-gate.cjs')
const name='自有纸张笔记.txt',body='原件与工程中的副本分开。纸面上有三道折痕。',title='资产生命周期验收'
function create(origin,dir){
 const site={environment:'b-test',region:'fixture',tenantId:'studio',issuer:'https://fixture.invalid',clientId:'fixture-web',webAssets:{registered:true},webProjects:{registered:true}}
 const expiresAt=Date.now()+900000;let generation=1
 const binding=()=>({...site,subject:'u_41',sessionRef:'fixture-vault-'+generation,generation:String(generation),expiresAt,scopes:['profile']})
 const permit=async b=>({binding:b,read:true,write:true}),adapter={resolveSession:async()=>({state:'authenticated',binding:binding()}),isSessionCurrent:async b=>b.generation===String(generation),authorizeProjects:permit,authorizeAssets:permit}
 const validator=path.join(dir,'project-schema.cjs');createRequire(require.resolve('vite'))('esbuild').buildSync({entryPoints:[path.resolve('src/studio/ProjectTransfer.ts')],platform:'node',target:'node22',format:'cjs',bundle:true,outfile:validator,logLevel:'silent'})
 const validateArchive=require(validator).readProjectArchive,source=path.join(dir,'private.sqlite'),restore=path.join(dir,'restore-after-delete')
 let a,p,ar,pr
 function mount(filename){a=createAssetStore({filename});p=createProjectStore({filename,validateArchive});ar=createWebAssetRoutes({origin,sites:[site],adapter,store:a});pr=createWebProjectRoutes({origin,sites:[site],adapter,store:p})}
 function close(){a?.close();p?.close();a=p=null}mount(source);fs.writeFileSync(path.join(dir,name),body)
 const v={dir,mutations:[],reads:[],close,routes:(req,res)=>(req.url.startsWith('/studio/api/assets')?ar:pr)(req,res),
  async beforeDelete(){const m=await createSnapshot(source,path.join(dir,'before-delete'));assert.equal(m.counts.studio_asset_v1,1);assert.equal(m.counts.studio_asset_removed_v1,0);assert.equal(m.counts.studio_project_versions_v1,1)},
  async afterDelete(){const m=await createSnapshot(source,path.join(dir,'after-delete'));assert.deepEqual({...m.counts},{studio_asset_removed_v1:1,studio_asset_v1:0,studio_project_versions_v1:1});const ref=path.join(dir,'deletion-cutoff');await createSnapshot(source,ref);const old=path.join(dir,'before-delete');assert.deepEqual(await review(old,ref),{knownDeletions:1,missingMarkers:1,visibleDeletedOriginals:1,matched:false});await assert.rejects(()=>stageReviewed(old,ref,path.join(dir,'must-remain-absent'),true));assert(!fs.existsSync(path.join(dir,'must-remain-absent')));await stageReviewed(path.join(dir,'after-delete'),ref,restore,true);assert(fs.existsSync(path.join(restore,'deletion-review.json')))},
  newSession(){close();generation++;mount(path.join(restore,'studio-vault.sqlite'))},
  verify(){assert.equal(a.list(binding()).used,0);assert.throws(()=>a.read(binding(),v.assetId),e=>e.status===404);assert.throws(()=>a.save(binding(),v.assetId,name,'text/plain',Buffer.from(body)),e=>e.status===409&&e.state==='removed-file')
  const archive=validateArchive(p.read(binding(),v.projectId,1));assert.equal(archive.works.length,1);assert.equal(archive.works[0].source,body);assert(archive.project.stages.some(s=>s.workIds.includes(archive.works[0].id)));assert.equal(new Set([v.workId,archive.works[0].id,v.restoredWorkId,v.assetId]).size,4,'independent originals, archive and restored local work must not reuse identifiers')}
 };return v
}
async function exercise({js,t,click,input,select,page,vault:v,until,target,width,shot,widthCheck,out}){
 const option=label=>until(()=>js('document.querySelector('+JSON.stringify('select[aria-label="'+label+'"] option:nth-child(2)')+')?.value'),'choice '+label)
 // Slow/cold Windows mounts the shell after Page.navigate resolves. Wait for the actual entry before using its navigation.
 await t('我的私有素材');await until(()=>js('!!document.querySelector(".kw-assets")'),'asset route mounted')
 if(width===1280){
  await page('projects');await input('[aria-label=项目名称]',title);await click('创建项目');await t(title)
  await page('assets');await click('读取我的私有素材');await t('0 / 160 个文件')
  const doc=await target.cmd('DOM.getDocument'),field=await target.cmd('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'[aria-label=待保存的素材文件]'});await target.cmd('DOM.setFileInputFiles',{nodeId:field.nodeId,files:[path.join(v.dir,name)]})
  await t('原文件可能包含');await js('document.querySelector("[aria-label=确认文件权利与上传]").click()');await click('确认上传此素材');await t('账户已确认保存：'+name);v.assetId=await option('选择账户素材')
  await click('复制到本机作品库');v.projectId=await option('副本关联的本机工程');await select('副本关联的本机工程',v.projectId);await select('副本关联的工程阶段',await option('副本关联的工程阶段'));await click('确认保存独立本机副本');await t('已保存独立本机作品，并关联');v.workId=await option('本机可归档作品')
  await page('projects');await click('读取我的账户工程');await select('待保存的本机工程',v.projectId);await click('预检此次上传');await t('仅完成本机预检');await click('确认保存到当前账户');await t('账户已确认保存：'+title+' · 第 1 版');await v.beforeDelete()
  await page('assets');await click('读取我的私有素材');await select('选择账户素材',v.assetId);await click('移除账户文件');await click('确认永久移除此素材');await t('已移除所选账户文件');await t('0 / 160 个文件');await widthCheck();await shot('1280-vault-chain-removed');await v.afterDelete()
 }else{
  await click('读取我的私有素材');await t('0 / 160 个文件');assert.equal(await js('document.querySelector("[aria-label=选择账户素材]").options.length'),1)
  await page('projects');await click('读取我的账户工程');await t('已读取本人账户的工程索引');assert.equal(await js('document.querySelector("[aria-label=待保存的本机工程]").options.length'),1)
  await select('待恢复的账户工程',v.projectId);await click('查看可恢复版本');await select('待恢复版本','1');await click('恢复为新的本机副本');await t('已把第 1 版恢复为单独的本机工程')
  const restoredId=await option('待保存的本机工程');assert.notEqual(restoredId,v.projectId)
  await until(()=>js('!!document.querySelector(".ks-project-list-item")'),'restored project');await js('document.querySelector(".ks-project-list-item").click()');await t('素材引用 · 1 项');await widthCheck();await shot('390-vault-chain-restored')
  await page('assets');await click('读取我的私有素材');await t('0 / 160 个文件');const restoredWork=await option('本机可归档作品');v.restoredWorkId=restoredWork;assert.notEqual(restoredWork,v.workId);await click('导出');const exported=await until(()=>fs.readdirSync(out).find(n=>n.endsWith('.txt')),'restored local text download');assert.deepEqual(fs.readFileSync(path.join(out,exported)),Buffer.from(body))
  await select('本机可归档作品',restoredWork);await input('[aria-label=作品归档文件名]','只在本机预检.txt');await click('预检此作品文件');await t('已准备文件')
  assert.equal(v.mutations.length,3,'restoring a distinct local copy must not restore remote asset, upload or mutate the archive');assert.deepEqual(v.mutations,['PUT /studio/api/assets/'+v.assetId,'PUT /studio/api/projects/'+v.projectId,'DELETE /studio/api/assets/'+v.assetId]);v.verify()
 }
}
module.exports={create,exercise}
