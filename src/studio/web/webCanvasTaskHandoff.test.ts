import {describe,it,expect} from 'vitest'
import {appendTaskReviewGraph,makeAccountTaskHandoff,makeDemoTaskHandoff,safeRehearsalDraft} from './webCanvasTaskHandoff'
import {blankCanvas,serializeCanvas} from './WebCanvasModel'
import {prepareCanvasProject} from './WebCanvasProjectArchive'
import {compileCanvasRun,executeCanvasRun,newCanvasRun} from './WebCanvasRun'
import type {WebCatalogGroup,WebTaskReceipt} from './webCatalogClient'
const now=Date.parse('2026-01-01T01:00:00Z'),operation='11111111-2222-4333-8444-555555555555',demoId='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const group:WebCatalogGroup={groupId:7,name:'Fixture original group',protocol:'openai_responses',billingMode:'wallet',isDefault:true}
const receipt:WebTaskReceipt={groupId:7,operationId:operation,taskId:'video_proxy_'+operation,model:'doubao-seedance-2.0-fast',seconds:15,resolution:'720p',prechargedAmount:'0.37500001',state:'review',status:'pending',createdAt:new Date(now).toISOString(),automaticRetry:false}
describe('read-only task-to-canvas handoff',()=>{
 it('uses the exact known account source in memory, produces a separately editable gated review graph without account identifiers or amounts',async()=>{
  const h=makeAccountTaskHandoff(receipt,group,'b-test',new Date(now).toISOString(),now+180000,now)
  expect(h.source).toBe('account');expect(JSON.stringify(h)).toContain(operation)
  expect(JSON.stringify(h)).not.toContain(receipt.taskId);expect(JSON.stringify(h)).not.toContain(receipt.prechargedAmount)
  const draft=appendTaskReviewGraph(blankCanvas(),h,false,now),raw=serializeCanvas(draft)
  expect(draft.nodes).toHaveLength(3);expect(draft.edges).toHaveLength(2);expect(draft.nodes[1].action).toBe('model')
  expect(draft.nodes[1].text).toContain('doubao-seedance-2.0-fast');expect(draft.nodes[1].text).toContain('15 秒 · 720p')
  for(const s of [operation,receipt.taskId,receipt.prechargedAmount,group.name,new Date(now).toISOString()])expect(raw).not.toContain(s)
  expect(()=>prepareCanvasProject(draft,true,{id:'fixture',createdAt:1,updatedAt:1})).toThrow(/待授权模型/)
  const plan=compileCanvasRun(draft),run=await executeCanvasRun(plan,newCanvasRun(plan,'review-only'),new AbortController().signal,{checkpoint:async()=>{},yieldControl:async()=>{}})
  expect(run.steps.map(s=>s.state)).toEqual(['done','blocked','skipped'])
  expect(run.steps[1].output).toBeUndefined()
 })
 it('keeps demonstrations distinct; by default no original prompt, opt-in safely removes markers and task-like identifiers',()=>{
  const prompt='原创演示稿 @素材12 '+demoId
  const h=makeDemoTaskHandoff({videoId:demoId,createdAt:now,model:'演示模型',mode:'video · 10s · 720p',status:'completed',prompt},now)
  expect(h.source).toBe('demo')
  expect(appendTaskReviewGraph(blankCanvas(),h,false,now).nodes[0].text).not.toContain('原创演示稿')
  const d=appendTaskReviewGraph(blankCanvas(),h,true,now),raw=serializeCanvas(d)
  expect(d.nodes[0].text).toContain('原创演示稿 [素材未交接，请重新选择] [编号未交接]')
  expect(d.nodes[1].text).toContain('本机演示模型')
  expect(raw).not.toContain(demoId);expect(raw).not.toContain('@素材12')
  expect(safeRehearsalDraft('api_key: synthetic-fixture')).toBeUndefined()
  expect(safeRehearsalDraft('https://example.invalid/image.png')).toBeUndefined()
 })
 it('rejects wrong group, missing or expired source and prevents duplicate node or edge IDs on repeat append',()=>{
  const time=new Date(now).toISOString()
  expect(()=>makeAccountTaskHandoff(receipt,{...group,groupId:8},'b-test',time,now+120000,now)).toThrow()
  expect(()=>makeAccountTaskHandoff(receipt,group,'b-test',time,now,now)).toThrow(/过期/)
  expect(()=>makeDemoTaskHandoff({videoId:demoId,createdAt:now-86400001,model:'演示',mode:'text',status:'pending'},now)).toThrow(/过期/)
  const h=makeAccountTaskHandoff(receipt,group,'b-test',time,now+120000,now)
  expect(()=>appendTaskReviewGraph(blankCanvas(),h,false,now+120000)).toThrow(/过期/)
  const first=appendTaskReviewGraph(blankCanvas(),h,false,now),second=appendTaskReviewGraph(first,h,false,now)
  expect(new Set(second.nodes.map(n=>n.id)).size).toBe(6);expect(new Set(second.edges.map(e=>e.id)).size).toBe(4)
  expect(first.nodes).toHaveLength(3)
 })
})
