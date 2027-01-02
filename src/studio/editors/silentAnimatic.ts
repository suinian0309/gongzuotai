import type {Shot} from './storyboard'
import {identifyStoryboardImage} from './storyboard'
import {reviewFrames,frameAt,reviewTime} from './storyboardReview'
import {finalizeChromiumWebm} from './webmPreviewDuration'

export const animaticSizes={landscape:{width:960,height:540,label:'横版 960 × 540'},portrait:{width:540,height:960,label:'竖版 540 × 960'},square:{width:720,height:720,label:'方形 720 × 720'}} as const
export type AnimaticSize=keyof typeof animaticSizes
export const animaticLimits={seconds:60,shots:20,bytes:24*1024*1024,fps:20,bitrate:1_600_000}
export type AnimaticPlan={shots:Shot[];size:AnimaticSize;first:number;last:number;durationMs:number;missing:number[]}
const localImage=/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/
function isRaster(v:unknown):v is string{return typeof v==='string'&&v.length<=2_800_000&&localImage.test(v)}
export function planAnimatic(shots:Shot[],first:number,last:number,size:AnimaticSize):AnimaticPlan{
 if(!Object.prototype.hasOwnProperty.call(animaticSizes,size))throw Error('未知的画面尺寸')
 if(!Number.isInteger(first)||!Number.isInteger(last)||first<1||last<first||last>shots.length)throw Error('请选择有效的首尾镜头')
 if(last-first+1>animaticLimits.shots)throw Error('每个预演文件最多 20 镜，请缩小镜头范围。')
 const selected=shots.slice(first-1,last)
 if(selected.some(s=>!Number.isFinite(s.seconds)||s.seconds<.5||s.seconds>300))throw Error('镜头时长无效')
 const durationMs=selected.reduce((n,s)=>n+Math.round(s.seconds*1000),0)
 if(durationMs>animaticLimits.seconds*1000)throw Error('每个预演文件最多 60 秒，请缩小镜头范围。')
 return {shots:selected,size,first,last,durationMs,missing:selected.flatMap((s,i)=>isRaster(s.image)?[]:[first+i])}
}
export function webmSupport():string|null{
 if(typeof document==='undefined'||typeof MediaRecorder==='undefined'||typeof MediaRecorder.isTypeSupported!=='function'||typeof HTMLCanvasElement==='undefined'||typeof HTMLCanvasElement.prototype.captureStream!=='function')return null
 for(const mime of ['video/webm;codecs=vp8','video/webm;codecs=vp9','video/webm'])if(MediaRecorder.isTypeSupported(mime))return mime
 return null
}
const abortError=()=>new DOMException('已取消预演导出','AbortError')
function checkAbort(signal:AbortSignal){if(signal.aborted)throw abortError()}
function bounded<T>(promise:Promise<T>,ms:number,signal:AbortSignal,message:string):Promise<T>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(abortError());return}
  const stop=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort)}
  const abort=()=>{stop();reject(abortError())}
  const timer=setTimeout(()=>{stop();reject(Error(message))},ms)
  signal.addEventListener('abort',abort,{once:true})
  promise.then(v=>{stop();resolve(v)},e=>{stop();reject(e)})
 })
}
// Inspect encoded dimensions before giving a compressed image to the decoder.
// The existing editor already restricts pixel count; imported JSON gets checked too.
export function rasterDimensions(bytes:Uint8Array,mime:string):{width:number;height:number}|undefined{
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),len=bytes.length
 const str=(from:number,to:number)=>String.fromCharCode(...bytes.subarray(from,to))
 if(mime==='image/png'&&len>=24&&str(12,16)==='IHDR')return {width:view.getUint32(16),height:view.getUint32(20)}
 if(mime==='image/jpeg'){
  let i=2
  // SOF markers carry the encoded dimensions; never scan past SOS/EOI.
  while(i+4<=len){
   if(bytes[i++]!==255)return undefined
   while(i<len&&bytes[i]===255)i++
   const marker=bytes[i++]
   if(marker===0xd9||marker===0xda||i+2>len)return undefined
   const n=view.getUint16(i)
   if(n<2||i+n>len)return undefined
   if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&n>=7)return {height:view.getUint16(i+3),width:view.getUint16(i+5)}
   i+=n
  }
 }
 if(mime==='image/webp'&&len>=24){
  const kind=str(12,16),u24=(i:number)=>bytes[i]+bytes[i+1]*256+bytes[i+2]*65536
  if(kind==='VP8X'&&len>=30)return {width:1+u24(24),height:1+u24(27)}
  if(kind==='VP8 '&&len>=30&&bytes[23]===157&&bytes[24]===1&&bytes[25]===42)return {width:view.getUint16(26,true)&0x3fff,height:view.getUint16(28,true)&0x3fff}
  if(kind==='VP8L'&&len>=25&&bytes[20]===47){const bits=view.getUint32(21,true);return {width:1+(bits&0x3fff),height:1+((bits>>>14)&0x3fff)}}
 }
 return undefined
}
function rasterData(source:string):Uint8Array{
 if(!isRaster(source))throw Error('只支持项目内的 PNG、JPEG、WebP 参考图')
 const comma=source.indexOf(','),base=source.slice(comma+1)
 try{
  const header=Uint8Array.from(atob(base.slice(0,16)),c=>c.charCodeAt(0))
  const mime=identifyStoryboardImage(header)
  if(!mime||source.slice(0,comma)!=='data:'+mime+';base64')throw Error()
  const data=Uint8Array.from(atob(base),c=>c.charCodeAt(0)),dimensions=rasterDimensions(data,mime)
  if(!dimensions?.width||!dimensions.height||dimensions.width*dimensions.height>16_000_000)throw Error()
  return data
 }catch{throw Error('本地参考图格式无效')}
}
export function wrapCardText(ctx:CanvasRenderingContext2D,text:string,width:number,maxLines:number):string[]{
 const result:string[]=[]
 // Limit traversal, not the user's document. Overflow is visually marked.
 const lineInput=Array.from(text.replace(/\r\n?/g,'\n')).slice(0,1800)
 let current='',overflow=lineInput.length<Array.from(text).length
 for(const c of lineInput){
  if(c==='\n'||ctx.measureText(current+c).width>width){
   if(result.length===maxLines-1){overflow=true;break}
   result.push(current);current=c==='\n'?'':c
  }else current+=c
 }
 if(current||!result.length)result.push(current)
 if(overflow){let s=result[result.length-1]||'';while(s&&ctx.measureText(s+'…').width>width)s=Array.from(s).slice(0,-1).join('');result[result.length-1]=s+'…'}
 return result
}
const font=(size:number,bold=false)=> (bold?'bold ':'')+size+'px "Microsoft YaHei","PingFang SC",Arial,sans-serif'
function block(ctx:CanvasRenderingContext2D,value:string,x:number,y:number,width:number,size:number,lines:number,color:string,bold=false){
 ctx.font=font(size,bold);ctx.fillStyle=color;ctx.textBaseline='top'
 const rows=wrapCardText(ctx,value,width,lines)
 rows.forEach((line,i)=>ctx.fillText(line,x,y+i*size*1.4))
}
// Draw source images as-is, with no fake AI-generated motion; a colored original
// slate labeled as a placeholder is used when there is no local picture.
export function paintAnimaticCard(ctx:CanvasRenderingContext2D,w:number,h:number,shot:Shot,ordinal:number,elapsedMs:number,image?:CanvasImageSource){
 const portrait=h>w,m=Math.round(w*.04),head=Math.max(64,Math.round(h*(portrait ? .095 : .11))),foot=Math.max(124,Math.round(h*(portrait ? .16 : .25))),space=h-head-foot-m*2
 const metaSize=Math.max(18,Math.round(w*.023)),titleSize=Math.max(21,Math.round(w*.026)),captionSize=Math.max(23,Math.round(w*.029))
 const fg='#edf2f7',colors=['#2f4454','#385950','#56506f','#684c3f','#324863']
 ctx.clearRect(0,0,w,h);ctx.fillStyle='#151c25';ctx.fillRect(0,0,w,h)
 block(ctx,'静音分镜预演  ·  镜 '+String(ordinal).padStart(2,'0')+'  |  '+reviewTime(elapsedMs)+'  /  '+shot.seconds+'秒',m,m,w-2*m,metaSize,1,'#9faec3',true)
 block(ctx,[shot.title,shot.type,shot.movement].filter(Boolean).join('  ·  '),m,m+Math.max(metaSize*1.4,Math.round(w*.028)),w-2*m,titleSize,1,fg)
 const top=head+m,iw=w-m*2
 ctx.fillStyle='#0d121a';ctx.fillRect(m,top,iw,space)
 if(image){
  const dimensions=image as CanvasImageSource&{width:number;height:number;naturalWidth?:number;naturalHeight?:number}
  const width=dimensions.naturalWidth||dimensions.width,height=dimensions.naturalHeight||dimensions.height
  const scale=Math.min(iw/width,space/height)
  const dw=width*scale,dh=height*scale
  ctx.drawImage(image,m+(iw-dw)/2,top+(space-dh)/2,dw,dh)
 }else{
  ctx.fillStyle=colors[(ordinal-1)%colors.length];ctx.fillRect(m,top,iw,space)
  block(ctx,'占位 · 未提供画面',m*2,top+m,iw-m*2,Math.max(24,Math.round(w*.038)),1,fg,true)
  block(ctx,shot.visual||'等待用户提供有权使用的参考图',m*2,top+Math.max(60,Math.round(w*.08)),iw-m*2,Math.max(20,Math.round(w*.025)),Math.max(1,Math.min(6,Math.floor((space-80)/(Math.max(20,Math.round(w*.025))*1.4)))),'#e1e8ed')
 }
 const bottom=h-foot
 ctx.fillStyle='#252e3b';ctx.fillRect(0,bottom,w,foot)
 block(ctx,'对白 / 屏显字幕（无声音）',m,bottom+12,w-2*m,Math.max(16,Math.round(w*.019)),1,'#aab9cc')
 block(ctx,shot.dialogue||'（无对白）',m,bottom+Math.max(33,Math.round(w*.043)),w-2*m,captionSize,Math.max(1,Math.min(5,Math.floor((foot-43)/(captionSize*1.4)))),fg)
}
async function decodeLocal(source:string,signal:AbortSignal):Promise<HTMLImageElement>{
 const data=rasterData(source),mime=identifyStoryboardImage(data.subarray(0,12))!
 const url=URL.createObjectURL(new Blob([new Uint8Array(data)],{type:mime}))
 const image=new Image()
 try{
  await bounded(new Promise<void>((ok,fail)=>{image.onload=()=>ok();image.onerror=()=>fail(Error('参考图无法解码'));image.src=url}),8000,signal,'本地参考图解码超时')
  if(!image.naturalWidth||image.naturalWidth*image.naturalHeight>16_000_000)throw Error('参考图尺寸无效或像素过大')
  // Retain decoded raster, not an externally addressable source.
  return image
 }finally{URL.revokeObjectURL(url);image.onload=null;image.onerror=null}
}
function canvas(w:number,h:number){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
const context=(c:HTMLCanvasElement)=>{const ctx=c.getContext('2d',{alpha:false});if(!ctx)throw Error('当前客户端不支持 Canvas');return ctx}
function yieldFrame(signal:AbortSignal){return bounded(new Promise<void>(r=>setTimeout(r,0)),1000,signal,'预演准备超时')}
async function validateLocalFile(blob:Blob,plan:AnimaticPlan,signal:AbortSignal){
 if(blob.size<256||blob.size>animaticLimits.bytes)throw Error('预演文件为空或超过 24 MiB 上限')
 const sig=new Uint8Array(await blob.slice(0,4).arrayBuffer())
 if(![26,69,223,163].every((n,i)=>sig[i]===n))throw Error('预演编码没有生成有效 WebM 容器')
 const video=document.createElement('video'),url=URL.createObjectURL(blob)
 video.muted=true;video.preload='auto'
 try{
  await bounded(new Promise<void>((ok,fail)=>{video.onloadeddata=()=>ok();video.onerror=()=>fail(Error('生成的预演片无法解码'));video.src=url}),8000,signal,'预演片解码验证超时')
  const {width,height}=animaticSizes[plan.size]
  if(video.videoWidth!==width||video.videoHeight!==height)throw Error('生成的预演片尺寸不符合计划')
  if(!Number.isFinite(video.duration)||video.duration<=0||Math.abs(video.duration*1000-plan.durationMs)>1500)throw Error('生成的预演片没有可核对的有限时长，请更换桌面编码器，未保存')
 }finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url)}
}
/** All preparation is local, only invoked by the explicit export button. */
export async function renderSilentAnimatic(plan:AnimaticPlan,opts:{signal:AbortSignal;allowPlaceholders:boolean;progress:(stage:string,fraction:number)=>void}):Promise<Blob>{
 const {signal,progress}=opts
 const checked=planAnimatic(plan.shots,1,plan.shots.length,plan.size)
 if(checked.missing.length&&!opts.allowPlaceholders)throw Error('存在缺失参考图，请补充图片或明确选择占位。')
 const mime=webmSupport()
 if(!mime)throw Error('当前设备没有可用的 WebM 编码器')
 if(document.hidden)throw Error('请在可见的前台窗口执行预演导出')
 const frames=reviewFrames(plan.shots),dim=animaticSizes[plan.size],cards:HTMLCanvasElement[]=[]
 let stream:MediaStream|undefined
 try{
  for(const [i,f] of frames.entries()){
   checkAbort(signal)
   const card=canvas(dim.width,dim.height),image=isRaster(f.shot.image)?await decodeLocal(f.shot.image,signal):undefined
   try{paintAnimaticCard(context(card),dim.width,dim.height,f.shot,plan.first+i,f.startMs,image)}finally{if(image){image.removeAttribute('src')}}
   cards.push(card);progress('准备镜头画面',.2*(i+1)/frames.length);await yieldFrame(signal)
  }
  const output=canvas(dim.width,dim.height),ctx=context(output);ctx.drawImage(cards[0],0,0)
  stream=output.captureStream(animaticLimits.fps)
  if(stream.getVideoTracks().length!==1||stream.getAudioTracks().length!==0)throw Error('预演必须只包含一个画面轨道且没有音频轨道')
  const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:animaticLimits.bitrate})
  const chunks:Blob[]=[]
  let totalBytes=0,timer:ReturnType<typeof setInterval>|undefined,deadline:ReturnType<typeof setTimeout>|undefined
  const recording=await new Promise<{blob:Blob;elapsedMs:number}>((resolve,reject)=>{
   let finished=false,expectedStop=false,start=0,lastTick=0,stoppedAt=0
   const clean=()=>{if(timer)clearInterval(timer);if(deadline)clearTimeout(deadline);signal.removeEventListener('abort',cancel);document.removeEventListener('visibilitychange',visibility)}
   const fail=(e:unknown)=>{if(finished)return;finished=true;clean();try{if(recorder.state!=='inactive')recorder.stop()}catch{};reject(e)}
   const cancel=()=>fail(abortError())
   const visibility=()=>{if(document.hidden)fail(Error('窗口进入后台，为防止丢帧已取消本次导出'))}
   const tick=()=>{
    try{
     checkAbort(signal);const now=performance.now(),elapsed=now-start
     if(now-lastTick>700)throw Error('编码期间界面卡顿，预演取消，请减少画面尺寸或镜头')
     lastTick=now
     const f=frameAt(frames,elapsed)!
     ctx.drawImage(cards[f.ordinal-1],0,0);progress('正在编码静音预演',.2+.75*Math.min(1,elapsed/checked.durationMs))
     if(elapsed>=checked.durationMs){expectedStop=true;stoppedAt=elapsed;if(timer)clearInterval(timer);recorder.stop()}
    }catch(e){fail(e)}
   }
   recorder.ondataavailable=e=>{
    if(finished||!e.data.size)return
    totalBytes+=e.data.size
    if(totalBytes>animaticLimits.bytes){fail(Error('编码文件超过 24 MiB 上限'));return}
    chunks.push(e.data)
   }
   recorder.onerror=()=>fail(Error('设备编码器出错，未保存文件'))
   recorder.onstop=()=>{
    if(finished)return
    if(!expectedStop){fail(Error('编码器提前停止，未保存文件'));return}
    finished=true;clean();resolve({blob:new Blob(chunks,{type:'video/webm'}),elapsedMs:stoppedAt})
   }
   try{
    checkAbort(signal);signal.addEventListener('abort',cancel,{once:true});document.addEventListener('visibilitychange',visibility)
    recorder.start(500);start=performance.now();lastTick=start
    // Redraw the same card at 20FPS so static frames still have a real timebase.
    timer=setInterval(tick,1000/animaticLimits.fps)
    deadline=setTimeout(()=>fail(Error('预演编码超时，未保存文件')),checked.durationMs+7000)
   }catch(e){fail(e)}
  })
  checkAbort(signal);progress('核对预演文件',.97)
  const finalized=await finalizeChromiumWebm(recording.blob,recording.elapsedMs)
  await validateLocalFile(finalized,checked,signal)
  checkAbort(signal);progress('编码及解码检查完成',1)
  return finalized
 }finally{
  stream?.getTracks().forEach(t=>t.stop())
  for(const c of cards){c.width=1;c.height=1}
 }
}
