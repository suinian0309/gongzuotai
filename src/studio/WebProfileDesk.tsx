import {useEffect,useMemo,useRef,useState} from 'react'
import type {Workspace} from './workspace'
import {buildProfileView,demoProfileSnapshot,localProfileTasks,receiptAccounting,type WebProfileSnapshot,type ProfileReceipt,type LocalProfileTask} from './webProfile'
import './WebProfileDesk.css'

export type WebProfileDeskProps={
 workspace?:Workspace
 /** Snapshot supplied only by the caller's already-authorized account adapter. */
 snapshot?:WebProfileSnapshot
 /** Navigate to existing connection settings only; never automatically login. */
 onConnect?:()=>void
 disabled?:boolean
}
type Section='receipts'|'tasks'
type Selection={kind:'receipt';id:string}|{kind:'task';id:string}
const date=(value?:string)=>value?new Date(value).toLocaleString():'未返回'
const amount=(value?:string)=>value===undefined?'未知':value+' USD'
const stateLabel={authorized:'已取得授权账户资料','signed-out':'未登录',unavailable:'未登录／尚未同步',expired:'授权已过期'}
export function WebProfileDesk({workspace,snapshot,onConnect,disabled}:WebProfileDeskProps){
 const [demo,setDemo]=useState(false),[section,setSection]=useState<Section>('receipts'),[selected,setSelected]=useState<Selection>()
 const [now,setNow]=useState(()=>Date.now())
 const detailRef=useRef<HTMLElement|null>(null)
 const real=useMemo(()=>buildProfileView(snapshot,now),[snapshot,now])
 const view=demo?buildProfileView(demoProfileSnapshot(),now):real
 const local=useMemo(()=>localProfileTasks(workspace),[workspace])
 // Example mode deliberately conceals actual local work, to avoid mixing
 // example accounting with personal records.
 const localRows=demo?[]:local
 const receipt=selected?.kind==='receipt'?view.receipts.find(x=>x.operationId===selected.id):undefined
 const task=selected?.kind==='task'?localRows.find(x=>x.key===selected.id):undefined
 useEffect(()=>{setSelected(undefined);setNow(Date.now())},[snapshot])
 useEffect(()=>{
  if(demo)return
  const expiry=snapshot?.account?.expiresAt
  if(typeof expiry!=='number'||!Number.isFinite(expiry)||expiry<=Date.now())return
  const timer=setTimeout(()=>{setNow(Date.now());setSelected(undefined)},Math.min(2147483647,expiry-Date.now()+20))
  return ()=>clearTimeout(timer)
 },[snapshot?.account?.expiresAt,demo])
 useEffect(()=>{if(receipt||task)detailRef.current?.focus({preventScroll:true})},[selected])
 function toggleDemo(){setSelected(undefined);setSection('receipts');setDemo(v=>!v)}
 function switchSection(s:Section){setSelected(undefined);setSection(s)}
 const context=demo?'本机虚构演示':view.environment==='b-test'?'B 测试站':view.environment==='production'?'已授权正式站':'尚未连接站点'
 const evidence=demo?'演示数据 · 非真实账户':'授权站点资料'
 const detail=(r:ProfileReceipt)=>{
  return <>
   <h3>订单／视频任务详情 {demo&&<span className="web-profile-demo-tag">本机演示</span>}</h3>
   <p className="web-profile-evidence">{demo?'虚构示例回执，不能作为交易凭证。':'证据：当前授权应用已取得的站点本地任务账务回执。非上游实时结果。'}</p>
   <dl className="web-profile-details">
    <dt>原操作号</dt><dd>{r.operationId}</dd><dt>网关任务 ID</dt><dd>{r.taskId}</dd>
    <dt>模型／原请求规格</dt><dd>{r.model} · {r.seconds} 秒 · {r.resolution}</dd>
    <dt>账务状态</dt><dd>{receiptAccounting[r.state]}</dd><dt>站点记录任务状态</dt><dd>{r.status}（非实时上游）</dd>
    <dt>原预扣金额</dt><dd><strong>{amount(r.prechargedAmount)}</strong>{demo?'（虚构示例）':'（回执原值）'}</dd>
    <dt>已实扣金额</dt><dd>未知／回执未返回</dd><dt>独立退款金额</dt><dd>未知／回执未返回</dd>
    <dt>创建时间</dt><dd>{date(r.createdAt)}</dd>
   </dl>
   <p className="web-profile-caution">预扣不是当前报价、实付或退款。即使回执标为已结算或已退款，也不能由此推算金额。这个页面不创建订单、不查询上游、不自动重试；如需对账，请使用原站点授权账单。</p>
  </>
 }
 const localDetail=(r:LocalProfileTask)=><>
  <h3>本机创作记录详情</h3><p className="web-profile-evidence">证据：{r.origin}。这是设备上的创作状态，不是服务商订单或支付凭证。</p>
  <dl className="web-profile-details"><dt>任务类型</dt><dd>{r.kind}</dd><dt>本机记录的模型</dt><dd>{r.model}</dd><dt>本机状态</dt><dd>{r.status}</dd><dt>本机记录时间</dt><dd>{date(r.createdAt)}</dd>
   <dt>站点订单 ID</dt><dd>未同步／未知</dd><dt>预扣／实扣／退款</dt><dd>全部未知；不能从本机状态推断费用</dd></dl>
  <p className="web-profile-caution">中断或失败的本机任务可能已被站点接受。这里不提供重发、付款或退款操作。</p>
 </>
 return <section className={'web-profile'+(demo?' web-profile-demo':'')} aria-label="个人中心">
  <header className="web-profile-heading">
   <div><small>KEJICODE STUDIO · ACCOUNT</small><h2>个人中心</h2><p>账户、余额、应用用量与已知订单证据</p></div>
   <div className="web-profile-actions">
    {!demo&&onConnect&&<button type="button" onClick={onConnect} disabled={disabled}>打开连接设置</button>}
    <button className="web-profile-mode" type="button" onClick={toggleDemo}>{demo?'退出演示并清空':'进入本机演示'}</button>
   </div>
  </header>
  {demo?<div className="web-profile-demo-banner" role="status"><strong>本机演示模式 · 所有账户、金额与回执均为虚构示例</strong><span>不登录、不联网、不产生订单或费用，退出后示例清空。</span></div>:
   <div className="web-profile-context"><strong>{context} · {stateLabel[view.state]}</strong>
    <span>{view.state==='authorized'?(view.fetchedAt?'资料取得时间：'+date(view.fetchedAt):'资料取得时间未返回，不代表实时状态'):'没有可用的已授权同步资料；未知不等于零。'}</span>
   </div>}
  <div className="web-profile-cards">
   <article><small>账户 {demo?'· 示例':''}</small><strong>{view.state==='authorized'?view.displayName||'已授权账户':stateLabel[view.state]}</strong><span>{view.billingMode==='subscription'?'订阅额度模式':view.billingMode==='wallet'?'余额模式':'计费方式未同步'}{view.state==='authorized'?' · '+evidence:''}</span></article>
   <article><small>可用余额 {demo?'· 虚构金额':''}</small><strong>{view.billingMode==='subscription'?'以订阅额度为准':amount(view.balance)}</strong><span>{view.billingMode==='subscription'?'不将订阅额度显示成现金余额':view.balance===undefined?'账户余额未返回':'站点返回的余额快照'}{demo?' · 非真实余额':''}</span></article>
   <article><small>应用用量 {demo?'· 示例':''}</small><strong>{view.requests===undefined?'未知':view.requests+' 次'}</strong><span>应用消费：{amount(view.appActualCost)}{demo?'（虚构）':''} · 统计周期未返回</span></article>
   <article><small>已取得订单／任务回执 {demo?'· 示例':''}</small><strong>{view.receiptRead?view.receipts.length+' 条':'未知'}</strong><span>{view.receiptRead?'已获回执，不代表全部订单':'尚无可确认回执'}{demo?' · 虚构记录':''}</span></article>
  </div>
  {view.subscription&&<p className="web-profile-subscription">订阅限额（日／周／月）: {amount(view.subscription.dailyLimit)} / {amount(view.subscription.weeklyLimit)} / {amount(view.subscription.monthlyLimit)} · 限额并非实际剩余额度</p>}
  <nav className="web-profile-tabs" aria-label="个人中心记录类型">
   <button type="button" aria-pressed={section==='receipts'} onClick={()=>switchSection('receipts')}>订单／账务回执</button>
   <button type="button" aria-pressed={section==='tasks'} onClick={()=>switchSection('tasks')}>本机任务记录</button>
  </nav>
  {(receipt||task)&&<section className="web-profile-detail" aria-label={receipt?'订单详情':'本机任务详情'} ref={detailRef} tabIndex={-1}>
   <button className="web-profile-close" type="button" onClick={()=>setSelected(undefined)}>关闭详情</button>
   {receipt?detail(receipt):task?localDetail(task):null}
  </section>}
  {section==='receipts'?<section className="web-profile-list" aria-label="已取得订单回执">
   <h3>已取得的账务回执</h3><p>仅显示适配器已授权读取的具体原操作（最多 100 条），不主动查询、汇总全部订单或猜测扣费。</p>
   {view.invalidReceipts>0&&<p role="status">有 {view.invalidReceipts} 条无效或重复回执未展示；请核对原站点。</p>}
   {!view.receipts.length?<div className="web-profile-empty"><strong>尚未取得可显示的订单回执</strong><span>没有回执不代表没有消费或没有任务。</span></div>:
    <ul>{view.receipts.map(r=><li key={r.operationId}>
     <div><strong>{r.model} · {r.seconds} 秒</strong><small>{demo?'本机虚构示例':'授权站点回执'} · {date(r.createdAt)}</small><span>{receiptAccounting[r.state]}</span></div>
     <div><small>原预扣（并非实扣）</small><strong>{amount(r.prechargedAmount)}{demo?' · 示例':''}</strong><small>实扣／退款：未知</small></div>
     <button type="button" aria-label={'查看订单详情 '+r.operationId} onClick={()=>setSelected({kind:'receipt',id:r.operationId})}>查看订单详情</button>
    </li>)}</ul>}
  </section>:<section className="web-profile-list" aria-label="本机任务记录列表">
   <h3>本机创作记录{demo?'（演示中隐藏个人数据）':''}</h3><p>仅展示本机单次创作日志和批量队列最近 100 条记录，不合并为订单、也不计入站点消费。</p>
   {!localRows.length?<div className="web-profile-empty"><strong>{demo?'退出演示即可查看真实本机记录':'当前没有本机创作记录'}</strong><span>本机记录的存在或缺失都不证明是否扣费。</span></div>:
    <ul>{localRows.map(r=><li key={r.key}>
     <div><strong>{r.kind} · {r.model}</strong><small>{r.origin} · {date(r.createdAt)}</small></div><div><strong>{r.status}</strong><small>费用：未知</small></div>
     <button type="button" onClick={()=>setSelected({kind:'task',id:r.key})}>查看本机任务</button>
    </li>)}</ul>}
  </section>}
  <small className="web-profile-footer">本页只读显示已授权输入与本机记录。不会保存或读取 API Key、Cookie、OAuth 凭据，不创建支付、收费请求或退款。</small>
 </section>
}
