export type AssetHead={id:string;name:string;mime:string;bytes:number;savedAt:number}
export type AssetDir={context:string;canWrite:boolean;assets:AssetHead[];used:number;capacity:number;maxFiles:number;fileLimit:number}
const base='/studio/api/assets',MiB=1024*1024,max=16*MiB
const types:Record<string,string>={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',mp4:'video/mp4',txt:'text/plain'}
const id=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s)
const num=(n:unknown):n is number=>typeof n==='number'&&n>=0&&Number.isSafeInteger(n)
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const fail=(s:string):never=>{throw Error(s)}
export function fileType(name:string){const ext=name.toLowerCase().split('.').at(-1)||'';return Object.hasOwn(types,ext)&&name.lastIndexOf('.')>0&&name.length<=100&&name===name.trim()&&!name.startsWith('.')&&!/[\\/<>:"|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(name)?types[ext]:undefined}
const head=(x:unknown):x is AssetHead=>obj(x)&&id(x.id)&&typeof x.name==='string'&&typeof x.mime==='string'&&x.mime===fileType(x.name)&&num(x.bytes)&&x.bytes>0&&x.bytes<=max&&num(x.savedAt)&&x.savedAt>0
const messages:Record<number,string>={401:'登录状态已改变，请重新登录后读取。',403:'当前账户没有这项素材权限。',404:'该素材已不存在或不可访问。',409:'素材或账户已变化，请重新读取目录。',413:'单个素材不能超过 16 MiB。',422:'文件内容、扩展名或格式不符合要求。',428:'没有核对此次文件操作。',501:'本站尚未登记私有素材服务，本机作品不受影响。',503:'素材服务暂时繁忙或不可用。',507:'账户文件数或空间已满，未保存。'}
async function request(path:string,signal:AbortSignal,options:RequestInit={},fileBytes?:number):Promise<Blob>{
 const c=new AbortController(),stop=()=>c.abort();if(signal.aborted)throw Error('已取消');signal.addEventListener('abort',stop,{once:true});const timer=setTimeout(stop,25000)
 try{const r=await fetch(base+path,{...options,signal:c.signal,mode:'same-origin',credentials:'same-origin',cache:'no-store',redirect:'error'});if(!r.ok)fail(messages[r.status]||'素材服务未确认操作。')
 const limit=fileBytes??256*1024,type=r.headers.get('content-type')||''
 if(!r.body||!(fileBytes?type==='application/octet-stream':type.startsWith('application/json'))||Number(r.headers.get('content-length')||0)>limit)throw Error('素材响应类型或大小无效。')
 const reader=r.body.getReader(),parts:ArrayBuffer[]= [];let n=0
 try{for(;;){const p=await reader.read();if(p.done)break;n+=p.value.byteLength;if(n>limit){await reader.cancel();fail('素材响应超过限制。')}parts.push(Uint8Array.from(p.value).buffer)}}finally{reader.releaseLock()}
 if(fileBytes!==undefined&&n!==fileBytes)fail('文件长度不符，不保存此副本。');return new Blob(parts,{type})
 }finally{clearTimeout(timer);signal.removeEventListener('abort',stop)}
}
async function json(path:string,s:AbortSignal,opt?:RequestInit){const v:unknown=JSON.parse(await(await request(path,s,opt)).text());if(!obj(v)||v.version!==1||v.state!=='ok')throw Error('素材响应无效。');return v}
export async function directory(s:AbortSignal):Promise<AssetDir>{const v=await json('',s)
 if(!id(v.context)||typeof v.canWrite!=='boolean'||!num(v.used)||!num(v.capacity)||v.used>v.capacity||!num(v.maxFiles)||v.maxFiles>500||v.fileLimit!==max||!Array.isArray(v.assets)||v.assets.length>v.maxFiles||!v.assets.every(head)||new Set(v.assets.map(x=>x.id)).size!==v.assets.length||v.assets.reduce((a,x)=>a+x.bytes,0)!==v.used)throw Error('素材目录或容量响应无效。')
 return {context:v.context,canWrite:v.canWrite,assets:v.assets,used:v.used,capacity:v.capacity,maxFiles:v.maxFiles,fileLimit:max}}
function headers(d:AssetDir,k:string){if(!id(d.context)||!id(k))fail('素材或账户编号无效。');return {'X-Studio-Context':d.context}}
export async function upload(d:AssetDir,k:string,f:File,s:AbortSignal){const mime=fileType(f.name);if(!d.canWrite||!mime||!f.size||f.size>d.fileLimit)throw Error('不能上传所选文件。')
 const v=await json('/'+k,s,{method:'PUT',headers:{...headers(d,k),'Content-Type':mime,'X-Studio-Own-File':'confirmed','X-Studio-Filename':encodeURIComponent(f.name)},body:f})
 if(!head(v.asset)||v.asset.id!==k||v.asset.bytes!==f.size||v.asset.name!==f.name||v.asset.mime!==mime)throw Error('服务未返回一致的文件回执。');return v.asset}
export async function contents(d:AssetDir,h:AssetHead,s:AbortSignal){if(!head(h))throw Error('素材记录无效。');return request('/'+h.id,s,{headers:headers(d,h.id)},h.bytes)}
export async function removeAsset(d:AssetDir,h:AssetHead,s:AbortSignal){if(!d.canWrite||!head(h))fail('不可移除素材。');await json('/'+h.id,s,{method:'DELETE',headers:{...headers(d,h.id),'X-Studio-Remove':h.id}})}
