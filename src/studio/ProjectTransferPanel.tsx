import {useRef,useState} from 'react'
import type {Workspace} from './workspace'
import {applyProjectArchive,archiveByteLimit,exportProjectArchive,hasProjectConflict,readProjectArchive,undoProjectImport,type ImportReceipt,type ProjectArchive} from './ProjectTransfer'
import {downloadEditorFile} from './editors/downloadEditorFile'
import './ProjectTransferPanel.css'

export type ProjectTransferProps={
 workspace:Workspace
 activeProjectId?:string
 disabled?:boolean
 /** Apply projects/works together through the existing local persistence layer. Never schedule a job. */
 onCommit:(next:Workspace,selectedProjectId?:string)=>void|Promise<void>
}
export function ProjectTransferPanel({workspace,activeProjectId,disabled,onCommit}:ProjectTransferProps){
 const [chosen,setChosen]=useState(''),[preview,setPreview]=useState<{name:string;data:ProjectArchive;size:number}|null>(null)
 const [mode,setMode]=useState<'keep'|'copy'>('keep'),[message,setMessage]=useState(''),[error,setError]=useState(false)
 const [busy,setBusy]=useState(false),[receipt,setReceipt]=useState<ImportReceipt|null>(null)
 const lock=useRef(false)
 const selected=workspace.projects.find(p=>p.id===chosen)?.id??workspace.projects.find(p=>p.id===activeProjectId)?.id??workspace.projects[0]?.id??''
 const conflicts=!!preview&&hasProjectConflict(workspace,preview.data)
 function report(s:string,bad=false){setMessage(s);setError(bad)}
 async function run(fn:()=>Promise<void>){if(lock.current||disabled)return;lock.current=true;setBusy(true);try{await fn()}catch(e){report(e instanceof Error?e.message:'未能完成操作，原项目未覆盖',true)}finally{lock.current=false;setBusy(false)}}
 async function choose(file?:File){
  if(!file)return
  await run(async()=>{setPreview(null);setMode('keep');report('')
   if(!file.size||file.size>archiveByteLimit)throw Error('请选择非空且不超过 24 MiB 的工程包')
   const data=readProjectArchive(await file.text())
   if(data.project.type==='canvas')throw Error('专用画布工程请在 Web 无限画布恢复，不能导入普通工坊。')
   setPreview({data,name:file.name,size:file.size});report('预检通过。尚未写入工作区。')
  })
 }
 const frozen=!!disabled||busy
 return <section className="project-transfer" aria-label="工程备份与恢复">
  <div className="project-transfer-intro"><small>本机文件 · 无需联网</small><h2>工程备份与恢复</h2><p>把工坊步骤、编辑文稿和关联作品一起带走。导入只添加副本，不覆盖原件，不提交生成任务。</p></div>
  <div className="project-transfer-grid">
   <fieldset disabled={frozen}><legend>导出工程</legend><label>选择工程<select value={selected} onChange={e=>setChosen(e.target.value)}>{!selected&&<option value="">还没有工程</option>}{workspace.projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
    <button type="button" disabled={!selected} onClick={()=>void run(async()=>{
      const raw=exportProjectArchive(workspace,selected),name=(workspace.projects.find(p=>p.id===selected)?.title||'工程').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,76)
      await downloadEditorFile(new Blob([raw],{type:'application/json'}),'Studio-'+name+'.studio.json')
      report('已发起文件导出，请在保存位置核对工程包。')
    })}>导出 .studio.json</button><p>仅含选中工程的当前内容及关联作品。跨工程共享素材只携带作品内容，不含原工程关联及其他文稿；本机检查点历史、账号、支付信息、任务队列或运行日志均不打包。含外链或未嵌入的作品会提示处理，不会悄悄跳过。</p>
   </fieldset>
   <fieldset disabled={frozen}><legend>导入工程</legend><label>选择本地工程包（最大 24 MiB）<input type="file" accept=".json,application/json" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';void choose(f)}} /></label>
    {preview&&<div className="project-transfer-preview" aria-label="导入预检"><strong>{preview.data.project.title}</strong><span>{preview.name} · {(preview.size/1024).toFixed(1)} KiB · 格式 v1</span><p>{preview.data.project.stages.length} 个步骤 · {preview.data.works.length} 项关联作品 · {preview.data.excludedJobs} 项队列/远端任务记录未打包</p>
      {conflicts&&<label>本机已有同名或同 ID 工程<select value={mode} onChange={e=>setMode(e.target.value==='copy'?'copy':'keep')}><option value="keep">保留现有工程，不导入</option><option value="copy">另存为独立副本</option></select></label>}
      <div><button type="button" onClick={()=>void run(async()=>{const result=applyProjectArchive(workspace,preview.data,mode)
       if(result.receipt){await onCommit(result.workspace,result.receipt.project.id);setReceipt(result.receipt);report('已导入：'+result.receipt.project.title+'。未重启任何任务。')}else report('已保留原工程，没有写入。')
       setPreview(null)
      })}>{conflicts&&mode==='keep'?'确认保留原工程':'确认导入副本'}</button> <button type="button" onClick={()=>{setPreview(null);report('已取消，未写入。')}}>取消</button></div>
    </div>}
   </fieldset>
  </div>
  {message&&<p className={error?'project-transfer-error':'project-transfer-status'} role={error?'alert':'status'}>{message}</p>}
  {receipt&&<button type="button" disabled={frozen} onClick={()=>void run(async()=>{const next=undoProjectImport(workspace,receipt);await onCommit(next);setReceipt(null);report('已撤销本次导入，原项目未变。')})}>撤销上次导入</button>}
  <small>工程包是明文创作文件。分享前请核对文稿与素材；本功能不代替整机备份或账号同步。</small>
 </section>
}