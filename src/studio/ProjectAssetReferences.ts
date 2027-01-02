import {updateProjectStage,type StudioProject} from './workflows'
import {validWork,type Work,type Workspace} from './workspace'
import {detectMaterialMime} from './materials'

export type StageAssetMode='attach'|'detach'
const safeId=(s:string)=>/^[A-Za-z0-9_-]{1,160}$/.test(s)
type Usage={projectId:string;projectTitle:string;stageId?:string;label:string}
type DocumentScan={ids:Set<string>;complete:boolean}

/** Follow structured editor work IDs, never fetch an asset or inspect unrelated contents. */
export function documentAssetReferences(document:StudioProject['document']):DocumentScan{
 const ids=new Set<string>(),pending:[unknown,string,number][]=[[document,'',0]]
 let count=0
 while(pending.length){
  const [v,key,depth]=pending.pop()!
  if(++count>35000||depth>28)return {ids,complete:false}
  if(typeof v==='string'&&/(?:workId|workIds)$/i.test(key)&&v)ids.add(v)
  else if(Array.isArray(v)){if(v.length>4000)return {ids,complete:false};for(const item of v)pending.push([item,key,depth+1])}
  else if(v&&typeof v==='object'){const entries=Object.entries(v);if(entries.length>35000)return {ids,complete:false};for(const [k,item] of entries)pending.push([item,k,depth+1])}
 }
 return {ids,complete:true}
}
function scanReferences(projects:StudioProject[]){
 const index=new Map<string,Usage[]>()
 let complete=true
 function push(id:string,usage:Usage){const list=index.get(id);if(list)list.push(usage);else index.set(id,[usage])}
 for(const p of projects){
  for(const s of p.stages)for(const id of new Set(s.workIds))push(id,{projectId:p.id,projectTitle:p.title,stageId:s.id,label:s.title})
  const doc=documentAssetReferences(p.document)
  for(const id of doc.ids)push(id,{projectId:p.id,projectTitle:p.title,label:'专业编辑器文档'})
  if(!doc.complete)complete=false
 }
 return {index,complete}
}
export function assetUsages(projects:StudioProject[],id:string):Usage[]{
 return scanReferences(projects).index.get(id)||[]
}
// React creates a new projects array for every mutation. This weak cache is only for display;
// destructive checks always perform a fresh scan, even if the same array object is supplied.
const displayReferences=new WeakMap<StudioProject[],ReadonlyMap<string,Usage[]>>()
export function displayAssetUsageIndex(projects:StudioProject[]):ReadonlyMap<string,Usage[]> {
 const old=displayReferences.get(projects)
 if(old)return old
 const {index}=scanReferences(projects)
 displayReferences.set(projects,index)
 return index
}
export function workBelongsToProject(projects:StudioProject[],work:Work,projectId:string){
 if(work.link?.projectId===projectId)return true
 const p=projects.find(p=>p.id===projectId)
 return !!p&&(p.stages.some(s=>s.workIds.includes(work.id))||documentAssetReferences(p.document).ids.has(work.id))
}
export function workOrigin(projects:StudioProject[],work:Work){
 if(!work.link)return '本机素材库'
 const p=projects.find(p=>p.id===work.link?.projectId)
 return p?p.title+' / '+(p.stages.find(s=>s.id===work.link?.stageId)?.title||'原阶段已变更'):'原项目已删除 · 作品仍保留'
}
/** Actual availability is based on the current authorized local Workspace, never a guessed remote ID. */
export function assetReferenceProblem(work:Work|undefined):string|undefined{
 if(!work)return '作品不存在、内容失效或不在当前素材库'
 const {id,kind,source,prompt,createdAt}=work
 if(!safeId(id)||!validWork({id,kind,source,prompt,createdAt})||!source.trim())return '作品不存在、内容失效或不在当前素材库'
 if(kind===3)return undefined
 if(/^https:\/\//i.test(source))return '仅远程链接，须先合法保存本地文件'
 const match=/^data:(image\/(?:png|jpeg|webp)|video\/mp4);base64,([A-Za-z0-9+/]{12,20})/.exec(source)
 try{
  if(!match)return '本地媒体格式无效'
  const head=Uint8Array.from(atob(match[2].slice(0,16)),c=>c.charCodeAt(0))
  if(kind===1&&detectMaterialMime(head)!==match[1])return '图片内容格式不符'
  if(kind===2&&(match[1]!=='video/mp4'||head.length<12||String.fromCharCode(...head.slice(4,8))!=='ftyp'))return '视频内容格式不符'
 }catch{return '本地媒体编码无效'}
 return undefined
}
export function changeStageAssetReference(projects:StudioProject[],works:Work[],projectId:string,stageId:string,workId:string,mode:StageAssetMode):StudioProject[]{
 const target=projects.find(p=>p.id===projectId),stage=target?.stages.find(s=>s.id===stageId)
 if(!target||!stage)throw Error('目标工程或阶段不存在，请重新选择')
 if(mode==='detach'){
  if(!stage.workIds.includes(workId))return projects
  return projects.map(p=>p.id!==projectId?p:updateProjectStage(p,stageId,{workIds:stage.workIds.filter(id=>id!==workId)}))
 }
 const matches=works.filter(w=>w.id===workId),problem=assetReferenceProblem(matches.length===1?matches[0]:undefined)
 if(problem)throw Error(problem+'，未关联素材')
 const w=matches[0]
 if(w.kind!==3){
  const base=w.source.slice(w.source.indexOf(',')+1)
  try{if(!base.length||base.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(base)||btoa(atob(base.slice(-4)))!==base.slice(-4))throw Error()}
  catch{throw Error('本地媒体编码无效，未关联素材')}
 }
 if(stage.workIds.includes(workId))return projects
 if(stage.workIds.length>=100)throw Error('本阶段已达到 100 个素材引用上限')
 return projects.map(p=>p.id!==projectId?p:updateProjectStage(p,stageId,{workIds:[...stage.workIds,workId]}))
}
/** Reference removal is explicit. Physical asset deletion must not silently remove stage or editor pointers. */
export function assetDeletionImpact(ws:Workspace,workId:string){
 const fresh=scanReferences(ws.projects),usages=fresh.index.get(workId)||[]
 const uncertain=!fresh.complete
 const activeQueue=!!ws.batchQueue?.some(q=>q.referenceWorkId===workId&&['queued','running','waiting','interrupted'].includes(q.status))
 const blocked=usages.length>0||uncertain||activeQueue
 const summary=usages.slice(0,5).map(u=>u.projectTitle+' / '+u.label).join('、')
 const message=uncertain?'部分编辑文档无法完整核对引用，已阻止删除。':
 activeQueue?'仍有未完成任务引用此素材，处理任务后再删除。':
 usages.length?'作品仍被 '+usages.length+' 处工程引用（'+summary+(usages.length>5?' 等':'')+'）。请先解除阶段引用；编辑器引用请在对应编辑器中解除。原作品未删除。':'无工程引用；删除将移除此设备的作品记录。'
 return {blocked,usages,activeQueue,uncertain,message}
}
export function projectDeletionMessage(projects:StudioProject[],works:Work[],projectId:string){
 const p=projects.find(p=>p.id===projectId)
 if(!p)return '项目不存在'
 const {index}=scanReferences(projects)
 const owned=works.filter(w=>w.link?.projectId===projectId),referenced=works.filter(w=>w.link?.projectId===projectId||index.get(w.id)?.some(u=>u.projectId===projectId))
 const shared=owned.filter(w=>index.get(w.id)?.some(u=>u.projectId!==projectId))
 const otherIds=new Set(shared.flatMap(w=>(index.get(w.id)||[]).filter(u=>u.projectId!==projectId).map(u=>u.projectId)))
 return '删除项目「'+p.title+'」？将移除流程、编辑文稿和 '+referenced.length+' 项本项目素材关联；素材库中的原作品均保留。'+
 (shared.length?' 本项目来源的 '+shared.length+' 项作品仍由其他 '+otherIds.size+' 个工程引用，其他工程不会被删除。':'')+' 工程删除不能撤销，请先备份。'
}