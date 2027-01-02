import {useEffect,useRef,useState} from 'react'
import {TaskReceiptPanel,type VideoTaskReceipt} from './TaskReceiptPanel'

export type CatalogLevel='profile'|'catalog'|'specs'|'quote'|'tasks'
export type CatalogDraft={source:'oauth-catalog';groupId:number;model:string;seconds?:number;resolution?:string}
type Group={id:number;name:string;default:boolean;protocol:string;billingMode:string}
type Spec={minSeconds:number;maxSeconds:number;stepSeconds:number;resolution:string;explicitResolution:boolean}
type Quote={amount:string;currency:'USD';quotedAt:string}
type Actions={groups:{input:{kind:'groups'};output:{groups:Group[];canRead:boolean;canQuote:boolean;canTasks?:boolean}};
 models:{input:{kind:'models';groupId:number};output:{models:string[]}};
 spec:{input:{kind:'spec';groupId:number;model:string};output:Spec};
 quote:{input:{kind:'quote';groupId:number;model:string;seconds:number;resolution:string};output:Quote};
 task:{input:{kind:'task';groupId:number;operationId:string};output:VideoTaskReceipt}}
export type CatalogBridge=<K extends keyof Actions>(q:Actions[K]['input']&{kind:K})=>Promise<Actions[K]['output']>
export function CatalogPanel({query,onPick,disabled,level,onSessionInvalid}:{query:CatalogBridge;onPick?:(draft:CatalogDraft)=>void;disabled?:boolean;level?:CatalogLevel;onSessionInvalid?:()=>void}){
 const [groups,setGroups]=useState<Group[]>([]),[group,setGroup]=useState(0),[models,setModels]=useState<string[]>([]),[model,setModel]=useState('')
 const [directoryLoaded,setDirectoryLoaded]=useState(false)
 const [rights,setRights]=useState({read:false,quote:false,tasks:false}),[spec,setSpec]=useState<Spec>(),[seconds,setSeconds]=useState(''),[quote,setQuote]=useState<Quote>()
 const [busy,setBusy]=useState(false),[note,setNote]=useState(''),serial=useRef(0)
 useEffect(()=>()=>{serial.current++},[])
 function clearDetails(){setSpec(undefined);setSeconds('');setQuote(undefined)}
 function errorText(e:unknown){
   const m=String(e)
   return m.includes('401')?'授权已失效，请退出后重新登录。':m.includes('403')?'测试站未允许此分组、模型或权限，请刷新目录或重新授权。':m.includes('409')?'站点没有可确认的规格或售价；不会使用猜测值。':'本次读取未完成。请确认 B 站已部署对应接口，再手动重试。'
 }
 async function run<T>(f:()=>Promise<T>,ok:(v:T)=>void){
   const id=++serial.current;setBusy(true);setNote('')
   try{const r=await f();if(id===serial.current)ok(r)}
   catch(e){if(id===serial.current)setNote(errorText(e))}
   finally{if(id===serial.current)setBusy(false)}
 }
 const fieldStyle={maxWidth:'100%',minHeight:44}
 const locked=!!disabled||busy,n=Number(seconds),valid=!!spec&&seconds!==''&&Number.isSafeInteger(n)&&n>=spec.minSeconds&&n<=spec.maxSeconds&&(n-spec.minSeconds)%spec.stepSeconds===0
 function loadGroups(){setDirectoryLoaded(false);setGroups([]);setModels([]);setGroup(0);setModel('');clearDetails();setRights({read:false,quote:false,tasks:false})
   void run(()=>query({kind:'groups'}),v=>{setDirectoryLoaded(true);setGroups(v.groups);setRights({read:v.canRead,quote:v.canQuote,tasks:v.canTasks===true});setNote(v.groups.length?'请选择一个分组。':'当前账号没有可浏览的分组。')})}
 function changeGroup(g:number){setGroup(g);setModels([]);setModel('');clearDetails();setNote('')
   if(g)void run(()=>query({kind:'models',groupId:g}),v=>{setModels(v.models);setNote(v.models.length?'请选择模型。':'该组没有返回模型。')})}
 return <section aria-label="测试站模型目录"><h4>已授权模型目录</h4><p>这里读取账号能看到的模型，不代表上游在线。规格与当前售价需额外授权，均不会创建订单。</p>
 <button style={fieldStyle} type="button" disabled={locked} onClick={loadGroups}>读取分组目录</button>
 {!!groups.length&&<label> 授权分组 <select style={fieldStyle} value={group} disabled={locked} onChange={e=>changeGroup(Number(e.target.value))}><option value={0}>选择分组</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}{g.default?'（默认）':''} · #{g.id}</option>)}</select></label>}
 {!!models.length&&<label> 本组模型 <select style={fieldStyle} value={model} disabled={locked} onChange={e=>{setModel(e.target.value);clearDetails();setNote('')}}><option value="">选择模型</option>{models.map(m=><option key={m} value={m}>{m}</option>)}</select></label>}
 {model&&<div><button style={fieldStyle} type="button" disabled={locked||!rights.read} onClick={()=>{clearDetails();void run(()=>query({kind:'spec',groupId:group,model}),s=>{setSpec(s);setSeconds(String(s.minSeconds))})}}>读取视频规格</button>{!rights.read&&<small> 未授权媒体规格，可退出重新选择权限。</small>}</div>}
 {spec&&<div><p>站点规格：{spec.resolution} · {spec.minSeconds}–{spec.maxSeconds} 秒 · 步长 {spec.stepSeconds} 秒</p><label>视频时长（秒） <input style={fieldStyle} type="number" min={spec.minSeconds} max={spec.maxSeconds} step={spec.stepSeconds} value={seconds} disabled={locked} onChange={e=>{setSeconds(e.target.value);setQuote(undefined);setNote('')}}/></label>
 <button style={fieldStyle} type="button" disabled={locked||!valid||!rights.quote} onClick={()=>{setQuote(undefined);void run(()=>query({kind:'quote',groupId:group,model,seconds:n,resolution:spec.resolution}),setQuote)}}>查当前每条售价</button>{!rights.quote&&<small> 未授权报价。</small>}</div>}
 {quote&&<p>站点售价快照：{quote.amount} {quote.currency} / 条，{new Date(quote.quotedAt).toLocaleString()}。不是锁价或订单。</p>}
 {model&&onPick&&<button style={fieldStyle} type="button" disabled={locked||!!spec&&!valid} onClick={()=>{onPick({source:'oauth-catalog',groupId:group,model,...(spec?{seconds:n,resolution:spec.resolution}:{})});setNote('模型选择已回填为草稿，未提交生成。')}}>使用此选择填写创作草稿</button>}
 {level==='tasks'&&<TaskReceiptPanel key={group} groupId={group} ready={rights.tasks} directoryLoaded={directoryLoaded} disabled={locked} query={q=>query(q)} onSessionInvalid={onSessionInvalid}/>}
 <p><small>此入口不使用 API Key，不创建媒体任务，不扣费。</small></p>{(note||busy)&&<p role="status">{busy?'正在读取测试站…':note}</p>}</section>
}
