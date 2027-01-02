import {useCallback,useEffect,useRef,useState} from 'react'
import {loadWebCatalogGroups,loadWebCatalogModels,loadWebMediaSpec,loadWebMediaQuote,type WebCatalogGroups,type WebMediaSpec,type WebMediaQuoteRequest,type WebMediaQuote,type WebCatalogStatus} from './webCatalogClient'
import type {WebModel} from './webCreatorModel'
export const catalogMessages:Record<WebCatalogStatus,string>={'not-found':'原组和当前绑定内未找到此操作。',ready:'已读取本账户可见的目录。','signed-out':'此浏览器未登录本站。',expired:'本站会话已过期。',unavailable:'本站尚未注册 Web 目录服务。',forbidden:'当前账户无权限读取该目录或规格。','not-determined':'站点尚不能确定此规格或价格。','rate-limited':'站点要求稍后再试，本页不会自动重试。','invalid-request':'当前选择不是可用的规格。',offline:'设备离线。','network-error':'网络连接中断。','service-error':'站点暂不可用。','invalid-response':'站点响应未通过合同核对。',aborted:'本次读取已取消。'}
type Data={groups?:WebCatalogGroups;groupId?:number;models:string[];spec?:WebMediaSpec;env?:'b-test'|'production'}
const empty=():Data=>({models:[]})
const validSeconds=(s:WebMediaSpec,n:number)=>Number.isSafeInteger(n)&&n>=s.minSeconds&&n<=s.maxSeconds&&(n-s.minSeconds)%s.stepSeconds===0
const rowId=(groupId:number,model:string)=>'g'+groupId+':'+model
export function useWebAuthorizedCatalog(active:boolean){
 const [data,set]=useState<Data>(empty),[busy,loading]=useState(false),[notice,say]=useState(''),[choice,choose]=useState('')
 const [seconds,setSeconds]=useState(''),[snapshot,setSnapshot]=useState<WebMediaQuote>()
 const current=useRef<AbortController>(),epoch=useRef(0),live=useRef(data);live.current=data
 const apply=(d:Data)=>{live.current=d;set(d)}
 const invalidate=useCallback(()=>{epoch.current++;current.current?.abort();current.current=undefined;live.current=empty();set(live.current);choose('');setSeconds('');setSnapshot(undefined);loading(false);say('')},[])
 const start=()=>{epoch.current++;current.current?.abort();setSnapshot(undefined);const c=new AbortController();current.current=c;loading(true);say('');return {c,id:epoch.current}}
 const still=(id:number,c:AbortController)=>id===epoch.current&&!c.signal.aborted
 useEffect(()=>{if(!active){invalidate();return}
 const hide=()=>{if(document.visibilityState==='hidden')invalidate()},clear=()=>invalidate()
 document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',clear);window.addEventListener('offline',clear)
 return ()=>{document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',clear);window.removeEventListener('offline',clear);invalidate()}},[active,invalidate])
 // The browser never caches an indefinite account catalog. Do not fetch on expiry.
 useEffect(()=>{if(!data.groups)return;const timer=setTimeout(()=>{invalidate();say('目录已过期，请按需重新读取。')},5*60_000);return()=>clearTimeout(timer)},[data.groups,invalidate])
 function fail(s:WebCatalogStatus){invalidate();say(catalogMessages[s])}
 async function groups(){if(!active)return;invalidate();const {c,id}=start();const r=await loadWebCatalogGroups(c.signal);if(!still(id,c))return
  if(r.status!=='ready')return fail(r.status);apply({groups:r.data,models:[],env:r.environment});loading(false);say(r.data.groups.length?'请选择获准分组；不自动查询任何模型。':'本账户当前没有可见分组。')}
 async function selectGroup(groupId:number){if(!active)return;const base=live.current;if(!base.groups?.groups.some(g=>g.groupId===groupId)){invalidate();return}
  const {c,id}=start();choose('');apply({...base,groupId,models:[],spec:undefined});const r=await loadWebCatalogModels(groupId,c.signal);if(!still(id,c))return
  if(r.status!=='ready')return fail(r.status);if(r.environment!==base.env)return fail('invalid-response')
  apply({...base,groupId,models:r.data.models,spec:undefined});loading(false);say(r.data.models.length?'只显示该分组的模型，下面可按需读取单个模型的视频规格。':'这个分组没有返回可见模型。')}
 async function spec(){const base=live.current;if(!active||!base.groups?.mediaRead||!base.groupId||!choice||!base.models.includes(choice))return
 const {c,id}=start();apply({...base,spec:undefined});const r=await loadWebMediaSpec(base.groupId,choice,c.signal);if(!still(id,c))return
 if(r.status!=='ready'){if(r.status==='not-determined'){loading(false);say(catalogMessages[r.status]);return}return fail(r.status)}
 if(r.environment!==base.env)return fail('invalid-response');setSeconds(String(r.data.minSeconds));apply({...base,spec:r.data});loading(false);say('已读取当前模型的视频规格。报价另行确认读取；不会生成或扣费。')}
 const rows:WebModel[]=(active?data.models:[]).map(model=>{const g=data.groups!.groups.find(x=>x.groupId===data.groupId)!,s=(data.spec?.modelId===model?data.spec:undefined)
 return {id:rowId(g.groupId,model),label:model,vendor:g.name,kind:s?'video':'unknown',description:s?'由本站返回的视频规格':'当前分组可见；类型未经本站规格确认',ratios:[],durations:s&&s.minSeconds===s.maxSeconds?[s.minSeconds]:[],capability:s?['视频',s.minSeconds+'–'+s.maxSeconds+' 秒，每 '+s.stepSeconds+' 秒一档']:[],resolutions:s?[s.resolution]:[],evidence:'gateway',invokable:false}})
 async function quote(q:WebMediaQuoteRequest):Promise<WebMediaQuote>{const base=live.current,s=base.spec;if(!active||!base.groups?.mediaQuote||q.groupId!==base.groupId||s?.modelId!==q.modelId||s.resolution!==q.resolution||!validSeconds(s,q.seconds))throw Error('报价规格与当前授权目录不符')
 const {c,id}=start(),r=await loadWebMediaQuote(q,c.signal);if(!still(id,c))throw Error('选择或会话已更改，未采用旧报价');loading(false)
 if(r.status!=='ready'){if(r.status==='expired'||r.status==='signed-out'||r.status==='forbidden')fail(r.status);throw Error(catalogMessages[r.status])}
 if(r.environment!==base.env){fail('invalid-response');throw Error(catalogMessages['invalid-response'])}const t=Date.parse(r.data.quotedAt)
 if(t<Date.now()-120_000||t>Date.now()+60_000)throw Error('快照时间无效或已过期，请重新查询')
 setSnapshot(r.data);return r.data}
 useEffect(()=>{if(!snapshot)return;const delay=Math.max(0,120_000-(Date.now()-Date.parse(snapshot.quotedAt)));const timer=setTimeout(()=>{setSnapshot(undefined);say('快照已过期，请按需重新查询。')},delay);return()=>clearTimeout(timer)},[snapshot])
 function changeModel(n:string){epoch.current++;current.current?.abort();loading(false);setSnapshot(undefined);setSeconds('');say('');const s=live.current;apply({...s,spec:undefined});choose(s.models.includes(n)?n:'')}
 function selectRow(id:string){const b=live.current;if(!b.groupId)return;const n=b.models.find(m=>rowId(b.groupId!,m)===id);if(n!==undefined&&n!==choice)changeModel(n)}
 function changeSeconds(v:string){epoch.current++;current.current?.abort();loading(false);setSnapshot(undefined);say('');setSeconds(v)}
 async function requestQuote(){const s=live.current.spec;if(!s||busy)return;const id=epoch.current+1;try{await quote({groupId:s.groupId,modelId:s.modelId,seconds:Number(seconds),resolution:s.resolution})}catch(e){if(id===epoch.current)say(e instanceof Error?e.message:'报价不可用')}}
 const controls=active?<section className="kw-auth-catalog" aria-label="本站只读目录"><div><b>本站分组与规格</b><button type="button" disabled={busy} onClick={groups}>{data.groups?'重新读取我的分组':'读取我的授权分组'}</button>{data.groups&&<button type="button" onClick={invalidate}>隐藏账户目录</button>}</div>
 {data.groups&&<label>已授权分组<select aria-label="已授权分组" value={data.groupId||''} onChange={e=>{const id=Number(e.target.value);if(id)void selectGroup(id);else invalidate()}}><option value="">请选择分组</option>{data.groups.groups.map(g=><option value={g.groupId} key={g.groupId}>{g.name}{g.isDefault?'（默认）':''}</option>)}</select></label>}
 {!!data.models.length&&<div><label>待核对模型<select aria-label="待核对模型" value={choice} onChange={e=>changeModel(e.target.value)}><option value="">选择一个模型</option>{data.models.map(n=><option key={n} value={n}>{n}</option>)}</select></label><button type="button" disabled={busy||!choice||!data.groups?.mediaRead} onClick={spec}>读取其视频规格</button></div>}
 <p role="status">{busy?'正在读取本站；不自动重试。':notice||'需要本站已登记的 Web 会话。只读目录和报价，不产生任务。'}</p></section>:null
 const s=data.spec
 const quotePanel=s&&active?<section className="kw-auth-catalog kc-wc-fields" aria-label="本站视频规格与报价">
 <b>{s.modelId} · 已核对视频规格</b><label>片长（秒）<input type="number" aria-label="获准片长" value={seconds} min={s.minSeconds} max={s.maxSeconds} step={s.stepSeconds} onChange={e=>changeSeconds(e.target.value)}/></label>
 <small>{s.minSeconds}–{s.maxSeconds} 秒，步长 {s.stepSeconds} 秒 · {s.resolution} · 按条计费</small>
 <button type="button" disabled={busy||!data.groups?.mediaQuote||!validSeconds(s,Number(seconds))} onClick={requestQuote}>查询此规格售价</button>
 {snapshot&&<output aria-label="本站售价快照"><strong>{snapshot.amount} {snapshot.currency} / 条</strong> · {snapshot.seconds} 秒 · {snapshot.resolution}<small>采样时间 {snapshot.quotedAt}；不是锁价、下单或扣费。</small></output>}
 {!data.groups?.mediaQuote&&<small>当前会话只有规格读取权限，没有报价权限。</small>}
 </section>:null
 return {controls,rows,selectRow,quotePanel,selectedId:data.groupId&&choice?rowId(data.groupId,choice):'',version:data.groups,invalidate,preflightContext:{environment:data.env,groups:data.groups,groupId:data.groupId,modelId:choice,models:data.models,spec:s,seconds,quote:snapshot}}
}
