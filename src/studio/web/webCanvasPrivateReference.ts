/** Local session reference only. Never serialized in a CanvasDraft or account project. */
import type {AssetDir,AssetHead} from './webAssetClient'
import {detectMaterialMime} from '../materials'
export const privatePreviewLimit=4*1024*1024
export const privatePlaceholderTitle='私有图片占位（需重新绑定）'
export const privatePlaceholderText='这里只保存可编辑的文字素材说明。私有图片原件与账户引用不会随画布保存，请在当前授权目录手动绑定。'
export type PrivateBinding={nodeId:string;state:'linked';head:AssetHead}|{nodeId:string;state:'missing'}
export type PrivateCanvasView={state:'linked'|'missing';previewUrl?:string}
export const privateImage=(h:AssetHead)=>['image/png','image/jpeg','image/webp'].includes(h.mime)
export const privateChoices=(dir:AssetDir)=>dir.assets.filter(privateImage)
export function samePrivateHead(a:AssetHead,b:AssetHead|undefined){
 return !!b&&a.id===b.id&&a.name===b.name&&a.mime===b.mime&&a.bytes===b.bytes&&a.savedAt===b.savedAt
}
export function missingPrivateBindings(links:PrivateBinding[]):PrivateBinding[]{
 return links.map(l=>({nodeId:l.nodeId,state:'missing'}))
}
/** A previously missing binding remains missing; no automatic relinking by name or ID. */
export function reconcilePrivateBindings(links:PrivateBinding[],previousContext:string|undefined,fresh:AssetDir):PrivateBinding[]{
 if(!previousContext||previousContext!==fresh.context)return missingPrivateBindings(links)
 return links.map(l=>l.state==='linked'&&(!privateImage(l.head)||!samePrivateHead(l.head,fresh.assets.find(h=>h.id===l.head.id)))?{nodeId:l.nodeId,state:'missing'}:l)
}
export function validatePrivateHead(previous:AssetDir,fresh:AssetDir,expected:AssetHead):AssetHead{
 if(previous.context!==fresh.context)throw Error('当前素材会话已变化，旧引用不能沿用。')
 const actual=fresh.assets.find(h=>h.id===expected.id)
 if(!previous.assets.some(h=>samePrivateHead(h,expected))||!actual||!privateImage(actual)||!samePrivateHead(expected,actual))
  throw Error('所选私有图片已缺失、变化或不再可访问，请重新核对目录。')
 return actual
}
export async function checkPrivateImageBlob(head:AssetHead,blob:Blob){
 if(!privateImage(head)||head.bytes<8||head.bytes>privatePreviewLimit||blob.size!==head.bytes)throw Error('本机图片预览类型或大小不符；预览最多4 MiB。')
 const prefix=new Uint8Array(await blob.slice(0,12).arrayBuffer())
 if(detectMaterialMime(prefix)!==head.mime)throw Error('图片内容类型与已授权目录不符，未打开预览。')
}
export async function createPrivatePreviewUrl(head:AssetHead,blob:Blob,signal:AbortSignal){
 await checkPrivateImageBlob(head,blob)
 if(signal.aborted)throw Error('已取消预览。')
 const url=URL.createObjectURL(blob.slice(0,blob.size,head.mime))
 try{
  const img=new Image();img.src=url;await img.decode()
  if(signal.aborted||!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>16_000_000)throw Error('图片预览取消或解码尺寸超限。')
  return url
 }catch(e){URL.revokeObjectURL(url);throw e}
}
