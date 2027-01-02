import {describe,it,expect} from 'vitest'
import {blankCanvas,parseCanvas,serializeCanvas,type CanvasDraft,type CanvasDraftNode} from './WebCanvasModel'
import {compileCanvasRun,newCanvasRun,executeCanvasRun,recoveredRun,type CanvasRun,type LocalAction} from './WebCanvasRun'
const node=(id:string,text='',action?:LocalAction):CanvasDraftNode=>({id,title:id,text,action,position:{x:0,y:0},kind:'text',width:250,height:180})
const doc=(nodes:CanvasDraftNode[],edges:[string,string][]=[]):CanvasDraft=>({...blankCanvas(),nodes,edges:edges.map(([source,target],i)=>({id:'e'+i,source,target}))})
async function run(d:CanvasDraft,onCheckpoint?:(row:CanvasRun,controller:AbortController)=>void){
 const p=compileCanvasRun(d),ctrl=new AbortController()
 return executeCanvasRun(p,newCanvasRun(p,'example'),ctrl.signal,{checkpoint:async row=>onCheckpoint?.(row,ctrl),yieldControl:async()=>{}})
}
describe('explicit on-device canvas runs',()=>{
 it('keeps authored content, transforms and merges shared ancestry once',async()=>{
  const d=doc([node('z','尾'),node('a','第一行\n第二行'),node('b','','outline'),node('c','附记')],[['a','b'],['a','c'],['b','z'],['c','z']])
  const r=await run(d);expect(r.state).toBe('done');expect(r.steps.find(s=>s.id==='z')?.output).toBe('• 第一行\n• 第二行\n\n附记\n\n尾')
  expect(d.nodes[1].text).toBe('第一行\n第二行')
 })
 it('never runs model steps; independent branches may complete',async()=>{
  const r=await run(doc([node('a','正文'),node('b','生成','model'),node('c','依赖'),node('d','独立')],[['a','b'],['b','c']]))
  expect(r.state).toBe('partial');expect(r.steps.map(s=>[s.id,s.state])).toEqual([['a','done'],['d','done'],['b','blocked'],['c','skipped']])
  expect(r.steps[2].output).toBeUndefined()
 })
 it('rejects cycles, dangling or repeated edges, unknown operations and empty graphs before first action',()=>{
  expect(()=>compileCanvasRun(doc([node('a'),node('b')],[['a','b'],['b','a']]))).toThrow(/循环/)
  for(const d of [doc([]),doc([node('a')],[['a','b']]),doc([node('a'),node('b')],[['a','b'],['a','b']])]) expect(()=>compileCanvasRun(d)).toThrow()
  expect(()=>parseCanvas(JSON.stringify(doc([node('a','x','arbitrary' as LocalAction)])))).toThrow()
 })
 it('retains compatible old input; current writer round-trips explicit operations',()=>{
  expect(parseCanvas(serializeCanvas(doc([node('a','x','outline'),node('b','y')]))).nodes.map(n=>n.action)).toEqual(['outline',undefined])
 })
 it('admits only local image description; failure is explicit rather than silent truncation',async()=>{
  const r=await run(doc([{...node('a','红色纸鸟'),kind:'image',image:'SYNTHETIC_NOT_READ'},node('b','','outline')],[['a','b']]))
  expect(JSON.stringify(r)).not.toContain('SYNTHETIC_NOT_READ');expect(r.steps[1].output).toContain('红色纸鸟')
  expect((await run(doc([node('a')]))).steps[0].state).toBe('failed')
  expect((await run(doc([node('a','x'.repeat(32768)),node('b','y')],[['a','b']]))).steps[1].state).toBe('failed')
 })
 it('cancellation keeps prior outputs and stops pending descendants',async()=>{
  const r=await run(doc([node('a','第一步'),node('b','后续')],[['a','b']]),(s,c)=>{if(s.steps[0].state==='done')c.abort()})
  expect(r.state).toBe('cancelled');expect(r.steps[0].output).toBe('第一步');expect(r.steps[1].state).toBe('cancelled')
 })
 it('incomplete history is displayed as incomplete, never replayed',()=>{
  const original=newCanvasRun(compileCanvasRun(doc([node('a','x')])),'id')
  expect(recoveredRun(original).state).toBe('interrupted');expect(original.state).toBe('running')
 })
})
