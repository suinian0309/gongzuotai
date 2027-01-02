import type {Workspace} from './workspace'
import {workflowTemplates} from './workflows'
import {detectMaterialMime} from './materials'

export const handoffManifestLimit=512*1024
export const handoffMaxEntries=1800
export const handoffImageLimit=64*1024*1024
export const handoffVideoLimit=256*1024*1024
export const handoffSessionLimit=512*1024*1024
type Kind='image'|'video'|'unknown'
type Mime='image/png'|'image/jpeg'|'image/webp'|'video/mp4'
type Source='embedded'|'external'|'missing'|'unsupported'
const locations={
 'stage-work':['流程步骤／关联作品',2],'project-work':['项目直接关联作品',1],
 'graphic-page':['图文页／插图',1],'ecom-photo':['商品／主图',1],
 'ecom-variant':['商品／变体图（主图、详情、场景、特性、封面）',2],
 'article-cover':['文章封面',1],'book-character':['角色／立绘',1],
 'book-panel':['绘本／分格',2],'storyboard-image':['当前镜头／参考图',1],
 'storyboard-video':['当前镜头／视频作品',1],'storyboard-version-image':['分镜历史版本／镜头图',2],
 'storyboard-version-video':['分镜历史版本／镜头视频',2],
} as const
type Location=keyof typeof locations
export type HandoffEntry={location:Location;position:number[];kind:Kind;source:Source;mime?:Mime;bytes?:number;width?:number;height?:number}
export type HandoffManifest={format:'kejicode.studio.material-handoff';version:1;projectType:string;entries:HandoffEntry[]}
export type LocalAttachmentInfo={mime:Mime;bytes:number;width?:number;height?:number;canPreview:boolean}
const format='kejicode.studio.material-handoff' as const
const kinds=['image','video','unknown'] as const
const sources=['embedded','external','missing','unsupported'] as const
const mimes=['image/png','image/jpeg','image/webp','video/mp4'] as const
const has=(obj:object,key:PropertyKey)=>Object.prototype.hasOwnProperty.call(obj,key)
const rec=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{}
const arr=(v:unknown):unknown[]=>(Array.isArray(v)?v:[])
const kindOf=(n:unknown):Kind=>n===1?'image':n===2?'video':'unknown'
const mimeKind=(m:Mime):Kind=>m==='video/mp4'?'video':'image'
export const labelHandoffEntry=(entry:HandoffEntry)=>locations[entry.location][0]+' #'+entry.position.join('.')
function safeMime(bytes:Uint8Array):Mime|undefined{
 return detectMaterialMime(bytes)||(bytes.length>=12&&String.fromCharCode(...bytes.slice(4,8))==='ftyp'?'video/mp4':undefined)
}
function imageDimensions(bytes:Uint8Array,mime:Mime):{width:number;height:number}|undefined{
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 let width=0,height=0
 if(mime==='image/png'&&bytes.length>=24&&String.fromCharCode(...bytes.slice(12,16))==='IHDR'){
  width=view.getUint32(16);height=view.getUint32(20)
 }else if(mime==='image/jpeg'){
  let cursor=2
  while(cursor+4<bytes.length&&bytes[cursor]===255){
   const marker=bytes[cursor+1]!
   if(marker===255){cursor++;continue}
   if(marker===0xda||marker===0xd9)break
   const n=view.getUint16(cursor+2)
   if(n<2||cursor+2+n>bytes.length)break
   if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&n>=7){
    height=view.getUint16(cursor+5);width=view.getUint16(cursor+7);break
   }
   cursor+=2+n
  }
 }else if(mime==='image/webp'&&bytes.length>=30){
  const tag=String.fromCharCode(...bytes.slice(12,16))
  if(tag==='VP8X'){width=1+bytes[24]!+bytes[25]!*256+bytes[26]!*65536;height=1+bytes[27]!+bytes[28]!*256+bytes[29]!*65536}
  else if(tag==='VP8L'&&bytes[20]===0x2f){const v=view.getUint32(21,true);width=(v&16383)+1;height=((v>>>14)&16383)+1}
  else if(tag==='VP8 '&&bytes[23]===0x9d&&bytes[24]===1&&bytes[25]===0x2a){width=view.getUint16(26,true)&16383;height=view.getUint16(28,true)&16383}
 }
 return width>0&&height>0&&width<=1_000_000&&height<=1_000_000?{width,height}:undefined
}
function mediaInfo(source:unknown,kind:Kind):Pick<HandoffEntry,'source'|'mime'|'bytes'|'width'|'height'>{
 if(typeof source!=='string'||!source)return {source:'missing'}
 if(/^(?:https?:|blob:|file:)/i.test(source.slice(0,12)))return {source:'external'}
 // Inspect only a bounded data URI prefix and suffix; never decode its payload.
 const comma=source.slice(0,33).indexOf(',')
 if(comma<0||comma>32)return {source:'unsupported'}
 const header=source.slice(0,comma),head=/^data:(image\/png|image\/jpeg|image\/webp|video\/mp4);base64$/.exec(header)
 if(!head)return {source:'unsupported'}
 const size=source.length-comma-1
 if(size<16||size%4!==0)return {source:'unsupported'}
 try{
  const sample=source.slice(comma+1,comma+1+Math.min(size,87380))
  const data=Uint8Array.from(atob(sample),c=>c.charCodeAt(0)),mime=safeMime(data)
  const tail=source.slice(-4)
  if(btoa(atob(tail))!==tail||!mime||mime!==head[1]||(kind!=='unknown'&&mimeKind(mime)!==kind))return {source:'unsupported'}
  return {source:'embedded',mime,bytes:size*3/4-(tail.endsWith('==')?2:tail.endsWith('=')?1:0),...imageDimensions(data,mime)}
 }catch{return {source:'unsupported'}}
}
export function buildMaterialHandoff(ws:Workspace,projectId:string):HandoffManifest{
 const project=ws.projects.find(p=>p.id===projectId)
 if(!project||!workflowTemplates.some(t=>t.type===project.type))throw Error('请选择有效工程')
 const entries:HandoffEntry[]=[],listed=new Set<string>(),works=new Map(ws.works.map(w=>[w.id,w]))
 function add(location:Location,position:number[],kind:Kind,source:unknown){
  if(entries.length>=handoffMaxEntries)throw Error('素材引用超过清单上限，请拆分工程后再试')
  const info=mediaInfo(source,kind)
  entries.push({location,position,kind:kind==='unknown'&&info.mime?mimeKind(info.mime):kind,...info})
 }
 project.stages.forEach((stage,i)=>stage.workIds.forEach((id,j)=>{
  listed.add(id)
  const w=works.get(id)
  if(w?.kind===3)return
  const kind=w?kindOf(w.kind):kindOf(stage.kind)
  add('stage-work',[i+1,j+1],kind,w?.source)
 }))
 let additional=0
 for(const w of ws.works)if(w.link?.projectId===projectId&&!listed.has(w.id)&&w.kind!==3)
  add('project-work',[++additional],kindOf(w.kind),w.source)
 const doc=rec(project.document)
 if(project.type==='gzh'&&doc.cover)add('article-cover',[1],'image',doc.cover)
 if(project.type==='graphic')arr(doc.pages).forEach((p,i)=>{const image=rec(p).image;if(image)add('graphic-page',[i+1],'image',image)})
 if(project.type==='ecom')arr(doc.products).forEach((p,i)=>{
  const product=rec(p)
  if(product.photo)add('ecom-photo',[i+1],'image',product.photo)
  const variants=rec(product.variants)
  ;['hero','detail','scene','feature','cover'].forEach((key,j)=>{
   const v=rec(variants[key]);if(v.source)add('ecom-variant',[i+1,j+1],'image',v.source)
  })
 })
 if(project.type==='comic'||project.type==='storybook'){
  arr(doc.characters).forEach((v,i)=>{const image=rec(v).portrait;if(image)add('book-character',[i+1],'image',image)})
  arr(doc.pages).forEach((p,i)=>arr(rec(p).panels).forEach((v,j)=>{const image=rec(v).image;if(image)add('book-panel',[i+1,j+1],'image',image)}))
 }
 if(project.type==='video'){
  const shots=(raw:unknown,version?:number)=>arr(raw).forEach((value,i)=>{
   const v=rec(value),p=version?[version,i+1]:[i+1]
   if(v.image)add(version?'storyboard-version-image':'storyboard-image',p,'image',v.image)
   if(typeof v.clipWorkId==='string'&&v.clipWorkId){
    const linked=works.get(v.clipWorkId)
    add(version?'storyboard-version-video':'storyboard-video',p,'video',linked?.kind===2?linked.source:undefined)
   }
  })
  shots(doc.shots);arr(doc.versions).forEach((v,i)=>shots(rec(v).shots,i+1))
 }
 return validateManifest({format,version:1,projectType:project.type,entries})
}
function validateManifest(value:unknown):HandoffManifest{
 const root=rec(value)
 const bad=()=>{throw Error('不是有效的素材交接清单，或包含不允许的字段')}
 if(Object.keys(root).some(k=>!['format','version','projectType','entries'].includes(k))||root.format!==format||root.version!==1||
    typeof root.projectType!=='string'||!workflowTemplates.some(t=>t.type===root.projectType)||!Array.isArray(root.entries)||root.entries.length>handoffMaxEntries)return bad()
 const seen=new Set<string>()
 const entries=root.entries.map(raw=>{
  const v=rec(raw)
  if(Object.keys(v).some(k=>!['location','position','kind','source','mime','bytes','width','height'].includes(k))||typeof v.location!=='string'||!has(locations,v.location))return bad()
  const location=v.location as Location
  if(!Array.isArray(v.position)||v.position.length!==locations[location][1]||v.position.some(n=>!Number.isSafeInteger(n)||n<1||n>4000)||!kinds.includes(v.kind as Kind)||!sources.includes(v.source as Source))return bad()
  const key=location+':'+v.position.join('.')
  if(seen.has(key))return bad()
  seen.add(key)
  const entry:HandoffEntry={location,position:v.position.slice(),kind:v.kind as Kind,source:v.source as Source}
  if(v.source==='embedded'){
   if(!mimes.includes(v.mime as Mime)||(entry.kind!=='unknown'&&mimeKind(v.mime as Mime)!==entry.kind)||typeof v.bytes!=='number'||!Number.isSafeInteger(v.bytes)||v.bytes<1||v.bytes>1024**4)return bad()
   entry.mime=v.mime as Mime;entry.bytes=v.bytes
   if(v.width!==undefined||v.height!==undefined){
    if(entry.mime==='video/mp4'||typeof v.width!=='number'||typeof v.height!=='number'||!Number.isSafeInteger(v.width)||!Number.isSafeInteger(v.height)||v.width<1||v.height<1||v.width>1_000_000||v.height>1_000_000)return bad()
    entry.width=v.width;entry.height=v.height
   }
  }else if(['mime','bytes','width','height'].some(k=>has(v,k)))return bad()
  return entry
 })
 return {format,version:1,projectType:root.projectType,entries}
}
export function encodeMaterialHandoff(manifest:HandoffManifest){
 const raw=JSON.stringify(validateManifest(manifest))
 if(new TextEncoder().encode(raw).byteLength>handoffManifestLimit)throw Error('素材清单超过 512 KiB')
 return raw
}
export function readMaterialHandoff(raw:string){
 if(raw.length>handoffManifestLimit||new TextEncoder().encode(raw).byteLength>handoffManifestLimit)throw Error('素材清单超过 512 KiB')
 let parsed:unknown;try{parsed=JSON.parse(raw)}catch{throw Error('清单 JSON 无效')}
 return validateManifest(parsed)
}
export async function inspectHandoffFile(file:File,kind:Kind):Promise<LocalAttachmentInfo>{
 const max=kind==='image'?handoffImageLimit:handoffVideoLimit
 if(!file.size||file.size>max)throw Error('文件为空或超过此素材的本机映射上限')
 const data=new Uint8Array(await file.slice(0,65536).arrayBuffer()),mime=safeMime(data)
 if(!mime||(kind!=='unknown'&&mimeKind(mime)!==kind)||(file.type&&file.type!=='application/octet-stream'&&file.type!==mime))
  throw Error('文件头与预期媒体类型不符，仅支持 PNG、JPEG、WebP 或 MP4')
 if(mime!=='video/mp4'&&file.size>handoffImageLimit)throw Error('图片超过 64 MiB')
 const dimensions=imageDimensions(data,mime)
 // Unknown/dangerously large image dimensions can still be manually mapped,
 // but not decoded for preview. Videos are shown only by explicit user action.
 const canPreview=mime==='video/mp4'||!!(dimensions&&dimensions.width<=8192&&dimensions.height<=8192&&dimensions.width*dimensions.height<=20_000_000&&file.size<=20*1024*1024)
 return {mime,bytes:file.size,...dimensions,canPreview}
}
