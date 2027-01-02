import {describe,it,expect} from 'vitest'
import {blankCanvas,type CanvasDraft} from './WebCanvasModel'
import {compileCanvasRun,executeCanvasRun,newCanvasRun,recoveredRun,type CanvasRun,type RunScope,type RunStep} from './WebCanvasRun'
import {canvasRunSummary,compareCanvasRunRecords,deliverableLocalStep,exportCanvasRunReport,makeCanvasRunWork} from './WebCanvasRunReview'
import {emptyWorkspace} from '../workspace'
import {createStudioProject} from '../workflows'
import {addAssetCopy} from './webWorkAssets'
const doc=(text:string):CanvasDraft=>({...blankCanvas(),title:'私有画布标题',nodes:[{id:'private-a',title:'私有第一稿',kind:'text',text,position:{x:0,y:0},width:240,height:180},{id:'private-b',title:'整理',kind:'text',text:'核对结构',action:'outline',position:{x:300,y:0},width:240,height:180},{id:'private-c',title:'独立分支',kind:'text',text:'不相关正文',position:{x:0,y:230},width:240,height:180}],edges:[{id:'edge-private',source:'private-a',target:'private-b'}]})
async function run(d:CanvasDraft,id:string,scope?:RunScope){const p=compileCanvasRun(d,scope);return executeCanvasRun(p,newCanvasRun(p,id,100),new AbortController().signal,{checkpoint:async()=>{},yieldControl:async()=>{}})}
describe('local working receipts: comparison and workshop delivery',()=>{
 it('compares same exact IDs and distinguishes omitted scope from deletion',async()=>{
  const before=await run(doc('第一稿'),'run-before'),after=await run(doc('第二稿'),'run-after',{kind:'target',targetId:'private-b'})
  const diff=compareCanvasRunRecords(before,after)
  expect(diff.scopeChanged).toBe(true)
  expect(diff.entries.find(e=>e.after?.id==='private-b')?.fields).toContain('output')
  expect(diff.entries.find(e=>e.before?.id==='private-c')?.kind).toBe('only-before')
  const rekeyed={...after,id:'rekeyed',steps:after.steps.map(s=>({...s,id:s.id+'new'}))}
  expect(compareCanvasRunRecords(before,rekeyed).entries.every(e=>e.kind!=='both')).toBe(true)
  expect(()=>compareCanvasRunRecords(after,after)).toThrow(/不同/)
 })
 it('exports only structural observations without source IDs, names, notes, output or amounts',async()=>{
  const before=await run(doc('私人正文及原预扣金额：0.37500001'),'run-before'),after=await run(doc('另一版私人正文'),'run-after')
  const raw=exportCanvasRunReport(after,before)
  expect(JSON.parse(raw).format).toBe('kejicode.canvas.run-comparison')
  expect(JSON.parse(raw).replayable).toBe(false)
  for(const value of ['run-before','run-after','private-a','private-b','私有画布标题','私有第一稿','私人正文','0.37500001','核对结构','已整理'])expect(raw).not.toContain(value)
  expect(canvasRunSummary(after).steps.find(s=>s.action==='outline')?.dependencies).toEqual([1])
  const incomplete=recoveredRun(newCanvasRun(compileCanvasRun(doc('x')),'not-complete'))
  expect(JSON.parse(exportCanvasRunReport(incomplete)).record.state).toBe('interrupted')
  expect(()=>exportCanvasRunReport({...after,state:'running'})).toThrow(/等待/)
 })
 it('creates a fresh editable local work and attaches through the actual existing stage-reference path',async()=>{
  const receipt=await run(doc('原输出'),'receipt'),step=receipt.steps.find(s=>s.action==='outline')!
  const work=makeCanvasRunWork(step,'画布核对稿','人工修改后的文稿','independent-work',10)
  const p=createStudioProject('gzh','实际工坊'),stage=p.stages.find(s=>s.kind===3)!
  const ws={...emptyWorkspace(),projects:[p]},next=addAssetCopy(ws,work,{projectId:p.id,stageId:stage.id})
  expect(next.works[0]).toEqual({id:'independent-work',kind:3,prompt:'画布核对稿',source:'人工修改后的文稿',createdAt:10})
  const result=next.projects[0].stages.find(s=>s.id===stage.id)!
  expect(result.workIds).toEqual(['independent-work'])
  expect(result.status).toBe(stage.status);expect(result.prompt).toBe(stage.prompt)
  expect(ws.works).toEqual([]);expect(step.output).toContain('原输出')
 })
 it('allows only a completed local text step, refuses receipt metadata and unportable or credential text in the editable copy',async()=>{
  const s=(await run(doc('正文'),'receipt')).steps[0]
  for(const step of [{...s,state:'unknown'},{...s,state:'failed'},{...s,state:'blocked'},{...s,action:'model'}] as RunStep[]){
   expect(deliverableLocalStep(step)).toBe(false);expect(()=>makeCanvasRunWork(step,'标题','正文')).toThrow(/已明确完成/)
  }
  for(const bad of ['原操作号：11111111-2222-4333-8444-555555555555','原预扣金额：0.37500001','@素材2','api_key: synthetic-value','https://example.invalid/asset.png','11111111-2222-4333-8444-555555555555'])
   expect(()=>makeCanvasRunWork(s,'标题',bad)).toThrow()
 })
})
