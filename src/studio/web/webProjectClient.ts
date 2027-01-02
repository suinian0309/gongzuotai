import {archiveByteLimit,readProjectArchive,type ProjectArchive} from '../ProjectTransfer'
export type ProjectHead={id:string;revision:number;updatedAt:number;title:string;type:string;bytes:number}
type Dir={context:string;canWrite:boolean;projects:ProjectHead[]}
const root='/studio/api/projects',id=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v)
const validNum=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0
const object=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&!!v&&!Array.isArray(v)
const allowed=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).every(k=>keys.includes(k))
const head=(v:unknown):v is ProjectHead=>object(v)&&allowed(v,['id','revision','updatedAt','title','type','bytes'])&&id(v.id)&&validNum(v.revision)&&validNum(v.updatedAt)&&typeof v.title==='string'&&v.title.length>0&&v.title.length<=120&&typeof v.type==='string'&&v.type.length<80&&validNum(v.bytes)&&v.bytes<=archiveByteLimit
const context=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s)
const errors:Record<number,string>={401:'本站会话已失效，请登录后重新读取。',403:'当前账户无此工程权限。',404:'没有可访问的工程或版本。',409:'账户或工程版本已变化。请重新读取目录并对照两版，不自动覆盖。',413:'工程包超过 24 MiB。',422:'工程包未通过服务端校验。',428:'缺少核对版本。',501:'本站没有注册账户工程服务，本机工程未受影响。',507:'账户工程空间或版本数量已满，未保存此版本。'}
function check(s:unknown):never{throw Error(typeof s==='string'?s:'工程响应无效')}
const ensure=(dir:Dir,p?:string)=>{if(!context(dir.context)||p!==undefined&&!id(p))check('账户视图或工程编号无效')}
async function request(path:string,signal:AbortSignal,options:RequestInit={},limit=128*1024):Promise<string>{
 const c=new AbortController(),stop=()=>c.abort()
 if(signal.aborted)throw Error('读取已取消')
 signal.addEventListener('abort',stop,{once:true});const timer=setTimeout(stop,20000)
 try{const r=await fetch(root+path,{...options,signal:c.signal,credentials:'same-origin',mode:'same-origin',cache:'no-store',redirect:'error'})
 if(!r.ok)throw Error(errors[r.status]||'工程服务未返回成功结果。')
 if(!r.headers.get('content-type')?.toLowerCase().startsWith('application/json')||!r.body||Number(r.headers.get('content-length')||0)>limit)check('文件大小或格式无效。')
 const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text=''
 try{for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>limit){await reader.cancel();check('工程响应超过限制。')}text+=decoder.decode(part.value,{stream:true})}return text+decoder.decode()}finally{reader.releaseLock()}
 }finally{signal.removeEventListener('abort',stop);clearTimeout(timer)}
}
const h=(d:Dir)=>({'X-Studio-Context':d.context,Accept:'application/json'})
const env=(s:string)=>{const v:unknown=JSON.parse(s);if(!object(v)||v.version!==1||v.state!=='ok')return check('服务端响应无效。');return v}
export async function projectDirectory(signal:AbortSignal):Promise<Dir>{const v=env(await request('',signal,{headers:{Accept:'application/json'}}))
 if(!allowed(v,['version','state','context','canWrite','projects'])||!context(v.context)||typeof v.canWrite!=='boolean'||!Array.isArray(v.projects)||v.projects.length>1000||!v.projects.every(head)||new Set(v.projects.map(p=>p.id)).size!==v.projects.length)check('账户工程目录无效。')
 return {context:v.context,canWrite:v.canWrite,projects:v.projects}}
export async function writeSnapshot(d:Dir,p:string,base:number,archive:string,signal:AbortSignal){ensure(d,p);if(!d.canWrite||!Number.isSafeInteger(base)||base<0)check('未取得保存权限或基准版本。')
 const v=env(await request('/'+p,signal,{method:'PUT',headers:{...h(d),'Content-Type':'application/json','If-Match':'"'+base+'"'},body:archive}))
 if(!allowed(v,['version','state','changed','project'])||typeof v.changed!=='boolean'||!head(v.project)||v.project.id!==p||![base,base+1].includes(v.project.revision))check('未识别保存回执，请刷新目录核对。')
 return v.project}
export async function projectVersions(d:Dir,p:string,signal:AbortSignal){ensure(d,p)
 const v=env(await request('/'+p+'/versions',signal,{headers:h(d)}))
 if(!allowed(v,['version','state','versions'])||!Array.isArray(v.versions)||!v.versions.length||v.versions.length>1000||!v.versions.every(h=>head(h)&&h.id===p)||new Set(v.versions.map(h=>(h as ProjectHead).revision)).size!==v.versions.length)check('工程版本列表无效。')
 return v.versions as ProjectHead[]}
export async function loadSnapshot(d:Dir,p:string,revision:number,signal:AbortSignal):Promise<ProjectArchive>{ensure(d,p);if(!validNum(revision))check('版本号无效')
 const raw=await request('/'+p+'/versions/'+revision,signal,{headers:h(d)},archiveByteLimit);const x=readProjectArchive(raw);if(x.project.id!==p)check('返回了不同的工程。');return x}
export type {Dir as ProjectDirectory}
