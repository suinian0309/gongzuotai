'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process')
async function exercise({js,t,click,select,shot,widthCheck,width,vault,until,out}){
 const prior=vault.binaryReads.length;await t('我的私有素材');await click('读取我的私有素材');await t('9 / 9 个文件')
 await js('document.querySelector(".kw-private-export summary").click()');const add=async name=>{const id=await until(()=>js('Array.from(document.querySelector("[aria-label=待导出的账户文件]").options).find(x=>x.text.includes('+JSON.stringify(name)+'))?.value'),name);await select('待导出的账户文件',id);await click('加入导出清单')}
 await add('自有脚本-01.txt');await add('自有像素.png');await click('预检导出清单');await t('预检：2 项');assert.equal(vault.binaryReads.length,prior);await click('暂不导出');await t('已取消确认');assert.equal(vault.binaryReads.length,prior)
 await click('预检导出清单');await js('document.querySelector(".kw-private-export").scrollIntoView({block:"center"})');await widthCheck();await shot(width+'-private-asset-export')
 const expectedFile=path.join(out,'Studio-private-assets.zip');if(width===1280){let release;vault.holdRead=new Promise(ok=>release=ok);await click('确认读取并下载 ZIP');await until(()=>vault.binaryReads.length===prior+1,'first read started');await click('停止此次导出');await t('已停止本次导出');release();assert(!fs.existsSync(expectedFile));await click('预检导出清单')}else vault.changeAfterOne=true
 await click('确认读取并下载 ZIP')
 if(width===1280){
  await t('已将 2 个已核对原文件的 ZIP 交给浏览器下载');await until(()=>fs.existsSync(expectedFile),'complete ZIP')
  const script='import sys,zipfile,json,pathlib; p=pathlib.Path(sys.argv[1]); z=zipfile.ZipFile(p); assert z.testzip() is None; assert z.namelist()==["files/01.txt","files/02.png","manifest.json"]; m=json.loads(z.read("manifest.json")); assert list(m)==["format","version","files"]; assert [x["originalName"] for x in m["files"]]==["自有脚本-01.txt","自有像素.png"]; assert all(set(x)=={"path","originalName","mime","bytes"} for x in m["files"]); assert z.read("files/01.txt").decode()=="纸 1"; assert z.read("files/02.png")==pathlib.Path(sys.argv[2]).read_bytes(); assert all(len(z.read(x["path"]))==x["bytes"] for x in m["files"])'
  const args=['-c',script,expectedFile,path.join(vault.dir,'studio-owned-pixel.png')];const cmd=process.platform==='win32'?'python':'python3';let result=spawnSync(cmd,args,{windowsHide:true,encoding:'utf8'});if(result.error?.code==='ENOENT'&&process.platform==='win32')result=spawnSync('py',['-3',...args],{windowsHide:true,encoding:'utf8'});assert.equal(result.status,0,'independent Python zipfile byte+manifest verification: '+result.stderr)
 }else{await t('素材或账户已变化');assert.equal(fs.readdirSync(out).filter(n=>/\.zip$|\.crdownload$/.test(n)).length,1,'no second or partial download after binding change');assert(!await js('document.querySelector(".kw-private-export")'),'old catalogue revoked')}
 assert.equal(vault.binaryReads.length,prior+(width===1280?3:2));assert.equal(vault.mutations.length,0)
}
module.exports={exercise}
