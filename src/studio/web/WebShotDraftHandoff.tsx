import {useState} from 'react'
import type {StudioProject} from '../workflows'
import {authoredShots,buildShotDraft} from './shotDraftHandoff'
import './webShotDraftHandoff.css'

export function WebShotDraftHandoff({projects,onUsePrompt}:{projects:StudioProject[];onUsePrompt:(text:string)=>void}){
 const [expanded,expand]=useState(false),[projectId,chooseProject]=useState(''),[shotId,chooseShot]=useState(''),[dialogue,useDialogue]=useState(false),[message,say]=useState('')
 const candidates=projects.filter(p=>authoredShots(p).length>0)
 const project=candidates.find(p=>p.id===projectId),shots=project?authoredShots(project):[]
 let draft:ReturnType<typeof buildShotDraft>|undefined
 if(project&&shotId){try{draft=buildShotDraft(project,shotId,dialogue)}catch{}}
 function transfer(){
  if(!project||!draft)return
  try{
   const exact=buildShotDraft(project,shotId,dialogue)
   onUsePrompt(exact.videoText);say('已带入本机编辑。不产生订单，也不改变工程。')
  }catch(e){say(e instanceof Error?e.message:'未完成镜头交接。')}
 }
 return <section className="kw-panel kw-shot-draft" aria-label="镜头创作交接">
  <h2>分镜 → 创作台</h2><p>从已保存的本机视频工程挑一个镜头，带入统一创作台继续完善提示词。</p>
  <button type="button" onClick={()=>expand(x=>!x)} aria-expanded={expanded}>{expanded?'收起镜头选择':'选择本机分镜镜头'}</button>
  {expanded&&<div className="kw-shot-draft-grid">
   {candidates.length===0&&<p role="status">没有可用的已保存视频镜头。可先在导演台创建工程，或在专业编辑器填写镜头画面。</p>}
   <label>本机视频工程<select aria-label="单镜创作工程" value={projectId} onChange={e=>{chooseProject(e.target.value);chooseShot('');useDialogue(false);say('')}}><option value="">请选择工程</option>{candidates.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
   <label>镜头<select aria-label="单镜创作分镜" disabled={!project} value={shotId} onChange={e=>{chooseShot(e.target.value);useDialogue(false);say('')}}><option value="">请选择一个镜头</option>{shots.map((s,i)=><option key={s.id} value={s.id}>{i+1}. {s.title}</option>)}</select></label>
   {projectId&&(!project||shotId&&!draft)&&<p role="status">原工程或镜头已改变，请重新选择。</p>}
   {draft&&<><label className="kw-shot-draft-full kw-shot-draft-check"><input type="checkbox" checked={dialogue} onChange={e=>useDialogue(e.target.checked)}/> 同时带入对白 / 旁白文字（可选）</label>
    <p className="kw-shot-draft-full"><b>{draft.title}</b> · 导演计划 {draft.editorSeconds} 秒（仅属项目剪辑规划，不会带入模型时长、价格或下单字段）。</p>
    <label className="kw-shot-draft-full">将带入的提示词<textarea rows={5} aria-label="单镜创作提示词预览" readOnly value={draft.videoText}/></label>
    <p className="kw-shot-draft-full">只交接上述可编辑文本，不传图片、影片、素材路径、项目 ID、密钥、价格或任务号。进入创作台后重新选择获授权模型和合法规格，单独核实价格；目前正式生成不可用。</p>
    <button className="kw-shot-draft-full" type="button" onClick={transfer}>带此镜头到统一创作台</button></>}
   {message&&<p className="kw-shot-draft-full" role="status">{message}</p>}
  </div>}
 </section>
}
