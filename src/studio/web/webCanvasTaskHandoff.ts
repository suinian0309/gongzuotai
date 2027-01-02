/** A transient, read-only review source, never a saved account reference, order or execution receipt. */
import {canvasId,decodeCanvas,serializeCanvas,type CanvasDraft,type CanvasDraftNode} from './WebCanvasModel'
import type {WebCatalogGroup,WebTaskReceipt} from './webCatalogClient'
import type {VideoAccountingState} from '../TaskReceiptPanel'
import type {VideoTask} from './vendor/videofly/video-task-storage'
import type {LabTask,LabScope,LabIdentity,LabState,LabKind,LabScenario} from './webMediaLab'
export type CanvasTaskHandoff=(
 {source:'account';operationId:string;groupId:number;groupName:string;environment:'b-test'|'production';model:string;seconds:number;resolution:string;state:VideoAccountingState;status:string;observedAt:string;createdAt:string}
 |{source:'demo';demoId:string;model:string;mode:string;status:VideoTask['status'];createdAt:string;draft?:string}
 |{source:'lab';operationId:string;groupId:number;model:string;mediaKind:LabKind;spec:string;status:LabState;scenario:LabScenario;createdAt:string;updatedAt:string;resultAvailable:boolean}
)&{handoffId:string;expiresAt:number}
const op=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s)
const secret=/(?:https?:\/\/|\b(?:data|blob|file|javascript|vbscript):|\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{8,}|aat\.[A-Za-z0-9_-]{12,}|art_[A-Za-z0-9_-]{12,}|Bearer\s+|(?:api[_-]?key|token|cookie|password|authorization)\s*[:=]))/i
const accountStates=['reserved','sending','review','submitted','capture','refund','settled','refunded'] as const
const demoStates=['pending','generating','completed','failed'] as const
const safeText=(s:unknown,max:number):s is string=>typeof s==='string'&&!!s.trim()&&s.length<=max&&!/[\u0000-\u001f\u007f]/.test(s)&&!secret.test(s)
const date=(s:unknown):s is string=>typeof s==='string'&&s.length<=64&&/^\d{4}-\d{2}-\d{2}T/.test(s)&&Number.isFinite(Date.parse(s))
const permittedTime=(t:number,now:number)=>Number.isFinite(t)&&t>now&&t<=now+5*60_000
export const taskAccountingLabels:Record<VideoAccountingState,string>={reserved:'已记录预扣意图',sending:'发送阶段，结果未明',review:'本地待核对',submitted:'已记录提交，结果待核对',capture:'待正式结算',refund:'待退款处理',settled:'本地账务已结算',refunded:'本地已记录退款'}
export const demoReviewLabels:Record<VideoTask['status'],string>={pending:'已确认，等待模拟接单',generating:'已模拟接单，待演示回执',completed:'演示已完成',failed:'演示失败'}
export function makeAccountTaskHandoff(receipt:WebTaskReceipt,group:WebCatalogGroup,environment:'b-test'|'production',observedAt:string,until:number,now=Date.now()):CanvasTaskHandoff{
 if(!op(receipt.operationId)||receipt.groupId!==group.groupId||!Number.isSafeInteger(group.groupId)||group.groupId<=0||
    !safeText(group.name,120)||!safeText(receipt.model,160)||!Number.isSafeInteger(receipt.seconds)||receipt.seconds<=0||receipt.seconds>3600||
    !safeText(receipt.resolution,40)||!accountStates.includes(receipt.state)||!/^[a-z][a-z0-9_-]{0,39}$/.test(receipt.status)||
    receipt.automaticRetry!==false||!date(receipt.createdAt)||!date(observedAt)||!['production','b-test'].includes(environment))
  throw Error('无法将不完整的原操作回执带入画布。')
 const expiresAt=Math.min(until,now+120_000)
 if(!permittedTime(expiresAt,now))throw Error('原操作授权目录已过期，请重新读取。')
 // Exclude taskId, prechargedAmount, payment/settlement details, prompt and binding.
 return {source:'account',handoffId:canvasId(),expiresAt,operationId:receipt.operationId,groupId:group.groupId,groupName:group.name,environment,
  model:receipt.model,seconds:receipt.seconds,resolution:receipt.resolution,state:receipt.state,status:receipt.status,observedAt,createdAt:receipt.createdAt}
}
export function safeRehearsalDraft(text:unknown):string|undefined{
 if(typeof text!=='string'||!text.trim()||text.length>2000||secret.test(text)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text))return
 // The rehearsal stores no media payload; remove local marker and operation-like IDs before any editable copy.
 return text.replace(/@素材\d+/g,'[素材未交接，请重新选择]').replace(/(?:video_proxy_)?[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi,'[编号未交接]')
}
export function makeDemoTaskHandoff(task:VideoTask,now=Date.now()):CanvasTaskHandoff{
 if(!op(task.videoId)||!safeText(task.model,180)||!safeText(task.mode,160)||!demoStates.includes(task.status)||!Number.isFinite(task.createdAt)||
    task.createdAt>now+60_000||task.createdAt<=now-24*60*60_000)throw Error('演示记录无效或已过期。')
 const expiresAt=Math.min(now+120_000,task.createdAt+24*60*60_000),draft=safeRehearsalDraft(task.prompt)
 if(!permittedTime(expiresAt,now))throw Error('演示记录已过期。')
 return {source:'demo',handoffId:canvasId(),expiresAt,demoId:task.videoId,model:task.model,mode:task.mode,status:task.status,createdAt:new Date(task.createdAt).toISOString(),...(draft?{draft}:{})}
}
export const labReviewLabels:Record<LabState,string>={queued:'已排队',running:'测试执行中',completed:'合成测试已完成',failed:'明确测试失败',unknown:'结果未知，仅核对原号',cancelled:'已取消测试'}
export function makeLabTaskHandoff(task:LabTask,identity:LabIdentity,scope:LabScope,now=Date.now()):CanvasTaskHandoff{
 if(task.kind!=='synthetic-local'||task.automaticRetry!==false||!op(task.operationId)||task.operationId!==identity.operationId||task.groupId!==identity.groupId||
    !Number.isSafeInteger(task.groupId)||task.groupId<=0||!scope.groups.includes(task.groupId)||!scope.mediaKinds.includes(task.mediaKind)||
    scope.pricingPolicy!=='no-commercial-quote'||!Object.hasOwn(labReviewLabels,task.state)||!['success','failure','unknown'].includes(task.scenario)||
    !Number.isSafeInteger(task.createdAt)||!Number.isSafeInteger(task.updatedAt)||task.createdAt<=0||task.updatedAt<task.createdAt||
    typeof task.resultAvailable!=='boolean'||task.resultAvailable&&task.state!=='completed')
  throw Error('本机合成测试回执或所属范围不完整。')
 const spec=task.mediaKind==='image'&&task.model==='synthetic-fixed-image'&&task.width===1024&&task.height===1024?'1024 × 1024 PNG':
  task.mediaKind==='video'&&task.model==='synthetic-fixed-video'&&task.seconds===15&&task.resolution==='720p'?'15 秒 / 720p MP4':undefined
 const expiresAt=Math.min(scope.expiresAt,now+120_000)
 if(!spec||!permittedTime(expiresAt,now))throw Error('本机合成测试规格无效或授权已过期，请读取原测试操作。')
 return {source:'lab',handoffId:canvasId(),expiresAt,operationId:task.operationId,groupId:task.groupId,model:task.model,mediaKind:task.mediaKind,spec,status:task.state,scenario:task.scenario,
  createdAt:new Date(task.createdAt).toISOString(),updatedAt:new Date(task.updatedAt).toISOString(),resultAvailable:task.resultAvailable}
}
export function appendTaskReviewGraph(current:CanvasDraft,h:CanvasTaskHandoff,includeDemoDraft=false,now=Date.now()):CanvasDraft{
 if(!permittedTime(h.expiresAt,now))throw Error('原核对卡已过期，请回原任务入口重新选择。')
 const account=h.source==='account',lab=h.source==='lab'
 const sourceId=h.source==='demo'?h.demoId:h.operationId
 if(!safeText(h.model,180)||!op(sourceId)||account&&(!safeText(h.resolution,40)||!Number.isSafeInteger(h.seconds)||h.seconds<1||h.seconds>3600)||
    lab&&(!safeText(h.spec,80)||!['image','video'].includes(h.mediaKind))||h.source==='demo'&&!safeText(h.mode,160))throw Error('核对卡规格不完整，未创建图。')
 const used=new Set([...current.nodes.map(n=>n.id),...current.edges.map(e=>e.id)])
 const fresh=()=>{for(let i=0;i<20;i++){const id=canvasId();if(!used.has(id)){used.add(id);return id}}throw Error('无法分配独立工作流标识。')}
 const y=Math.max(0,...current.nodes.map(n=>n.position.y+n.height))+90
 const spec=account?'原回执记录的模型：'+h.model+'\n原请求规格：'+h.seconds+' 秒 · '+h.resolution+'\n只作既有任务核对，不是当前可用性、报价或执行授权。':
  lab?'独立本机合成测试：'+(h.mediaKind==='image'?'图片':'视频')+'\n原固定测试规格：'+h.spec+'\n仅作既有合成操作核对，不是真实模型、商业账务、结果文件或重新执行授权。':
  '本机演示模型：'+h.model+'\n演示规格：'+h.mode+'\n不是线上模型、真实生成或费用。'
 if(spec.includes(sourceId))throw Error('规格包含来源编号，不能写入可编辑图。')
 const draft=h.source==='demo'&&includeDemoDraft?safeRehearsalDraft(h.draft):undefined
 const cards:Array<Pick<CanvasDraftNode,'title'|'text'|'action'>>=[
  {title:account?'核对原始需求（未提供原文）':lab?'核对合成测试需求（未提供原输入）':'演示需求（可编辑）',text:account?'已读取的站点回执不提供原始提示词和素材。请自行核实或填写补充说明，不编造原请求。':lab?'本机合成测试只提供原记录的固定规格和状态，不提供原始请求正文或媒体。请自行填写核对说明。':draft??'此演示记录未带入文稿或素材；可按需要填写自己的核对笔记。'},
  {title:account?'原记录规格（模型待授权）':lab?'合成测试规格（不调用模型）':'演示规格（不调用模型）',text:spec,action:'model'},
  {title:account?'账务与状态核对清单':lab?'合成测试复核清单':'演示复核清单',text:account?'请用原站点账单核对原操作记录。未取得、未找到或未知状态均不能证明无费用；不要依据本图重新提交模型任务。展现的规格不是现行报价。':lab?'结果未知或未取得时只核对原测试操作，不换号重发。本图不读取固定测试结果文件，不创建媒体，也不形成真实商业账务。':'检查本机流程状态和待补内容；演示不是媒体作品、真实账务或可重放操作。'}
 ]
 const nodes=cards.map((n,i):CanvasDraftNode=>({...n,id:fresh(),kind:'text',width:300,height:260,position:{x:40+i*355,y}}))
 const edges=[{id:fresh(),source:nodes[0].id,target:nodes[1].id},{id:fresh(),source:nodes[1].id,target:nodes[2].id}]
 return decodeCanvas(JSON.parse(serializeCanvas({...current,nodes:[...current.nodes,...nodes],edges:[...current.edges,...edges]})))
}
