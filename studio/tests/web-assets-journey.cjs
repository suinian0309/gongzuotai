'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),z=require('node:zlib')
const {createWebAssetRoutes}=require('../web-asset-routes.cjs'),{createAssetStore}=require('../web-asset-store.cjs')
// Draw a single original solid pixel. No downloaded image or media fixture.
function pixel(){const chunk=(t,data)=>{const tag=Buffer.from(t),len=Buffer.alloc(4),sum=Buffer.alloc(4);len.writeUInt32BE(data.length);let crc=-1;for(const b of Buffer.concat([tag,data])){crc^=b;for(let k=0;k<8;k++)crc=crc>>>1^(crc&1?0xedb88320:0)}sum.writeUInt32BE((crc^-1)>>>0);return Buffer.concat([len,tag,data,sum])};const h=Buffer.alloc(13);h.writeUInt32BE(1,0);h.writeUInt32BE(1,4);h[8]=8;h[9]=6;return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',h),chunk('IDAT',z.deflateSync(Buffer.from([0,90,170,190,255]))),chunk('IEND',Buffer.alloc(0))])}
const title='自制素材样本.txt',art='studio-owned-pixel.png',brief='一张浅蓝的纸片在书桌上展开。'
function create(origin,dir){
 const store=createAssetStore({filename:path.join(dir,'synthetic-assets.db')});let g=1;const expiresAt=Date.now()+900000
 const site={environment:'b-test',region:'fixture',tenantId:'studio',issuer:'https://fixture.invalid',clientId:'fixture-web',webAssets:{registered:true}}
 const binding=()=>({...site,subject:'u_1',sessionRef:'test-'+g,generation:String(g),expiresAt,scopes:['profile']})
 fs.writeFileSync(path.join(dir,title),brief);fs.writeFileSync(path.join(dir,art),pixel())
 return {dir,mutations:[],close:()=>store.close(),newSession:()=>g++,routes:createWebAssetRoutes({origin,sites:[site],store,adapter:{resolveSession:async()=>({state:'authenticated',binding:binding()}),isSessionCurrent:async b=>b.generation===String(g),authorizeAssets:async b=>({binding:b,read:true,write:true})}})}
}
async function exercise({js,t,click,select,page,shot,widthCheck,width,vault,until,target,out}){
 await t('我的私有素材');await click('读取我的私有素材');await t('已读取本人素材目录')
 const choose=async name=>{const id=await until(()=>js('Array.from(document.querySelector("[aria-label=选择账户素材]").options).find(e=>e.text.includes('+JSON.stringify(name)+'))?.value'),name);await select('选择账户素材',id)}
 if(width===1280){
  const upload=async(name)=>{const n=vault.mutations.length,doc=await target.cmd('DOM.getDocument'),field=await target.cmd('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'[aria-label=待保存的素材文件]'});await target.cmd('DOM.setFileInputFiles',{nodeId:field.nodeId,files:[path.join(vault.dir,name)]});await t('原文件可能包含');assert.equal(vault.mutations.length,n);assert(await js('Array.from(document.querySelectorAll("button")).find(e=>e.innerText==="确认上传此素材").disabled'))
  await js('document.querySelector("[aria-label=确认文件权利与上传]").click()');await click('确认上传此素材');await t('账户已确认保存：'+name);assert.equal(vault.mutations.length,n+1)}
  await upload(title);await upload(art);await t('2 / 160 个文件');await widthCheck();await shot('1280-private-assets')
 }else{
  await t('2 / 160 个文件');await choose(art);await click('下载原文件');await t('已将原始文件交给浏览器下载')
  await until(()=>fs.existsSync(path.join(out,art)),'restored asset browser download');assert.deepEqual(fs.readFileSync(path.join(out,art)),fs.readFileSync(path.join(vault.dir,art)),'exact original pixel restored in fresh browser')
  await choose(title);await click('带入可编辑提示词');await until(()=>js('document.querySelector("[aria-label=创作提示词]")?.value==='+JSON.stringify(brief)),'original text inside real creator')
  await page('assets');await click('读取我的私有素材');await choose(art);await click('移除账户文件');await click('保留此素材');assert.equal(vault.mutations.length,2)
  await click('移除账户文件');await click('确认永久移除此素材');await t('已移除所选账户文件');await t('1 / 160 个文件');await widthCheck();await shot('390-private-assets')
 }
}
module.exports={create,exercise}
