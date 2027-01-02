'use strict'
const assert=require('node:assert/strict')
async function exercise({js,t,click,input,page,shot,widthCheck,width,vault,until}){
 const started=vault.binaryReads.length;await t('我的私有素材');await click('读取我的私有素材');await click('筛选素材类型：视频');await click('选择文件：纯色静音.mp4')
 assert.equal(vault.binaryReads.length,started);await click('在本机做镜头观察');await t('仅本次观察使用账户原文件');assert.equal(vault.binaryReads.length,started+1)
 const checked='document.querySelector(".kw-private-study input[type=checkbox]")',isDisabled='Array.from(document.querySelectorAll(".kw-private-study button")).find(e=>e.innerText==="读取四个采样帧").disabled'
 assert(await js(isDisabled));assert(!await js('document.querySelector(".kw-private-study input[type=file]")'),'no manual file re-upload')
 await js(checked+'.click()');await click('读取四个采样帧');await t('已在浏览器中选取 4 个时间点');assert.equal(await js('Array.from(document.querySelectorAll(".kw-private-study .kw-frames img")).filter(e=>e.naturalWidth===160).length'),4)
 assert.equal(vault.binaryReads.length,started+1);await widthCheck();await js('document.querySelector(".kw-private-study .kw-frames").scrollIntoView({block:"center"})');await shot(width+'-private-clip-study')
 if(width===1280){
  await input('textarea[aria-label="镜头 1 的观察笔记"]','自有片段观察：青色桌面保持静止。');await click('带入创作台草稿');await until(()=>js('document.querySelector("[aria-label=创作提示词]")?.value.includes("青色桌面保持静止")'),'actual creator received notes');await page('assets');await t('我的私有素材');assert(!await js('document.querySelector(".kw-private-study")'));assert(!await js('document.querySelector("button[aria-label^=使用素材]")'))
 }else{
  await js(checked+'.click()');assert(!await js('document.querySelector(".kw-private-study .kw-frames img")'));assert(await js(isDisabled));await click('关闭本次片段观察');assert(!await js('document.querySelector(".kw-private-study")'))
 }
 assert.equal(vault.binaryReads.length,started+1);assert.equal(vault.mutations.length,0)
}
module.exports={exercise}
