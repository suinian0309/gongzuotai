import {summarizeRoleCounts,verifyRoleSummary,type LocalInputSummary} from './webInputRoleModel'
import {videoTaskStorage,type VideoTask} from './vendor/videofly/video-task-storage'
/** A preview of a transaction envelope, NOT a provider SDK or a second ledger. */
export type DemoModel={id:string;label:string;kind:string;evidence:'demo'|'gateway';invokable:boolean;ratios:string[];resolutions:string[];durations:number[];billing?:{amount:number;basis:'item'|'second';unit:string}}
export type DemoDraft={modelId:string;prompt:string;ratio?:string;seconds?:number;resolution?:string;localRoleInputs?:LocalInputSummary[]}
export type RehearsalReview={id:string;expiresAt:number;label:string;basis:string;total:number;mode:string;draft:DemoDraft}
const scope='offline-rehearsal'
export function makeReview(d:DemoDraft,m:DemoModel|undefined,now=Date.now(),id=crypto.randomUUID()):RehearsalReview{
 if(!m||m.evidence!=='demo'||!m.invokable||m.id!==d.modelId||!m.billing)throw Error('没有可确认的演示报价；不会请求站点')
 const prompt=d.prompt.trim();if(!prompt||prompt.length>2000)throw Error('请输入 1 至 2000 字的演示需求')
 if((d.ratio&&!m.ratios.includes(d.ratio))||(d.seconds!==undefined&&!m.durations.includes(d.seconds))||(d.resolution&&!m.resolutions.includes(d.resolution)))throw Error('规格与所选模型不匹配')
 if(m.billing.basis==='second'&&(!d.seconds||d.seconds<=0))throw Error('请先选定时长')
 if(!Number.isFinite(m.billing.amount)||m.billing.amount<0||m.billing.amount>100000)throw Error('无有效报价')
 const total=+(m.billing.amount*(m.billing.basis==='second'?d.seconds!:1)).toFixed(4)
 const localRoleInputs=verifyRoleSummary(d.localRoleInputs||[]),roleMode=localRoleInputs.length?'本机角色核对：'+summarizeRoleCounts(localRoleInputs):''
 return {id,expiresAt:now+3*60_000,label:m.label,basis:m.billing.basis==='second'?'按秒':'按次',total,mode:[m.kind,d.ratio,d.seconds?d.seconds+'s':'',d.resolution,roleMode].filter(Boolean).join(' · '),draft:{modelId:d.modelId,ratio:d.ratio,seconds:d.seconds,resolution:d.resolution,prompt,...(localRoleInputs.length?{localRoleInputs}:{})}}
}
export function acceptReview(r:RehearsalReview,now=Date.now()){
 if(now>=r.expiresAt)throw Error('演示报价已过期，请重新预览')
 videoTaskStorage.addTask({userId:scope,videoId:r.id,prompt:r.draft.prompt,model:r.label,mode:r.mode,status:'pending',createdAt:now})
}
export const listRehearsals=()=>videoTaskStorage.getAllTasks(scope).slice().reverse()
export function transitionDemo(id:string,action:'start'|'complete'|'fail'){
 const x=listRehearsals().find(t=>t.videoId===id);if(!x)throw Error('演示记录不存在或已过期')
 const next=action==='start'&&x.status==='pending'?'generating':action==='complete'&&x.status==='generating'?'completed':action==='fail'&&x.status==='generating'?'failed':null
 if(!next)throw Error('该状态不能执行此步骤，未提交新任务')
 videoTaskStorage.updateTask(id,{status:next},scope)
}
export function clearRehearsals(){videoTaskStorage.clear(scope)}
export function receiptText(t:VideoTask){return ['KejiCode Studio · 本机演示回执（非账单、非生成作品）','操作号：'+t.videoId,'模型：'+t.model,'规格：'+t.mode,'状态：'+t.status,'时间：'+new Date(t.createdAt).toISOString(),'实际服务调用：0；真实扣款：0。','需求：'+t.prompt].join('\n')}
