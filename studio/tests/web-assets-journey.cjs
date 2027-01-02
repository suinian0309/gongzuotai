'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),z=require('node:zlib')
const {createWebAssetRoutes}=require('../web-asset-routes.cjs'),{createAssetStore}=require('../web-asset-store.cjs')
// Draw a single original solid pixel. No downloaded image or media fixture.
function pixel(){const chunk=(t,data)=>{const tag=Buffer.from(t),len=Buffer.alloc(4),sum=Buffer.alloc(4);len.writeUInt32BE(data.length);let crc=-1;for(const b of Buffer.concat([tag,data])){crc^=b;for(let k=0;k<8;k++)crc=crc>>>1^(crc&1?0xedb88320:0)}sum.writeUInt32BE((crc^-1)>>>0);return Buffer.concat([len,tag,data,sum])};const h=Buffer.alloc(13);h.writeUInt32BE(1,0);h.writeUInt32BE(1,4);h[8]=8;h[9]=6;return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',h),chunk('IDAT',z.deflateSync(Buffer.from([0,90,170,190,255]))),chunk('IEND',Buffer.alloc(0))])}
const title='自制素材样本.txt',art='studio-owned-pixel.png',brief='一张浅蓝的纸片在书桌上展开。'
function create(origin,dir,shelf=false,study=false){
 const store=createAssetStore({filename:path.join(dir,'synthetic-assets.db'),...(shelf?{maxFiles:9}:{})});let g=1;const expiresAt=Date.now()+900000
 const site={environment:'b-test',region:'fixture',tenantId:'studio',issuer:'https://fixture.invalid',clientId:'fixture-web',webAssets:{registered:true}}
 const binding=()=>({...site,subject:'u_1',sessionRef:'test-'+g,generation:String(g),expiresAt,scopes:['profile']})
 fs.writeFileSync(path.join(dir,title),brief);fs.writeFileSync(path.join(dir,art),pixel())
 if(shelf)require('./web-private-asset-shelf.cjs').seed({store,b:binding(),dir,pixel,study});return {dir,binaryReads:[],mutations:[],close:()=>store.close(),newSession:()=>g++,routes:createWebAssetRoutes({origin,sites:[site],store,adapter:{resolveSession:async()=>({state:'authenticated',binding:binding()}),isSessionCurrent:async b=>b.generation===String(g),authorizeAssets:async b=>({binding:b,read:true,write:true})}})}
}
async function exercise(args){const {js,t,click,input,select,page,shot,widthCheck,width,vault,until,target,out,exchange,reload}=args;if(args.pack)return require('./web-private-assets-export.cjs').exercise(args);if(args.study)return require('./web-private-clip-study.cjs').exercise(args);if(args.shelf)return require('./web-private-asset-shelf.cjs').exercise(args)
 await t('我的私有素材');await click('读取我的私有素材');await t('已读取本人素材目录')
 const choose=async name=>{const id=await until(()=>js('Array.from(document.querySelector("[aria-label=选择账户素材]").options).find(e=>e.text.includes('+JSON.stringify(name)+'))?.value'),name);await select('选择账户素材',id)}
 if(width===1280){
  const upload=async(name)=>{const n=vault.mutations.length,doc=await target.cmd('DOM.getDocument'),field=await target.cmd('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'[aria-label=待保存的素材文件]'});await target.cmd('DOM.setFileInputFiles',{nodeId:field.nodeId,files:[path.join(vault.dir,name)]});await t('原文件可能包含');assert.equal(vault.mutations.length,n);assert(await js('Array.from(document.querySelectorAll("button")).find(e=>e.innerText==="确认上传此素材").disabled'))
  await js('document.querySelector("[aria-label=确认文件权利与上传]").click()');await click('确认上传此素材');await t('账户已确认保存：'+name);assert.equal(vault.mutations.length,n+1)}
  await upload(title);await upload(art);await t('2 / 160 个文件');await widthCheck();await js('document.querySelector(".kw-assets").scrollIntoView({block:"start"})');await shot('1280-private-assets')
 }else{
  await t('2 / 160 个文件');await choose(art);await click('下载原文件');await t('已将原始文件交给浏览器下载')
  await until(()=>fs.existsSync(path.join(out,art)),'restored asset browser download');assert.deepEqual(fs.readFileSync(path.join(out,art)),fs.readFileSync(path.join(vault.dir,art)),'exact original pixel restored in fresh browser')
  if(exchange){
   await page('projects');await input('[aria-label=项目名称]','私有素材合成项目');await click('创建项目');await t('私有素材合成项目')
   await page('assets');await click('读取我的私有素材');await choose(art);await click('复制到本机作品库')
   const option=async label=>until(()=>js('document.querySelector("select[aria-label='+label+'] option:nth-child(2)")?.value'),'local choice '+label)
   const project=await option('副本关联的本机工程');await select('副本关联的本机工程',project);await select('副本关联的工程阶段',await option('副本关联的工程阶段'))
   await click('确认保存独立本机副本');await t('已保存独立本机作品，并关联到所选工程阶段');assert.equal(vault.mutations.length,2)
   await reload();await t('本地作品库');await until(()=>js('!!document.querySelector("button[aria-label^=使用素材]")'),'persistent local image');await page('projects');await until(()=>js('!!document.querySelector(".ks-project-list-item")'),'restored project');await js('document.querySelector(".ks-project-list-item").click()');await t('素材引用 · 1 项')
   await page('create');await click('引用本机素材');const local=await option('选择本机参考素材');await select('选择本机参考素材',local);await js('document.querySelector(".kc-wc-reference-permission input").click()');await click('插入 @编号');await t('仅本机参考，未上传')
   await page('assets');await click('读取我的私有素材');await select('本机可归档作品',local);await input('[aria-label=作品归档文件名]','工坊参考副本.png');await click('预检此作品文件');await t('已准备文件');assert.equal(vault.mutations.length,2)
   await js('document.querySelector("[aria-label=确认文件权利与上传]").click()');await click('确认上传此素材');await t('账户已确认保存：工坊参考副本.png');assert.equal(vault.mutations.length,3)
   await click('下载原文件');await until(()=>fs.existsSync(path.join(out,'工坊参考副本.png')),'archived workshop copy download')
   const src=await js('document.querySelector(".ks-material-thumb img").getAttribute("src")');assert.deepEqual(fs.readFileSync(path.join(out,'工坊参考副本.png')),Buffer.from(src.split(',')[1],'base64'),'copied artwork persisted exactly as the independent local editable version')
   await js('document.querySelector(".kw-assets").scrollIntoView({block:"start"})');await shot('390-assets-workshop-archive')
  }
  await choose(title);await click('带入可编辑提示词');await until(()=>js('document.querySelector("[aria-label=创作提示词]")?.value==='+JSON.stringify(brief)),'original text inside real creator')
  await page('assets');await click('读取我的私有素材');await choose(art);await click('移除账户文件');await click('保留此素材');assert.equal(vault.mutations.length,exchange?3:2)
  await click('移除账户文件');await click('确认永久移除此素材');await t('已移除所选账户文件');await t((exchange?'2':'1')+' / 160 个文件');await widthCheck();if(exchange){assert(await js('!!document.querySelector(".ks-material-thumb img")'),'explicit online removal did not remove private local copy');await click('刷新私有素材');await t('2 / 160 个文件');await choose('工坊参考副本.png')}await js('document.querySelector(".kw-assets").scrollIntoView({block:"start"})');await shot('390-private-assets')
 }
}
module.exports={create,exercise}
