import {describe,expect,it} from 'vitest'
import {slotCapability,verifyRoleSummary,summarizeRoleCounts,type LocalInputSummary} from './webInputRoleModel'
import {buildWebOrderDraft,createDemoWebCatalog,initialCreatorOptions,projectWebCatalog} from './webCreatorModel'
import {makeReview} from './webRehearsal'
const picture:LocalInputSummary={role:'reference-image',kind:'image',bytes:20,width:100,height:80}
const start:LocalInputSummary={...picture,role:'start-frame'}
const end:LocalInputSummary={...picture,role:'end-frame'}
const audio:LocalInputSummary={role:'reference-audio',kind:'audio',bytes:100,durationMs:1000}
const video:LocalInputSummary={role:'reference-video',kind:'video',bytes:100,durationMs:1000}
describe('local media role inputs',()=>{
 it('requires actual type, bounded dimensions/duration and unique frame slots',()=>{
  expect(verifyRoleSummary([picture,picture,start,end,audio,video])).toHaveLength(6)
  expect(()=>verifyRoleSummary([start,start])).toThrow(/最多 1/)
  expect(()=>verifyRoleSummary([{...picture,role:'reference-audio'}])).toThrow(/类型/)
  expect(()=>verifyRoleSummary([{...video,durationMs:60001}])).toThrow(/60 秒/)
  expect(()=>verifyRoleSummary([{...picture,width:9000}])).toThrow(/尺寸/)
  expect(()=>verifyRoleSummary([...Array(4).fill({...picture,bytes:8*1024*1024}),{...start,bytes:8*1024*1024},{...end,bytes:8*1024*1024},{...video,bytes:24*1024*1024}])).toThrow(/64 MiB/)
 })
 it('does not infer real capability; honors explicit constraints without authorizing transfer',()=>{
  expect(slotCapability([start],'start-frame',undefined).state).toBe('unknown')
  expect(slotCapability([start],'start-frame',{startFrame:true}).state).toBe('declared')
  expect(slotCapability([end],'end-frame',{endFrame:false}).state).toBe('blocked')
  expect(slotCapability([picture,picture],'reference-image',{maxReferences:2},1).state).toBe('blocked')
  expect(slotCapability([audio],'reference-audio',{audioReference:false}).state).toBe('blocked')
  expect(slotCapability([video],'reference-video',{videoReference:true}).state).toBe('declared')
  const model={...createDemoWebCatalog()[1],inputLimits:{startFrame:false}}
  expect(()=>buildWebOrderDraft(model,'我自己的构想',initialCreatorOptions(model),[],[],[start])).toThrow(/不支持/)
  expect(projectWebCatalog([{...model,inputLimits:{audioReference:false,videoReference:true}}])[0].inputLimits).toEqual({audioReference:false,videoReference:true})
 })
 it('passes only sanitized role metadata to offline review, without filenames or source bytes',()=>{
  const model={...createDemoWebCatalog()[1],billing:{basis:'second' as const,amount:1,unit:'演示单位'}}
  const unsafe={...picture,name:'private-image-name.png',digest:'a'.repeat(64),file:'private bytes'}
  const d=buildWebOrderDraft(model,'本机合成提示',initialCreatorOptions(model),[],[],[unsafe,start,audio,video])
  expect(d.localRoleInputs).toEqual([picture,start,audio,video])
  const review=makeReview(d,model,1000,'00000000-0000-4000-8000-000000000001')
  expect(review.mode).toContain('本机角色核对：普通参考图 1 · 首帧图 1 · 本机参考音频 1 · 本机参考视频 1')
  expect(review.draft.localRoleInputs).toEqual([picture,start,audio,video])
  expect(JSON.stringify(review)).not.toContain('private')
  expect(summarizeRoleCounts([])).toBe('')
 })
})
