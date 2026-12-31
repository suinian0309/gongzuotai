import {useState} from 'react'
import {batchQueueCounts,type BatchJob,type BatchQueue} from './batchQueue'
import type {StudioProject} from './workflows'
import {modelsForPage,type Work} from './workspace'
import {MaterialPicker} from './MaterialPicker'
import css from './batchPanel.css?raw'

export type BatchDraftItem={slotId?:string;slotKind?:string;fingerprint?:string;stageId?:string;projectId?:string;prompt:string;label:string;reference?:string;referenceWorkId?:string;kind:'image'|'chat'|'video'}
type Props={draft:BatchDraftItem[];queue:BatchQueue;models:string[];running:boolean;busy:boolean;works:Work[];projects:StudioProject[];
 polling:boolean;onQuery:()=>void;onTogglePolling:()=>void;onRecover:()=>void;onEnqueue:(items:BatchDraftItem[],model:string)=>void;onClear:()=>void;onStart:()=>void;onPause:()=>void;onCancel:(id:string)=>void;onRetry:(id:string)=>void;onRemove:(id:string)=>void;onOpen:(w:Work)=>void;onImport:(w:Work)=>void;onConnect:()=>void}
const labels={queued:'待执行',running:'执行中',waiting:'已提交 · 待查询',succeeded:'已归档',failed:'失败',interrupted:'结果未知',canceled:'已取消'}
export function BatchPanel(p:Props){
 const [model,setModel]=useState(''),[selected,setSelected]=useState<string>(''),[manual,setManual]=useState(''),[kind,setKind]=useState<'image'|'chat'|'video'>('image'),[ref,setRef]=useState<string>()
 const [picker,setPicker]=useState(false)
 const items=p.draft.length?p.draft:manual.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).slice(0,100).map((prompt):BatchDraftItem=>({prompt,label:prompt.slice(0,80),kind,...(kind==='image'&&ref?{referenceWorkId:ref}:{})}))
 const batchKind=p.draft[0]?.kind||kind;const validModels=modelsForPage(p.models,batchKind==='video'?2:batchKind==='image'?1:3)
 const actualModel=model&&validModels.includes(model)?model:''
 const counts=batchQueueCounts(p.queue)
 const project=(j:BatchJob)=>p.projects.find(x=>x.id===j.target?.projectId)?.title
 const onUse=(w:Work)=>{setRef(w.id);setPicker(false)}
 return <section className="ks-batch"><style>{css}</style>
 <header><div><small>BATCH PRODUCTION</small><h2>批量生产与持久化队列</h2><p>先选择内容和模型，加入队列；再明确启动才会请求。重启不会自动重复收费任务。</p></div><button type="button" onClick={p.running?p.onPause:p.onStart} disabled={!p.running&&(p.busy||!counts.queued)} className="ks-action">{p.running?'停在当前任务后':'确认并启动队列'}</button></header>
 {counts.waiting>0&&<div className="ks-batch-row"><button disabled={p.busy} onClick={p.onQuery}>查询已提交视频（仅 GET）</button><button onClick={p.onTogglePolling}>{p.polling?'暂停自动查询':'开启自动查询'}</button><small>等待中的视频保存上游ID，关闭后不会重新提交。</small></div>}
 {counts.running>0&&!p.running&&!p.busy&&<div className="ks-batch-row"><button onClick={p.onRecover}>核对旧客户端后恢复运行中状态</button><small>仅将未确认请求标为结果未知，不重发。</small></div>}
 <div className="ks-batch-counts">{(Object.keys(counts) as (keyof typeof labels)[]).map(s=><div key={s}><span>{labels[s]}</span><b>{counts[s]}</b></div>)}</div>
 <div className="ks-batch-compose">
  {p.draft.length?<><h3>从专业编辑器带入 {p.draft.length} 个槽位</h3><div className="ks-batch-drafts">{p.draft.map((d,i)=><div key={d.slotId||i}><strong>{d.label}</strong><small>{d.prompt.slice(0,180)}{d.reference?' · 已带入参考图':''}</small></div>)}</div><button disabled={p.busy} onClick={p.onClear}>清除待添加批次</button></>:
  <><h3>创建自由批次</h3><label>任务类型<select value={kind} disabled={p.busy} onChange={e=>setKind(e.target.value as typeof kind)}><option value="image">图片生成 / 编辑</option><option value="chat">文字生成</option><option value="video">视频生成（异步任务）</option></select></label><label>每行一个提示词<textarea rows={4} value={manual} disabled={p.busy} onChange={e=>setManual(e.target.value)} placeholder="输入多个独立创作任务，每行一个"/></label>
  {kind==='image'&&<div className="ks-batch-row"><button disabled={p.busy} onClick={()=>setPicker(x=>!x)}>选择统一参考素材</button>{ref&&<><small>{p.works.find(x=>x.id===ref)?.prompt||'素材已删除'}</small><button onClick={()=>setRef(undefined)}>移除参考</button></>}</div>}
  {picker&&kind==='image'&&<MaterialPicker works={p.works} projects={p.projects} onImport={p.onImport} onSelect={onUse} disabled={p.busy}/>}</>}
  {validModels.length?<label>实际模型<select value={actualModel} disabled={p.busy} onChange={e=>setModel(e.target.value)}><option value="">请选择模型</option>{validModels.map(m=><option key={m}>{m}</option>)}</select></label>:<button disabled={p.busy} onClick={p.onConnect}>先连接已授权模型</button>}
  <button className="ks-action" disabled={!items.length||!actualModel||p.busy} onClick={()=>{p.onEnqueue(items,actualModel);if(!p.draft.length)setManual('')}}>加入 {items.length} 项队列（不立即提交）</button>
 </div>
 <div className="ks-batch-row"><label>状态筛选<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">全部</option>{(Object.keys(labels) as (keyof typeof labels)[]).map(s=><option key={s} value={s}>{labels[s]}</option>)}</select></label></div>
 <div className="ks-batch-jobs">{p.queue.filter(j=>!selected||j.status===selected).map(j=><div key={j.id} className="ks-batch-job"><div><span className={'ks-batch-status '+j.status}>{labels[j.status]}</span><strong>{j.prompt.slice(0,120)}</strong><small>{j.model} · {project(j)||'素材库'} · 第 {j.attempt} 次提交{j.target?.slotId?' · 编辑器回填槽位':''}{j.remoteId?' · 上游任务 '+j.remoteId+' / '+(j.remoteStatus||'待查询'):''}</small>{j.error&&<p>{j.error}</p>}</div><div className="ks-batch-row">{j.status==='queued'&&<button disabled={p.running} onClick={()=>p.onCancel(j.id)}>取消排队</button>}{['interrupted','failed','canceled'].includes(j.status)&&!(j.kind==='video'&&j.status==='interrupted')&&<button disabled={p.busy} onClick={()=>p.onRetry(j.id)}>核对后重新入队</button>}{['succeeded','failed','canceled'].includes(j.status)&&<button disabled={p.running} onClick={()=>p.onRemove(j.id)}>移除记录</button>}{j.result&&p.works.some(w=>w.id===j.result!.workId)&&<button disabled={p.busy} onClick={()=>p.onOpen(p.works.find(w=>w.id===j.result!.workId)!)}>查看归档</button>}</div></div>)}</div>
 </section>
}
