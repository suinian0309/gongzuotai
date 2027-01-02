import {useEffect,useRef,useState} from 'react'
import type {Work,Workspace} from '../workspace'
import type {WorkTarget} from './webWorkAssets'
import {activeLabState,cancelLabTask,copyLabResult,createLabTask,labKindLabel,labSpecLabel,loadLabBatchRef,readLabTask,validLabPrompt,LabIssue,type LabScope,type LabTask,type LabScenario} from './webMediaLab'
import {WebMediaLabResult} from './WebMediaLabResult'
import {addSources,batchLimit,claimRow,dropRow,editRow,permitsRow,sourceExists,sourceKey,sources,updateRows,type BatchRow} from './webMediaBatch'

type Props={scope:LabScope;workspace:Workspace;onCopy:(w:Work,target?:WorkTarget)=>Promise<void>;onGrantLost:(s:string)=>void}
type Edit=Pick<BatchRow,'prompt'|'groupId'|'scenario'>
const scene={success:'固定样本成功',failure:'明确测试失败',unknown:'结果未知'} as const
const label={queued:'排队',running:'执行中',completed:'已完成，固定样本可归档',failed:'明确失败 · 不重发',unknown:'结果未知 · 只核对原号',cancelled:'已取消 · 不重发'} as const
const message=(e:unknown)=>e instanceof Error?e.message:'本机批量测试没有取得结果。'
const authError=(e:unknown)=>e instanceof LabIssue&&['signed-out','forbidden','context-changed','expired','unavailable'].includes(e.state)
const identity=(r:BatchRow)=>({operationId:r.operationId!,groupId:r.groupId})
function verify(t:LabTask,r:BatchRow){if(t.mediaKind!==r.mediaKind||t.scenario!==r.scenario)throw new LabIssue('invalid-response');return t}
export function WebMediaBatch({scope,workspace,onCopy,onGrantLost}:Props){
 const [ref,setRef]=useState(''),[rows,setRows]=useState<BatchRow[]>([]),[project,chooseProject]=useState(''),[selected,select]=useState<string[]>([])
 const [edits,setEdits]=useState<Record<string,Edit>>({}),[rights,setRights]=useState<Record<string,boolean>>({}),[review,setReview]=useState<Record<string,BatchRow>>({})
 const [tasks,setTasks]=useState<Record<string,LabTask>>({}),[issues,setIssues]=useState<Record<string,string>>({}),[note,say]=useState('正在检查本机批量恢复空间…')
 const [filterText,setFilterText]=useState(''),[filterState,setFilterState]=useState('all'),[filterProject,setFilterProject]=useState('')
 const [busy,setBusy]=useState<'local'|'create'|'read'|'cancel'|'archive'>()
 const active=useRef<AbortController>(),mounted=useRef(true),ws=useRef(workspace);ws.current=workspace
 function current(c:AbortController){return mounted.current&&active.current===c&&!c.signal.aborted}
 function start(k:NonNullable<typeof busy>){if(active.current)return;const c=new AbortController();active.current=c;setBusy(k);say('');return c}
 function finish(c:AbortController){if(active.current===c){active.current=undefined;if(mounted.current)setBusy(undefined)}}
 function fail(e:unknown){if(authError(e)){onGrantLost(message(e));return}say(message(e))}
 async function authorized(c:AbortController){
  const actual=await loadLabBatchRef(scope,c.signal);if(actual!==ref)throw new LabIssue('context-changed')
  if(!current(c))throw new LabIssue('aborted')
 }
 useEffect(()=>{
  mounted.current=true;const c=new AbortController();active.current=c
  void (async()=>{try{const key=await loadLabBatchRef(scope,c.signal),existing=await updateRows(key)
   if(current(c)){setRef(key);setRows(existing);say(existing.length?'已恢复当前合成绑定的本机待办；已确认项必须只读核对原号。':'可从真实本机工程添加待办。')}}catch(e){if(current(c))fail(e)}finally{finish(c)}})()
  return()=>{mounted.current=false;active.current?.abort();active.current=undefined}
 },[scope.context])
 const candidates=workspace.projects.map(p=>({p,items:sources(p).filter(x=>scope.mediaKinds.includes(x.mediaKind))})).filter(x=>x.items.length)
 const sourceList=candidates.find(x=>x.p.id===project)?.items??[]
 const keys=new Set(rows.map(sourceKey))
 const form=(r:BatchRow):Edit=>edits[r.id]??{prompt:r.prompt,groupId:r.groupId,scenario:r.scenario}
 function tweak(r:BatchRow,p:Partial<Edit>){
  setEdits(old=>({...old,[r.id]:{...(old[r.id]??form(r)),...p}}));setRights(old=>({...old,[r.id]:false}));setReview(old=>{const x={...old};delete x[r.id];return x})
 }
 const clearReview=(id:string)=>{setReview(old=>{const x={...old};delete x[id];return x});setRights(old=>({...old,[id]:false}))}
 async function local(change:(x:BatchRow[])=>BatchRow[],done:(r:BatchRow[])=>void){
  const c=start('local');if(!c||!ref)return
  try{await authorized(c);const next=await updateRows(ref,change);if(current(c)){setRows(next);done(next)}}catch(e){if(current(c)){fail(e);try{const next=await updateRows(ref);if(current(c))setRows(next)}catch{/* retain original records */}}}finally{finish(c)}
 }
 function add(){
  const picked=sourceList.filter(s=>selected.includes(sourceKey(s))&&!keys.has(sourceKey(s)))
  if(!picked.length)return
  void local(rows=>addSources(rows,picked),()=>{select([]);say('已保存所选本机草稿，未创建任务、操作号或订单。')})
 }
 function save(r:BatchRow,preflight:boolean){
  const f=form(r)
  if(f.prompt&&!validLabPrompt(f.prompt)){say('请删除链接、素材引用和超限文字后保存。');return}
  if(preflight&&(!validLabPrompt(f.prompt)||!rights[r.id]||!sourceExists(workspace,r)||!permitsRow(scope,{...r,...f}))){say('当前行的来源、文字权利、非商业测试授权或规格尚未核对。');return}
  void local(rows=>editRow(rows,r,f),next=>{
   const saved=next.find(x=>x.id===r.id)!;setEdits(old=>{const v={...old};delete v[r.id];return v})
   if(preflight){setReview(old=>({...old,[r.id]:saved}));say('该项已完成逐行预检，未生成操作号；确认后仅创建一次本机测试。')}
   else{clearReview(r.id);say('已保存未确认草稿。')}
  })
 }
 function remove(r:BatchRow){if(r.operationId)return;void local(rows=>dropRow(rows,r),()=>{clearReview(r.id);say('仅移除了未确认草稿。')})}
 const visibleRows=rows.filter(r=>scope.mediaKinds.includes(r.mediaKind)&&(!r.groupId||scope.groups.includes(r.groupId)))
 const isArchived=(r:BatchRow)=>!!r.operationId&&workspace.works.some(w=>w.id==='lab_'+r.operationId)
 const filtered=visibleRows.map((r,index)=>({r,index})).filter(({r})=>{
  const t=tasks[r.id],state=!r.operationId?'draft':!t?'unverified':t.state==='completed'&&!t.resultAvailable?'missing':t.state
  const projectTitle=workspace.projects.find(p=>p.id===r.projectId)?.title??''
  return (!filterProject||filterProject===r.projectId)&&(filterState==='all'||filterState===state||filterState==='archived'&&isArchived(r))&&[r.label,projectTitle,r.operationId??''].some(v=>v.toLowerCase().includes(filterText.trim().toLowerCase()))
 })
 const filtering=!!(filterText.trim()||filterState!=='all'||filterProject)
 const ready=filtered.map(x=>x.r).filter(r=>!r.operationId&&review[r.id]?.revision===r.revision&&rights[r.id]&&sourceExists(workspace,r)&&permitsRow(scope,r))
 async function submit(batch:BatchRow[]){
  if(!batch.length||!ref||batch.some(r=>!ready.some(v=>v.id===r.id))||!window.confirm('确认仅创建 '+batch.length+' 项已逐行预检的本机合成任务？没有商业报价、付款或真实模型调用；每项只创建一次。'))return
  const c=start('create');if(!c)return
  let done=0
  try{
   for(const r of batch){
    if(!current(c))return
    await authorized(c)
    if(!sourceExists(ws.current,r)||!permitsRow(scope,r))throw Error('待办来源或授权已改变；剩余项目未提交。')
    const op=crypto.randomUUID(),next=await updateRows(ref,rows=>claimRow(rows,r,op))
    // Commit original operation first. On interrupted transport, even if no POST arrived, this row never receives a new number.
    if(!current(c))return
    setRows(next);clearReview(r.id);setIssues(old=>({...old,[r.id]:'已记录原操作号，等待核对。'}))
    const claimed=next.find(v=>v.id===r.id)!
    try{const t=verify(await createLabTask(scope,identity(claimed),r.scenario,r.prompt,r.mediaKind,c.signal),claimed)
     if(!current(c))return
     setTasks(old=>({...old,[r.id]:t}));setIssues(old=>({...old,[r.id]:''}));done++
    }catch(e){if(current(c)){setIssues(old=>({...old,[r.id]:message(e)}));throw e}return}
   }
   if(current(c))say('已明确受理 '+done+' 项本机测试；请手动核对原状态，不自动补发。')
  }catch(e){if(current(c)){if(authError(e)){onGrantLost(message(e));return}say('已知受理 '+done+' 项。'+message(e)+' 剩余未确认项保持草稿，不自动继续。');try{const latest=await updateRows(ref);if(current(c))setRows(latest)}catch{/* avoid discarding original IDs */}}}
  finally{finish(c)}
 }
 async function inspect(batch:BatchRow[]){
  const c=start('read');if(!c)return
  try{await authorized(c);const latest=await updateRows(ref);if(!current(c))return;setRows(latest)
   const requested=new Set(batch.map(r=>r.id))
   for(const r of latest.filter(v=>requested.has(v.id)&&v.operationId)){
    if(!current(c))return
    if(!permitsRow(scope,r)){setIssues(old=>({...old,[r.id]:'当前授权不包含原组或媒体；保留原号。'}));continue}
    try{const t=verify(await readLabTask(scope,identity(r),c.signal),r);if(!current(c))return
     setTasks(old=>({...old,[r.id]:t}));setIssues(old=>({...old,[r.id]:''}))
    }catch(e){if(!current(c))return;if(authError(e))throw e;setTasks(old=>{const v={...old};delete v[r.id];return v});setIssues(old=>({...old,[r.id]:message(e)}))}
   }
   if(current(c))say('已只读核对选定原操作；没有新增任何测试任务。')
  }catch(e){if(current(c))fail(e)}finally{finish(c)}
 }
 function stop(){
  if(!active.current||busy==='archive'||busy==='local')return
  const c=active.current;c.abort();active.current=undefined;setBusy(undefined);setReview({});setRights({});setTasks({})
  say('已停止等待与剩余批量确认。已记录原号的项可能已受理；保留原号只读核对，未确认行仍为草稿。')
  void updateRows(ref).then(next=>{if(mounted.current&&!active.current)setRows(next)}).catch(()=>{})
 }
 async function cancel(r:BatchRow){
  if(!r.operationId||!tasks[r.id]||!activeLabState(tasks[r.id].state)||!permitsRow(scope,r)||!window.confirm('仅取消这一项原本机测试？其他行及真实订单不受影响。'))return
  const c=start('cancel');if(!c)return
  try{await authorized(c);const t=verify(await cancelLabTask(scope,identity(r),c.signal),r);if(current(c)){setTasks(old=>({...old,[r.id]:t}));say('已取消这一项原本机测试。')}}
  catch(e){if(current(c)){setTasks(old=>{const v={...old};delete v[r.id];return v});setIssues(old=>({...old,[r.id]:message(e)}));fail(e)}}finally{finish(c)}
 }
 async function archive(r:BatchRow){
  if(!r.operationId||!permitsRow(scope,r)||!tasks[r.id]?.resultAvailable||ws.current.works.some(w=>w.id==='lab_'+r.operationId)||!sourceExists(ws.current,r)||!window.confirm('确认仅归档此本机固定测试文件到原工程阶段？不替换页面/分镜，也不上传源素材。'))return
  const c=start('archive');if(!c)return
  try{await authorized(c);const t=verify(await readLabTask(scope,identity(r),c.signal),r);if(!t.resultAvailable)throw new LabIssue('result-unavailable')
   const w=await copyLabResult(scope,identity(r),r.mediaKind,c.signal)
   if(!current(c))return
   if(!sourceExists(ws.current,r)||ws.current.works.some(x=>x.id===w.id))throw Error('原工程来源已变更或作品已归档，不会写入。')
   await onCopy(w,{projectId:r.projectId,stageId:r.stageId});if(current(c))say('单项固定测试文件已归档到原工程阶段。')
  }catch(e){if(current(c)){if(e instanceof LabIssue&&e.state==='result-unavailable')setTasks(old=>old[r.id]?{...old,[r.id]:{...old[r.id],resultAvailable:false}}:old);fail(e)}}finally{finish(c)}
 }
 return <section className="kw-lab-batch" aria-label="独立本机批量创作测试">
  <h3>本机批量创作待办 · 仅合成测试</h3><p>真实工程的多个镜头、图文页面或图片阶段可以成为独立本机待办。每一项先编辑、保存并单独确认文字权利和非商业测试预检；只有显式确认才会取得一个原操作号。不会提交真实模型、实际 B 或付款。归档只关联原工程阶段，不覆盖镜头或页面的已有素材。</p>
  {ref&&<>
   <fieldset disabled={!!busy}><legend>从已有工程选多项（{rows.length}/{batchLimit}）</legend>
    <label>选择工程<select aria-label="批量测试来源工程" value={project} onChange={e=>{chooseProject(e.target.value);select([])}}><option value="">选择本机工程</option>{candidates.map(x=><option key={x.p.id} value={x.p.id}>{x.p.title}</option>)}</select></label>
    {sourceList.map(s=><label className="kw-lab-check" key={sourceKey(s)}><input type="checkbox" aria-label={'批量选择 '+s.label} disabled={keys.has(sourceKey(s))} checked={keys.has(sourceKey(s))||selected.includes(sourceKey(s))} onChange={e=>select(old=>e.target.checked?[...old,sourceKey(s)]:old.filter(x=>x!==sourceKey(s)))}/>{s.label} · {labKindLabel(s.mediaKind)}{keys.has(sourceKey(s))?'（已在待办）':''}</label>)}
    <button type="button" disabled={!selected.length} onClick={add}>添加所选为独立待办</button>
   </fieldset>
   <div className="kw-lab-actions"><button type="button" disabled={!!busy||!ready.length} onClick={()=>void submit(ready)}>{filtering?'确认创建筛选内已预检项':'确认创建已预检项'}（{ready.length}）</button><button type="button" disabled={!!busy||!visibleRows.some(r=>r.operationId)} onClick={()=>void inspect(visibleRows)}>核对全部已确认原操作</button></div>
   <p>关闭页面、停止等待或单项结果未知都不会重试；暂停只停止后续本机创建和等待，取消必须明确针对某个排队或执行中的原任务。归档逐项确认，不存在自动批量领取。</p>
   <div className="kw-lab-batch-filters"><label>搜索待办或原操作号<input aria-label="批量测试搜索" type="search" value={filterText} onChange={e=>setFilterText(e.target.value)}/></label>
    <label>原工程筛选<select aria-label="批量测试筛选工程" value={filterProject} onChange={e=>setFilterProject(e.target.value)}><option value="">全部工程</option>{Array.from(new Set(visibleRows.map(r=>r.projectId))).map(id=><option key={id} value={id}>{workspace.projects.find(p=>p.id===id)?.title??'原工程不可用'}</option>)}</select></label>
    <label>状态筛选<select aria-label="批量测试筛选状态" value={filterState} onChange={e=>setFilterState(e.target.value)}><option value="all">全部状态</option><option value="draft">未确认草稿</option><option value="unverified">原操作待核对</option>{Object.entries(label).map(([value,v])=><option key={value} value={value}>{v}</option>)}<option value="missing">完成但原件不可用</option><option value="archived">已归档作品</option></select></label>
    <button type="button" onClick={()=>{setFilterText('');setFilterProject('');setFilterState('all')}}>清除批量筛选</button></div>
   <p>当前筛选 {filtered.length} / {visibleRows.length} 项；只确认筛选内已逐行预检的草稿。历史原操作保留，不会因过滤删除。</p>
   {visibleRows.length!==rows.length&&<p>原授权已变化，部分原待办保留但当前不可见，不会重新提交。</p>}
   {filtered.map(({r,index})=>{const t=tasks[r.id],f=form(r),exists=sourceExists(workspace,r),archived=!!r.operationId&&workspace.works.some(w=>w.id==='lab_'+r.operationId),reviewed=ready.some(v=>v.id===r.id)
    return <article className="kw-lab-row" key={r.id} aria-label={'批量待办 '+(index+1)}>
     <h4>{index+1}. {r.label} · {labKindLabel(r.mediaKind)}</h4><p>{workspace.projects.find(p=>p.id===r.projectId)?.title??'原工程不可用'} · {labSpecLabel(r.mediaKind)} · 商业报价不适用</p>
     {!exists&&<p>原工程或来源项已不可用，不允许提交或关联归档。</p>}
     {r.operationId?<><data aria-label={'批量原操作号 '+(index+1)} value={r.operationId}>{r.operationId}</data><p>原组 #{r.groupId} · {scene[r.scenario]}</p><p aria-label={'批量状态 '+(index+1)}>{t?(t.state==='completed'&&!t.resultAvailable?'已完成但原测试文件不可用 · 不重发、不推断费用或退款':label[t.state])+'（'+t.state+'）':'原操作待核对'}{issues[r.id]?' · '+issues[r.id]:''}</p>
      <div className="kw-lab-actions"><button type="button" disabled={!!busy||!permitsRow(scope,r)} onClick={()=>void inspect([r])}>只读核对第 {index+1} 项</button><button type="button" disabled={!!busy||!t||!activeLabState(t.state)||!permitsRow(scope,r)} onClick={()=>void cancel(r)}>取消第 {index+1} 项原测试</button><button type="button" disabled={!!busy||archived||!exists||!t?.resultAvailable||!permitsRow(scope,r)} onClick={()=>void archive(r)}>归档第 {index+1} 项测试文件</button></div>{t?.resultAvailable&&permitsRow(scope,r)&&<WebMediaLabResult key={r.operationId+':'+scope.context} scope={scope} identity={identity(r)} mediaKind={r.mediaKind} actionLabel={' · 第 '+(index+1)+' 项'} disabled={!!busy} onTask={v=>setTasks(old=>({...old,[r.id]:v}))} onUnavailable={()=>setTasks(old=>old[r.id]?{...old,[r.id]:{...old[r.id],resultAvailable:false}}:old)} onGrantLost={onGrantLost}/>}
      {archived&&<p>此原操作文件已在本机作品库，不再重复归档。若需删除本机作品，请在作品库解除现有工程/版本引用后明确操作；原测试记录不会被删除。</p>}</>
      :<fieldset disabled={!!busy}><legend>未确认草稿（无操作号）</legend><label>合成分组<select aria-label={'批量测试分组 '+(index+1)} value={f.groupId||''} onChange={e=>tweak(r,{groupId:Number(e.target.value)})}><option value="">选择本机测试组</option>{scope.groups.map(g=><option key={g} value={g}>本机测试组 #{g}</option>)}</select></label>
       <label>固定测试场景<select aria-label={'批量测试场景 '+(index+1)} value={f.scenario} onChange={e=>tweak(r,{scenario:e.target.value as LabScenario})}>{Object.entries(scene).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
       <label>测试文字<textarea aria-label={'批量测试文字 '+(index+1)} rows={3} maxLength={8192} value={f.prompt} onChange={e=>tweak(r,{prompt:e.target.value})}/></label>
       <label className="kw-lab-check"><input type="checkbox" aria-label={'批量确认文字权利 '+(index+1)} checked={!!rights[r.id]} onChange={e=>{setRights(old=>({...old,[r.id]:e.target.checked}));setReview(old=>{const n={...old};delete n[r.id];return n})}}/> 我有权使用此行纯文字，并确认商业报价不适用、无付款或真实模型调用。</label>
       <div className="kw-lab-actions"><button type="button" onClick={()=>save(r,false)}>保存第 {index+1} 项草稿</button><button type="button" disabled={!exists||!rights[r.id]||!validLabPrompt(f.prompt)||!permitsRow(scope,{...r,...f})} onClick={()=>save(r,true)}>预检第 {index+1} 项</button><button type="button" onClick={()=>remove(r)}>移除未确认第 {index+1} 项</button></div>
       {reviewed&&<div className="kw-lab-review"><p>已核对原组 #{r.groupId} · {scene[r.scenario]} · {labSpecLabel(r.mediaKind)}；没有真实收费。</p><pre>{r.prompt}</pre><button type="button" onClick={()=>void submit([r])}>仅确认创建第 {index+1} 项</button></div>}
      </fieldset>}
    </article>
   })}
  </>}
  {busy&&busy!=='archive'&&busy!=='local'&&<button type="button" onClick={stop}>停止批量等待和剩余创建</button>}
  <p role="status">{busy?'本机批量正在处理…':note}</p>
 </section>
}
