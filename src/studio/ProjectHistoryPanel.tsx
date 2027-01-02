import {useEffect,useRef,useState} from 'react'
import type {StudioProject} from './workflows'
import type {Work} from './workspace'
import {captureProjectCheckpoint,checkpointLimit,historyDifference,prepareHistoryCopy,type HistoryCopy,type ProjectCheckpoint} from './projectHistory'
import './projectHistory.css'
type Props={project:StudioProject;projects:StudioProject[];works:Work[];disabled?:boolean;onAdd:(projectId:string,c:ProjectCheckpoint)=>void|Promise<void>;onRemove:(projectId:string,id:string)=>void|Promise<void>;onRestore:(receipt:HistoryCopy)=>void|Promise<void>;onUndo:(receipt:HistoryCopy)=>void|Promise<void>}
export default function ProjectHistoryPanel(props:Props){return <HistoryEditor key={props.project.id} {...props}/>}
function HistoryEditor({project,projects,works,disabled,onAdd,onRemove,onRestore,onUndo}:Props){
 const [name,setName]=useState(''),[selected,select]=useState(''),[view,setView]=useState<HistoryCopy>(),[receipt,setReceipt]=useState<HistoryCopy>()
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const alive=useRef(true)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 const list=project.checkpoints||[],cp=list.find(c=>c.id===selected)
 const diff=cp&&historyDifference(cp,project)
 const locked=disabled||busy
 async function act(fn:()=>Promise<void>){if(locked)return;setBusy(true);setNotice('');try{await fn()}catch(e){if(alive.current)setNotice(e instanceof Error?e.message:'版本操作失败')}finally{if(alive.current)setBusy(false)}}
 const create=()=>act(async()=>{
  const checkpoint=await captureProjectCheckpoint(project,name)
  if(!alive.current)return
  await onAdd(project.id,checkpoint)
  if(alive.current){select(checkpoint.id);setView(undefined);setName('');setNotice('检查点已加入本地工作区。')}
 })
 const preview=()=>act(async()=>{
  if(!cp)return
  const prepared=await prepareHistoryCopy(project,cp,works,projects)
  if(alive.current)setView(prepared)
 })
 const restore=()=>act(async()=>{
  if(!view||view.source!==project||view.checkpointId!==cp?.id)throw Error('当前工程已变化，请重新生成恢复预览。')
  if(view.missingMedia.length||view.missingWorks.length){if(!window.confirm('部分历史媒体或作品无法找回。仍以文字及可用引用创建新副本吗？原项目不会改变。'))return}
  await onRestore(view)
  if(alive.current){setReceipt(view);setView(undefined);setNotice('已新建历史副本。原工程、已有作品和队列保持不变。')}
 })
 const remove=()=>act(async()=>{
  if(!cp||!window.confirm('清理此检查点？不会改变当前文档和作品。'))return
  await onRemove(project.id,cp.id)
  if(alive.current){select('');setView(undefined);setNotice('已清理检查点。')}
 })
 const undo=()=>act(async()=>{if(receipt){await onUndo(receipt);if(alive.current){setReceipt(undefined);setNotice('已撤销尚未修改的历史副本。')}}})
 return <details className="ks-history">
  <summary>项目版本历史 · {list.length}/{checkpointLimit}</summary>
  <p>手工检查点保存当前项目阶段和编辑内容，不拷贝大媒体；不是完整工程文件备份，也不是云同步。编辑器内部的小版本仍保留在原项目。</p>
  <div className="ks-history-create"><label>检查点名称<input aria-label="检查点名称" disabled={locked} value={name} maxLength={80} placeholder="例如：客户已确认的第一稿" onChange={e=>setName(e.currentTarget.value)}/></label><button type="button" disabled={locked||!name.trim()||list.length>=checkpointLimit} onClick={create}>创建检查点</button></div>
  {!list.length?<p>没有检查点。先在关键工作阶段手工保存一个版本。</p>:<div className="ks-history-layout">
   <ul aria-label="项目检查点">{list.map(c=><li key={c.id}><button aria-pressed={c.id===selected} type="button" disabled={locked} onClick={()=>{select(c.id);setView(undefined)}}><strong>{c.name}</strong><small>{new Date(c.savedAt).toLocaleString()} · {c.stages.filter(s=>s.status==='done').length}/{c.stages.length} 阶段</small></button></li>)}</ul>
   {cp&&diff&&<div className="ks-history-preview"><h4>{cp.title}</h4>
    <p>相较当前：{diff.titleChanged?'项目名称有变化；':''}{diff.stageChanges.length} 个阶段变更；{diff.documentChanged?'编辑文字/结构有变化':'编辑文字/结构一致'}。媒体需单独核对。</p>
    {!!diff.stageChanges.length&&<ul>{diff.stageChanges.map(s=><li key={s}>{s}</li>)}</ul>}
    <details><summary>只读版本内容</summary>{cp.stages.map(s=><section key={s.id}><h5>{project.stages.find(t=>t.id===s.id)?.title||s.id} · {s.status==='done'?'已完成':'待处理'}</h5><div className="ks-history-text">{s.prompt}</div></section>)}
    {cp.document&&<pre>{JSON.stringify(cp.document,null,2)}</pre>}</details>
    <p>{cp.media.length} 个媒体引用，仅在原项目相同位置且内容 SHA-256 一致时恢复；历史远程地址不会访问。</p>
    <div className="ks-history-actions"><button type="button" disabled={locked} onClick={preview}>核对恢复条件</button><button type="button" disabled={locked} onClick={remove}>清理此检查点</button></div>
    {view&&view.checkpointId===cp.id&&<section aria-label="恢复预览" className="ks-history-restore">
     <strong>副本：{view.project.title}</strong>
     {view.source!==project?<p role="alert">原工程已变化，重新核对后才能恢复。</p>:<>
      <p>缺失历史媒体 {view.missingMedia.length} 项，缺失关联作品 {view.missingWorks.length} 项。</p>
      {!!view.missingMedia.length&&<ul>{view.missingMedia.map((m,i)=><li key={i}>媒体：{m}</li>)}</ul>}
      {!!view.missingWorks.length&&<ul>{view.missingWorks.map(w=><li key={w}>作品 ID：{w}</li>)}</ul>}
      <button type="button" disabled={locked} onClick={restore}>恢复为新工程副本</button>
     </>}
    </section>}
   </div>}
  </div>}
  {receipt&&<button type="button" disabled={locked} onClick={undo}>撤销本次恢复</button>}
  {notice&&<p role="status">{notice}</p>}
 </details>
}
