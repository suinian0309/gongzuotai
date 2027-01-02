import {useState} from 'react'
import {demoReviewLabels,taskAccountingLabels,type CanvasTaskHandoff} from './webCanvasTaskHandoff'
export function WebCanvasTaskReviewPanel({handoff,disabled,onDismiss,onAppend}:{handoff:CanvasTaskHandoff;disabled:boolean;onDismiss:()=>void;onAppend:(includeDemoDraft:boolean)=>boolean}){
 const [include,setInclude]=useState(false),[applied,setApplied]=useState(false)
 const account=handoff.source==='account'
 return <section className="ks-canvas-template-library" aria-label="任务来源核对卡"><h3>{account?'本站已读取原操作（只读核对卡）':'本机演示来源（非真实任务）'}</h3>
 {account?<><p>仅为原站点已读取的账本时点快照，不是实时上游状态、有效报价或重新提交授权。来源详情只在当前画布短时内存显示。</p><dl className="ks-task-handoff"><dt>原操作号</dt><dd>{handoff.operationId}</dd><dt>原创建分组</dt><dd>{handoff.groupName} · #{handoff.groupId}</dd><dt>原记录模型 / 规格</dt><dd>{handoff.model} · {handoff.seconds} 秒 · {handoff.resolution}</dd><dt>账务记录状态</dt><dd>{taskAccountingLabels[handoff.state]}（{handoff.state}）</dd><dt>站点任务状态</dt><dd>{handoff.status}（本地记录，非实时上游）</dd><dt>环境与读取时间</dt><dd>{handoff.environment==='b-test'?'隔离测试 B':'本站正式环境'} · {new Date(handoff.observedAt).toLocaleString()}</dd><dt>原记录创建时间</dt><dd>{new Date(handoff.createdAt).toLocaleString()}</dd></dl></>:
 <><p>该记录来自本标签演示，零真实调用、不是账务回执。不会模拟或编造真实操作号。</p><dl className="ks-task-handoff"><dt>演示编号（非真实操作号）</dt><dd>{handoff.demoId}</dd><dt>本机演示模型 / 规格</dt><dd>{handoff.model} · {handoff.mode}</dd><dt>演示状态</dt><dd>{demoReviewLabels[handoff.status]}</dd><dt>本机记录时间</dt><dd>{new Date(handoff.createdAt).toLocaleString()}</dd></dl>
 {handoff.draft&&<label className="ks-task-handoff-check"><input type="checkbox" checked={include} disabled={disabled||applied} onChange={e=>setInclude(e.target.checked)}/>也带入去除引用编号后的演示文稿（默认不附原文）</label>}</>}
 <p>只有按下追加才生成三个独立可编辑计划节点；不会把原操作号、演示编号、账号分组ID、网关任务ID、账务金额、真实素材或本卡状态写入画布、版本或账户工程。模型仍需授权，不能通过本图重发。</p>
 <div className="ks-canvas-actions"><button type="button" disabled={disabled||applied} onClick={()=>{if(onAppend(include))setApplied(true)}}>{applied?'已追加可编辑核对工作流':'追加可编辑任务核对工作流'}</button><button type="button" onClick={onDismiss}>隐藏任务来源核对卡</button></div>
 <small>核对卡到期、页面隐藏、离线或离开画布后清除，不在本机或账户档案长期保存；需要核对时请重新读取原任务。</small></section>
}
