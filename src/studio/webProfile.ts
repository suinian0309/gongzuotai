import type {AccountProfile} from './AccountPanel'
import type {VideoTaskReceipt,VideoAccountingState} from './TaskReceiptPanel'
import type {Workspace} from './workspace'

/** Only the authorized front-end adapter may provide a snapshot. The desk
 * itself never discovers accounts, queries an endpoint, reads a Key or logs in. */
export type WebProfileSnapshot={
 session:'signed-in'|'signed-out'|'unavailable'|'expired'
 environment:'b-test'|'production'
 fetchedAt?:string
 account?:AccountProfile
 receipts?:readonly VideoTaskReceipt[]
}
type State='authorized'|'signed-out'|'unavailable'|'expired'
export type ProfileReceipt={
 operationId:string;taskId:string;model:string;seconds:number;resolution:string
 state:VideoAccountingState;status:string;createdAt:string;prechargedAmount:string
}
export type ProfileView={
 state:State;environment?:WebProfileSnapshot['environment'];fetchedAt?:string
 displayName?:string;billingMode?:'wallet'|'subscription';balance?:string
 currency?:'USD';requests?:number;appActualCost?:string
 subscription?:{dailyLimit?:string;weeklyLimit?:string;monthlyLimit?:string}
 receipts:ProfileReceipt[];receiptRead:boolean;invalidReceipts:number
}
export type LocalProfileTask={key:string;kind:'文字'|'图片'|'视频';model:string;status:string;createdAt?:string;origin:'单次创作记录'|'批量队列记录'}
export const receiptAccounting:Record<VideoAccountingState,string>={
 reserved:'记录预扣意图',sending:'发送中，结果未明',review:'待账务核对',submitted:'已记录提交，结果待核对',
 capture:'待正式结算',refund:'待退款处理',settled:'站点本地账务已结算',refunded:'站点本地已记录退款'
}
const validState=(v:unknown):v is VideoAccountingState=>typeof v==='string'&&Object.prototype.hasOwnProperty.call(receiptAccounting,v)
const safeDecimal=(v:unknown,signed=false):string|undefined=>typeof v==='string'&&/^-?(?:0|[1-9]\d{0,14})(?:\.\d{1,18})?$/.test(v)&&(signed||!v.startsWith('-'))?v:undefined
const secretLike=(v:string)=>/(?:https?:\/\/|(?:^|\W)(?:sk-(?:proj-)?[A-Za-z0-9_-]{8,}|aat\.[A-Za-z0-9_-]{12,}|art_[A-Za-z0-9_-]{12,}|Bearer\s+|(?:api[_-]?key|token|cookie|password)\s*[:=]))/i.test(v)
const safeName=(v:unknown):string|undefined=>typeof v==='string'&&v.length<=80&&v.trim()&&!/[\u0000-\u001f\u007f]/.test(v)&&!secretLike(v)?v.trim():undefined
const modelName=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9._:/-]{1,128}$/.test(v)&&!secretLike(v)?v:'型号未确认'
const safeTaskId=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,256}$/.test(v)&&!secretLike(v)
const operation=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v)
const iso=(v:unknown)=>typeof v==='string'&&v.length<=50&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():undefined
const localDate=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=8.64e15?new Date(v).toISOString():undefined
const num=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:undefined
const knownStatus:Record<string,string>={queued:'排队',pending:'等待',running:'处理中',processing:'处理中',submitted:'已提交',completed:'已完成',succeeded:'已完成',success:'已完成',done:'已完成',failed:'失败',refunded:'已记录退款',canceled:'已取消',cancelled:'已取消',expired:'已过期',interrupted:'中断，结果未知',review:'待核对',paused:'暂停',waiting:'等待',error:'错误'}
export function profileStatus(v:unknown){return typeof v==='string'&&Object.prototype.hasOwnProperty.call(knownStatus,v.toLowerCase())?knownStatus[v.toLowerCase()]!:'未知／待核对'}
function parseReceipt(v:VideoTaskReceipt):ProfileReceipt|undefined{
 if(!v||!operation(v.operationId)||!safeTaskId(v.taskId)||v.automaticRetry!==false||!validState(v.state)||
    typeof v.seconds!=='number'||!Number.isFinite(v.seconds)||v.seconds<=0||v.seconds>3600||
    typeof v.resolution!=='string'||!/^[A-Za-z0-9_:xX.-]{1,32}$/.test(v.resolution)||secretLike(v.resolution))return
 const amount=safeDecimal(v.prechargedAmount),createdAt=iso(v.createdAt)
 if(amount===undefined||!createdAt)return
 return {operationId:v.operationId,taskId:v.taskId,model:modelName(v.model),seconds:v.seconds,resolution:v.resolution,
  state:v.state,status:profileStatus(v.status),prechargedAmount:amount,createdAt}
}
export function buildProfileView(input?:WebProfileSnapshot,now=Date.now()):ProfileView{
 const blank=(state:State,environment?:WebProfileSnapshot['environment']):ProfileView=>({state,environment,receipts:[],receiptRead:false,invalidReceipts:0})
 if(!input||!['b-test','production'].includes(input.environment))return blank('unavailable')
 if(input.session==='expired')return blank('expired',input.environment)
 if(input.session==='signed-out')return blank('signed-out',input.environment)
 if(input.session!=='signed-in'||input.account?.signedIn!==true||input.account.pending||input.account.failed)return blank('unavailable',input.environment)
 const account=input.account
 if(account.expiresAt!==undefined&&(!Number.isFinite(account.expiresAt)||account.expiresAt<=now))return blank('expired',input.environment)
 const currency=account.currency==='USD'?'USD':undefined
 const billingMode=account.billingMode==='wallet'||account.billingMode==='subscription'?account.billingMode:undefined
 const seen=new Set<string>(),receipts:ProfileReceipt[]=[]
 let invalidReceipts=0
 if(Array.isArray(input.receipts))for(const raw of input.receipts.slice(0,100)){
  const receipt=parseReceipt(raw)
  if(!receipt||seen.has(receipt.operationId)){invalidReceipts++;continue}
  seen.add(receipt.operationId);receipts.push(receipt)
 }
 receipts.sort((a,b)=>b.createdAt.localeCompare(a.createdAt))
 const subscription=billingMode==='subscription'&&currency&&account.subscription?{
  dailyLimit:safeDecimal(account.subscription.dailyLimit),weeklyLimit:safeDecimal(account.subscription.weeklyLimit),monthlyLimit:safeDecimal(account.subscription.monthlyLimit)
 }:undefined
 return {state:'authorized',environment:input.environment,fetchedAt:iso(input.fetchedAt),displayName:safeName(account.name),
  billingMode,currency,balance:currency&&billingMode==='wallet'?safeDecimal(account.balance,true):undefined,
  appActualCost:currency?safeDecimal(account.appActualCost):undefined,requests:num(account.requests),
  ...(subscription?{subscription}:{}),receipts,receiptRead:Array.isArray(input.receipts),invalidReceipts}
}
export function localProfileTasks(workspace?:Workspace):LocalProfileTask[]{
 if(!workspace)return []
 // Local queue and direct logs are separate evidence records; not unique
 // transactions or a substitute for usage/orders. Prompt, error, links and
 // reference material are intentionally not projected.
 const kind=(v:unknown):LocalProfileTask['kind']=>v===1||v==='image'?'图片':v===2||v==='video'?'视频':'文字'
 const list:LocalProfileTask[]=[
  ...workspace.logs.map((log,i):LocalProfileTask=>({key:'log-'+i+'-'+log.id,kind:kind(log.kind),model:modelName(log.model),status:profileStatus(log.status),createdAt:localDate(log.createdAt),origin:'单次创作记录'})),
  ...(workspace.batchQueue||[]).map((job,i):LocalProfileTask=>({key:'queue-'+i+'-'+job.id,kind:kind(job.kind),model:modelName(job.model),status:profileStatus(job.status),createdAt:localDate(job.createdAt),origin:'批量队列记录'}))
 ]
 return list.sort((a,b)=>(b.createdAt??'').localeCompare(a.createdAt??'')).slice(0,100)
}
/** Explicitly fictitious fixtures. Never passed to a site or local database. */
export function demoProfileSnapshot():WebProfileSnapshot{
 return {session:'signed-in',environment:'b-test',fetchedAt:'2026-01-01T08:00:00Z',
  account:{signedIn:true,name:'本机示例账户（虚构）',currency:'USD',billingMode:'wallet',balance:'100.00',requests:3,appActualCost:'1.25'},
  receipts:[
   {operationId:'00000000-0000-4000-8000-000000000001',taskId:'demo_video_001',model:'demo-video-example',seconds:5,resolution:'720p',state:'settled',status:'completed',prechargedAmount:'0.50',createdAt:'2026-01-01T07:30:00Z',automaticRetry:false},
   {operationId:'00000000-0000-4000-8000-000000000002',taskId:'demo_video_002',model:'demo-video-example',seconds:10,resolution:'1080p',state:'review',status:'review',prechargedAmount:'0.75',createdAt:'2026-01-01T06:30:00Z',automaticRetry:false}
  ]}
}
