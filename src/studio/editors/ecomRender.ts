import {downloadEditorFile} from './downloadEditorFile'
import { renderLocalEcomImage } from '../../client/app/ecomStudio/localCompositor'
import { isLocalPhoto, layerBounds, type EcomDocument } from './ecomModel'
const fontStack='"Microsoft YaHei","PingFang SC",system-ui,sans-serif'
const imageLoad=(src:string):Promise<HTMLImageElement>=>new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('图片无法读取，请选择有效 PNG、JPG 或 WebP'));image.src=src})
export async function localPhoto(file:File):Promise<string>{
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>15_000_000)throw new Error('仅支持 15MB 以内的 PNG、JPG、WebP')
 const url=URL.createObjectURL(file);try{const image=await imageLoad(url);const scale=Math.min(1,1280/Math.max(image.width,image.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));const ctx=canvas.getContext('2d');if(!ctx)throw new Error('本机 Canvas 不可用');ctx.drawImage(image,0,0,canvas.width,canvas.height);let data=canvas.toDataURL('image/png');if(!isLocalPhoto(data))data=canvas.toDataURL('image/webp',.8);if(!isLocalPhoto(data))throw new Error('图片无法压缩至本地存储上限');return data}finally{URL.revokeObjectURL(url)}
}
function drawText(ctx:CanvasRenderingContext2D,text:string,w:number,h:number,fontSize:number){const lineHeight=fontSize*1.25;let y=0;for(const paragraph of text.split('\n')){let line='';for(const char of paragraph){if(line&&ctx.measureText(line+char).width>w){if(y+lineHeight>h)return;ctx.fillText(line,0,y);y+=lineHeight;line=''}line+=char}if(y+lineHeight>h)return;ctx.fillText(line,0,y);y+=lineHeight}}
export async function renderEcom(canvas:HTMLCanvasElement,d:EcomDocument){
 const product=d.products.find(x=>x.id===d.productId)??d.products[0];const photo=product?.photo||''
 if(d.mode!=='free'){
  if(!photo)throw new Error('请先上传商品照片，才能使用原版模板')
  // Directly reuse MIT original Canvas engine for all four specialized local tools.
  const file=await renderLocalEcomImage({toolId:d.mode,refImageDataUrl:photo,width:d.width,height:d.height,productName:product.name||'商品',callouts:d.callouts,price:product.price||'待填写',originPrice:product.originPrice,promoBadge:product.badge,headline:product.headline,subline:product.subline||'了解商品',specsText:product.specs})
  const url=URL.createObjectURL(file);try{const image=await imageLoad(url);canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas 不可用');ctx.drawImage(image,0,0)}finally{URL.revokeObjectURL(url)}return
 }
 const img=photo?await imageLoad(photo):null;canvas.width=d.width;canvas.height=d.height;const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas 不可用');ctx.fillStyle=d.background;ctx.fillRect(0,0,d.width,d.height)
 for(const layer of d.layers){const b=layerBounds(layer,d.width,d.height);ctx.save();ctx.globalAlpha=layer.opacity;ctx.translate(b.x,b.y);ctx.beginPath();ctx.rect(0,0,b.w,b.h);ctx.clip();ctx.fillStyle=layer.color
  if(layer.kind==='rect')ctx.fillRect(0,0,b.w,b.h)
  else if(layer.kind==='image'){if(img){const scale=Math.min(b.w/img.width,b.h/img.height),w=img.width*scale,h=img.height*scale;ctx.drawImage(img,(b.w-w)/2,(b.h-h)/2,w,h)}else{ctx.fillStyle='rgba(255,255,255,.1)';ctx.fillRect(0,0,b.w,b.h);ctx.fillStyle='#ffffff';ctx.font='40px '+fontStack;ctx.textAlign='center';ctx.fillText('商品图片导入区',b.w/2,b.h/2)}}
  else{ctx.font='700 '+layer.fontSize+'px '+fontStack;ctx.textBaseline='top';drawText(ctx,layer.text,b.w,b.h,layer.fontSize)}
  ctx.restore()
 }
}
export function canvasBlob(canvas:HTMLCanvasElement):Promise<Blob>{return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('PNG 导出失败')),'image/png'))}
export function ecomDownload(blob:Blob,name:string){return downloadEditorFile(blob,name)}
export function ecomFileName(name:string,ext:string){return (name.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,50)||'电商商品')+'.'+ext}
