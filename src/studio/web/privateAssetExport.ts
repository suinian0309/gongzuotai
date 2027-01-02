import {graphicCrc32} from '../editors/graphicZip'
import {fileType,type AssetHead} from './webAssetClient'
export const exportMaxFiles=8,exportMaxBytes=24*1024*1024
const mimeExt:Record<string,string>={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','video/mp4':'mp4','text/plain':'txt'}
export function exportPlan(rows:readonly AssetHead[]){
 if(!rows.length||rows.length>exportMaxFiles||new Set(rows.map(x=>x.id)).size!==rows.length)throw Error('一次只能导出 1–8 个不同文件。')
 const items=rows.map((x,i)=>{if(!Number.isSafeInteger(x.bytes)||x.bytes<1||x.bytes>16*1024*1024||!Object.hasOwn(mimeExt,x.mime)||fileType(x.name)!==x.mime)throw Error('目录文件信息无效。');return {path:'files/'+String(i+1).padStart(2,'0')+'.'+mimeExt[x.mime],originalName:x.name,mime:x.mime,bytes:x.bytes}})
 const size=items.reduce((n,x)=>n+x.bytes,0);if(size>exportMaxBytes)throw Error('所选原件合计超过 24 MiB，请分开导出。');return {items,size}
}
function header(n:number){const b=new ArrayBuffer(n),v=new DataView(b);return {b,u16:(at:number,x:number)=>v.setUint16(at,x,true),u32:(at:number,x:number)=>v.setUint32(at,x,true)}}
/** Uncompressed portable ZIP. Paths are generated from a bounded ordinal and a known extension, never from user filenames. */
export async function exportSelected(rows:readonly AssetHead[],read:(h:AssetHead)=>Promise<Blob>,current:()=>boolean){
 const plan=exportPlan(rows),alive=()=>{if(!current())throw Error('已停止导出，不生成部分文件。')},enc=new TextEncoder()
 const files=[...plan.items.map((item,i)=>({name:item.path,size:item.bytes,get:()=>read(rows[i])}))]
 const metadata=new Blob([JSON.stringify({format:'kejicode.studio.assets',version:1,files:plan.items},null,2)+'\n'],{type:'application/json'})
 files.push({name:'manifest.json',size:metadata.size,get:async()=>metadata})
 const local:BlobPart[]=[],central:BlobPart[]=[];let offset=0,centralSize=0
 for(const f of files){alive();const blob=await f.get();alive();if(blob.size!==f.size)throw Error('文件长度变化，未导出。')
  const bytes=new Uint8Array(await blob.arrayBuffer());alive();const crc=graphicCrc32(bytes),name=enc.encode(f.name),a=header(30),d=header(46)
  a.u32(0,0x04034b50);a.u16(4,20);a.u16(6,0x0800);a.u16(12,33);a.u32(14,crc);a.u32(18,f.size);a.u32(22,f.size);a.u16(26,name.length)
  d.u32(0,0x02014b50);d.u16(4,20);d.u16(6,20);d.u16(8,0x0800);d.u16(14,33);d.u32(16,crc);d.u32(20,f.size);d.u32(24,f.size);d.u16(28,name.length);d.u32(42,offset)
  local.push(a.b,name,blob);central.push(d.b,name);offset+=30+name.length+f.size;centralSize+=46+name.length
 }
 alive();const end=header(22);end.u32(0,0x06054b50);end.u16(8,files.length);end.u16(10,files.length);end.u32(12,centralSize);end.u32(16,offset)
 const zip=new Blob([...local,...central,end.b],{type:'application/zip'});if(zip.size!==offset+centralSize+22)throw Error('打包长度核对失败，不提供下载。');return zip
}
export function equalAsset(a:AssetHead,b:AssetHead|undefined){return !!b&&a.id===b.id&&a.name===b.name&&a.mime===b.mime&&a.bytes===b.bytes&&a.savedAt===b.savedAt}
