/** Non-destructive local edit parameters; all coordinates refer to the decoded,
 * display-oriented original, never a resampled previous result. */
export type ImageSize={width:number;height:number}
export type ImageCrop=ImageSize&{x:number;y:number}
export type Rotation=0|1|2|3
export type ImageRevision={crop:ImageCrop;rotation:Rotation;flipX:boolean;flipY:boolean;size:ImageSize}
export type ImageHistory={entries:ImageRevision[];index:number}
export const imageEditLimits={inputBytes:16*1024*1024,inputPixels:24_000_000,inputSide:8192,outputBytes:16*1024*1024,outputPixels:16_777_216,outputSide:4096,history:30}
const integer=(v:number)=>Number.isSafeInteger(v)
export function validCrop(c:ImageCrop,source:ImageSize){return integer(c.x)&&integer(c.y)&&integer(c.width)&&integer(c.height)&&c.x>=0&&c.y>=0&&c.width>=1&&c.height>=1&&c.x+c.width<=source.width&&c.y+c.height<=source.height}
export function validOutput(s:ImageSize){return integer(s.width)&&integer(s.height)&&s.width>=1&&s.height>=1&&s.width<=imageEditLimits.outputSide&&s.height<=imageEditLimits.outputSide&&s.width*s.height<=imageEditLimits.outputPixels}
export function orientedCrop(c:ImageCrop,rotation:Rotation):ImageSize{return rotation%2?{width:c.height,height:c.width}:{width:c.width,height:c.height}}
export function fitImageSize(s:ImageSize,side=imageEditLimits.outputSide):ImageSize{
 const scale=Math.min(1,side/Math.max(s.width,s.height))
 return {width:Math.max(1,Math.round(s.width*scale)),height:Math.max(1,Math.round(s.height*scale))}
}
export function initialImageRevision(source:ImageSize):ImageRevision{
 return {crop:{...source,x:0,y:0},rotation:0,flipX:false,flipY:false,size:fitImageSize(source)}
}
export function applyImageCrop(c:ImageCrop,source:ImageSize,old:ImageRevision):ImageRevision{
 if(!validCrop(c,source))throw Error('裁剪框必须完整位于原图内，且宽高至少为 1 像素；原编辑未改变。')
 return {...old,crop:{...c},size:fitImageSize(orientedCrop(c,old.rotation))}
}
export function centerImageCrop(source:ImageSize,w:number,h:number):ImageCrop{
 if(!integer(w)||!integer(h)||w<1||h<1)throw Error('画幅比例无效')
 const ratio=w/h,width=Math.min(source.width,Math.max(1,Math.round(source.height*ratio))),height=Math.min(source.height,Math.max(1,Math.round(source.width/ratio)))
 return {x:Math.floor((source.width-width)/2),y:Math.floor((source.height-height)/2),width,height}
}
export function rotateImageRevision(old:ImageRevision,quarter:-1|1):ImageRevision{
 return {...old,rotation:((old.rotation+quarter+4)%4) as Rotation,size:{width:old.size.height,height:old.size.width}}
}
export function resizeImageRevision(old:ImageRevision,size:ImageSize):ImageRevision{
 if(!validOutput(size))throw Error('输出尺寸须为 1–4096 像素的整数，且不超过 1,677 万像素；原编辑未改变。')
 return {...old,size:{...size}}
}
export function lockRatioSize(old:ImageRevision,side:'width'|'height',v:number):ImageSize{
 const shape=orientedCrop(old.crop,old.rotation),ratio=shape.width/shape.height
 return side==='width'?{width:v,height:Math.max(1,Math.round(v/ratio))}:{height:v,width:Math.max(1,Math.round(v*ratio))}
}
export const beginImageHistory=(source:ImageSize):ImageHistory=>({entries:[initialImageRevision(source)],index:0})
export function commitImageRevision(history:ImageHistory,next:ImageRevision):ImageHistory{
 if(JSON.stringify(history.entries[history.index])===JSON.stringify(next))return history
 const entries=[...history.entries.slice(0,history.index+1),next].slice(-imageEditLimits.history)
 return {entries,index:entries.length-1}
}
export const shiftImageHistory=(h:ImageHistory,move:-1|1):ImageHistory=>({...h,index:Math.max(0,Math.min(h.entries.length-1,h.index+move))})
export function editFileName(name:string,size:ImageSize,format:'image/png'|'image/webp'){
 const stem=name.replace(/\.[A-Za-z0-9]{1,8}$/,'').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g,'_').trim().slice(0,72)||'本机图片'
 return stem+'-编辑-'+size.width+'x'+size.height+(format==='image/png'?'.png':'.webp')
}
