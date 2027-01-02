import {useEffect,useRef,useState} from 'react'
import {canvasId,type CanvasDraft} from './WebCanvasModel'
import {compileCanvasRun,compileCanvasRetry,retryableLocalStep,newCanvasRun,executeCanvasRun,recoveredRun,type CanvasRun} from './WebCanvasRun'
import {listCanvasRuns,removeCanvasRun,saveCanvasRun} from './WebCanvasRunStore'
import {runStateLabels as status,deliverableLocalStep} from './WebCanvasRunReview'
import {WebCanvasRunComparison} from './WebCanvasRunComparison'
import {WebCanvasRunDelivery} from './WebCanvasRunDelivery'
import type {StudioProject} from '../workflows'
import type {Work} from '../workspace'
import type {WorkTarget} from './webWorkAssets'

type Request={mode:'all'}|{mode:'target';targetId:string}|{mode:'retry';previous:CanvasRun;targetId:string}
function scopeLabel(row:CanvasRun){
 if(!row.scope)return '全图'
 const title=row.steps.find(s=>s.id===row.scope?.targetId)?.title||'指定目标'
 return (row.scope.kind==='retry'?'失败重试：':'局部执行：')+title+'（含全部前序）'
}
export function WebCanvasRunner({document,disabled,onUsePrompt,projects=[],onSaveRunWork,onOpenRunProject}:{document:CanvasDraft;disabled:boolean;onUsePrompt?:(v:string)=>void;projects?:StudioProject[];onSaveRunWork?:(work:Work,target:WorkTarget)=>Promise<void>;onOpenRunProject?:(id:string)=>boolean}){
 const [row,setRow]=useState<CanvasRun|null>(null),[history,setHistory]=useState<CanvasRun[]|null>(null)
 const [active,setActive]=useState(false),[save,setSave]=useState(false),[error,setError]=useState('')
 const [stored,setStored]=useState(false),[archiving,setArchiving]=useState(false),[delivering,setDelivering]=useState(false),[deliveryId,setDeliveryId]=useState('')
 const controller=useRef<AbortController|null>(null),alive=useRef(true),archiveLock=useRef(false),deliveryLock=useRef(false)
 const working=active||archiving||delivering,deliveryStep=row?.steps.find(s=>s.id===deliveryId&&deliverableLocalStep(s))
 const [target,setTarget]=useState(''),selectedTarget=document.nodes.find(n=>n.id===target)
 useEffect(()=>{alive.current=true;return ()=>{alive.current=false;controller.current?.abort()}},[])
 async function list(){try{const rows=await listCanvasRuns();if(alive.current){setHistory(rows);setError('')}}catch(e){if(alive.current)setError(String(e))}}
 async function run(request:Request={mode:'all'}){
  if(controller.current||archiveLock.current||deliveryLock.current||disabled)return
  // Prepare before replacing the displayed result; invalid targets leave the old receipt available.
  const ctrl=new AbortController();controller.current=ctrl;setError('');setActive(true)
  try{
   const plan=request.mode==='retry'?compileCanvasRetry(document,request.previous,request.targetId):
    request.mode==='target'?compileCanvasRun(document,{kind:'target',targetId:request.targetId}):compileCanvasRun(document)
   if(request.mode==='retry'&&!window.confirm('用当前画布内容重新执行此失败步骤及全部前序？会新建独立运行，不复用旧输出。'))return
   const start=newCanvasRun(plan,canvasId()),persist=save
   if(persist)await saveCanvasRun(start,true)
   if(alive.current){setRow(start);setStored(persist);setDeliveryId('')}
   await executeCanvasRun(plan,start,ctrl.signal,{checkpoint:async next=>{
    if(persist)await saveCanvasRun(next,false)
    if(alive.current)setRow(next)
   },yieldControl:()=>new Promise(resolve=>setTimeout(resolve,16))})
   if(history!==null&&persist&&alive.current)await list()
  }catch(e){if(alive.current){setError(e instanceof Error?e.message:String(e));setRow(old=>old?recoveredRun(old):old)}}
  finally{controller.current=null;if(alive.current)setActive(false)}
 }
 async function saveFinished(){
  if(!row||row.state==='running'||working||stored||disabled||archiveLock.current)return
  archiveLock.current=true;setArchiving(true);setError('')
  try{await saveCanvasRun(row,true);if(alive.current){setStored(true);if(history!==null)await list()}}
  catch(e){if(alive.current)setError(e instanceof Error?e.message:String(e))}
  finally{archiveLock.current=false;if(alive.current)setArchiving(false)}
 }
 return <section className="ks-canvas-runner" aria-label="本机工作流执行">
 <h3>运行工作流</h3><p>按连线在本机整理文稿或生成要点。模型节点停在待授权，不会访问供应商或扣费。开始后使用当时的画布快照。</p>
 <label><input type="checkbox" checked={save} disabled={working} onChange={e=>setSave(e.target.checked)}/>保存本次运行到此浏览器（含明文标题和步骤输出，无图像字节；最多5份）</label>
 <div className="ks-canvas-actions"><button disabled={working||disabled||!document.nodes.length} type="button" onClick={()=>void run()}>运行当前画布</button>
 <button disabled={!active} type="button" onClick={()=>controller.current?.abort()}>取消本次运行</button>
 <button disabled={working} type="button" onClick={()=>history===null?void list():setHistory(null)}>{history===null?'查看本机运行记录':'收起本机运行记录'}</button></div>
 <div className="ks-canvas-actions"><label className="ks-canvas-target">局部运行目标 <select aria-label="局部运行目标" value={selectedTarget?.id??''} disabled={working||disabled} onChange={e=>setTarget(e.target.value)}><option value="">选择目标节点</option>{document.nodes.map((n,i)=><option key={n.id} value={n.id}>{i+1}. {n.title||'未命名节点'}{n.action==='model'?'（待授权）':''}</option>)}</select></label><button type="button" disabled={working||disabled||!selectedTarget} onClick={()=>void run({mode:'target',targetId:target})}>运行目标及前序</button></div>
 <p><small>局部执行只处理目标及其前序，不处理其他分支；如包含模型步骤，整个局部运行不会开始。失败重试同样重新读取当前画布，不复用旧结果，需显式确认。</small></p>
 {error&&<p role="alert">{error}</p>}
 {history!==null&&<div aria-label="本机运行记录"><h4>已存档运行</h4>{!history.length&&<p>暂无本机存档。</p>}{history.map(r=><div key={r.id} className="ks-canvas-version-row"><span>{r.title} · {new Date(r.startedAt).toLocaleString()} · {status[r.state]} · {scopeLabel(r)}</span><button disabled={working} onClick={()=>{setRow(r);setStored(true);setDeliveryId('');setError('')}}>打开运行记录</button><button disabled={working} onClick={async()=>{if(!window.confirm('仅删除这份本机运行记录？'))return;try{await removeCanvasRun(r.id);if(row?.id===r.id){setRow(null);setStored(false);setDeliveryId('')}await list()}catch(e){setError(String(e))}}}>删除运行记录</button></div>)}</div>}
 {row&&<div aria-label="运行结果"><h4>{row.title} · {status[row.state]}</h4>{row.state==='interrupted'&&<p>最后保存的快照未完结；正在运行的步骤结果未确认。不会自动重发、续跑或覆盖当前画布。</p>}
 {row.state!=='running'&&<div className="ks-canvas-actions"><button type="button" disabled={working||disabled||stored} onClick={()=>void saveFinished()}>{stored?'此运行已存入本机档案':'将此运行结果存入本机档案'}</button><small>也可先看结果再明确存档（含本机明文标题及输出）；不重跑或覆盖旧记录。</small></div>}
 <p><small>{scopeLabel(row)}{row.scope?.kind==='retry'&&<> · 原运行编号：{row.scope.previousRunId}</>}</small></p>
 <ol>{row.steps.map(s=><li key={s.id}><strong>{s.title}</strong> · {status[s.state]}<small> {s.note}</small>{s.parents.length>0&&<small> · 前序：{s.parents.map(id=>row.steps.find(n=>n.id===id)?.title??id).join('、')}</small>}{s.output!==undefined&&<details><summary>查看步骤输出</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{s.output}</pre>{onUsePrompt&&s.output.length>16000&&<small>输出超过创作台的16000字符上限；请手动选择片段。</small>}{onUsePrompt&&<button disabled={working||s.output.length>16000} onClick={()=>onUsePrompt(s.output!)}>将步骤输出带入创作</button>}{onSaveRunWork&&deliverableLocalStep(s)&&<button type="button" disabled={working||disabled} onClick={()=>setDeliveryId(s.id)}>交付此步骤文稿到工坊</button>}</details>}
 {retryableLocalStep(row,s.id)&&(()=>{const n=document.nodes.find(n=>n.id===s.id);return n?<div><small>重试当前画布中的「{n.title||'未命名节点'}」，重新计算全部前序；不运行后续及无关节点。</small> <button type="button" disabled={working||disabled||n.action==='model'} onClick={()=>void run({mode:'retry',previous:row,targetId:s.id})}>重试此失败步骤</button>{n.action==='model'&&<small> 已改为模型步骤，不能重试。</small>}</div>:<small> 此节点已不在当前画布，不能重试。</small>})()}</li>)}</ol>
 {deliveryStep&&onSaveRunWork&&<WebCanvasRunDelivery key={row.id+':'+deliveryStep.id} step={deliveryStep} projects={projects} disabled={working||disabled} onSave={onSaveRunWork} onOpenProject={onOpenRunProject} onBusyChange={value=>{deliveryLock.current=value;setDelivering(value)}} onClose={()=>setDeliveryId('')}/>}
 {row.state!=='running'&&<WebCanvasRunComparison key={row.id} row={row} history={history??[]} loaded={history!==null} disabled={working||disabled}/>}</div>}
 </section>
}
