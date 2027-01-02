// Model grouping follows the original repository's MIT GroupedModelPicker:
// one vendor/group -> models. This adapter does not reuse backend settings
// or fetch/widen authorization; only the supplied, projected catalog is used.
import type {Work} from '../workspace'
import {inputRoles,slotCapability,verifyRoleSummary,type LocalInputSummary} from './webInputRoleModel'
import {selectedLocalReferences,type WebReferenceAsset,type WebLocalReference} from './webPromptTools'
export type {WebReferenceAsset,WebLocalReference} from './webPromptTools'
export type ModelDurationRange={min:number;max:number;step:number}
export type ModelInputLimits={maxReferences?:number;startFrame?:boolean;endFrame?:boolean;audioReference?:boolean;videoReference?:boolean}
export type ModelQuoteSummary={amount:string;currency:string;seconds:number;resolution:string;quotedAt:string}
export type WebModel={
 id:string;label:string;vendor:string;kind:'image'|'video'|'text'|'unknown';description?:string
 ratios:string[];durations:number[];resolutions:string[];capability?:string[]
 billing?:{basis:'item'|'second';amount:number;unit:string}
 // Actual endpoint model identity is separate from the group-qualified UI row key.
 modelId?:string;groupId?:number;manufacturer?:string;durationRange?:ModelDurationRange;inputLimits?:ModelInputLimits;observedQuote?:ModelQuoteSummary;specObservedAt?:string
 evidence:'demo'|'gateway';invokable:boolean
}
export type WebOrderDraft={modelId:string;prompt:string;ratio?:string;seconds?:number;resolution?:string;localReferences?:WebLocalReference[];localRoleInputs?:LocalInputSummary[]}
export type WebCreatorRoute='tasks'|'assets'|'projects'|'drama'|'reference'|'status'
export type WebCreatorDeskProps={
 mode:'create'|'models';catalog:readonly WebModel[];authorizedCatalog?:boolean
 onReview:(draft:WebOrderDraft)=>void
 onCanvasDraft?:(text:string)=>void
 onNavigate:(route:WebCreatorRoute)=>void
 onModeChange?:(mode:'create'|'models')=>void
 prefill?:{id:string;text:string}
 assets?:readonly WebReferenceAsset[]
 imageWorks?:readonly Work[]
 onSaveImageWork?:(w:Work)=>Promise<void>
}
export type CreatorKind=WebModel['kind']
export type ModelFilter={query:string;kind:'all'|CreatorKind;vendor:string;groupId?:number;favoritesOnly:boolean;availableOnly:boolean;verifiedOnly?:boolean;referenceFilter?:'all'|'known'|'start'|'end';sort:'catalog'|'name'|'vendor'|'authorized'}
export const kindNames={image:'图片',video:'视频',text:'文字',unknown:'待核实'} as const
const idValid=(id:unknown):id is string=>typeof id==='string'&&id.trim()===id&&id.length>0&&id.length<=180&&!/[\u0000-\u001f\u007f]/.test(id)
const value=(v:unknown,n:number)=>typeof v==='string'&&!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v)?v.trim().slice(0,n):''
const options=(v:unknown)=>Array.isArray(v)?[...new Set(v.flatMap(s=>{const p=value(s,80);return p?[p]:[]}))].slice(0,40):[]
const durations=(v:unknown)=>Array.isArray(v)?[...new Set(v.filter(n=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=86400))].slice(0,60):[]
const nonnegative=(n:unknown,max:number):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=max
const date=(s:unknown):s is string=>typeof s==='string'&&s.length<=64&&Number.isFinite(Date.parse(s))&&/^\d{4}-\d{2}-\d{2}T/.test(s)
function projectRange(range:ModelDurationRange|undefined):ModelDurationRange|undefined{
 return range&&nonnegative(range.min,86400)&&range.min>0&&nonnegative(range.max,86400)&&range.max>=range.min&&nonnegative(range.step,86400)&&range.step>0&&(range.max-range.min)%range.step===0?{min:range.min,max:range.max,step:range.step}:undefined
}
function projectInputs(limits:ModelInputLimits|undefined):ModelInputLimits|undefined{
 if(!limits)return
 const fields:ModelInputLimits={}
 if(nonnegative(limits.maxReferences,100))fields.maxReferences=limits.maxReferences
 if(typeof limits.startFrame==='boolean')fields.startFrame=limits.startFrame
 if(typeof limits.endFrame==='boolean')fields.endFrame=limits.endFrame
 if(typeof limits.audioReference==='boolean')fields.audioReference=limits.audioReference
 if(typeof limits.videoReference==='boolean')fields.videoReference=limits.videoReference
 return Object.keys(fields).length?fields:undefined
}
function projectQuote(q:ModelQuoteSummary|undefined):ModelQuoteSummary|undefined{
 if(!q||typeof q.amount!=='string'||!/^\d{1,15}\.\d{8}$/.test(q.amount)||typeof q.currency!=='string'||!/^[A-Z]{3}$/.test(q.currency)||!nonnegative(q.seconds,3600)||q.seconds===0||!value(q.resolution,80)||!date(q.quotedAt))return
 return {amount:q.amount,currency:q.currency,seconds:q.seconds,resolution:value(q.resolution,80),quotedAt:q.quotedAt}
}
export const displayModelId=(m:WebModel)=>m.modelId||m.id
export const modelSpecDuration=(m:WebModel)=>m.durationRange
 ?m.durationRange.min===m.durationRange.max?m.durationRange.min+' 秒':m.durationRange.min+'–'+m.durationRange.max+' 秒 / 步长 '+m.durationRange.step+' 秒'
 :m.durations.length?m.durations.join(' / ')+' 秒':'未提供'
export const modelReferenceCount=(m:WebModel)=>m.inputLimits?.maxReferences===undefined?'未提供':m.inputLimits.maxReferences===0?'明确不接参考图':'最多 '+m.inputLimits.maxReferences+' 个'
export const frameSupport=(supported:boolean|undefined)=>supported===true?'支持':supported===false?'明确不支持':'未提供'
export const comparisonPrice=(m:WebModel)=>m.observedQuote?m.observedQuote.amount+' '+m.observedQuote.currency+' / 条':modelPrice(m)
export function projectWebCatalog(input:readonly WebModel[]):WebModel[]{
 // A duplicate id is ambiguous: neither row may be used as a billable choice.
 const counts=new Map<string,number>()
 for(const item of input)if(item&&idValid(item.id))counts.set(item.id,(counts.get(item.id)||0)+1)
 const list:WebModel[]=[]
 for(const m of input){
  if(!m||!idValid(m.id)||counts.get(m.id)!==1||!['image','video','text','unknown'].includes(m.kind)||!['demo','gateway'].includes(m.evidence))continue
  const label=value(m.label,120),vendor=value(m.vendor,90);if(!label||!vendor)continue
  const modelId=idValid(m.modelId)?m.modelId:undefined,manufacturer=value(m.manufacturer,90),groupId=nonnegative(m.groupId,Number.MAX_SAFE_INTEGER)&&m.groupId>0?m.groupId:undefined
  const range=m.kind==='video'?projectRange(m.durationRange):undefined,limits=projectInputs(m.inputLimits),quote=m.evidence==='gateway'&&m.kind==='video'?projectQuote(m.observedQuote):undefined
  const billing=m.billing&&['item','second'].includes(m.billing.basis)&&typeof m.billing.amount==='number'&&Number.isFinite(m.billing.amount)&&m.billing.amount>=0&&value(m.billing.unit,24)
    ?{basis:m.billing.basis,amount:m.billing.amount,unit:value(m.billing.unit,24)}:undefined
  // Prices are accepted only when supplied openly in the projected catalog.
  list.push({id:m.id,label,vendor,kind:m.kind,evidence:m.evidence,invokable:m.invokable===true,
    description:value(m.description,500),ratios:options(m.ratios),resolutions:options(m.resolutions),durations:m.kind==='video'?durations(m.durations):[],capability:options(m.capability),...(billing?{billing}:{}),...(modelId?{modelId}:{}),...(manufacturer?{manufacturer}:{}),...(groupId?{groupId}:{}),...(range?{durationRange:range}:{}),...(limits?{inputLimits:limits}:{}),...(quote?{observedQuote:quote}:{}),...(m.evidence==='gateway'&&date(m.specObservedAt)?{specObservedAt:m.specObservedAt}:{})})
 }
 return list
}
export function groupWebModels(models:readonly WebModel[]):Array<{vendor:string;models:WebModel[]}>{
 const groups=new Map<string,WebModel[]>()
 for(const m of models){const existing=groups.get(m.vendor)||[];existing.push(m);groups.set(m.vendor,existing)}
 return [...groups].map(([vendor,models])=>({vendor,models}))
}
export function filterWebModels(models:readonly WebModel[],f:ModelFilter,favorites:ReadonlySet<string>):WebModel[]{
 const q=f.query.trim().toLocaleLowerCase()
 const list=models.filter(m=>(f.kind==='all'||m.kind===f.kind)&&(!f.vendor||m.vendor===f.vendor)&&(!f.groupId||m.groupId===f.groupId)&&(!f.favoritesOnly||favorites.has(m.id))&&(!f.availableOnly||m.invokable)&&(!f.verifiedOnly||!!m.specObservedAt)&&(!f.referenceFilter||f.referenceFilter==='all'||(f.referenceFilter==='known'?!!m.inputLimits:f.referenceFilter==='start'?m.inputLimits?.startFrame===true:m.inputLimits?.endFrame===true))&&(!q||[m.id,m.modelId,m.label,m.vendor,m.manufacturer,m.description,...(m.capability||[])].join(' ').toLocaleLowerCase().includes(q)))
 if(f.sort==='name')list.sort((a,b)=>a.label.localeCompare(b.label,'zh-CN'))
 if(f.sort==='vendor')list.sort((a,b)=>a.vendor.localeCompare(b.vendor,'zh-CN')||a.label.localeCompare(b.label,'zh-CN'))
 if(f.sort==='authorized'){const score=(m:WebModel)=>m.invokable&&m.evidence==='gateway'?2:m.specObservedAt?1:0;list.sort((a,b)=>score(b)-score(a))}
 return list
}
// A prefill is an editable creative instruction, never an order or a price.
export function validCreatorPrefill(event:unknown):event is {id:string;text:string}{
 if(!event||typeof event!=='object')return false
 const e=event as {id?:unknown;text?:unknown}
 return idValid(e.id)&&typeof e.text==='string'&&e.text.length<=16000&&!!e.text.trim()
}
export type CreatorOptions={ratio:string;seconds:string;resolution:string}
export function initialCreatorOptions(model:WebModel):CreatorOptions{
 return {ratio:model.ratios[0]||'',seconds:model.durations.length?String(model.durations[0]):'',resolution:model.resolutions[0]||''}
}
export function buildWebOrderDraft(model:WebModel|undefined,prompt:string,opts:CreatorOptions,references:readonly WebLocalReference[]=[],assets:readonly WebReferenceAsset[]=[],roleInputs:readonly LocalInputSummary[]=[]):WebOrderDraft{
 if(!model)throw Error('请选择模型')
 if(!model.invokable)throw Error('该模型尚未获得可调用权限')
 const text=prompt.trim();if(!text||text.length>16000)throw Error('请输入 1–16000 字的创作提示词')
 if(model.evidence==='demo'&&text.length>2000)throw Error('本机演示最多 2000 字，长稿已保留；请手动缩短演示输入。')
 if(model.ratios.length&&!model.ratios.includes(opts.ratio))throw Error('请选择当前模型支持的画面比例')
 if(model.resolutions.length&&!model.resolutions.includes(opts.resolution))throw Error('请选择当前模型支持的分辨率')
 const seconds=Number(opts.seconds)
 if(model.durations.length&&(!opts.seconds||!model.durations.includes(seconds)))throw Error('请选择当前模型支持的时长')
 const localReferences=selectedLocalReferences(text,references,assets)
 if(model.inputLimits?.maxReferences!==undefined&&localReferences.length>model.inputLimits.maxReferences)throw Error('本机引用数量超过当前目录明确给出的参考上限。')
 const localRoleInputs=verifyRoleSummary(roleInputs)
 for(const role of inputRoles)if(localRoleInputs.some(s=>s.role===role)){const c=slotCapability(localRoleInputs,role,model.inputLimits,localReferences.length);if(c.state==='blocked')throw Error(c.text+'，请调整本机角色组合后核对。')}
 return {modelId:model.id,prompt:text,...(localReferences.length?{localReferences}:{}),...(localRoleInputs.length?{localRoleInputs}:{}),...(model.ratios.length?{ratio:opts.ratio}:{}),...(model.durations.length?{seconds}:{}),...(model.resolutions.length?{resolution:opts.resolution}:{})}
}
function number(n:number){return Number(n.toPrecision(10)).toLocaleString('en-US',{maximumSignificantDigits:10,useGrouping:false})}
export function modelPrice(model:WebModel):string|undefined{
 const b=model.billing
 if(!b||!Number.isFinite(b.amount)||b.amount<0||!b.unit||b.basis==='second'&&model.kind!=='video')return undefined
 return number(b.amount)+' '+b.unit+' / '+(b.basis==='second'?'秒':'次')
}
export function estimateModelPrice(model:WebModel,seconds:string):string|undefined{
 const b=model.billing;if(!b||!modelPrice(model))return undefined
 if(b.basis==='item')return number(b.amount)+' '+b.unit
 const n=Number(seconds);if(!seconds||!model.durations.includes(n))return undefined
 const total=b.amount*n
 return Number.isFinite(total)?number(total)+' '+b.unit:undefined
}
export function createDemoWebCatalog():WebModel[]{
 // Fictional model names, all explicitly marked demonstration. No simulated
 // price, supplier metrics, or claim of real gateway authorization.
 return [
  {id:'demo-image-layout',label:'构图草稿 · 演示',vendor:'Studio 本地示例',kind:'image',description:'仅展示图像创作的比例、尺寸和审核流程，不生成远程图片。',ratios:['1:1','16:9','9:16'],durations:[],resolutions:['720p','1080p'],capability:['文生图（界面示例）'],evidence:'demo',invokable:true},
  {id:'demo-video-shot',label:'镜头短片 · 演示',vendor:'Studio 本地示例',kind:'video',description:'演示分镜创作参数和待确认订单，未接真实媒体模型。',ratios:['16:9','9:16'],durations:[5,10,15],resolutions:['540p','720p'],capability:['短片规格（界面示例）'],evidence:'demo',invokable:true},
  {id:'demo-image-detail',label:'细节画布 · 演示',vendor:'创作演示目录',kind:'image',description:'用于切换第二种参数组合，不能视为线上模型。',ratios:['1:1','4:5'],durations:[],resolutions:['512×512','1024×1024'],capability:['规范画布（界面示例）'],evidence:'demo',invokable:true},
  {id:'demo-writing',label:'创作提纲 · 演示',vendor:'创作演示目录',kind:'text',description:'仅测试文字创作草稿进入审核流程。',ratios:[],durations:[],resolutions:[],capability:['文字草稿（界面示例）'],evidence:'demo',invokable:true},
  {id:'demo-video-locked',label:'未授权短片 · 演示',vendor:'创作演示目录',kind:'video',description:'演示未授权模型只能查看、不能进入提交审核。',ratios:['1:1'],durations:[10],resolutions:['720p'],capability:[],evidence:'demo',invokable:false}
 ]
}
