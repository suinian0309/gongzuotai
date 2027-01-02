/** Compare recorded local observations only. Reports are not replayable executions. */
import type {CanvasRun,RunStep} from './WebCanvasRun'
import {canvasId} from './WebCanvasModel'
import type {Work} from '../workspace'
import {portableProjectWorkIssue} from '../ProjectTransfer'

export const runStateLabels={running:'执行中',done:'已完成',partial:'部分未完成',cancelled:'已取消',interrupted:'未完结快照',pending:'等待',blocked:'待授权',skipped:'未执行',failed:'失败',unknown:'结果未确认'} as const
type Field='title'|'action'|'dependencies'|'state'|'output'|'note'
export type RunComparisonEntry={before?:RunStep;after?:RunStep;beforeIndex?:number;afterIndex?:number;kind:'both'|'only-before'|'only-after';fields:Field[]}
export function compareCanvasRunRecords(before:CanvasRun,after:CanvasRun){
 if(before.id===after.id)throw Error('请选择两份不同的运行记录。')
 const a=new Map(before.steps.map((s,i)=>[s.id,{s,index:i+1}])),b=new Map(after.steps.map((s,i)=>[s.id,{s,index:i+1}]))
 const entries:RunComparisonEntry[]=[]
 for(const id of new Set([...a.keys(),...b.keys()])){
  const x=a.get(id),y=b.get(id)
  if(!x||!y){entries.push({before:x?.s,after:y?.s,beforeIndex:x?.index,afterIndex:y?.index,kind:x?'only-before':'only-after',fields:[]});continue}
  const fields:Field[]=[]
  if(x.s.title!==y.s.title)fields.push('title')
  if(x.s.action!==y.s.action)fields.push('action')
  if(JSON.stringify(x.s.parents)!==JSON.stringify(y.s.parents))fields.push('dependencies')
  if(x.s.state!==y.s.state)fields.push('state')
  if(x.s.output!==y.s.output)fields.push('output')
  if(x.s.note!==y.s.note)fields.push('note')
  entries.push({before:x.s,after:y.s,beforeIndex:x.index,afterIndex:y.index,kind:'both',fields})
 }
 const unchanged=entries.filter(e=>e.kind==='both'&&!e.fields.length).length
 return {entries,unchanged,changed:entries.length-unchanged,scopeChanged:(before.scope?.kind??'all')!==(after.scope?.kind??'all')||(before.scope?.targetId??'')!==(after.scope?.targetId??'')}
}
/** Structural summary: no title, original node/run ID, note, prompt, output or account/receipt metadata. */
export function canvasRunSummary(row:CanvasRun){
 if(row.state==='running')throw Error('请先等待本机运行完成或取消，再导出核对摘要。')
 const ordinals=new Map(row.steps.map((s,i)=>[s.id,i+1]))
 return {state:row.state,startedAt:row.startedAt,updatedAt:row.updatedAt,scope:row.scope?.kind??'all',
  ...(row.scope?{targetStep:ordinals.get(row.scope.targetId)??null}:{}),
  steps:row.steps.map((s,i)=>({step:i+1,action:s.action,state:s.state,dependencies:s.parents.flatMap(id=>ordinals.has(id)?[ordinals.get(id)!]:[]),
   unrecordedDependencies:s.parents.filter(id=>!ordinals.has(id)).length,outputPresent:s.output!==undefined,outputCharacters:s.output?.length??0}))}
}
export function exportCanvasRunReport(row:CanvasRun,before?:CanvasRun){
 if(!before)return JSON.stringify({format:'kejicode.canvas.run-summary',version:1,source:'local-structure-observation',replayable:false,record:canvasRunSummary(row)},null,2)
 const comparison=compareCanvasRunRecords(before,row)
 return JSON.stringify({format:'kejicode.canvas.run-comparison',version:1,source:'local-structure-observation',replayable:false,before:canvasRunSummary(before),after:canvasRunSummary(row),
  difference:{scopeChanged:comparison.scopeChanged,changed:comparison.changed,unchanged:comparison.unchanged,steps:comparison.entries.map(e=>({kind:e.kind,beforeStep:e.beforeIndex??null,afterStep:e.afterIndex??null,fields:e.fields}))}},null,2)
}
const privateReceipt=/(?:\b(?:video_proxy_[A-Za-z0-9_-]+|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\b|@素材\d+|(?:原操作号|网关任务\s*ID|演示编号|预扣金额|原预扣金额|操作号|task[_ ]?id|operation[_ ]?id|precharged[_ ]?amount)\s*[:：])/i
const obviousSecret=/(?:\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{8,}|aat\.[A-Za-z0-9_-]{12,}|art_[A-Za-z0-9_-]{12,}|Bearer\s+|(?:api[_-]?key|token|cookie|password|authorization)\s*[:=]))/i
export function deliverableLocalStep(s:RunStep){return s.state==='done'&&(s.action==='gather'||s.action==='outline')&&typeof s.output==='string'&&!!s.output.trim()&&s.output.length<=32768}
export function suggestedRunWorkTitle(s:RunStep){
 const title=s.title.trim()
 return '画布本机文稿'+(title&&!privateReceipt.test(title)&&!obviousSecret.test(title)&&!/https?:\/\//i.test(title)?' · '+title.slice(0,80):'')
}
/** The user edits a copy; original record, task IDs, source node IDs and billing are never attached. */
export function makeCanvasRunWork(s:RunStep,title:string,text:string,id:string=canvasId(),now=Date.now()):Work{
 if(!deliverableLocalStep(s))throw Error('只能保存已明确完成的本机文字步骤，待授权、未确认或未执行的步骤不能交付。')
 if(!title.trim()||title.length>120||!text.trim()||text.length>32768)throw Error('请输入有效名称和不超过32768字符的文稿。')
 if(privateReceipt.test(title)||privateReceipt.test(text)||obviousSecret.test(title)||obviousSecret.test(text))throw Error('文稿含来源任务编号、素材引用、账务回执字段或疑似凭据。请先移除，仅交接普通文字。')
 const w:Work={id,kind:3,prompt:title.trim(),source:text,createdAt:now}
 const issue=portableProjectWorkIssue(w)
 if(issue)throw Error(issue+'；请先在副本中处理，原运行结果仍保留。')
 return w
}
