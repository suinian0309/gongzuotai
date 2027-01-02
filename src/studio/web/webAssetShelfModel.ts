import type {AssetHead} from './webAssetClient'
export const kinds=['全部','图片','视频','文本'] as const
export type ShelfKind=typeof kinds[number]
export const sorts=['最近保存','文件名称','最大文件'] as const
export type ShelfSort=typeof sorts[number]
export const kindOf=(h:AssetHead):ShelfKind=>h.mime.startsWith('image/')?'图片':h.mime.startsWith('video/')?'视频':'文本'
export const fileSize=(n:number)=>n>=1048576?(n/1048576).toFixed(1)+' MiB':n>=1024?(n/1024).toFixed(1)+' KiB':n+' 字节'
export function filterShelf(rows:readonly AssetHead[],query:string,kind:ShelfKind,order:ShelfSort){
 const q=query.trim().toLocaleLowerCase(),name=(a:AssetHead,b:AssetHead)=>a.name.localeCompare(b.name,'zh-CN',{numeric:true})||a.id.localeCompare(b.id)
 return rows.filter(a=>(kind==='全部'||kindOf(a)===kind)&&(!q||a.name.toLocaleLowerCase().includes(q))).sort((a,b)=>order==='文件名称'?name(a,b):order==='最大文件'?b.bytes-a.bytes||name(a,b):b.savedAt-a.savedAt||name(a,b))
}
export type Peek={id:string;name:string;mime:string;blob?:Blob;text?:string;shortened?:boolean}
export async function preparePeek(h:AssetHead,blob:Blob):Promise<Peek>{if(blob.size!==h.bytes||!h.bytes||h.bytes>16*1024*1024)throw Error('预览文件长度不符。')
 const id=h.id,name=h.name,mime=h.mime
 if(mime==='text/plain'){const part=await blob.slice(0,8192).arrayBuffer(),s=new TextDecoder('utf-8',{fatal:true}).decode(part,{stream:blob.size>8192});const chars=Array.from(s)
 return {id,name,mime,text:chars.slice(0,2000).join(''),shortened:chars.length>2000||blob.size>8192}}
 if(!['image/png','image/jpeg','image/webp','video/mp4'].includes(mime))throw Error('该类型不能在页面中预览。')
 return {id,name,mime,blob:blob.slice(0,blob.size,mime)}
}
