import {maxGraphicPng,maxGraphicZip} from './graphicRaster'
export type GraphicZipPage={index:number;blob:Blob}
export const graphicRasterName=(index:number)=>'page-'+String(index+1).padStart(2,'0')+'.png'
const table=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0})
export function graphicCrc32(bytes:Uint8Array){
 let state=0xffffffff;for(const b of bytes)state=(state>>>8)^table[(state^b)&255]!;return (state^0xffffffff)>>>0
}
function header(size:number){const data=new Uint8Array(size);return {data,view:new DataView(data.buffer)}}
const put16=(v:DataView,n:number,k:number)=>v.setUint16(n,k,true)
const put32=(v:DataView,n:number,k:number)=>v.setUint32(n,k,true)
export function graphicZipSize(files:readonly GraphicZipPage[]){
 if(files.length<1||files.length>20)throw Error('整组导出只支持 1–20 页')
 let bytes=22,seen=new Set<number>()
 for(const f of files){
  if(!Number.isSafeInteger(f.index)||f.index<0||f.index>=20||seen.has(f.index)||f.blob.type!=='image/png'||!f.blob.size||f.blob.size>maxGraphicPng)throw Error('页面导出数据无效')
  seen.add(f.index);bytes+=f.blob.size+76+2*graphicRasterName(f.index).length
 }
 if(bytes>maxGraphicZip)throw Error('ZIP 超过 28 MiB，请选 1080px 或逐页导出；没有生成部分 ZIP')
 return bytes
}
// ZIP64 not needed: the bounded uncompressed standard ZIP uses safe ASCII
// page filenames, CRC-32 and explicit sizes. No project data, credentials,
// paths or third-party content added by the packager. Blob parts avoid another
// full pixel/file buffer allocation.
export async function makeGraphicZip(files:readonly GraphicZipPage[],current:()=>boolean=()=>true){
 const expected=graphicZipSize(files),ordered=files.slice().sort((a,b)=>a.index-b.index)
 const local:BlobPart[]=[],central:BlobPart[]=[]
 let offset=0,centralSize=0
 const encoder=new TextEncoder()
 for(const f of ordered){
   if(!current())throw Error('项目已经变化，需重新预览')
   const name=encoder.encode(graphicRasterName(f.index)),size=f.blob.size,bytes=new Uint8Array(await f.blob.arrayBuffer())
   if(!current())throw Error('项目已经变化，需重新预览')
   if(bytes.length<24||![137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b))throw Error('PNG 数据无效，未打包')
   const crc=graphicCrc32(bytes),a=header(30),b=header(46)
   put32(a.view,0,0x04034b50);put16(a.view,4,20);put16(a.view,6,0x0800);put16(a.view,12,33);put32(a.view,14,crc);put32(a.view,18,size);put32(a.view,22,size);put16(a.view,26,name.length)
   put32(b.view,0,0x02014b50);put16(b.view,4,20);put16(b.view,6,20);put16(b.view,8,0x0800);put16(b.view,14,33);put32(b.view,16,crc);put32(b.view,20,size);put32(b.view,24,size);put16(b.view,28,name.length);put32(b.view,42,offset)
   local.push(a.data,name,f.blob);central.push(b.data,name);offset+=30+name.length+size;centralSize+=46+name.length
 }
 const z=header(22);put32(z.view,0,0x06054b50);put16(z.view,8,files.length);put16(z.view,10,files.length);put32(z.view,12,centralSize);put32(z.view,16,offset)
 const zip=new Blob([...local,...central,z.data],{type:'application/zip'})
 if(zip.size!==expected)throw Error('ZIP 完整性校验失败')
 return zip
}
