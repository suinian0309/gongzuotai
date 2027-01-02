import {useEffect,useRef,useState} from 'react'
import type {Work,Workspace} from '../workspace'
import type {WorkTarget} from './webWorkAssets'
import {activeLabState,cancelLabTask,copyLabResult,createLabTask,labOperation,loadLabScope,readLabTask,validLabPrompt,labKindLabel,labSpecLabel,LabIssue,type LabScope,type LabIdentity,type LabScenario,type LabTask,type LabKind} from './webMediaLab'
import {WebMediaBatch} from './WebMediaBatch'
import {makeLabTaskHandoff,type CanvasTaskHandoff} from './webCanvasTaskHandoff'
import {WebMediaLabResult} from './WebMediaLabResult'
import {WebMediaLabHistory} from './WebMediaLabHistory'
import './webMediaLab.css'

const statusLabel={queued:'已排队',running:'测试执行中',completed:'固定测试结果可归档',failed:'已明确测试失败',unknown:'结果未知 · 仅核对原号',cancelled:'已取消测试'}
const sceneLabel={success:'成功（固定测试文件）',failure:'明确失败',unknown:'结果未知'} as const
const msg=(e:unknown)=>e instanceof Error?e.message:'未能取得本机测试结果。'
type Props={workspace:Workspace;onCopy:(w:Work,target?:WorkTarget)=>Promise<void>;onCanvasTask?:(value:CanvasTaskHandoff)=>void}
export function WebMediaLab({workspace,onCopy,onCanvasTask}:Props){
 const [scope,setScope]=useState<LabScope>(),[group,chooseGroup]=useState(0),[scenario,chooseScenario]=useState<LabScenario>('success'),[mediaKind,chooseMediaKind]=useState<LabKind>('video'),[prompt,setPrompt]=useState(''),[rights,consent]=useState(false)
 const [review,setReview]=useState<{groupId:number;scenario:LabScenario;prompt:string;mediaKind:LabKind;pricingPolicy:'no-commercial-quote'}>(),[identity,setIdentity]=useState<LabIdentity>(),[task,setTask]=useState<LabTask>(),[uncertain,setUncertain]=useState(false)
 const [recover,setRecover]=useState(''),[recoverGroup,setRecoverGroup]=useState(0),[observe,setObserve]=useState(false),[busy,setBusy]=useState<'check'|'create'|'read'|'cancel'|'archive'>(),[note,say]=useState('')
 const [archiveProject,setProject]=useState(''),[archiveStage,setStage]=useState('')
 const seq=useRef(0),active=useRef<AbortController>(),lock=useRef(false),identityRef=useRef(identity);identityRef.current=identity
 const assetKind=task?.mediaKind==='image'?1:2,resultName=task?.mediaKind==='image'?'原创测试PNG':'固定测试片'
 const project=workspace.projects.find(p=>p.id===archiveProject),slot=project?.stages.find(s=>s.id===archiveStage&&s.kind===assetKind)
 const already=!!identity&&workspace.works.some(w=>w.id==='lab_'+identity.operationId)
 const canNew=!identity||!!task&&!uncertain&&['completed','failed','cancelled'].includes(task.state)
 const clearGrant=(message:string)=>{seq.current++;active.current?.abort();active.current=undefined;lock.current=false;setBusy(undefined);setObserve(false);setScope(undefined);setReview(undefined);consent(false);setTask(undefined);setUncertain(!!identityRef.current);say(message)}
 useEffect(()=>{
  const hide=()=>clearGrant('本机测试授权已隐藏。若已确认创建，重新读取原操作号。'),vis=()=>{if(document.visibilityState==='hidden')hide()}
  window.addEventListener('pagehide',hide);window.addEventListener('offline',hide);document.addEventListener('visibilitychange',vis)
  return()=>{window.removeEventListener('pagehide',hide);window.removeEventListener('offline',hide);document.removeEventListener('visibilitychange',vis);seq.current++;active.current?.abort()}
 },[])
 useEffect(()=>{if(!scope)return;const t=setTimeout(()=>clearGrant('本机测试授权过期；只允许重新核对原操作。'),Math.max(0,scope.expiresAt-Date.now()));return()=>clearTimeout(t)},[scope])
 function start(k:NonNullable<typeof busy>){if(lock.current)return;lock.current=true;const c=new AbortController(),id=++seq.current;active.current=c;setBusy(k);say('');return {c,id}}
 const current=(id:number,c:AbortController)=>id===seq.current&&!c.signal.aborted
 const finish=(id:number,c:AbortController)=>{if(current(id,c)){active.current=undefined;lock.current=false;setBusy(undefined)}}
 const problem=(e:unknown)=>{setObserve(false);say(msg(e));if(e instanceof LabIssue&&['expired','signed-out','forbidden','context-changed','unavailable'].includes(e.state)){setScope(undefined);setTask(undefined)}setUncertain(!!identity)}
 async function check(){
  const run=start('check');if(!run)return;const {id,c}=run;setScope(undefined);setObserve(false);setTask(undefined);setUncertain(!!identityRef.current);setReview(undefined);consent(false)
  try{const s=await loadLabScope(c.signal);if(current(id,c)){setScope(s);chooseGroup(0);chooseMediaKind(s.mediaKinds.includes('video')?'video':s.mediaKinds[0]);setRecoverGroup(identity&&s.groups.includes(identity.groupId)?identity.groupId:0);say('已取得明确注册的本机合成测试授权。正式媒体创建仍关闭。')}}catch(e){if(current(id,c))problem(e)}finally{finish(id,c)}
 }
 function reset(){
  if(!canNew||busy)return
  setIdentity(undefined);setTask(undefined);setUncertain(false);setRecover('');setRecoverGroup(0);setReview(undefined);setObserve(false);consent(false);setPrompt('');setProject('');setStage('');say('已准备新的独立本机测试；之前的测试仍可通过原操作号恢复。')
 }
 function prepare(){
  if(!scope||!scope.groups.includes(group)||!scope.mediaKinds.includes(mediaKind)||scope.pricingPolicy!=='no-commercial-quote'||!validLabPrompt(prompt)||!rights||!canNew||busy)return
  setReview({groupId:group,scenario,prompt,mediaKind,pricingPolicy:scope.pricingPolicy});say('仅本机预览，尚未创建操作号或测试任务。')
 }
 async function confirm(){
  if(!scope||!review||!rights||!canNew||lock.current||review.prompt!==prompt||review.groupId!==group||review.scenario!==scenario||review.mediaKind!==mediaKind||review.pricingPolicy!==scope.pricingPolicy)return
  const q={operationId:crypto.randomUUID(),groupId:review.groupId},r=review,run=start('create');if(!run)return
  const {id,c}=run;setReview(undefined);consent(false);setIdentity(q);setRecover(q.operationId);setRecoverGroup(q.groupId);setTask(undefined);setUncertain(true)
  try{const t=await createLabTask(scope,q,r.scenario,r.prompt,r.mediaKind,c.signal);if(current(id,c)){setTask(t);setUncertain(false);say('已创建一个独立本机测试任务，不涉及付款。')}}catch(e){if(current(id,c)){problem(e);setUncertain(true)}}finally{finish(id,c)}
 }
 async function refresh(q=identity,quiet=false){
  if(!scope||!q||lock.current)return
  const run=start('read');if(!run)return;const {id,c}=run;setIdentity(q);setRecover(q.operationId);setRecoverGroup(q.groupId)
  try{const t=await readLabTask(scope,q,c.signal);if(current(id,c)){setTask(t);setUncertain(false);if(!activeLabState(t.state))setObserve(false);if(!quiet)say('已读取原测试操作；未创建新任务。')}}
  catch(e){if(current(id,c)){setTask(undefined);problem(e);setUncertain(true)}}finally{finish(id,c)}
 }
 useEffect(()=>{if(!observe||busy||!scope||!identity||!task||uncertain||!activeLabState(task.state))return;const t=setTimeout(()=>void refresh(identity,true),800);return()=>clearTimeout(t)},[observe,busy,scope,identity,task,uncertain])
 async function cancel(){
  if(!scope||!identity||!task||uncertain||!activeLabState(task.state)||busy||!window.confirm('取消当前本机测试实例？不会取消供应商或其他真实订单。'))return
  const run=start('cancel');if(!run)return;const {id,c}=run;setObserve(false)
  try{const t=await cancelLabTask(scope,identity,c.signal);if(current(id,c)){setTask(t);setUncertain(false);say('已明确取消本机测试。')}}catch(e){if(current(id,c)){problem(e);setUncertain(true)}}finally{finish(id,c)}
 }
 function stop(){
  if(!busy)return
  const interrupted=busy;seq.current++;active.current?.abort();active.current=undefined;lock.current=false;setBusy(undefined);setObserve(false)
  if(interrupted==='create'||interrupted==='cancel'||interrupted==='read')setUncertain(true)
  say('已停止等待；已确认创建的任务可能仍在执行，请勿重新创建同一任务。')
 }
 async function archive(){
  if(!scope||!identity||!task?.resultAvailable||uncertain||already||busy||archiveProject&&!slot)return
  if(!window.confirm('确认将本机合成'+resultName+'下载为独立本机作品'+(slot?'并关联所选工程阶段':'')+'？这不是 AI 模型成品，不上传其他素材。'))return
  const run=start('archive');if(!run)return;const {id,c}=run
  try{const work=await copyLabResult(scope,identity,task.mediaKind,c.signal);if(!current(id,c))return
   await onCopy(work,project&&slot?{projectId:project.id,stageId:slot.id}:undefined);if(current(id,c))say('本机'+resultName+'已实际归档；未形成真实模型作品或结算。')
  }catch(e){if(current(id,c)){if(e instanceof LabIssue&&e.state==='result-unavailable')setTask(t=>t?{...t,resultAvailable:false}:t);say(msg(e))}}finally{finish(id,c)}
 }
 function handoff(){
  if(!scope||!identity||!task||uncertain||busy||!onCanvasTask)return
  try{const source=makeLabTaskHandoff(task,identity,scope);setObserve(false);onCanvasTask(source)}
  catch(e){say(msg(e))}
 }
 const tweak=()=>{setReview(undefined);consent(false)}
 return <section className="kw-panel kw-media-lab" aria-label="独立本机媒体任务测试">
  <h2>独立本机媒体任务测试</h2><p>此处仅在明确登记的回环 b-test 测试实例中提供真实的本机队列、执行、恢复及固定 MP4 / 原创 PNG 归档流程。不是实际 B、正式模型或商业扣费；服务端正式生成门控仍关闭。普通预览默认不可用。</p>
  <button type="button" disabled={!!busy} onClick={()=>void check()}>检查本机媒体测试授权</button>
  {scope&&<div className="kw-lab-grid">
   <fieldset disabled={!!busy||!canNew}><legend>准备一个独立测试任务</legend>
    <label>合成原组<select aria-label="合成测试分组" value={group||''} onChange={e=>{chooseGroup(Number(e.target.value));tweak()}}><option value="">选择测试分组</option>{scope.groups.map(g=><option key={g} value={g}>本机测试组 #{g}</option>)}</select></label>
    <label>合成媒体类型<select aria-label="合成媒体类型" value={mediaKind} onChange={e=>{chooseMediaKind(e.target.value as LabKind);tweak()}}>{scope.mediaKinds.map(k=><option key={k} value={k}>{labKindLabel(k)}</option>)}</select></label>
    <label>合成执行情况<select aria-label="合成任务场景" value={scenario} onChange={e=>{chooseScenario(e.target.value as LabScenario);tweak()}}>{Object.entries(sceneLabel).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <label>自有纯文字测试提示<textarea aria-label="本机测试提示词" rows={4} maxLength={8192} value={prompt} onChange={e=>{setPrompt(e.target.value);tweak()}}/></label>
    <p>合成固定规格 {labSpecLabel(mediaKind)}；输入只用于测试请求核对，不参与渲染或保存，不接受附件、外链或素材引用。商业报价不适用（独立本机合成测试），不模拟零元订单或现金扣款。</p>
    <label className="kw-lab-check"><input type="checkbox" aria-label="确认测试文字权利" checked={rights} onChange={e=>{consent(e.target.checked);setReview(undefined)}}/> 我有权使用这些测试文字，并确认此合成任务没有商业报价、付款或真实模型调用。</label>
    <button type="button" disabled={!group||!rights||!scope.mediaKinds.includes(mediaKind)||!validLabPrompt(prompt)} onClick={prepare}>预检本机测试任务</button>
    {review&&<div className="kw-lab-review"><p>测试组 #{review.groupId} · {sceneLabel[review.scenario]} · {labSpecLabel(review.mediaKind)} · 商业报价不适用，确认无任何真实计费。</p><pre>{review.prompt}</pre><button type="button" onClick={()=>void confirm()}>确认创建一次本机测试任务</button><button type="button" onClick={()=>{setReview(undefined);consent(false);say('已取消预检，不存在新操作号。')}}>取消此次预检</button></div>}
   </fieldset>
   <fieldset disabled={!!busy}><legend>恢复一个已有测试操作</legend><label>原合成分组<select aria-label="恢复本机测试原组" value={recoverGroup||''} onChange={e=>setRecoverGroup(Number(e.target.value))}><option value="">选择原测试组</option>{scope.groups.map(g=><option key={g} value={g}>本机测试组 #{g}</option>)}</select></label>
    <label>原测试操作号<input aria-label="恢复本机测试操作号" value={recover} maxLength={36} autoComplete="off" onChange={e=>setRecover(e.target.value)}/></label>
    <button type="button" disabled={!scope.groups.includes(recoverGroup)||!labOperation(recover)} onClick={()=>{if(identity&&(identity.operationId!==recover||identity.groupId!==recoverGroup)&&!window.confirm('切换到另一个已存在的测试操作进行核对？不会创建新任务。'))return;setObserve(false);setTask(undefined);setUncertain(true);void refresh({operationId:recover,groupId:recoverGroup})}}>只读恢复原测试任务</button>
    <small>原组和操作号由创建时的核对信息记录；未找到或失败不能作为重复创建依据。</small>
   </fieldset>
  </div>}
  {identity&&<section className="kw-lab-receipt"><h3>本机测试操作 · 非商业账务</h3><p>原组 #{identity.groupId}</p><data aria-label="当前本机测试操作号" value={identity.operationId}>{identity.operationId}</data>
   {uncertain&&<p role="status">当前状态待核对。请保留这份原组和操作号，不换号重发。</p>}
   {task&&<dl aria-label="本机测试任务状态"><dt>当前本地状态</dt><dd>{task.state==='completed'&&!task.resultAvailable?'已完成但原测试文件不可用 · 不重发、不推断费用或退款':statusLabel[task.state]}（{task.state}）</dd><dt>执行场景</dt><dd>{sceneLabel[task.scenario]}</dd><dt>测试媒体与规格</dt><dd>{labKindLabel(task.mediaKind)} · {labSpecLabel(task.mediaKind)}</dd></dl>}
   {scope&&<div className="kw-lab-actions"><button type="button" disabled={!!busy} onClick={()=>void refresh()}>手动读取当前测试任务</button><button type="button" disabled={!!busy||uncertain||!task||!activeLabState(task.state)} onClick={()=>setObserve(x=>!x)}>{observe?'停止只读观察':'开始只读观察'}</button><button type="button" disabled={!!busy||uncertain||!task||!activeLabState(task.state)} onClick={()=>void cancel()}>取消当前本机测试任务</button></div>}
   {scope&&identity&&task&&!uncertain&&onCanvasTask&&<button type="button" disabled={!!busy} onClick={handoff}>将此合成测试回执带到画布核对</button>}
   {scope&&task?.resultAvailable&&!uncertain&&<section className="kw-lab-result"><h4>{resultName} · 实际文件归档</h4><p>服务端仅返回与原测试摘要一致的实际 {task.mediaKind==='image'?'原创 PNG':'固定 MP4'} 字节；不是真实模型输出，不读取用户素材。</p>
    <WebMediaLabResult key={identity.operationId+':'+scope.context} scope={scope} identity={identity} mediaKind={task.mediaKind} disabled={!!busy} onTask={t=>{setTask(t);setUncertain(false)}} onUnavailable={()=>setTask(t=>t?{...t,resultAvailable:false}:t)} onGrantLost={clearGrant}/>
    <label>可选归档到本机{task.mediaKind==='image'?'图片 / 图文':'视频'}工程<select aria-label="测试片归档工程" value={archiveProject} onChange={e=>{setProject(e.target.value);setStage('')}}><option value="">仅保留在本机作品库</option>{workspace.projects.filter(p=>p.stages.some(s=>s.kind===assetKind)).map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
    {project&&<label>目标阶段<select aria-label="测试片归档阶段" value={archiveStage} onChange={e=>setStage(e.target.value)}><option value="">选择视频阶段</option>{project.stages.filter(s=>s.kind===assetKind).map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>}
    <button type="button" disabled={!!busy||already||!!archiveProject&&!slot} onClick={()=>void archive()}>归档{resultName}到本机</button>{already&&<p>此操作的独立{resultName}已在本机，不重复归档。</p>}</section>}
   {canNew&&<button type="button" disabled={!!busy} onClick={reset}>准备新的独立测试</button>}
  </section>}
  {scope&&<WebMediaLabHistory key={'history-'+scope.context} scope={scope} disabled={!!busy} onGrantLost={clearGrant} onRecover={q=>{if(identity&&(identity.operationId!==q.operationId||identity.groupId!==q.groupId)&&!window.confirm('切换到另一个已存在的测试操作进行核对？不会创建新任务。'))return;setObserve(false);setTask(undefined);setUncertain(true);void refresh(q)}}/>}
  {scope&&<WebMediaBatch key={scope.context} scope={scope} workspace={workspace} onCopy={onCopy} onGrantLost={clearGrant}/>}
  {busy&&busy!=='archive'&&<button type="button" onClick={stop}>停止等待当前测试操作</button>}
  <p role="status">{busy?'正在处理本机测试…':note}</p>
 </section>
}
