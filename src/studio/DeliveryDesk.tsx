import {useMemo,useState} from 'react'
import type {Workspace,Work} from './workspace'
import type {StudioProject} from './workflows'
import {deliveryNote,deliverySummary} from './projectDelivery'
import {downloadEditorFile} from './editors/downloadEditorFile'
import './deliveryDesk.css'
export function DeliveryDesk({project,workspace,onOpen,onTasks}:{project:StudioProject;workspace:Workspace;onOpen:(w:Work)=>void;onTasks:()=>void}){
 const summary=useMemo(()=>deliverySummary(project,workspace),[project,workspace]),[message,setMessage]=useState('')
 async function exportNote(){try{await downloadEditorFile(new Blob([deliveryNote(summary)],{type:'text/plain;charset=utf-8'}),'Studio-项目交付核对单.txt');setMessage('已发起保存。核对单不含作品正文、报价、远端链接或订单。')}catch{setMessage('未能保存核对单，现有工程未改动。')}}
 return <details className="kc-delivery" aria-label="项目交付核对"><summary>交付核对 · {summary.checked}/{summary.stages.length} 步已勾选 · {summary.items.length} 项作品</summary>
 <div className="kc-delivery-body"><h3>{project.title} · 交付核对</h3><p>人工勾选不等于已有成品，任务状态也不代表实际扣款。以下仅列本项目。</p><p>外链媒体 {summary.remoteItems} 项（未验证能否访问） · 缺失引用 {summary.missing} 项</p>
 <ul>{summary.stages.map(s=><li key={s.id}><b>{s.title}</b><small>{s.checked?'人工已勾选':'人工未勾选'} · {s.assets.length} 项关联作品{s.missing.length?' · '+s.missing.length+' 项找不到':''}</small><div>{s.assets.map((w,i)=><button key={w.id} onClick={()=>onOpen(w)}>{'打开'+(w.kind===1?'图片':w.kind===2?'视频':'正文')+' '+(i+1)}</button>)}</div></li>)}</ul>
 <p>待执行 {summary.queued} · 处理中/待结果 {summary.inFlight} · 失败或待核对 {summary.unresolved} · {summary.tracking?'有活动视频追踪':'无活动视频追踪'}。相关历史异常 {summary.logIssues} 条，不与队列重复相加。</p>
 <button onClick={onTasks}>打开任务中心（全部项目）</button> <button onClick={()=>void exportNote()}>导出本项目核对单</button>{message&&<p role="status">{message}</p>}</div></details>
}
