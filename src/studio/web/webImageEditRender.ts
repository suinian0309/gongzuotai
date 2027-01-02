import {inspectRasterBytes} from '../editors/graphicRaster'
import {detectMaterialMime,materialSource,maxMaterialBytes} from '../materials'
import type {Work} from '../workspace'
import {editFileName,imageEditLimits,orientedCrop,validCrop,validOutput,type ImageRevision,type ImageSize} from './webImageEditModel'
export type ImageOutputMime='image/png'|'image/webp'
export type LocalImageOriginal={file:File;image:HTMLImageElement;url:string;size:ImageSize;mime:'image/png'|'image/jpeg'|'image/webp';close:()=>void}
function assertStaticPng(bytes:Uint8Array){
 let endSeen=false
 for(let p=8;p+12<=bytes.length;){const len=new DataView(bytes.buffer,bytes.byteOffset+p,4).getUint32(0),type=String.fromCharCode(...bytes.subarray(p+4,p+8)),end=p+12+len
  if(end>bytes.length||end<=p)throw Error('PNG 数据区损坏')
  if(type==='acTL'||type==='fcTL'||type==='fdAT')throw Error('暂不支持动画 PNG，请选取静态图片。')
  if(type==='IEND'){endSeen=true;break}p=end
 }
 if(!endSeen)throw Error('PNG 数据不完整')
}
function assertStaticWebp(bytes:Uint8Array){
 for(let p=12;p+8<=bytes.length;){const len=new DataView(bytes.buffer,bytes.byteOffset+p+4,4).getUint32(0,true),type=String.fromCharCode(...bytes.subarray(p,p+4)),end=p+8+len
  if(end>bytes.length||end<=p)throw Error('WebP 数据区损坏')
  if(type==='ANIM'||type==='ANMF'||type==='VP8X'&&len===10&&(bytes[p+8]&2))throw Error('暂不支持动画 WebP，请选取静态图片。')
  p=end+(len&1)
 }
}
function wait<T>(promise:Promise<T>,signal:AbortSignal):Promise<T>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){void promise.catch(()=>{});reject(Error('已取消'));return}
  const done=()=>{clearTimeout(timer);signal.removeEventListener('abort',cancel)}
  const cancel=()=>{done();reject(Error('已取消'))},timer=setTimeout(()=>{done();reject(Error('本机图像处理超时，请重试'))},15000)
  signal.addEventListener('abort',cancel,{once:true})
  promise.then(v=>{done();resolve(v)},e=>{done();reject(e)})
 })
}
export async function loadLocalImage(file:File,signal:AbortSignal):Promise<LocalImageOriginal>{
 if(file.size<12||file.size>imageEditLimits.inputBytes)throw Error('请选择 16 MiB 内的静态 PNG、JPEG 或 WebP。')
 const bytes=new Uint8Array(await file.arrayBuffer()),mime=detectMaterialMime(bytes)
 if(!mime||file.type&&file.type!==mime)throw Error('图片实际格式不受支持，或与声明格式不符。')
 if(mime==='image/png')assertStaticPng(bytes)
 if(mime==='image/webp')assertStaticWebp(bytes)
 const head=inspectRasterBytes(bytes,mime,imageEditLimits.inputPixels)
 if(signal.aborted)throw Error('已取消')
 // Only a user-selected local object URL; no remote image, SVG or fetched source.
 const url=URL.createObjectURL(new Blob([file],{type:mime})),image=new Image()
 const close=()=>{image.removeAttribute('src');URL.revokeObjectURL(url)}
 try{
  image.src=url;await wait(image.decode(),signal)
  const width=image.naturalWidth,height=image.naturalHeight
  // JPEG EXIF display orientation may swap the measured dimensions. Edit in
  // browser display coordinates and still require the same bounded raster.
  if(!width||!height||width*height>imageEditLimits.inputPixels||!((width===head.width&&height===head.height)||(mime==='image/jpeg'&&width===head.height&&height===head.width)))throw Error('真实解码尺寸与文件头不一致')
  return {file,image,url,size:{width,height},mime,close}
 }catch(e){close();throw e}
}
export function paintImageRevision(canvas:HTMLCanvasElement,original:Pick<LocalImageOriginal,'image'|'size'>,edit:ImageRevision,size=edit.size){
 if(!validCrop(edit.crop,original.size)||!validOutput(edit.size)||!validOutput(size))throw Error('本地图像参数不合法')
 canvas.width=size.width;canvas.height=size.height
 const ctx=canvas.getContext('2d',{alpha:true})
 if(!ctx)throw Error('当前设备不支持 Canvas 图像编辑')
 const c=edit.crop,shape=orientedCrop(c,edit.rotation)
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high'
 ctx.translate(size.width/2,size.height/2)
 ctx.scale((edit.flipX?-1:1)*size.width/shape.width,(edit.flipY?-1:1)*size.height/shape.height)
 ctx.rotate(edit.rotation*Math.PI/2)
 ctx.drawImage(original.image,c.x,c.y,c.width,c.height,-c.width/2,-c.height/2,c.width,c.height)
 ctx.setTransform(1,0,0,1,0,0)
}
export async function encodeImageRevision(original:LocalImageOriginal,edit:ImageRevision,mime:ImageOutputMime,quality:number,signal:AbortSignal):Promise<Blob>{
 if(mime!=='image/png'&&mime!=='image/webp')throw Error('请选择 PNG 或 WebP 导出')
 if(!Number.isFinite(quality)||quality<.1||quality>1)throw Error('压缩质量不合法')
 const canvas=document.createElement('canvas')
 try{
  paintImageRevision(canvas,original,edit)
  const blob=await wait(new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b&&b.size&&b.type===mime?resolve(b):reject(Error('浏览器未能按所选格式编码，未替换为其他格式。')),mime,quality)),signal)
  if(blob.size>imageEditLimits.outputBytes)throw Error('输出超过 16 MiB 请缩小尺寸或使用 WebP；没有自动缩放。')
  const data=new Uint8Array(await blob.arrayBuffer())
  const size=inspectRasterBytes(data,mime,imageEditLimits.outputPixels)
  if(size.width!==edit.size.width||size.height!==edit.size.height)throw Error('编码结果尺寸与所选参数不一致，未交付。')
  if(signal.aborted)throw Error('已取消')
  return blob
 }finally{canvas.width=canvas.height=1}
}
/** Exact encoded derivative, not importMaterial's automatic 1280px conversion. */
export async function editedImageWork(blob:Blob,name:string,edit:ImageRevision,signal:AbortSignal):Promise<Work>{
 if(blob.size>maxMaterialBytes)throw Error('下载文件已保真编码，但本地参考作品上限为 4 MiB；请直接下载，或明确调整尺寸/使用 WebP 后另存。')
 const uri=await wait(new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>typeof r.result==='string'?resolve(r.result):reject(Error('无法创建本地副本'));r.onerror=()=>reject(Error('读取已编码图片失败'));r.readAsDataURL(blob)}),signal)
 if(!materialSource(uri)||!globalThis.crypto?.randomUUID)throw Error('本地副本格式或标识不受支持')
 const filename=editFileName(name,edit.size,blob.type as ImageOutputMime)
 return {id:crypto.randomUUID(),kind:1,prompt:filename,source:uri,createdAt:Date.now()}
}
