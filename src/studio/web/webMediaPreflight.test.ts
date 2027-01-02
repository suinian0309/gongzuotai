import {describe,expect,it} from 'vitest'
import {inspectMediaPreflight,type MediaPreflightContext} from './webMediaPreflight'
import type {WebCatalogGroups,WebMediaSpec,WebMediaQuote} from './webCatalogClient'
const now=Date.parse('2027-01-02T12:30:00Z'),modelId='doubao-seedance-2.0-fast',closed={submissionAuthorized:false,mediaInvoke:false} as const
const groups:WebCatalogGroups={...closed,mediaRead:true,mediaQuote:true,mediaTasks:true,groups:[{groupId:7,name:'合成钱包组',billingMode:'wallet',protocol:'openai_responses',isDefault:true}]}
const spec:WebMediaSpec={...closed,groupId:7,modelId,mediaType:'video',minSeconds:15,maxSeconds:15,stepSeconds:1,resolution:'720p',explicitResolutionRequired:true,pricingUnit:'per_clip',quoteAvailable:false}
const quote:WebMediaQuote={...closed,groupId:7,modelId,seconds:15,resolution:'720p',pricingUnit:'per_clip',amount:'0.12500001',currency:'USD',snapshotOnly:true,requiresConfirmation:true,quotedAt:new Date(now).toISOString()}
const context:MediaPreflightContext={environment:'b-test',groups,groupId:7,models:[modelId],modelId,seconds:'15',spec,quote}
const inspection=(patch:Partial<Parameters<typeof inspectMediaPreflight>[0]>={})=>inspectMediaPreflight({context,prompt:'原创合成镜头',referenceCount:0,pendingPrefill:false,now,...patch})
describe('read-only candidate preflight',()=>{
 it('may satisfy local fields but always rejects creation without generating order or returning user body',()=>{
 const r=inspection();expect(r.prerequisitesChecked).toBe(true);expect(r.submissionAuthorized).toBe(false);expect(r.operationCreated).toBe(false);expect(JSON.stringify(r)).not.toMatch(/0\.12500001|原创合成镜头|operationId|requestBody/)
 })
 it('fails closed without exact scope, wallet group, explicit model, fixed SKU or matching quote',()=>{
 const variants=[{groups:undefined},{groups:{...groups,mediaTasks:undefined}},{groups:{...groups,groups:[{...groups.groups[0],billingMode:'subscription' as const}]}},{groupId:8},{modelId:'seedance-2.6-flash'},{seconds:'15.0'},{seconds:'16'},{spec:{...spec,maxSeconds:30}},{quote:{...quote,groupId:8}},{quote:{...quote,amount:'0.00000000'}},{quote:{...quote,amount:'0.1'}}]
 for(const p of variants){const r=inspection({context:{...context,...p}});expect(r.prerequisitesChecked).toBe(false);expect(r.submissionAuthorized).toBe(false)}
 })
 it('rejects old or future snapshots, invalid flags, and does not infer read grant means write',()=>{
 expect(inspection({now:now+120000}).prerequisitesChecked).toBe(false)
 expect(inspection({now:now-60001}).prerequisitesChecked).toBe(false)
 const bad={...quote,mediaInvoke:true,submissionAuthorized:true} as unknown as WebMediaQuote
 expect(inspection({context:{...context,quote:bad}}).prerequisitesChecked).toBe(false)
 })
 it('enforces Go UTF-8 byte limits without truncation; reflects draft references and unresolved refill',()=>{
 expect(inspection({prompt:'字'.repeat(2730)+'ab'}).prerequisitesChecked).toBe(true)
 expect(inspection({prompt:'字'.repeat(2731)}).checks.find(c=>c.key==='prompt')?.state).toBe('blocked')
 expect(inspection({prompt:'\n\t '}).prerequisitesChecked).toBe(false)
 expect(inspection({prompt:'\u0000'.repeat(8192)}).checks.find(c=>c.key==='prompt')?.state).toBe('blocked')
 for(const p of [{prompt:'@素材1'},{prompt:'https://fixture.invalid/reference'},{referenceCount:1},{pendingPrefill:true}])expect(inspection(p).prerequisitesChecked).toBe(false)
 })
})
