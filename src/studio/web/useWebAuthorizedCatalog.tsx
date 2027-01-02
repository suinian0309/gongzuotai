import {useCallback,useEffect,useRef,useState} from 'react'
import {loadWebCatalogGroups,loadWebCatalogModels,loadWebMediaSpec,loadWebMediaQuote,type WebCatalogGroups,type WebMediaSpec,type WebMediaQuoteRequest,type WebMediaQuote,type WebCatalogStatus} from './webCatalogClient'
import {catalogAccessCurrent,readCatalogAccess,type CatalogAccessResult,type CatalogAccessState} from './webCatalogAccessClient'
import {WebCatalogAccessStatus} from './WebCatalogAccessStatus'
import {browseGroup,browseRow,browseRows,emptyBrowse,getReadSpec,pruneQuotes,quoteFresh,quoteTtlMs,rememberGroup,rememberQuote,rememberSpec,rowId,type CatalogBrowse} from './webCatalogBrowse'
export const catalogMessages:Record<WebCatalogStatus,string>={'not-found':'原组和当前绑定内未找到此操作。',ready:'已读取本账户可见的目录。','signed-out':'此浏览器未登录本站。',expired:'本站会话已过期。',unavailable:'本站尚未注册 Web 目录服务。',forbidden:'当前账户无权限读取该目录或规格。','not-determined':'站点尚不能确定此规格或价格。','rate-limited':'站点要求稍后再试，本页不会自动重试。','invalid-request':'当前选择不是可用的规格。',offline:'设备离线。','network-error':'网络连接中断。','service-error':'站点暂不可用。','invalid-response':'站点响应未通过合同核对。',aborted:'本次读取已取消。'}
type Data={groups?:WebCatalogGroups;groupId?:number;models:string[];spec?:WebMediaSpec;env?:'b-test'|'production';browse:CatalogBrowse}
const empty=():Data=>({models:[],browse:emptyBrowse()})
const validSeconds=(s:WebMediaSpec,n:number)=>Number.isSafeInteger(n)&&n>=s.minSeconds&&n<=s.maxSeconds&&(n-s.minSeconds)%s.stepSeconds===0
export function useWebAuthorizedCatalog(active:boolean){
 const [data,set]=useState<Data>(empty),[busy,loading]=useState(false),[notice,say]=useState(''),[choice,choose]=useState('')
 const [access,setAccess]=useState<{state:CatalogAccessState;value?:CatalogAccessResult}>({state:'unchecked'}),accessRef=useRef<CatalogAccessResult>()
 const setAccessState=useCallback((state:CatalogAccessState,value?:CatalogAccessResult)=>{accessRef.current=value;setAccess({state,value})},[])
 const [seconds,setSeconds]=useState(''),[snapshot,setSnapshot]=useState<WebMediaQuote>()
 const current=useRef<AbortController>(),epoch=useRef(0),live=useRef(data);live.current=data
 const apply=(d:Data)=>{live.current=d;set(d)}
 const invalidate=useCallback((state:CatalogAccessState='unchecked',message='')=>{epoch.current++;current.current?.abort();current.current=undefined;live.current=empty();set(live.current);choose('');setSeconds('');setSnapshot(undefined);loading(false);setAccessState(state);say(message)},[setAccessState])
 const confirmed=()=>{const value=accessRef.current;if(value?.state==='granted'){if(catalogAccessCurrent(value))return value;invalidate('grant-expired','目录授权已到期；已有数据已清除。')}return undefined}
 const start=()=>{epoch.current++;current.current?.abort();setSnapshot(undefined);const c=new AbortController();current.current=c;loading(true);say('');return {c,id:epoch.current}}
 const stop=()=>{epoch.current++;current.current?.abort();current.current=undefined;loading(false);setSnapshot(undefined);say('')}
 const still=(id:number,c:AbortController)=>id===epoch.current&&!c.signal.aborted
 useEffect(()=>{if(!active){invalidate();return}
 const hide=()=>{if(document.visibilityState==='hidden')invalidate('unchecked','已隐藏离开窗口前的目录。')},clear=()=>invalidate('unchecked','已隐藏离开窗口前的目录。'),offline=()=>invalidate('offline')
 document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',clear);window.addEventListener('blur',clear);window.addEventListener('offline',offline)
 return ()=>{document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',clear);window.removeEventListener('blur',clear);window.removeEventListener('offline',offline);invalidate()}},[active,invalidate])
 // The grant status tells us the expiry of both the independent catalog grant
 // and the original account binding; never keep account data beyond it.
 useEffect(()=>{if(access.value?.state!=='granted')return;const expiry=access.value.expiresAt;let timer:ReturnType<typeof setTimeout>|undefined
 const tick=()=>{const remaining=expiry-Date.now();if(remaining<=0){invalidate('grant-expired','目录授权已到期；已有数据已清除。')}else timer=setTimeout(tick,Math.min(2147483647,remaining+1))};tick();return()=>{if(timer!==undefined)clearTimeout(timer)}},[access.value,invalidate])
 // Five-minute in-memory comparison window; never persist account catalog, choices or price.
 useEffect(()=>{if(!data.groups)return;const timer=setTimeout(()=>invalidate('unchecked','目录缓存已到期，请按需重新读取。'),5*60_000);return()=>clearTimeout(timer)},[data.groups,invalidate])
 // Display-only historical quotes expire separately from the active creation quote.
 useEffect(()=>{if(!data.browse.quotes.length)return
  const expires=Math.min(...data.browse.quotes.map(q=>Date.parse(q.value.quotedAt)+quoteTtlMs))
  const t=setTimeout(()=>{const d=live.current,browse=pruneQuotes(d.browse,Date.now());if(browse!==d.browse)apply({...d,browse})},Math.max(0,expires-Date.now()+5))
  return()=>clearTimeout(t)
 },[data.browse.quotes])
 function fail(s:WebCatalogStatus){
  const state:CatalogAccessState=s==='forbidden'?'permission-changed':s==='ready'||s==='not-found'||s==='not-determined'||s==='rate-limited'||s==='invalid-request'?'unchecked':s
  invalidate(state,catalogMessages[s])
 }
 async function checkAccess(readGroups=false){
  if(!active)return;invalidate();const {c,id}=start()
  const a=await readCatalogAccess(c.signal);if(!still(id,c))return
  setAccessState(a.state,a);if(a.state!=='granted'){loading(false);return}
  if(!catalogAccessCurrent(a)){invalidate('grant-expired');return}
  if(!readGroups){loading(false);say('已核对独立授权；尚未读取任何分组。');return}
  const r=await loadWebCatalogGroups(c.signal);if(!still(id,c)||!confirmed())return
  if(r.status!=='ready')return fail(r.status)
  if(r.environment!==a.environment)return fail('invalid-response')
  apply({...empty(),groups:r.data,env:r.environment});loading(false);say(r.data.groups.length?'请选择获准原组；不自动查询任何模型。':'本账户已获独立授权，但当前没有可见分组。')
 }
 const groups=()=>void checkAccess(true)
 async function selectGroup(groupId:number){if(!active||!confirmed())return;const base=live.current;if(!base.groups?.groups.some(g=>g.groupId===groupId)){invalidate();return}
  const cached=browseGroup(base.browse,groupId)
  // Return to a group already read in this short session without background requests.
  if(cached){stop();choose('');setSeconds('');apply({...base,groupId,models:cached.models,spec:undefined});say('已切换到本次会话读取的分组。核对报价仍需明确查询。');return}
  const {c,id}=start();choose('');setSeconds('');apply({...base,groupId,models:[],spec:undefined});const r=await loadWebCatalogModels(groupId,c.signal);if(!still(id,c)||!confirmed())return
  if(r.status!=='ready')return fail(r.status);if(r.environment!==base.env)return fail('invalid-response')
  apply({...base,groupId,models:r.data.models,spec:undefined,browse:rememberGroup(base.browse,groupId,r.data.models)});loading(false);say(r.data.models.length?'此分组已读取；可以继续读取其他分组，再核对单个模型规格。':'这个分组没有返回可见模型。')}
 function activateRow(groupId:number,modelId:string){const base=live.current,g=browseGroup(base.browse,groupId)
  if(!active||!confirmed()||!base.groups?.groups.some(x=>x.groupId===groupId)||!g?.models.includes(modelId))return false
  stop();const s=getReadSpec(base.browse,groupId,modelId)?.value;choose(modelId);setSeconds(s?String(s.minSeconds):'');apply({...base,groupId,models:g.models,spec:s});return true
 }
 function selectRow(id:string){const row=browseRow(live.current.browse,id);if(row)return activateRow(row.groupId,row.modelId);return false}
 function changeModel(n:string){const base=live.current;if(base.groupId&&base.models.includes(n)){activateRow(base.groupId,n);return}
  stop();choose('');setSeconds('');apply({...base,spec:undefined})}
 async function readRow(id:string){const base=live.current,row=browseRow(base.browse,id)
  if(!active||!confirmed()||!base.groups?.mediaRead||!row||!base.groups.groups.some(g=>g.groupId===row.groupId))return
  const g=browseGroup(base.browse,row.groupId);if(!g)return
  const {c,id:request}=start();choose(row.modelId);setSeconds('')
  // A new read removes old data for this identity until it is verified again.
  const browse={...base.browse,specs:base.browse.specs.filter(s=>s.groupId!==row.groupId||s.modelId!==row.modelId),quotes:base.browse.quotes.filter(q=>q.groupId!==row.groupId||q.modelId!==row.modelId)}
  apply({...base,groupId:row.groupId,models:g.models,spec:undefined,browse})
  const r=await loadWebMediaSpec(row.groupId,row.modelId,c.signal);if(!still(request,c)||!confirmed())return
  if(r.status!=='ready'){if(r.status==='not-determined'){loading(false);say(catalogMessages[r.status]);return}return fail(r.status)}
  if(r.environment!==base.env)return fail('invalid-response')
  const latest=live.current;setSeconds(String(r.data.minSeconds));apply({...latest,spec:r.data,browse:rememberSpec(latest.browse,r.data,r.observedAt)});loading(false);say('已读取当前模型的视频规格，并保留在本次只读对比中。报价另行确认读取；不会生成或扣费。')
 }
 const spec=()=>{const base=live.current;if(base.groupId&&choice)return readRow(rowId(base.groupId,choice))}
 async function quote(q:WebMediaQuoteRequest):Promise<WebMediaQuote>{const base=live.current,s=base.spec;if(!active||!confirmed()||!base.groups?.mediaQuote||q.groupId!==base.groupId||s?.modelId!==q.modelId||s.resolution!==q.resolution||!validSeconds(s,q.seconds))throw Error('报价规格与当前授权目录不符')
 const {c,id}=start(),r=await loadWebMediaQuote(q,c.signal);if(!still(id,c)||!confirmed())throw Error('选择或会话已更改，未采用旧报价');loading(false)
 if(r.status!=='ready'){if(r.status==='expired'||r.status==='signed-out'||r.status==='forbidden')fail(r.status);throw Error(catalogMessages[r.status])}
 if(r.environment!==base.env){fail('invalid-response');throw Error(catalogMessages['invalid-response'])}
 if(!quoteFresh(r.data,Date.now()))throw Error('快照时间无效或已过期，请重新查询')
 const latest=live.current;apply({...latest,browse:rememberQuote(latest.browse,r.data,Date.now())})
 setSnapshot(r.data);return r.data}
 useEffect(()=>{if(!snapshot)return;const delay=Math.max(0,quoteTtlMs-(Date.now()-Date.parse(snapshot.quotedAt)));const timer=setTimeout(()=>{setSnapshot(undefined);say('快照已过期，请按需重新查询。')},delay);return()=>clearTimeout(timer)},[snapshot])
 function changeSeconds(v:string){stop();setSeconds(v)}
 async function requestQuote(){const s=live.current.spec;if(!s||busy)return;const id=epoch.current+1;try{await quote({groupId:s.groupId,modelId:s.modelId,seconds:Number(seconds),resolution:s.resolution})}catch(e){if(id===epoch.current)say(e instanceof Error?e.message:'报价不可用')}}
 const rows=active&&access.state==='granted'?browseRows(data.browse,data.groups,Date.now()):[]
 const controls=active?<section className="kw-auth-catalog" aria-label="本站只读目录"><div><b>本站分组与规格</b><button type="button" disabled={busy} onClick={groups}>{data.groups?'重新读取我的分组':'读取我的授权分组'}</button>{data.groups&&<button type="button" onClick={()=>invalidate()}>隐藏账户目录</button>}</div>
 <WebCatalogAccessStatus state={access.state} access={access.value} busy={busy} onCheck={()=>void checkAccess(false)} onLeave={()=>invalidate()}/>
 {data.groups&&<><label>已授权原组<select aria-label="已授权分组" value={data.groupId||''} onChange={e=>{const id=Number(e.target.value);if(id)void selectGroup(id);else invalidate()}}><option value="">请选择分组</option>{data.groups.groups.map(g=><option value={g.groupId} key={g.groupId}>{g.name}{g.isDefault?'（默认）':''}{browseGroup(data.browse,g.groupId)?' · 已读':''}</option>)}</select></label>
 <small>{data.browse.loaded.length} / {data.groups.groups.length} 个分组已在本次会话读取；每个分组独立核对，名称不等于厂商；不会查询未获准分组或通用网关。</small></>}
 {!!data.models.length&&<div><label>待核对模型<select aria-label="待核对模型" value={choice} onChange={e=>changeModel(e.target.value)}><option value="">选择一个模型</option>{data.models.map(n=><option key={n} value={n}>{n}{data.groupId&&getReadSpec(data.browse,data.groupId,n)?' · 已读':''}</option>)}</select></label><button type="button" disabled={busy||!choice||!data.groups?.mediaRead} onClick={spec}>读取其视频规格</button></div>}
 <p role="status">{busy?'正在读取本站；不自动重试。':notice||'授权、原组、规格与售价分别核对。正式生成关闭。'}</p></section>:null
 const s=data.spec
 const quotePanel=s&&active&&access.state==='granted'?<section className="kw-auth-catalog kc-wc-fields" aria-label="本站视频规格与报价">
 <b>{s.modelId} · 已核对视频规格</b><label>片长（秒）<input type="number" aria-label="获准片长" value={seconds} min={s.minSeconds} max={s.maxSeconds} step={s.stepSeconds} onChange={e=>changeSeconds(e.target.value)}/></label>
 <small>{s.minSeconds}–{s.maxSeconds} 秒，步长 {s.stepSeconds} 秒 · {s.resolution} · 按条计费；输入参考数量、首尾帧、比例等未由本站目录提供。</small>
 <button type="button" disabled={busy||!data.groups?.mediaQuote||!validSeconds(s,Number(seconds))} onClick={requestQuote}>查询此规格售价</button>
 {snapshot&&<output aria-label="本站售价快照"><strong>{snapshot.amount} {snapshot.currency} / 条</strong> · {snapshot.seconds} 秒 · {snapshot.resolution}<small>采样时间 {snapshot.quotedAt}；不是锁价、下单或扣费。</small></output>}
 {!data.groups?.mediaQuote&&<small>当前会话只有规格读取权限，没有报价权限。</small>}
 </section>:null
 return {controls,rows,accessState:access.state,loadedGroups:data.browse.loaded.length,availableGroups:data.groups?.groups.length,selectRow,readRow,canReadSpec:!!(active&&access.state==='granted'&&data.groups?.mediaRead&&!busy),quotePanel,selectedId:data.groupId&&choice?rowId(data.groupId,choice):'',version:data.groups,invalidate,preflightContext:{environment:data.env,groups:data.groups,groupId:data.groupId,modelId:choice,models:data.models,spec:s,seconds,quote:snapshot}}
}
