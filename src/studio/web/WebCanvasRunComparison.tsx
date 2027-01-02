import {useState} from 'react'
import type {CanvasRun} from './WebCanvasRun'
import {compareCanvasRunRecords,exportCanvasRunReport,runStateLabels} from './WebCanvasRunReview'
import {downloadEditorFile} from '../editors/downloadEditorFile'
const fields={title:'标题',action:'动作',dependencies:'前序依赖',state:'状态',output:'输出文字',note:'步骤说明'} as const
export function WebCanvasRunComparison({row,history,loaded,disabled}:{row:CanvasRun;history:CanvasRun[];loaded:boolean;disabled:boolean}){
 const [id,setId]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false)
 const available=history.filter(r=>r.id!==row.id),chosen=available.find(r=>r.id===id),comparison=chosen?compareCanvasRunRecords(chosen,row):undefined
 async function download(compare:boolean){
  if(busy||disabled||compare&&!chosen)return
  setBusy(true);setNote('')
  try{const raw=exportCanvasRunReport(row,compare?chosen:undefined);await downloadEditorFile(new Blob([raw],{type:'application/json'}),compare?'Studio-run-comparison.json':'Studio-run-summary.json');setNote('已发起本机结构摘要下载；不包含原标题、原标识、步骤正文或账务内容。')}
  catch(e){setNote(e instanceof Error?e.message:'下载核对摘要失败。')}finally{setBusy(false)}
 }
 return <section className="ks-run-comparison" aria-label="运行记录对比和导出"><h4>核对记录变化</h4><p>在相同节点标识上精确对照两次记录；局部执行中未记录的节点并不等于删除。不会复跑、重写结果或判断未确认的状态。</p>
 <div className="ks-canvas-actions"><label>对照基准<select aria-label="对照运行记录" value={chosen?.id??''} disabled={disabled||busy||!available.length} onChange={e=>{setId(e.target.value);setNote('')}}><option value="">选择另一份已存记录</option>{available.map(r=><option key={r.id} value={r.id}>{r.title} · {new Date(r.startedAt).toLocaleString()} · {runStateLabels[r.state]}</option>)}</select></label><button disabled={disabled||busy} type="button" onClick={()=>void download(false)}>导出当前运行结构摘要</button>{comparison&&<button disabled={disabled||busy} type="button" onClick={()=>void download(true)}>导出运行对比摘要</button>}</div>
 {!available.length&&<p>{loaded?'没有其他已读取的存档记录可作对照。':'先打开本机运行记录，再选择对照基准。'}</p>}
 {comparison&&chosen&&<div aria-label="运行对比结果"><p><strong>{comparison.changed} 项有差异 / 仅一侧记录，{comparison.unchanged} 项完全一致</strong>{comparison.scopeChanged?' · 两次运行范围不同':''}</p><p>基准：{chosen.title} · {runStateLabels[chosen.state]}；当前：{row.title} · {runStateLabels[row.state]}。</p>
 <ul>{comparison.entries.filter(e=>e.kind!=='both'||e.fields.length).map(e=><li key={e.after?.id??e.before?.id}><b>{e.after?.title??e.before?.title}</b>：{e.kind==='only-before'?'仅基准有记录':e.kind==='only-after'?'仅当前有记录':e.fields.map(k=>fields[k]).join('、')+'变化'}
 {e.kind==='both'&&<small> · {runStateLabels[e.before!.state]} → {runStateLabels[e.after!.state]}</small>}
 {e.kind==='both'&&e.fields.includes('output')&&<details><summary>对照原始步骤输出（仅本机显示）</summary><div className="ks-run-diff"><div><b>基准输出</b><pre>{e.before?.output??'（无记录）'}</pre></div><div><b>当前输出</b><pre>{e.after?.output??'（无记录）'}</pre></div></div></details>}</li>)}</ul></div>}
 <p><small>导出仅包含步骤次序、依赖编号、操作种类、记录状态及输出长度等结构数据；无原始文稿、标题、源运行或任务编号，不是账单、可执行包或模型回执。</small></p>{note&&<p role="status">{note}</p>}</section>
}
