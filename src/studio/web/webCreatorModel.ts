// Model grouping follows the original repository's MIT GroupedModelPicker:
// one vendor/group -> models. This adapter does not reuse backend settings
// or fetch/widen authorization; only the supplied, projected catalog is used.
import {selectedLocalReferences,type WebReferenceAsset,type WebLocalReference} from './webPromptTools'
export type {WebReferenceAsset,WebLocalReference} from './webPromptTools'
export type WebModel={
 id:string;label:string;vendor:string;kind:'image'|'video'|'text'|'unknown';description?:string
 ratios:string[];durations:number[];resolutions:string[];capability?:string[]
 billing?:{basis:'item'|'second';amount:number;unit:string}
 evidence:'demo'|'gateway';invokable:boolean
}
export type WebOrderDraft={modelId:string;prompt:string;ratio?:string;seconds?:number;resolution?:string;localReferences?:WebLocalReference[]}
export type WebCreatorRoute='tasks'|'assets'|'projects'|'drama'|'reference'|'status'
export type WebCreatorDeskProps={
 mode:'create'|'models';catalog:readonly WebModel[];authorizedCatalog?:boolean
 onReview:(draft:WebOrderDraft)=>void
 onCanvasDraft?:(text:string)=>void
 onNavigate:(route:WebCreatorRoute)=>void
 onModeChange?:(mode:'create'|'models')=>void
 prefill?:{id:string;text:string}
 assets?:readonly WebReferenceAsset[]
}
export type CreatorKind=WebModel['kind']
export type ModelFilter={query:string;kind:'all'|CreatorKind;vendor:string;favoritesOnly:boolean;availableOnly:boolean;sort:'catalog'|'name'|'vendor'|'authorized'}
export const kindNames={image:'图片',video:'视频',text:'文字',unknown:'待核实'} as const
const idValid=(id:unknown):id is string=>typeof id==='string'&&id.trim()===id&&id.length>0&&id.length<=180&&!/[\u0000-\u001f\u007f]/.test(id)
const value=(v:unknown,n:number)=>typeof v==='string'&&!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v)?v.trim().slice(0,n):''
const options=(v:unknown)=>Array.isArray(v)?[...new Set(v.flatMap(s=>{const p=value(s,80);return p?[p]:[]}))].slice(0,40):[]
const durations=(v:unknown)=>Array.isArray(v)?[...new Set(v.filter(n=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=86400))].slice(0,60):[]
export function projectWebCatalog(input:readonly WebModel[]):WebModel[]{
 // A duplicate id is ambiguous: neither row may be used as a billable choice.
 const counts=new Map<string,number>()
 for(const item of input)if(item&&idValid(item.id))counts.set(item.id,(counts.get(item.id)||0)+1)
 const list:WebModel[]=[]
 for(const m of input){
  if(!m||!idValid(m.id)||counts.get(m.id)!==1||!['image','video','text','unknown'].includes(m.kind)||!['demo','gateway'].includes(m.evidence))continue
  const label=value(m.label,120),vendor=value(m.vendor,90);if(!label||!vendor)continue
  const billing=m.billing&&['item','second'].includes(m.billing.basis)&&typeof m.billing.amount==='number'&&Number.isFinite(m.billing.amount)&&m.billing.amount>=0&&value(m.billing.unit,24)
    ?{basis:m.billing.basis,amount:m.billing.amount,unit:value(m.billing.unit,24)}:undefined
  // Prices are accepted only when supplied openly in the projected catalog.
  list.push({id:m.id,label,vendor,kind:m.kind,evidence:m.evidence,invokable:m.invokable===true,
    description:value(m.description,500),ratios:options(m.ratios),resolutions:options(m.resolutions),durations:m.kind==='video'?durations(m.durations):[],capability:options(m.capability),...(billing?{billing}:{})})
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
 const list=models.filter(m=>(f.kind==='all'||m.kind===f.kind)&&(!f.vendor||m.vendor===f.vendor)&&(!f.favoritesOnly||favorites.has(m.id))&&(!f.availableOnly||m.invokable)&&(!q||[m.id,m.label,m.vendor,m.description,...(m.capability||[])].join(' ').toLocaleLowerCase().includes(q)))
 if(f.sort==='name')list.sort((a,b)=>a.label.localeCompare(b.label,'zh-CN'))
 if(f.sort==='vendor')list.sort((a,b)=>a.vendor.localeCompare(b.vendor,'zh-CN')||a.label.localeCompare(b.label,'zh-CN'))
 if(f.sort==='authorized')list.sort((a,b)=>Number(b.invokable&&b.evidence==='gateway')-Number(a.invokable&&a.evidence==='gateway'))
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
export function buildWebOrderDraft(model:WebModel|undefined,prompt:string,opts:CreatorOptions,references:readonly WebLocalReference[]=[],assets:readonly WebReferenceAsset[]=[]):WebOrderDraft{
 if(!model)throw Error('请选择模型')
 if(!model.invokable)throw Error('该模型尚未获得可调用权限')
 const text=prompt.trim();if(!text||text.length>16000)throw Error('请输入 1–16000 字的创作提示词')
 if(model.evidence==='demo'&&text.length>2000)throw Error('本机演示最多 2000 字，长稿已保留；请手动缩短演示输入。')
 if(model.ratios.length&&!model.ratios.includes(opts.ratio))throw Error('请选择当前模型支持的画面比例')
 if(model.resolutions.length&&!model.resolutions.includes(opts.resolution))throw Error('请选择当前模型支持的分辨率')
 const seconds=Number(opts.seconds)
 if(model.durations.length&&(!opts.seconds||!model.durations.includes(seconds)))throw Error('请选择当前模型支持的时长')
 const localReferences=selectedLocalReferences(text,references,assets)
 return {modelId:model.id,prompt:text,...(localReferences.length?{localReferences}:{}),...(model.ratios.length?{ratio:opts.ratio}:{}),...(model.durations.length?{seconds}:{}),...(model.resolutions.length?{resolution:opts.resolution}:{})}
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
