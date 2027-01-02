import {useEffect,useRef,useState} from 'react'
import {TaskReceiptPanel,type TaskReceiptQuery,type VideoTaskReceipt} from '../TaskReceiptPanel'
import {loadWebCatalogGroups,loadWebTaskReceipt,type WebCatalogGroups,type WebTaskReceipt} from './webCatalogClient'
import {makeAccountTaskHandoff,type CanvasTaskHandoff} from './webCanvasTaskHandoff'
export function WebTaskReceipts({onCanvasTask}:{onCanvasTask?:(value:CanvasTaskHandoff)=>void}={}){
 const [groups,setGroups]=useState<WebCatalogGroups>(),[env,setEnv]=useState(''),[group,setGroup]=useState(0),[note,say]=useState(''),[loading,busy]=useState(false),[generation,advance]=useState(0)
 const id=useRef(0),current=useRef<AbortController>(),until=useRef(0),observation=useRef<{receipt:WebTaskReceipt;environment:'b-test'|'production';observedAt:string}>()
 function clear(message=''){id.current++;observation.current=undefined;until.current=0;current.current?.abort();current.current=undefined;setEnv('');setGroup(0);setGroups(undefined);advance(n=>n+1);busy(false);say(message)}
 useEffect(()=>{const hide=()=>clear(),vis=()=>{if(document.visibilityState==='hidden')hide()};window.addEventListener('pagehide',hide);window.addEventListener('offline',hide);document.addEventListener('visibilitychange',vis)
 return()=>{id.current++;current.current?.abort();window.removeEventListener('pagehide',hide);window.removeEventListener('offline',hide);document.removeEventListener('visibilitychange',vis)}},[])
 useEffect(()=>{if(!groups)return;const t=setTimeout(()=>clear('目录已过期；请重新读取。'),300000);return()=>clearTimeout(t)},[groups])
 async function load(){clear();const n=id.current,c=new AbortController();current.current=c;busy(true);const r=await loadWebCatalogGroups(c.signal);if(id.current!==n||c.signal.aborted)return;busy(false)
 if(r.status==='ready'){until.current=Date.now()+300000;setGroups(r.data);setEnv(r.environment);say(r.data.mediaTasks?'可选择原创建分组，只查已有操作。':'当前目录授权并不包含 Web 原任务回执；桌面或普通 API Key 的历史任务不能从这里读取。')}else say(r.status==='expired'||r.status==='signed-out'?'本站会话未登录或已失效。':'未能读取授权目录，本机记录不是站点账单。')}
 const query:TaskReceiptQuery=async q=>{observation.current=undefined;if(!groups?.mediaTasks||group!==q.groupId||!groups.groups.some(g=>g.groupId===group))throw Error('HTTP 403')
 const n=++id.current;current.current?.abort();const c=new AbortController();current.current=c
 const r=await loadWebTaskReceipt(group,q.operationId,c.signal);if(id.current!==n||c.signal.aborted)throw Error('stale')
 if(r.status==='ready'){if(r.environment!==env){clear('会话环境已变，请重新读取。');throw Error('scope changed')}observation.current={receipt:r.data,environment:r.environment,observedAt:r.observedAt};return r.data}
 if(r.status==='expired'||r.status==='signed-out'){clear('本站会话已失效，原组和回执已隐藏。');throw Error('HTTP 401')}
 if(r.status==='forbidden'){clear('当前会话没有原组的回执权限，旧记录已清空。');throw Error('HTTP 403')}
 if(r.status==='rate-limited')throw Error('每秒最多手动查询一次。')
 throw Error(r.status==='not-found'?'HTTP 404':r.status==='not-determined'?'HTTP 409':'receipt unavailable')}
 function handoff(receipt:VideoTaskReceipt){
  const original=observation.current,g=groups?.groups.find(x=>x.groupId===group)
  if(!onCanvasTask||!original||original.receipt!==receipt||!g||!groups?.mediaTasks||until.current<=Date.now()){say('原回执上下文已变化，请重新查询。');return}
  try{onCanvasTask(makeAccountTaskHandoff(original.receipt,g,original.environment,original.observedAt,until.current))}
  catch(e){say(e instanceof Error?e.message:'无法形成只读核对卡。')}
 }
 return <section className="kw-panel" aria-label="本站已有任务"><h2>已有视频任务 · 账务核对</h2><p>使用原创建时的分组和操作号查询站点账务记录。仅限本站已独立登记的同一 Web 原创建授权；账户或模型目录只读权限、桌面和普通 API Key 不适用。不会读取提示词、访问供应商、生成任务或扣费。</p>
 <button onClick={load} disabled={loading}>{loading?'读取中…':'读取可查回执的分组'}</button>{groups&&<button onClick={()=>clear()}>隐藏任务回执</button>}
 {groups?.mediaTasks&&env==='b-test'&&<p>测试环境的本地账务快照仅供核对，不代表正式账户已扣费或真实模型消费。</p>}
 {groups?.mediaTasks&&<label>原创建分组<select aria-label="回执原创建分组" value={group||''} onChange={e=>{id.current++;observation.current=undefined;current.current?.abort();setGroup(Number(e.target.value));advance(n=>n+1);say('')}}><option value="">选择原组</option>{groups.groups.map(g=><option key={g.groupId} value={g.groupId}>{g.name}</option>)}</select></label>}
 <p role="status">{note}</p><TaskReceiptPanel key={generation} groupId={group} ready={!!groups?.mediaTasks} directoryLoaded={!!groups} query={query} onCanvasReview={onCanvasTask?handoff:undefined}/></section>
}
