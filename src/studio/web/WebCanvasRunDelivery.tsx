import {useRef,useState} from 'react'
import type {StudioProject} from '../workflows'
import type {Work} from '../workspace'
import type {WorkTarget} from './webWorkAssets'
import type {RunStep} from './WebCanvasRun'
import {makeCanvasRunWork,suggestedRunWorkTitle} from './WebCanvasRunReview'
type Prepared={work:Work;target:WorkTarget;projectTitle:string;stageTitle:string}
export function WebCanvasRunDelivery({step,projects,disabled,onSave,onOpenProject,onClose,onBusyChange}:{step:RunStep;projects:StudioProject[];disabled:boolean;onSave:(work:Work,target:WorkTarget)=>Promise<void>;onOpenProject?:(id:string)=>boolean;onClose:()=>void;onBusyChange?:(value:boolean)=>void}){
 const [title,setTitle]=useState(()=>suggestedRunWorkTitle(step)),[text,setText]=useState(step.output??''),[pid,setPid]=useState(''),[sid,setSid]=useState('')
 const [prepared,setPrepared]=useState<Prepared>(),[saved,setSaved]=useState<Prepared>(),[note,setNote]=useState(''),[error,setError]=useState(false),[busy,setBusy]=useState(false)
 const lock=useRef(false),eligible=projects.filter(p=>p.stages.some(s=>s.kind===3)),project=eligible.find(p=>p.id===pid),stage=project?.stages.find(s=>s.id===sid&&s.kind===3)
 const report=(s:string,bad=false)=>{setNote(s);setError(bad)}
 const reset=()=>{setPrepared(undefined);report('')}
 function preflight(){
  if(disabled||busy||saved||!project||!stage)return
  setPrepared(undefined)
  try{const work=makeCanvasRunWork(step,title,text);setPrepared({work,target:{projectId:project.id,stageId:stage.id},projectTitle:project.title,stageTitle:stage.title});report('已准备独立文字副本，尚未写入工程。')}
  catch(e){report(e instanceof Error?e.message:'文稿副本预检失败。',true)}
 }
 async function confirm(){
  if(disabled||lock.current||!prepared||saved)return
  const p=prepared,current=projects.find(x=>x.id===p.target.projectId),s=current?.stages.find(x=>x.id===p.target.stageId&&x.kind===3)
  if(!current||!s||current.title!==p.projectTitle||s.title!==p.stageTitle){setPrepared(undefined);report('目标工程或阶段已经变化，请重新选择预检。',true);return}
  lock.current=true;setBusy(true);onBusyChange?.(true);report('')
  try{await onSave(p.work,p.target);setPrepared(undefined);setSaved(p);report('已保存独立本机文稿并关联「'+p.projectTitle+' / '+p.stageTitle+'」。没有更改原运行、阶段文稿或完成状态。')}
  catch(e){report((e instanceof Error?e.message:'写入本机工坊失败。')+' 如结果不明，请先核对目标工程；不会自动重试。',true)}
  finally{lock.current=false;setBusy(false);onBusyChange?.(false)}
 }
 return <section className="ks-run-comparison" aria-label="交付步骤文稿到本机工坊"><h4>交付步骤文稿到本机工坊</h4><p>只采用此已完成本机文字步骤的独立副本，不是模型生成证明。可编辑副本，不会修改原运行，也不会发送、下单、上传账户或标记阶段完成。</p>
 {!eligible.length&&<p>当前工作区没有可接收文字的工坊项目；请先到专业工坊新建项目。</p>}
 <fieldset disabled={disabled||busy||!!saved} className="ks-run-delivery">
 <label>工程<select aria-label="文稿交付目标工程" value={project?.id??''} onChange={e=>{setPid(e.target.value);setSid('');reset()}}><option value="">选择本机工坊工程</option>{eligible.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
 {project&&<label>文字阶段<select aria-label="文稿交付目标阶段" value={stage?.id??''} onChange={e=>{setSid(e.target.value);reset()}}><option value="">选择文字阶段</option>{project.stages.filter(s=>s.kind===3).map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>}
 <label>副本文稿名称<input aria-label="工坊文稿名称" value={title} maxLength={120} onChange={e=>{setTitle(e.target.value);reset()}}/></label>
 <label>可编辑普通文稿<textarea aria-label="工坊文稿副本" value={text} rows={5} maxLength={32768} onChange={e=>{setText(e.target.value);reset()}}/></label>
 <p>请先移除真实/演示任务编号、素材引用、凭据和账务回执字段。普通明文仍会保存在本机工坊项目的作品库，供你之后手动使用。</p>
 <button type="button" disabled={!project||!stage||!text.trim()||!title.trim()} onClick={preflight}>预检工坊文稿副本</button>
 {prepared&&<div className="ks-template-preview" aria-label="工坊文稿保存预检"><p><strong>{prepared.projectTitle} / {prepared.stageTitle}</strong> · 《{prepared.work.prompt}》 · {prepared.work.source.length} 字符</p><details><summary>核对本次送达文稿</summary><pre>{prepared.work.source}</pre></details>
 <div className="ks-canvas-actions"><button type="button" onClick={()=>void confirm()}>确认保存并关联本机工坊</button><button type="button" onClick={()=>{setPrepared(undefined);report('已取消；原工坊未变。')}}>取消文稿交付</button></div></div>}</fieldset>
 {saved&&onOpenProject&&<button type="button" onClick={()=>{if(!onOpenProject(saved.target.projectId))report('目标工程暂无可用编辑入口，请在专业工坊打开。',true)}}>打开目标工坊</button>}
 <button type="button" disabled={busy} onClick={onClose}>收起文稿交付</button>
 {note&&<p role={error?'alert':'status'}>{note}</p>}</section>
}
