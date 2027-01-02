import {safeEditorRaster} from '../editorRaster'
import type {GraphicDocument,GraphicPage} from './graphicDocument'

export type GraphicRasterWidth=1080|1440
export const maxGraphicPng=8*1024*1024
export const maxGraphicZip=28*1024*1024
const maxPixels=2_800_000,maxImagePixels=8_000_000
const fonts='"Microsoft YaHei","PingFang SC","Noto Sans CJK SC","Noto Sans SC",system-ui,"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'
export function rasterSize(ratio:GraphicDocument['ratio'],width:GraphicRasterWidth){
 if(width!==1080&&width!==1440)throw Error('不支持此导出尺寸')
 const height=ratio==='4:5'?width*5/4:ratio==='3:4'?width*4/3:ratio==='1:1'?width:0
 if(!height||width*height>maxPixels)throw Error('画布像素超过限制')
 return {width,height}
}
// Validate compressed raster dimensions BEFORE decoding. No remote URLs, SVG,
// animated image fetching, or oversized embedded raster decoding.
export function embeddedRasterDimensions(data:string){
 if(!safeEditorRaster(data))throw Error('配图不是可确认的本地图片')
 const i=data.indexOf(','),type=data.slice(5,data.indexOf(';')),bytes=Uint8Array.from(atob(data.slice(i+1)),c=>c.charCodeAt(0))
 return inspectRasterBytes(bytes,type)
}
export function inspectRasterBytes(bytes:Uint8Array,type:string,pixelLimit=maxImagePixels){
 const u16=(p:number)=>bytes[p]!<<8|bytes[p+1]!,u16le=(p:number)=>bytes[p]!|bytes[p+1]!<<8
 const u24le=(p:number)=>bytes[p]!|bytes[p+1]!<<8|bytes[p+2]!<<16
 const u32=(p:number)=>new DataView(bytes.buffer).getUint32(p),u32le=(p:number)=>new DataView(bytes.buffer).getUint32(p,true)
 const tag=(p:number)=>String.fromCharCode(...bytes.slice(p,p+4))
 let width=0,height=0
 if(type==='image/png'&&bytes.length>=33&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)&&u32(8)===13&&tag(12)==='IHDR'){width=u32(16);height=u32(20)}
 else if(type==='image/jpeg'&&bytes[0]===255&&bytes[1]===216){
  for(let p=2;p+4<bytes.length;){
   if(bytes[p++]!==255)break
   while(bytes[p]===255)p++
   const m=bytes[p++]!;if(m===0xd9||m===0xda)break
   if(m===1||m>=0xd0&&m<=0xd8)continue
   if(p+1>=bytes.length)break
   const size=u16(p);if(size<2||p+size>bytes.length)break
   if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(m)&&size>=8){height=u16(p+3);width=u16(p+5);break}
   p+=size
  }
 }else if(type==='image/webp'&&bytes.length>=25&&tag(0)==='RIFF'&&tag(8)==='WEBP'&&u32le(4)+8===bytes.length){
   for(let p=12;p+8<=bytes.length;){
    const size=u32le(p+4),end=p+8+size,chunk=tag(p),v=p+8
    if(end>bytes.length)break
    if(chunk==='VP8X'&&size===10){if(bytes[v]!&2)throw Error('不支持动画 WebP 配图');width=u24le(v+4)+1;height=u24le(v+7)+1;break}
    if(chunk==='VP8 '&&size>=10&&bytes[v+3]===0x9d&&bytes[v+4]===0x01&&bytes[v+5]===0x2a){width=u16le(v+6)&0x3fff;height=u16le(v+8)&0x3fff;break}
    if(chunk==='VP8L'&&size>=5&&bytes[v]===0x2f){const n=u32le(v+1);width=(n&0x3fff)+1;height=((n>>14)&0x3fff)+1;break}
    p=end+(size&1)
   }
 }
 if(!width||!height||width>8192||height>8192||width*height>pixelLimit)throw Error('配图损坏或解码尺寸过大，请重新导入小尺寸本地图')
 return {width,height}
}
export function graphemes(value:string):string[]{
 const Segmenter=(Intl as unknown as {Segmenter?:new(locale?:string,options?:{granularity:'grapheme'})=>{segment:(t:string)=>Iterable<{segment:string}>}}).Segmenter
 if(Segmenter)return Array.from(new Segmenter('zh',{granularity:'grapheme'}).segment(value),x=>x.segment)
 if(/[\p{Mark}\u200d\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}]/u.test(value))throw Error('本设备缺少复杂文字/表情分段支持，请用支持 Unicode 字素的浏览器')
 return Array.from(value)
}
type TextBlock={lines:{text:string;height:number;ascent:number;left:number;right:number;advance:number}[];height:number;font:string;color:string;size:number}
function textBlock(ctx:CanvasRenderingContext2D,text:string,width:number,size:number,bold:boolean,color:string):TextBlock{
 const font=(bold?'700 ':'400 ')+size+'px '+fonts
 ctx.font=font;ctx.textAlign='left';ctx.textBaseline='alphabetic'
 const lines:TextBlock['lines']=[]
 function measure(line:string){
  const m=ctx.measureText(line)
  const left=Math.max(0,m.actualBoundingBoxLeft||0),right=Math.max(m.width,m.actualBoundingBoxRight||0)
  const ascent=Math.max(size,m.actualBoundingBoxAscent||0),descent=Math.max(size*.25,m.actualBoundingBoxDescent||0)
  return {text:line,height:Math.ceil(Math.max(size*1.42,ascent+descent+size*.12)),ascent,left,right,advance:m.width}
 }
 for(const para of text.replace(/\r\n?/g,'\n').split('\n')){
  let line=''
  for(const g of graphemes(para)){
    const trial=measure(line+g)
    if(line&&trial.left+trial.right>width){lines.push(measure(line));line=g}else line+=g
    const one=measure(line);if(one.left+one.right>width)throw Error('单个字形无法完整放入版面')
  }
  lines.push(measure(line))
 }
 return {lines,height:lines.reduce((sum,item)=>sum+item.height,0),font,color,size}
}
function drawBlock(ctx:CanvasRenderingContext2D,block:TextBlock,x:number,y:number,w:number,center:boolean){
 ctx.font=block.font;ctx.fillStyle=block.color;ctx.textAlign='left';ctx.textBaseline='alphabetic'
 for(const line of block.lines){
   const start=x+line.left+(center?(w-line.left-line.right)/2:0)
   ctx.fillText(line.text,start,y+line.ascent)
   y+=line.height
 }
}
function imageCrop(ctx:CanvasRenderingContext2D,img:HTMLImageElement,x:number,y:number,w:number,h:number,position:string){
 const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight),sw=w/scale,sh=h/scale
 const left=position==='left'?0:position==='right'?1:.5,top=position==='top'?0:position==='bottom'?1:.5
 ctx.drawImage(img,(img.naturalWidth-sw)*left,(img.naturalHeight-sh)*top,sw,sh,x,y,w,h)
}
type RenderResult={width:number;height:number;blob:Blob;missing:boolean}
function pngBlob(canvas:HTMLCanvasElement):Promise<Blob>{return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob&&blob.type==='image/png'&&blob.size>0?resolve(blob):reject(Error('本机 PNG 编码失败')),'image/png'))}
export async function renderGraphicRaster(page:GraphicPage,index:number,total:number,ratio:GraphicDocument['ratio'],rasterWidth:GraphicRasterWidth,allowMissing:boolean):Promise<RenderResult>{
 if(!Number.isSafeInteger(index)||index<0||!Number.isSafeInteger(total)||total<1||total>20||index>=total)throw Error('页面数量不合法')
 if(!page.image&&!allowMissing)throw Error('缺少本地配图，请补图或先确认按占位排版')
 if([page.background,page.foreground,page.accent].some(c=>!/^#[a-fA-F0-9]{6}$/.test(c)))throw Error('颜色格式无效')
 if(page.title.length>100||page.subtitle.length>180||page.body.length>1500)throw Error('正文超出编辑器上限，请拆分页面')
 const {width,height}=rasterSize(ratio,rasterWidth)
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height
 let img:HTMLImageElement|undefined
 try{
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('此浏览器无法使用本地 Canvas')
   if(document.fonts?.ready)await document.fonts.ready
   const pad=Math.round(width*.07),bodyW=width-2*pad,unit=bodyW
   const headerSize=Math.round(unit*.032),headerH=Math.ceil(headerSize*2.3),footerH=headerH,gap=Math.round(width*.035)
   const top=pad+headerH+gap,bottom=height-pad-footerH-gap,contentH=bottom-top
   const blocks=[page.title?textBlock(ctx,page.title,bodyW,Math.round(unit*.089),true,page.foreground):null,
    page.subtitle?textBlock(ctx,page.subtitle,bodyW,Math.round(unit*.055),true,page.accent):null,
    page.body?textBlock(ctx,page.body,bodyW,Math.round(unit*.048),false,page.foreground):null].filter((b):b is TextBlock=>!!b)
   const textH=blocks.reduce((sum,b,i)=>sum+b.height+(i?gap*.36:0),0)
   const imageMin=Math.round(height*(page.layout==='quote'||page.layout==='end' ? 0.20 : 0.17))
   const imageMax=page.layout==='quote'||page.layout==='end'?Math.round(height*.24):Math.round(height*.53)
   const textGap=blocks.length?gap:0
   if(textH+textGap+imageMin>contentH)throw Error('文字在此版式中会溢出；请缩短正文、分拆为新页或更换比例，未裁字')
   const artH=Math.min(imageMax,contentH-textH-textGap)
   if(artH<imageMin)throw Error('页面空间不足，无法完整排版')
   // Image decode only after cheap text/layout check, and only after reading
   // the dimensions from bounded local raster headers.
   if(page.image){
    const expected=embeddedRasterDimensions(page.image)
    img=new Image();img.src=page.image;await img.decode()
    if(img.naturalWidth!==expected.width||img.naturalHeight!==expected.height)throw Error('配图实际尺寸与文件头不符，请重新导入')
   }
   ctx.fillStyle=page.background;ctx.fillRect(0,0,width,height)
   ctx.fillStyle=page.accent;ctx.font='700 '+headerSize+'px '+fonts;ctx.textAlign='left';ctx.textBaseline='middle'
   ctx.fillText('SERIES / '+String(index+1).padStart(2,'0'),pad,pad+headerSize*.65)
   ctx.textAlign='right';ctx.fillText('✳',width-pad,pad+headerSize*.65)
   ctx.strokeStyle=page.accent;ctx.lineWidth=Math.max(2,Math.round(width*.0015));ctx.beginPath();ctx.moveTo(pad,pad+headerH);ctx.lineTo(width-pad,pad+headerH);ctx.stroke()
   const endY=height-pad-footerH
   ctx.beginPath();ctx.moveTo(pad,endY);ctx.lineTo(width-pad,endY);ctx.stroke()
   ctx.textAlign='left';ctx.fillText('KEJICODE STUDIO',pad,endY+headerSize*1.35);ctx.textAlign='right';ctx.fillText(String(index+1).padStart(2,'0')+' / '+String(total).padStart(2,'0'),width-pad,endY+headerSize*1.35)
   const used=textH+textGap+artH,offset=page.layout==='quote'||page.layout==='end'?(contentH-used)/2:0,origin=top+offset
   const artY=page.layout==='feature'?origin:origin+textH+textGap
   let textY=page.layout==='feature'?origin+artH+textGap:origin
   for(let n=0;n<blocks.length;n++){const b=blocks[n]!;if(n)textY+=gap*.36;drawBlock(ctx,b,pad,textY,bodyW,page.layout==='end');textY+=b.height}
   ctx.save();ctx.beginPath();ctx.roundRect?ctx.roundRect(pad,artY,bodyW,artH,Math.round(width*.016)):ctx.rect(pad,artY,bodyW,artH);ctx.clip()
   if(img)imageCrop(ctx,img,pad,artY,bodyW,artH,page.imagePosition)
   else{ctx.fillStyle=page.accent;ctx.globalAlpha=.14;ctx.fillRect(pad,artY,bodyW,artH);ctx.globalAlpha=1;ctx.fillStyle=page.accent;ctx.font='700 '+Math.round(unit*.048)+'px '+fonts;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('本地配图占位',width/2,artY+artH/2)}
   ctx.restore()
   const blob=await pngBlob(canvas);if(blob.size>maxGraphicPng)throw Error('PNG 文件超过单页 8 MiB，请选择 1080px 或较小图片')
   return {width,height,blob,missing:!page.image}
 }finally{canvas.width=1;canvas.height=1;if(img)img.removeAttribute('src')}
}
