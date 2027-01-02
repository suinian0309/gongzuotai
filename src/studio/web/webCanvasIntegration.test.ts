import {describe,it,expect} from 'vitest'
import {canvasDraftFromCreator} from './webCanvasDraftBridge'
import {appendTaskReviewGraph,makeLabTaskHandoff} from './webCanvasTaskHandoff'
import {blankCanvas,serializeCanvas} from './WebCanvasModel'
import {prepareCanvasProject} from './WebCanvasProjectArchive'
import {compileCanvasRun,executeCanvasRun,newCanvasRun} from './WebCanvasRun'
import type {LabScope,LabTask} from './webMediaLab'
const now=Date.parse('2026-01-01T01:00:00Z'),operationId='11111111-2222-4333-8444-555555555555',groupId=7
const scope:LabScope={context:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',expiresAt:now+180000,groups:[7],mediaKinds:['image','video'],pricingPolicy:'no-commercial-quote'}
const base={operationId,groupId,scenario:'success' as const,state:'completed' as const,createdAt:now,updatedAt:now+100,resultAvailable:true,kind:'synthetic-local' as const,automaticRetry:false as const}
const image:LabTask={...base,mediaKind:'image',model:'synthetic-fixed-image',width:1024,height:1024}
const video:LabTask={...base,mediaKind:'video',model:'synthetic-fixed-video',seconds:15,resolution:'720p'}
describe('merged creator, synthetic media and canvas boundaries',()=>{
 it('preserves ordinary draft text while explicitly unbinding every creator reference marker',()=>{
  const original='原创文本 @素材1\n继续 @素材2 @素材1 和空白'
  const result=canvasDraftFromCreator(original)
  expect(result).toEqual({text:'原创文本 [素材待重绑]\n继续 [素材待重绑] [素材待重绑] 和空白',unboundMarkers:3})
  expect(original).toContain('@素材1')
  expect(canvasDraftFromCreator('普通原文\n保持空白 ')).toEqual({text:'普通原文\n保持空白 ',unboundMarkers:0})
 })
 it('keeps exact synthetic media identity only in the transient card and preserves model gate and V1 refusal for both kinds',async()=>{
  for(const task of [image,video]){
   const h=makeLabTaskHandoff(task,{operationId,groupId},scope,now)
   expect(h.source).toBe('lab');expect(JSON.stringify(h)).toContain(operationId);expect(JSON.stringify(h)).not.toContain(scope.context)
   const doc=appendTaskReviewGraph(blankCanvas(),h,false,now),raw=serializeCanvas(doc)
   expect(raw).not.toContain(operationId);expect(raw).not.toContain(scope.context)
   expect(doc.nodes[1].text).toContain(task.mediaKind==='image'?'1024 × 1024 PNG':'15 秒 / 720p MP4')
   expect(()=>prepareCanvasProject(doc,true,{id:'cannot-upload',createdAt:1,updatedAt:1})).toThrow(/待授权模型/)
   const plan=compileCanvasRun(doc),r=await executeCanvasRun(plan,newCanvasRun(plan,'local'),new AbortController().signal,{checkpoint:async()=>{},yieldControl:async()=>{}})
   expect(r.steps.map(s=>s.state)).toEqual(['done','blocked','skipped'])
  }
 })
 it('rejects cross-group, mismatched identity, expired scope, unauthorized kind and invalid available result; unknown is distinct',()=>{
  expect(()=>makeLabTaskHandoff(image,{operationId,groupId:8},scope,now)).toThrow()
  expect(()=>makeLabTaskHandoff(image,{operationId,groupId},{...scope,mediaKinds:['video']},now)).toThrow()
  expect(()=>makeLabTaskHandoff(image,{operationId,groupId},{...scope,expiresAt:now},now)).toThrow(/过期/)
  expect(()=>makeLabTaskHandoff({...image,state:'unknown'}, {operationId,groupId},scope,now)).toThrow()
  const h=makeLabTaskHandoff({...video,state:'unknown',scenario:'unknown',resultAvailable:false},{operationId,groupId},scope,now)
  expect(h.source==='lab'&&h.status).toBe('unknown')
 })
})
