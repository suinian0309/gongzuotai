import type {Workspace,Work} from './workspace'
import type {StudioProject} from './workflows'
const typeName=(k:number)=>k===1?'图片':k===2?'视频':'正文'
export function deliverySummary(p:StudioProject,w:Workspace){
 const byId=new Map(w.works.map(x=>[x.id,x])),all=new Set<string>()
 const stages=p.stages.map(s=>{const ids=new Set([...s.workIds,...w.works.filter(x=>x.link?.projectId===p.id&&x.link.stageId===s.id).map(x=>x.id)]),assets:Work[]=[],missing:string[]=[];for(const id of ids){const x=byId.get(id);all.add(id);if(x)assets.push(x);else missing.push(id)}return {id:s.id,title:s.title,checked:s.status==='done',assets,missing}})
 const items=w.works.filter(x=>all.has(x.id)||x.link?.projectId===p.id),jobs=(w.batchQueue||[]).filter(j=>j.target?.projectId===p.id)
 const logs=w.logs.filter(l=>l.link?.projectId===p.id)
 const remoteItems=items.filter(x=>x.kind!==3&&/^https?:\/\//i.test(x.source)).length
 return {title:p.title,stages,items,remoteItems,missing:new Set(stages.flatMap(s=>s.missing)).size,checked:stages.filter(s=>s.checked).length,queued:jobs.filter(x=>x.status==='queued').length,inFlight:jobs.filter(x=>x.status==='running'||x.status==='waiting').length,unresolved:jobs.filter(x=>x.status==='failed'||x.status==='interrupted').length,logIssues:logs.filter(x=>x.status==='failed'||x.status==='interrupted').length,tracking:w.task?.link?.projectId===p.id}
}
const plain=(v:string)=>v.replace(/[\r\n\t]/g,' ').slice(0,130)
export function deliveryNote(r:ReturnType<typeof deliverySummary>){
 return ['项目交付核对单｜'+plain(r.title),'这是本设备记录，不代表客户已验收、媒体实际可访问或账单已结算。','',
 '人工勾选：'+r.checked+'/'+r.stages.length+'；关联作品：'+r.items.length+'；外部媒体链接：'+r.remoteItems+'；缺失引用：'+r.missing,
 '队列：待执行 '+r.queued+'，处理中/待结果 '+r.inFlight+'，失败或结果待核对 '+r.unresolved+'。活动追踪：'+(r.tracking?'有':'无')+'。历史异常日志 '+r.logIssues+' 条（可能与队列重叠）。','',
 ...r.stages.map(s=>(s.checked?'[已勾选] ':'[未勾选] ')+plain(s.title)+' ｜ '+s.assets.map(a=>typeName(a.kind)).join('、')+(s.assets.length?'':'未关联作品')+(s.missing.length?' ｜ 缺失引用 '+s.missing.length:'')),
 '','核对：素材权利、媒体可用性和最终交付格式需人工确认。此文件不含作品正文、模型请求、媒体网址、账号、金额或可执行任务。'].join('\n')
}
