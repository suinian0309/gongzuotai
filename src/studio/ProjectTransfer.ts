import {maxProjects,maxProjectTitle,maxStagePrompt,workflowTemplates,type StudioProject,type ProjectStage,type ProjectKind} from './workflows'
import {maxWorks,type Workspace,type Work} from './workspace'
import {detectMaterialMime} from './materials'
import {validateCanvasProjectArchive} from './web/WebCanvasProjectArchive'

// A portable *creative project*, not a backup of credentials or remote operations.
export const archiveByteLimit=24*1024*1024
const format='kejicode.studio.project' as const
type Dict=Record<string,unknown>
export type ProjectArchive={format:typeof format;version:1;project:StudioProject;works:Work[];excludedJobs:number}
export type ImportReceipt={project:StudioProject;works:Work[]}
const fail=(m:string):never=>{throw new Error(m)}
const dict=(v:unknown):Dict=>(v!==null&&typeof v==='object'&&!Array.isArray(v))?v as Dict:fail('工程包结构无效')
function keys(o:Dict,allowed:string[]){if(Object.keys(o).some(k=>!allowed.includes(k)))fail('工程包含未支持的字段，请从原应用重新导出')}
function arr(v:unknown,max:number):unknown[]{if(!Array.isArray(v)||v.length>max)return fail('条目超出限制或格式无效');return v}
function ident(v:unknown){return typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v)?v:fail('项目或素材标识符无效')}
function number(v:unknown){return typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:fail('时间或数量无效')}
const bytes=(s:string)=>new TextEncoder().encode(s).byteLength
function plain(v:unknown,max:number){
 if(typeof v!=='string'||v.length>max)return fail('文字内容超出上限或格式错误')
 if(/\b(?:sk-(?:proj-)?[a-zA-Z0-9_-]{16,}|Bearer\s+[a-zA-Z0-9._~-]{12,}|(?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|cookie|authorization)\s*[:=]\s*["']?\S{4,})/i.test(v))return fail('检测到疑似凭据，请移除后重试')
 if(/(?:<\s*(?:script|iframe|object|embed|svg)\b|\b(?:javascript|vbscript|file|blob|data)\s*:|(?:https?:)?\/\/[^\s]+)/i.test(v))return fail('工程包含外部链接、活动内容或临时资源；请替换成本地素材再备份')
 return v
}
function typedMedia(v:unknown,kind:1|2){
 if(typeof v!=='string'||v.length>archiveByteLimit)return fail('媒体过大或不是内嵌文件')
 const comma=v.indexOf(','); if(comma<0||comma>45)return fail('请先把外部媒体保存为本地素材，工程包不会访问外部地址')
 const header=v.slice(0,comma),base=v.slice(comma+1)
 if(!base||base.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(base))return fail('媒体编码无效')
 let h:Uint8Array
 try{h=Uint8Array.from(atob(base.slice(0,20)),c=>c.charCodeAt(0));if(btoa(atob(base.slice(-4)))!==base.slice(-4))throw Error()}catch{return fail('媒体编码无效')}
 const mime=kind===1?detectMaterialMime(h):(h.length>=12&&String.fromCharCode(...h.slice(4,8))==='ftyp'?'video/mp4':undefined)
 if(!mime||header!=='data:'+mime+';base64')return fail('仅支持内容与格式一致的 PNG/JPEG/WebP 图片、MP4 视频')
 return v
}
/** Check the specific archive format without accessing the network. */
export function portableProjectWorkIssue(w:Work):string|undefined {
 try{plain(w.prompt,maxStagePrompt);w.kind===3?plain(w.source,2*1024*1024):typedMedia(w.source,w.kind);return undefined}
 catch(e){return e instanceof Error?e.message:'不可携带素材'}
}
const secretField=/^(?:__proto__|prototype|constructor|on[A-Z].*|api[_-]?key|access[_-]?token|refresh[_-]?token|token|session|cookie|password|secret|authorization|credentials?|headers|taskId|remoteId|providerJobId|batchQueue|command|script|html|srcdoc|styleSheet)$/i
function document(v:unknown,remap?:Map<string,string>,refs?:Set<string>){
 const root=dict(v);let nodes=0
 function visit(v:unknown,key:string,depth:number):unknown{
  if(++nodes>35_000||depth>28)return fail('编辑文档结构过大')
  if(typeof v==='string'){
    if(v.startsWith('data:image/'))return typedMedia(v,1)
    if(v.startsWith('data:video/'))return typedMedia(v,2)
    if(/(?:workId|workIds)$/i.test(key)&&v){const wid=ident(v);refs?.add(wid);if(remap)return remap.get(wid)??fail('编辑文档引用了缺失作品')}
    return plain(v,2*1024*1024)
  }
  if(v===null||typeof v==='boolean'||(typeof v==='number'&&Number.isFinite(v)))return v
  if(Array.isArray(v))return arr(v,4000).map(e=>visit(e,key,depth+1))
  const o=dict(v),out:Dict={}
  for(const [k,val] of Object.entries(o)){
    if(k.length>100||secretField.test(k))return fail('编辑文档含有账号、活动任务或非内容字段；已拒绝导入/导出')
    out[k]=visit(val,k,depth+1)
  }
  return out
 }
 return visit(root,'',0) as Dict
}
function decode(value:unknown):ProjectArchive{
 const a=dict(value);keys(a,['format','version','project','works','excludedJobs'])
 if(a.format!==format||a.version!==1)return fail('文件不是支持的 KejiCode Studio v1 工程包')
 const p=dict(a.project);keys(p,['id','type','title','createdAt','updatedAt','stages','document'])
 if(p.type==='canvas')return validateCanvasProjectArchive(value)
 const id=ident(p.id),preset=workflowTemplates.find(x=>x.type===p.type);if(!preset)return fail('此版本不支持该工坊')
 const title=plain(p.title,maxProjectTitle).trim();if(!title)return fail('项目名称不能为空')
 const found=new Set<string>()
 const stages:ProjectStage[]=arr(p.stages,preset.stages.length).map(raw=>{
  const s=dict(raw);keys(s,['id','kind','title','prompt','status','workIds'])
  const stage=preset.stages.find(x=>x.id===s.id)
  if(!stage||found.has(stage.id)||s.kind!==stage.kind||s.title!==stage.title||!(s.status==='done'||s.status==='todo'))return fail('工坊步骤不匹配')
  found.add(stage.id);const ids=arr(s.workIds,100).map(ident)
  if(new Set(ids).size!==ids.length)return fail('同一步骤中存在重复作品引用')
  return {...stage,prompt:plain(s.prompt,maxStagePrompt),status:s.status,workIds:ids}
 })
 if(stages.length!==preset.stages.length)return fail('工程缺少工坊步骤')
 const docRefs=new Set<string>()
 const project:StudioProject={id,type:preset.type,title,createdAt:number(p.createdAt),updatedAt:number(p.updatedAt),stages,...(p.document===undefined?{}:{document:document(p.document,undefined,docRefs)})}
 const seen=new Set<string>(),linked=new Set([...docRefs,...stages.flatMap(s=>s.workIds)])
 const works:Work[]=arr(a.works,maxWorks).map(raw=>{
  const w=dict(raw);keys(w,['id','kind','prompt','source','createdAt','link'])
  const wid=ident(w.id);if(seen.has(wid)||![1,2,3].includes(Number(w.kind))||typeof w.kind!=='number')return fail('重复作品或未知作品类型');seen.add(wid)
  const kind=w.kind as ProjectKind
  const d=w.link===undefined?undefined:dict(w.link);if(d)keys(d,['projectId','stageId'])
  if(d&&(d.projectId!==id||typeof d.stageId!=='string'||!found.has(d.stageId)))return fail('作品引用了其他项目或未知步骤')
  if(!d&&!linked.has(wid))return fail('含有与本项目无关的作品')
  return {id:wid,kind,prompt:plain(w.prompt,maxStagePrompt),createdAt:number(w.createdAt),source:kind===3?plain(w.source,2*1024*1024):typedMedia(w.source,kind),...(d?{link:{projectId:id,stageId:String(d.stageId)}}:{})}
 })
 if([...linked].some(k=>!seen.has(k)))return fail('有步骤引用了缺失作品，请修复引用后再导出或重新选择完整备份')
 return {format,version:1,project,works,excludedJobs:number(a.excludedJobs)}
}
export function readProjectArchive(raw:string):ProjectArchive{
 if(raw.length>archiveByteLimit||bytes(raw)>archiveByteLimit)return fail('工程包超过 24 MiB，未读取')
 let data:unknown;try{data=JSON.parse(raw)}catch{return fail('不是完整的 JSON 工程包')}
 return decode(data)
}
export function exportProjectArchive(ws:Workspace,projectId:string):string{
 const project=ws.projects.find(p=>p.id===projectId);if(!project)return fail('项目不存在')
 if(project.type==='canvas')return fail('请在 Web 无限画布中保存专用账户工程。')
 const ids=new Set(project.stages.flatMap(s=>s.workIds))
 if(project.document)document(project.document,undefined,ids)
 const records=ws.works.filter(w=>ids.has(w.id)||w.link?.projectId===projectId)
 const seen=new Set<string>(),used=new Set([...ws.projects.map(p=>p.id),...ws.works.map(w=>w.id)]),relocate=new Map<string,string>()
 for(const w of records){
  if(seen.has(w.id))return fail('素材库存在重复标识，未导出')
  seen.add(w.id)
  // Cross-project reuse is a reference while local. In the portable backup only the chosen
  // creative payload is copied. Neither source-project ID nor source-work ID travels with it.
  if(w.link?.projectId!==projectId)relocate.set(w.id,newId(used))
 }
 if([...ids].some(id=>!seen.has(id)))return fail('有步骤引用了缺失作品，请修复引用后再导出或重新选择完整备份')
 for(const w of records)if(!relocate.has(w.id))relocate.set(w.id,w.id)
 const projected={id:project.id,type:project.type,title:project.title,createdAt:project.createdAt,updatedAt:project.updatedAt,stages:project.stages.map(s=>({...s,workIds:s.workIds.map(id=>relocate.get(id)!)})),...(project.document?{document:document(project.document,relocate)}:{})}
 const works=records.map(({id,kind,prompt,source,createdAt,link})=>({id:relocate.get(id)!,kind,prompt,source,createdAt,...(link?.projectId===projectId?{link}:{})}))
 const excludedJobs=(ws.batchQueue||[]).filter(t=>t.target?.projectId===projectId).length+(ws.task?.link?.projectId===projectId?1:0)
 const raw=JSON.stringify(decode({format,version:1,project:projected,works,excludedJobs}));if(raw.length>archiveByteLimit||bytes(raw)>archiveByteLimit)return fail('工程包超过 24 MiB，请精简后再导出')
 return raw
}
export const hasProjectConflict=(ws:Workspace,a:ProjectArchive)=>ws.projects.some(p=>p.id===a.project.id||p.title===a.project.title)
function newId(used:Set<string>){
 for(let n=0;n<16;n++){const id=globalThis.crypto?.randomUUID?.()??'copy-'+Date.now()+'-'+Math.random().toString(36).slice(2);if(!used.has(id)){used.add(id);return id}}
 return fail('未能创建唯一标识')
}
export function applyProjectArchive(ws:Workspace,a:ProjectArchive,mode:'copy'|'keep'):{workspace:Workspace;receipt?:ImportReceipt}{
 // No mutation of input; duplicates are rekeyed even across independently created workspaces.
 const data=decode(a);if(data.project.type==='canvas')return fail('专用画布工程只能在 Web 无限画布恢复，不能作为普通工坊导入。')
 const conflict=hasProjectConflict(ws,data)
 if(conflict&&mode==='keep')return {workspace:ws}
 if(ws.projects.length>=maxProjects||ws.works.length+data.works.length>maxWorks)return fail('工作区空间不足；不会覆盖或挤出现有项目/作品')
 const used=new Set([...ws.projects.map(p=>p.id),...ws.works.map(w=>w.id),data.project.id,...data.works.map(w=>w.id)])
 const id=newId(used),map=new Map(data.works.map(w=>[w.id,newId(used)]))
 let title=data.project.title
 if(conflict){for(let i=1;i<=maxProjects+1;i++){const suffix=i===1?'（导入副本）':'（导入副本 '+i+'）';title=data.project.title.slice(0,maxProjectTitle-suffix.length)+suffix;if(!ws.projects.some(p=>p.title===title))break}}
 const project={...data.project,id,title,stages:data.project.stages.map(s=>({...s,workIds:s.workIds.map(x=>map.get(x)!)})),...(data.project.document?{document:document(data.project.document,map)}:{})}
 const works=data.works.map(w=>({...w,id:map.get(w.id)!,...(w.link?{link:{...w.link,projectId:id}}:{})}))
 return {workspace:{...ws,projects:[project,...ws.projects],works:[...works,...ws.works]},receipt:{project,works}}
}
export function undoProjectImport(ws:Workspace,r:ImportReceipt):Workspace{
 const ids=new Set(r.works.map(w=>w.id)),pid=r.project.id
 if(JSON.stringify(ws.projects.find(p=>p.id===pid))!==JSON.stringify(r.project)||
 r.works.some(w=>JSON.stringify(ws.works.find(i=>i.id===w.id))!==JSON.stringify(w))||
 ws.works.some(w=>w.link?.projectId===pid&&!ids.has(w.id))||
 ws.projects.some(p=>p.id!==pid&&(p.stages.some(s=>s.workIds.some(x=>ids.has(x)))||((d:string)=>[...ids].some(w=>d.includes(JSON.stringify(w))))(JSON.stringify(p.document??{}))))||
 ws.logs.some(l=>l.link?.projectId===pid||(l.workId&&ids.has(l.workId)))||ws.task?.link?.projectId===pid||
 ws.batchQueue?.some(q=>q.target?.projectId===pid||(q.referenceWorkId&&ids.has(q.referenceWorkId))||(q.result?.workId&&ids.has(q.result.workId))))return fail('导入后项目或引用已变化，为保护新工作不能撤销')
 return {...ws,projects:ws.projects.filter(p=>p.id!==pid),works:ws.works.filter(w=>!ids.has(w.id))}
}