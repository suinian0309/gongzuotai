import {materialSource} from '../materials'

export const canvasNodeLimit=80,canvasEdgeLimit=160,canvasByteLimit=8*1024*1024,canvasImageChars=1_350_000
import type {LocalAction} from './WebCanvasRun'
export type CanvasKind='text'|'image'
export type CanvasDraftNode={id:string;kind:CanvasKind;title:string;text:string;position:{x:number;y:number};width:number;height:number;image?:string;action?:LocalAction}
export type CanvasDraftEdge={id:string;source:string;target:string}
export type CanvasViewport={x:number;y:number;zoom:number}
export type CanvasDraft={format:'kejicode.canvas';version:1;title:string;nodes:CanvasDraftNode[];edges:CanvasDraftEdge[];viewport:CanvasViewport}
export type CanvasVersion={id:string;savedAt:number;document:CanvasDraft}
export const blankCanvas=():CanvasDraft=>({format:'kejicode.canvas',version:1,title:'未命名画布',nodes:[],edges:[],viewport:{x:0,y:0,zoom:1}})
export const canvasId=()=>globalThis.crypto?.randomUUID?.()||'node-'+Date.now()+'-'+Math.random().toString(36).slice(2)
const fail=(msg:string):never=>{throw Error(msg)}
const obj=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:fail('画布文件结构无效')
function only(o:Record<string,unknown>,allowed:string[]){if(Object.keys(o).some(k=>!allowed.includes(k)))fail('画布包含此版本不识别的字段')}
function str(v:unknown,max:number){return typeof v==='string'&&v.length<=max?v:fail('画布文字字段无效或超限')}
function id(v:unknown){return typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)?v:fail('画布标识无效')}
function range(v:unknown,min:number,max:number){return typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max?v:fail('画布坐标、缩放或尺寸无效')}
function list(v:unknown,max:number):unknown[]{return Array.isArray(v)&&v.length<=max?v:fail('画布节点或连接数量超限')}
export function decodeCanvas(value:unknown):CanvasDraft{
 const o=obj(value);only(o,['format','version','title','nodes','edges','viewport'])
 if(o.format!=='kejicode.canvas'||o.version!==1)return fail('不支持此画布文件版本')
 const seen=new Set<string>()
 const nodes:CanvasDraftNode[]=list(o.nodes,canvasNodeLimit).map(x=>{
  const n=obj(x);only(n,['id','kind','title','text','position','width','height','image','action'])
  const key=id(n.id),kind=n.kind
  if(seen.has(key)||(kind!=='image'&&kind!=='text'))return fail('重复标识或不支持的节点类型')
  seen.add(key)
  const pos=obj(n.position);only(pos,['x','y'])
  const action=n.action
  if(action!==undefined&&action!=='gather'&&action!=='outline'&&action!=='model')return fail('不支持的画布节点操作')
  const image=n.image
  if(kind==='image'&&(typeof image!=='string'||image.length>canvasImageChars||!materialSource(image)))return fail('图片不是受支持的本地内嵌素材；不会打开远程地址')
  if(kind==='text'&&image!==undefined)return fail('文字节点不接受媒体内容')
  return {id:key,kind,title:str(n.title,120),text:str(n.text,32768),position:{x:range(pos.x,-1e6,1e6),y:range(pos.y,-1e6,1e6)},width:range(n.width,160,900),height:range(n.height,120,900),...(kind==='image'?{image:image as string}:{}),...(action&&action!=='gather'?{action}:{})}
 })
 const edgeIds=new Set<string>(),pairs=new Set<string>()
 const edges:CanvasDraftEdge[]=list(o.edges,canvasEdgeLimit).map(x=>{
  const e=obj(x);only(e,['id','source','target'])
  const key=id(e.id),source=id(e.source),target=id(e.target),pair=source+'>'+target
  if(!seen.has(source)||!seen.has(target)||source===target||edgeIds.has(key)||pairs.has(pair))return fail('连接重复、自连或引用了缺失节点')
  edgeIds.add(key);pairs.add(pair);return {id:key,source,target}
 })
 const vp=obj(o.viewport);only(vp,['x','y','zoom'])
 return {format:'kejicode.canvas',version:1,title:str(o.title,120)||'未命名画布',nodes,edges,viewport:{x:range(vp.x,-1e7,1e7),y:range(vp.y,-1e7,1e7),zoom:range(vp.zoom,.15,3)}}
}
export function serializeCanvas(doc:CanvasDraft){
 const raw=JSON.stringify(decodeCanvas(doc))
 if(raw.length>canvasByteLimit||new TextEncoder().encode(raw).byteLength>canvasByteLimit)return fail('画布包超过 8 MiB，请精简后再试')
 return raw
}
export function parseCanvas(raw:string){
 if(raw.length>canvasByteLimit||new TextEncoder().encode(raw).byteLength>canvasByteLimit)return fail('画布包超过 8 MiB，未导入')
 let data:unknown;try{data=JSON.parse(raw)}catch{return fail('不是完整的画布 JSON')}
 return decodeCanvas(data)
}
export function canConnect(doc:Pick<CanvasDraft,'nodes'|'edges'>,source:string,target:string){
 return source!==target&&doc.edges.length<canvasEdgeLimit&&doc.nodes.some(n=>n.id===source)&&doc.nodes.some(n=>n.id===target)&&!doc.edges.some(e=>e.source===source&&e.target===target)
}
export const canvasVersionLimit=5
const databaseName='kejicode-studio-web-canvas-v1',storeName='versions'
let database:Promise<IDBDatabase>|undefined
function openDb(){
 if(!database)database=new Promise<IDBDatabase>((resolve,reject)=>{
  if(typeof indexedDB==='undefined'){reject(Error('此浏览器不支持本机版本存储'));return}
  const req=indexedDB.open(databaseName,1)
  req.onupgradeneeded=()=>req.result.createObjectStore(storeName,{keyPath:'id'})
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(Error('无法打开本机版本存储'))
 })
 return database
}
function recordOf(raw:unknown):CanvasVersion{
 const r=obj(raw);only(r,['id','savedAt','raw'])
 return {id:id(r.id),savedAt:range(r.savedAt,0,Number.MAX_SAFE_INTEGER),document:parseCanvas(str(r.raw,canvasByteLimit))}
}
export async function readCanvasVersions():Promise<CanvasVersion[]>{
 const db=await openDb()
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(storeName,'readonly'),req=tx.objectStore(storeName).getAll()
  req.onerror=()=>reject(Error('未能读取本机版本'))
  req.onsuccess=()=>{try{resolve(req.result.map(recordOf).sort((a,b)=>b.savedAt-a.savedAt))}catch(e){reject(e)}}
 })
}
export async function saveCanvasVersion(document:CanvasDraft):Promise<CanvasVersion>{
 const raw=serializeCanvas(document),versionId=canvasId(),savedAt=Date.now(),db=await openDb()
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(storeName,'readwrite'),store=tx.objectStore(storeName),count=store.count()
  let cause='保存失败，请检查浏览器存储空间与权限'
  count.onsuccess=()=>{
   if(count.result>=canvasVersionLimit){cause='已保存 5 个本机版本；请手动删除不需要的版本，未覆盖旧版本';tx.abort();return}
   store.add({id:versionId,savedAt,raw})
  }
  tx.oncomplete=()=>resolve({id:versionId,savedAt,document:parseCanvas(raw)})
  tx.onerror=tx.onabort=()=>reject(Error(cause))
 })
}
export async function deleteCanvasVersion(versionId:string):Promise<void>{
 const key=id(versionId),db=await openDb()
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(storeName,'readwrite');tx.objectStore(storeName).delete(key)
  tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(Error('未能删除本机版本'))
 })
}