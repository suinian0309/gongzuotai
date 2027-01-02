import {useMemo,useRef,useState} from 'react'
import type {StudioProject,ProjectStage} from './workflows'
import type {Work} from './workspace'
import {assetReferenceProblem,displayAssetUsageIndex,workOrigin,type StageAssetMode} from './ProjectAssetReferences'
import {portableProjectWorkIssue} from './ProjectTransfer'
import './ProjectAssetReferencePanel.css'

export type AssetRefHandler=(projectId:string,stageId:string,workId:string,mode:StageAssetMode)=>void|Promise<void>
type Props={
 project:StudioProject;stage:ProjectStage;projects:StudioProject[];works:Work[];disabled?:boolean;onChange:AssetRefHandler
}
export function ProjectAssetReferencePanel(props:Props){
 const [expanded,setExpanded]=useState(false)
 // Collapsed stages mount only the summary: no source reads, archive checks or document scans.
 return <details className="ks-stage-assets" onToggle={e=>setExpanded(e.currentTarget.open)}><summary>素材引用 · {props.stage.workIds.length} 项</summary>
  {expanded&&<ExpandedAssetReferences {...props}/>}
 </details>
}
function ExpandedAssetReferences({project,stage,projects,works,disabled,onChange}:Props){
 const [chosen,setChosen]=useState(''),[message,setMessage]=useState(''),[error,setError]=useState(false),[busy,setBusy]=useState(false)
 const lock=useRef(false)
 const byId=useMemo(()=>new Map(works.map(w=>[w.id,w])),[works])
 const options=useMemo(()=>works.filter(w=>!stage.workIds.includes(w.id)).map(w=>({w,problem:assetReferenceProblem(w)})),[works,stage.workIds])
 const picked=byId.get(chosen)
 const portability=useMemo(()=>picked&&!assetReferenceProblem(picked)?portableProjectWorkIssue(picked):undefined,[picked])
 const linkedPortability=useMemo(()=>new Map(stage.workIds.flatMap(id=>{const w=byId.get(id);return w&&!assetReferenceProblem(w)?[[id,portableProjectWorkIssue(w)] as const]:[]})),[stage.workIds,byId])
 const usageIndex=stage.workIds.length?displayAssetUsageIndex(projects):undefined
 const labels={1:'图像',2:'视频',3:'文稿'}
 const title=(w:Work)=>w.prompt.trim().slice(0,56)||labels[w.kind]+'作品'
 async function change(id:string,mode:StageAssetMode){
  if(lock.current||disabled)return
  lock.current=true;setBusy(true);setMessage('');setError(false)
  try{
   await onChange(project.id,stage.id,id,mode)
   setMessage(mode==='attach'?'已关联现有作品，未复制、未调用模型。':'已解除此阶段的引用，素材库原作品保留。')
   if(mode==='attach')setChosen('')
  }catch(e){setMessage(e instanceof Error?e.message:'未能变更素材引用');setError(true)}
  finally{lock.current=false;setBusy(false)}
 }
 return <>
  <p>从当前素材库复用已有作品，不生成、不下载、不扣费。关联不覆盖编辑文稿，也不会自动完成阶段。</p>
  {stage.workIds.length>0&&<ul className="ks-stage-assets-list">{stage.workIds.map(id=>{
   const w=byId.get(id),problem=assetReferenceProblem(w)
   return <li key={id}><div><b>{w?title(w):'失效作品'}</b><small>{w?labels[w.kind]+' · 来源：'+workOrigin(projects,w)+' · '+(usageIndex?.get(w.id)?.length||0)+' 处工程引用':'当前素材库中找不到此作品'}</small>{problem&&<small role="status">{problem}</small>}{linkedPortability.get(id)&&<small role="status">本机可用，工程包暂不可携带：{linkedPortability.get(id)}</small>}</div><button type="button" disabled={busy||disabled} onClick={()=>void change(id,'detach')}>解除引用</button></li>
  })}</ul>}
  <div className="ks-stage-asset-picker"><label>从本地素材库选取<select aria-label={stage.title+'选择素材'} value={options.some(({w})=>w.id===chosen)?chosen:''} onChange={e=>setChosen(e.target.value)} disabled={busy||disabled||!options.length}>
   <option value="">{options.length?'请选择已有作品':'没有未关联作品'}</option>
   {options.map(({w,problem})=><option key={w.id} value={w.id} disabled={!!problem}>{title(w)} · {labels[w.kind]} · {workOrigin(projects,w)}{problem?'（'+problem+'）':''}</option>)}
  </select></label><button type="button" disabled={busy||disabled||!options.some(({w,problem})=>w.id===chosen&&!problem)} onClick={()=>void change(chosen,'attach')}>关联选中素材</button></div>
  {picked&&portability&&<p role="status">可在本机引用，但工程包暂不可携带：{portability}。备份前需处理，系统不会自动下载。</p>}
  {message&&<p role={error?'alert':'status'}>{message}</p>}
 </>
}