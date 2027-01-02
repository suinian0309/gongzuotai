/** Pure, deterministic local DAG execution; never makes requests or reads media bytes. */
import type {CanvasDraft} from './WebCanvasModel'

export type LocalAction='gather'|'outline'|'model'
export type RunState='running'|'done'|'partial'|'cancelled'|'interrupted'
export type StepState='pending'|'running'|'done'|'blocked'|'skipped'|'failed'|'cancelled'
export type RunStep={id:string;title:string;action:LocalAction;parents:string[];state:StepState;note:string;output?:string}
export type CanvasRun={format:'kejicode.canvas.run';version:1;id:string;title:string;startedAt:number;updatedAt:number;state:RunState;steps:RunStep[]}
type PlanNode={id:string;title:string;kind:'text'|'image';body:string;action:LocalAction;parents:string[]}
type Plan={title:string;nodes:PlanNode[]}
const MAX_STEP=32768,MAX_TOTAL=131072
export function compileCanvasRun(doc:CanvasDraft):Plan{
 if(doc.nodes.length===0)throw Error('先添加一个节点再运行。')
 if(doc.nodes.length>80||doc.edges.length>160)throw Error('画布超过运行上限。')
 const items=new Map<string,PlanNode>(),children=new Map<string,string[]>(),degree=new Map<string,number>()
 for(const n of doc.nodes){
  if(items.has(n.id)||!n.id)throw Error('节点标识无效或重复。')
  const action=n.action??'gather'
  if(!['gather','outline','model'].includes(action))throw Error('不支持的运行操作。')
  items.set(n.id,{id:n.id,title:n.title||'未命名节点',kind:n.kind,body:n.text.trim(),action,parents:[]})
  children.set(n.id,[]);degree.set(n.id,0)
 }
 for(const e of doc.edges){
  const target=items.get(e.target),next=children.get(e.source)
  if(!target||!next||target.parents.includes(e.source))throw Error('连接缺失或重复，未执行。')
  target.parents.push(e.source);next.push(e.target);degree.set(e.target,target.parents.length)
 }
 const ready=[...items.keys()].filter(id=>degree.get(id)===0),nodes:PlanNode[]=[]
 for(let i=0;i<ready.length;i++){
  const id=ready[i];nodes.push(items.get(id)!)
  for(const next of children.get(id)!){const d=degree.get(next)!-1;degree.set(next,d);if(!d)ready.push(next)}
 }
 if(nodes.length!==items.size)throw Error('图中存在循环连接，未运行任何节点。请移除形成回路的连接。')
 return {title:doc.title,nodes}
}
export function newCanvasRun(plan:Plan,id:string,now=Date.now()):CanvasRun{
 return {id,format:'kejicode.canvas.run',version:1,title:plan.title,startedAt:now,updatedAt:now,state:'running',steps:plan.nodes.map(n=>({id:n.id,title:n.title,action:n.action,parents:[...n.parents],state:'pending',note:'等待前序节点'}))}
}
type Hooks={checkpoint:(row:CanvasRun)=>Promise<void>;yieldControl?:()=>Promise<void>}
/** The supplied plan is an immutable snapshot. An in-progress record is never automatically replayed. */
export async function executeCanvasRun(plan:Plan,initial:CanvasRun,signal:AbortSignal,hooks:Hooks):Promise<CanvasRun>{
 let row=initial,total=0
 const index=new Map(plan.nodes.map((n,i)=>[n.id,i])),origins=new Map<string,Map<string,string>>()
 async function emit(i:number,patch:Partial<RunStep>){
  row={...row,updatedAt:Date.now(),steps:row.steps.map((s,j)=>i===j?{...s,...patch}:s)}
  await hooks.checkpoint(row)
 }
 const yieldControl=hooks.yieldControl??(()=>new Promise<void>(resolve=>setTimeout(resolve,0)))
 for(const [i,node] of plan.nodes.entries()){
  if(signal.aborted)break
  const missing=node.parents.find(id=>row.steps[index.get(id)!].state!=='done')
  if(missing){await emit(i,{state:'skipped',note:'依赖未完成：'+plan.nodes[index.get(missing)!].title});continue}
  await emit(i,{state:'running',note:'本机处理中'});await yieldControl()
  if(signal.aborted)break
  if(node.action==='model'){
   await emit(i,{state:'blocked',note:'需要单独的模型授权、报价与提交确认。本机执行器不会发送请求。'});continue
  }
  // Preserve transformed parent fragments. For shared ancestry use the first incoming edge.
  const lineage=new Map<string,string>()
  for(const id of node.parents)for(const [origin,text] of origins.get(id)!)if(!lineage.has(origin))lineage.set(origin,text)
  if(node.body||node.kind==='image')lineage.set(node.id,node.kind==='image'?'[本机图像，仅引用说明，不含像素] '+node.body:node.body)
  if(!lineage.size){await emit(i,{state:'failed',note:'没有可整理的文字或素材说明。'});continue}
  if(node.action==='outline')for(const [id,text] of lineage)lineage.set(id,text.split(/\r?\n/).filter(Boolean).map(line=>line.startsWith('• ')?line:'• '+line).join('\n'))
  const output=[...lineage.values()].join(node.action==='outline'?'\n':'\n\n')
  if(output.length>MAX_STEP||total+output.length>MAX_TOTAL){await emit(i,{state:'failed',note:'超过本机文字输出上限，请拆分画布。'});continue}
  total+=output.length;origins.set(node.id,lineage)
  await emit(i,{state:'done',note:'已整理 '+lineage.size+' 个来源；共 '+output.length+' 字符',output})
 }
 const stopped=signal.aborted
 row={...row,updatedAt:Date.now(),state:stopped?'cancelled':row.steps.every(s=>s.state==='done')?'done':'partial',
  steps:stopped?row.steps.map(s=>s.state==='running'||s.state==='pending'?{...s,state:'cancelled',note:'用户取消，未继续处理'}:s):row.steps}
 await hooks.checkpoint(row);return row
}
export function recoveredRun(row:CanvasRun):CanvasRun{
 if(row.state!=='running')return row
 return {...row,state:'interrupted',steps:row.steps.map(s=>s.state==='running'||s.state==='pending'?{...s,state:'skipped',note:'未记录完成；未自动重跑'}:s)}
}
