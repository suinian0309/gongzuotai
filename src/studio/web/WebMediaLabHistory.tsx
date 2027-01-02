import {useEffect,useRef,useState} from 'react'
import {LabIssue,labKindLabel,loadLabHistory,type LabIdentity,type LabScope,type LabTask} from './webMediaLab'
type Props={scope:LabScope;disabled?:boolean;onRecover:(id:LabIdentity)=>void;onGrantLost:(s:string)=>void}
const stateLabel={queued:'排队',running:'执行中',completed:'完成',failed:'明确失败',unknown:'结果未知',cancelled:'已取消'} as const
export function WebMediaLabHistory({scope,disabled,onRecover,onGrantLost}:Props){
 const [rows,setRows]=useState<LabTask[]>(),[query,setQuery]=useState(''),[state,chooseState]=useState('all'),[group,chooseGroup]=useState(0),[kind,chooseKind]=useState('all'),[note,say]=useState(''),[busy,setBusy]=useState(false)
 const active=useRef<AbortController>(),alive=useRef(true)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;active.current?.abort();active.current=undefined}},[scope.context])
 async function read(){
  if(active.current||disabled)return
  const c=new AbortController();active.current=c;setBusy(true);setRows(undefined);say('')
  try{const tasks=await loadLabHistory(scope,c.signal);if(alive.current&&active.current===c&&!c.signal.aborted){setRows(tasks);say('已读取当前授权内 '+tasks.length+' 个本机原操作，只读快照，未创建或重试。')}}
  catch(e){if(alive.current&&active.current===c&&!c.signal.aborted){setRows(undefined);if(e instanceof LabIssue&&['expired','signed-out','forbidden','context-changed','unavailable'].includes(e.state)){onGrantLost(e.message);return}say(e instanceof Error?e.message:'历史读取未取得结果。')}}
  finally{if(alive.current&&active.current===c){active.current=undefined;setBusy(false)}}
 }
 const show=(rows??[]).filter(t=>(!group||group===t.groupId)&&(kind==='all'||kind===t.mediaKind)&&(state==='all'||state==='missing'&&t.state==='completed'&&!t.resultAvailable||state===t.state)&&t.operationId.includes(query.trim().toLowerCase()))
 return <section className="kw-lab-history" aria-label="本机合成原操作历史">
  <h3>本机合成原操作历史</h3><p>仅显式读取当前合成绑定和授权组/媒体类型内的历史（最多 40 个），无需记住单项原 UUID；无提示词、用户素材、真实站点或跨应用账务。已确认原号不会被删除或换号重发；快照不代表实时上游状态。</p>
  <button type="button" disabled={busy||disabled} onClick={()=>void read()}>读取当前合成本机历史</button>
  {rows&&<><div className="kw-lab-history-filters"><label>原操作号搜索<input aria-label="合成历史搜索原操作号" type="search" maxLength={36} value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <label>授权原组<select aria-label="合成历史筛选原组" value={group||''} onChange={e=>chooseGroup(Number(e.target.value))}><option value="">全部授权原组</option>{scope.groups.map(g=><option key={g} value={g}>本机测试组 #{g}</option>)}</select></label>
    <label>本机状态<select aria-label="合成历史筛选状态" value={state} onChange={e=>chooseState(e.target.value)}><option value="all">全部状态</option>{Object.entries(stateLabel).map(([k,v])=><option key={k} value={k}>{v}</option>)}<option value="missing">完成但原件不可用</option></select></label>
    <label>媒体类型<select aria-label="合成历史筛选媒体" value={kind} onChange={e=>chooseKind(e.target.value)}><option value="all">全部授权媒体</option>{scope.mediaKinds.map(k=><option key={k} value={k}>{labKindLabel(k)}</option>)}</select></label></div>
   <p>当前筛选 {show.length} / {rows.length} 个原操作。</p>
   {show.map(t=><article key={t.operationId} className="kw-lab-row"><data aria-label="历史原操作号" value={t.operationId}>{t.operationId}</data><p>原组 #{t.groupId} · {labKindLabel(t.mediaKind)} · {stateLabel[t.state]}{t.state==='completed'&&!t.resultAvailable?' · 原件不可用，不重发':''}</p><small>创建于 {new Date(t.createdAt).toLocaleString()} · 本机测试，只读快照</small><button type="button" disabled={disabled||busy} aria-label={'核对此历史原操作 '+t.operationId} onClick={()=>onRecover({operationId:t.operationId,groupId:t.groupId})}>只读核对此历史原操作</button></article>)}
   <button type="button" disabled={busy} onClick={()=>{setRows(undefined);setQuery('');chooseGroup(0);chooseState('all');chooseKind('all');say('仅隐藏历史显示，未删除任何原操作或作品。')}}>隐藏本机合成历史</button></>}
  <p role="status">{busy?'正在读取原操作历史…':note}</p>
 </section>
}
