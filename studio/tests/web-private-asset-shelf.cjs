'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto'),{spawnSync}=require('node:child_process')
const video='纯色静音.mp4',textName='自有脚本-07.txt'
function seed({store,b,dir,pixel,study=false}){
 for(let n=1;n<=7;n++){const name='自有脚本-'+String(n).padStart(2,'0')+'.txt';store.save(b,randomUUID(),name,'text/plain',Buffer.from(n===7?'合成脚本：'+('纸'.repeat(2600)):'纸 '+n))}
 store.save(b,randomUUID(),'自有像素.png','image/png',pixel())
 const file=path.join(dir,'owned-solid.mp4'),ff=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=teal:s=160x90:r=12','-t',study?'6':'1','-an','-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-movflags','+faststart',file],{windowsHide:true});assert.equal(ff.status,0,'create owned silent clip');store.save(b,randomUUID(),video,'video/mp4',fs.readFileSync(file))
}
async function exercise({js,t,click,input,select,width,shot,widthCheck,vault,until,target}){
 const root='.kw-private-shelf',get=()=>vault.binaryReads.length,prior=get()
 await t('我的私有素材');await click('读取我的私有素材');await t('9 / 9 个文件');assert.equal(get(),prior);assert(await js('document.querySelector("progress[aria-label=当前私有素材空间占用]").value>0'))
 if(width===1280){const doc=await target.cmd('DOM.getDocument'),field=await target.cmd('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'[aria-label=待保存的素材文件]'});await target.cmd('DOM.setFileInputFiles',{nodeId:field.nodeId,files:[path.join(vault.dir,'自制素材样本.txt')]});await t('当前目录的文件数已满');await js('document.querySelector("[aria-label=确认文件权利与上传]").click()');assert(await js('Array.from(document.querySelectorAll("button")).find(e=>e.innerText==="确认上传此素材").disabled'));await click('取消选择');assert.equal(vault.mutations.length,0)}
 await until(()=>js('document.querySelectorAll(".kw-private-list button").length===6'),'six metadata rows')
 await click('下一页');assert.equal(await js('document.querySelectorAll(".kw-private-list button").length'),3);await click('上一页');await select('账户素材排序','文件名称');await select('账户素材排序','最大文件')
 await input('[aria-label=搜索账户素材]','NO-SUCH-FIXTURE');await t('没有符合筛选条件的素材');await input('[aria-label=搜索账户素材]','');await click('筛选素材类型：文本');await click('选择文件：'+textName);assert.equal(get(),prior,'search/select/page did not read file contents')
 await click('只读预览所选文件');await t('只展示开头');assert.equal(await js('Array.from(document.querySelector(".kw-private-preview pre").textContent).length'),2000);assert.equal(get(),prior+1);await click('关闭预览');assert(!await js('document.querySelector(".kw-private-preview")'))
 await click('筛选素材类型：图片');await click('选择文件：自有像素.png');await click('只读预览所选文件');await until(()=>js('document.querySelector(".kw-private-preview img")?.naturalWidth===1'),'decoded original image preview');assert.equal(get(),prior+2)
 const old=await js('document.querySelector(".kw-private-preview img").src');assert(old.startsWith('blob:'));await js('(()=>{window.privateRevoked=[];const old=URL.revokeObjectURL.bind(URL);URL.revokeObjectURL=u=>{window.privateRevoked.push(u);old(u)}})()');await click('筛选素材类型：视频');assert(await js('window.privateRevoked.includes('+JSON.stringify(old)+')'),'preview object URL released when selection changes');assert(!await js('document.querySelector(".kw-private-preview")'));await click('选择文件：'+video);await click('只读预览所选文件')
 await until(()=>js('document.querySelector(".kw-private-preview video")?.readyState>=1'),'owned MP4 loaded metadata');assert(await js('document.querySelector(".kw-private-preview video").paused'));assert(await js('document.querySelector(".kw-private-preview video").controls'));assert.equal(get(),prior+3)
 await js('document.querySelector("'+root+'").scrollIntoView({block:"start"})');await widthCheck();await shot(width+'-private-media-shelf')
 await click('隐藏账户素材');assert(!await js('document.querySelector(".kw-private-preview")'));assert(!await js('document.body.innerText.includes("'+textName+'")'));assert.equal(vault.mutations.length,0)
}
module.exports={seed,exercise}
