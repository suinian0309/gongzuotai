import type {Work} from './workspace'
import type {ReferenceImage} from './gateway'

export const maxMaterialBytes=4*1024*1024
const maxInputBytes=15*1024*1024
const maxPixels=40_000_000
const rasterMime=['image/png','image/jpeg','image/webp'] as const
type RasterMime=typeof rasterMime[number]

export function detectMaterialMime(bytes:Uint8Array):RasterMime|undefined {
  if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b))return 'image/png'
  if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg'
  if(bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')return 'image/webp'
}
export function materialSource(source:unknown):{type:RasterMime;base64:string}|undefined {
  if(typeof source!=='string'||source.length>Math.ceil(maxMaterialBytes/3)*4+40)return
  const match=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(source)
  if(!match||match[2].length%4!==0)return
  const base64=match[2]
  const bytes=base64.length/4*3-(base64.endsWith('==')?2:base64.endsWith('=')?1:0)
  if(bytes<3||bytes>maxMaterialBytes)return
  try {
    const head=atob(base64.slice(0,16))
    if(detectMaterialMime(Uint8Array.from(head,c=>c.charCodeAt(0)))!==match[1])return
    // Ensure padding bits are canonical, without decoding the entire image for list rendering.
    const tail=base64.slice(-4)
    if(btoa(atob(tail))!==tail)return
  } catch{return}
  return {type:match[1] as RasterMime,base64}
}
export function materialReference(work:Work):ReferenceImage|undefined {
  if(work.kind!==1)return
  const decoded=materialSource(work.source)
  if(!decoded)return
  const ext=decoded.type==='image/jpeg'?'jpg':decoded.type.split('/')[1]
  return {name:'material.'+ext,...decoded}
}
export function filterMaterials(works:readonly Work[],query:string,projectId:string):Work[] {
  const q=query.trim().toLocaleLowerCase()
  return works.filter(w=>w.kind===1&&(!projectId||w.link?.projectId===projectId)
    &&(!q||w.prompt.toLocaleLowerCase().includes(q))).sort((a,b)=>b.createdAt-a.createdAt)
}
export async function importMaterial(file:File):Promise<Work>{
  if(!file||file.size<8||file.size>maxInputBytes||!rasterMime.includes(file.type as RasterMime))throw Error('请选择 15 MB 以内的 PNG、JPEG 或 WebP 图片')
  const head=new Uint8Array(await file.slice(0,12).arrayBuffer())
  if(detectMaterialMime(head)!==file.type)throw Error('图片实际格式和扩展名不一致')
  const url=URL.createObjectURL(file)
  try{
    const img=new Image();img.src=url;await img.decode()
    const width=img.naturalWidth,height=img.naturalHeight
    if(!width||!height||width*height>maxPixels)throw Error('图片尺寸超限')
    const canvas=document.createElement('canvas')
    const ctx=canvas.getContext('2d')
    if(!ctx)throw Error('当前设备无法处理本地图像')
    let scale=Math.min(1,1280/Math.max(width,height))
    let source=''
    for(let i=0;i<5;i++){
      canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale))
      ctx.drawImage(img,0,0,canvas.width,canvas.height)
      source=canvas.toDataURL('image/png')
      if(materialSource(source))break
      source=canvas.toDataURL('image/webp',.82)
      if(materialSource(source))break
      scale*=.75;source=''
    }
    if(!source||!materialSource(source))throw Error('无法在 4 MiB 以内保存参考素材')
    const id=globalThis.crypto?.randomUUID?.()??'material-'+Date.now()+'-'+Math.random().toString(36).slice(2)
    const filename=file.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,100)
    return {kind:1,id,prompt:filename||'本地素材',source,createdAt:Date.now()}
  }finally{URL.revokeObjectURL(url)}
}

/** Make a bounded local editor copy while retaining the original Work separately. */
export async function fitEditorMaterial(source:string):Promise<string|undefined>{
 const parsed=materialSource(source);if(!parsed)return
 if(source.length<=1_350_000)return source
 const picture=new Image();picture.src=source
 try{
  await picture.decode()
  if(!picture.naturalWidth||!picture.naturalHeight||picture.naturalWidth*picture.naturalHeight>maxPixels)return
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)return
  let scale=Math.min(1,1280/Math.max(picture.naturalWidth,picture.naturalHeight))
  for(let attempt=0;attempt<5;attempt++){
    canvas.width=Math.max(1,Math.round(picture.naturalWidth*scale));canvas.height=Math.max(1,Math.round(picture.naturalHeight*scale))
    ctx.drawImage(picture,0,0,canvas.width,canvas.height)
    const out=canvas.toDataURL('image/webp',.85)
    if(out.length<=1_350_000&&materialSource(out))return out
    scale*=.78
  }
 }catch{return}
}
