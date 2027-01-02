import {describe,expect,it} from 'vitest'
import {browseRows,emptyBrowse,getReadSpec,pruneQuotes,rememberGroup,rememberQuote,rememberSpec,rowId} from './webCatalogBrowse'
import {comparisonPrice,filterWebModels,frameSupport,modelReferenceCount,modelSpecDuration,projectWebCatalog,type WebModel,type ModelFilter} from './webCreatorModel'
import type {WebCatalogGroups,WebMediaQuote,WebMediaSpec} from './webCatalogClient'
const closed={mediaInvoke:false,submissionAuthorized:false} as const
const groups:WebCatalogGroups={...closed,mediaRead:true,mediaQuote:true,groups:[7,8].map(groupId=>({groupId,name:'同名分组',isDefault:groupId===7,protocol:'openai_responses',billingMode:'wallet'}))}
const spec=(groupId:number,modelId='same-model'):WebMediaSpec=>({...closed,groupId,modelId,mediaType:'video',minSeconds:2,maxSeconds:14,stepSeconds:2,resolution:'720p',explicitResolutionRequired:true,pricingUnit:'per_clip',quoteAvailable:false})
const now=Date.parse('2027-01-02T07:00:00Z'),quotedAt=new Date(now).toISOString()
const quote=(groupId:number,amount:string):WebMediaQuote=>({...closed,groupId,modelId:'same-model',seconds:6,resolution:'720p',pricingUnit:'per_clip',amount,currency:'USD',quotedAt,snapshotOnly:true,requiresConfirmation:true})
const filters:ModelFilter={query:'',kind:'all',vendor:'',favoritesOnly:false,availableOnly:false,sort:'catalog'}
describe('read-only model market comparison',()=>{
 it('keeps explicitly read groups distinct, even identical provider labels and model IDs',()=>{
  let b=rememberGroup(emptyBrowse(),7,['same-model','unchecked']);b=rememberGroup(b,8,['same-model'])
  b=rememberSpec(b,spec(7),quotedAt);b=rememberSpec(b,spec(8),quotedAt)
  b=rememberQuote(b,quote(7,'0.12345678'),now);b=rememberQuote(b,quote(8,'9.87654321'),now)
  const rows=projectWebCatalog(browseRows(b,groups,now));expect(rows.map(m=>m.id)).toEqual([rowId(7,'same-model'),rowId(7,'unchecked'),rowId(8,'same-model')])
  expect(rows.map(m=>comparisonPrice(m))).toEqual(['0.12345678 USD / 条',undefined,'9.87654321 USD / 条'])
  expect(rows[0].modelId).toBe('same-model');expect(modelSpecDuration(rows[0])).toBe('2–14 秒 / 步长 2 秒')
  expect(modelReferenceCount(rows[0])).toBe('未提供');expect(frameSupport(rows[0].inputLimits?.endFrame)).toBe('未提供')
  expect(rows.every(m=>!m.invokable)).toBe(true)
  expect(filterWebModels(rows,{...filters,groupId:8,query:'same-model'},new Set())).toEqual([rows[2]])
  expect(filterWebModels(rows,{...filters,verifiedOnly:true},new Set()).map(m=>m.groupId)).toEqual([7,8])
  b=pruneQuotes(b,now+120000);expect(b.quotes).toEqual([]);expect(browseRows(b,groups,now+120000).every(m=>!m.observedQuote)).toBe(true)
  b=rememberGroup(b,7,['unchecked']);expect(getReadSpec(b,7,'same-model')).toBeUndefined()
 })
 it('does not infer abilities or coerce untrusted quote metadata',()=>{
  const row:WebModel={id:'sample',label:'Video',vendor:'Local',kind:'video',evidence:'gateway',invokable:false,ratios:[],durations:[],resolutions:[],inputLimits:{maxReferences:2,startFrame:true,endFrame:false}}
  const [m]=projectWebCatalog([row]);expect(modelReferenceCount(m)).toBe('最多 2 个');expect(frameSupport(m.inputLimits?.startFrame)).toBe('支持');expect(frameSupport(m.inputLimits?.endFrame)).toBe('明确不支持')
  expect(filterWebModels([m],{...filters,referenceFilter:'end'},new Set())).toEqual([])
  const [bad]=projectWebCatalog([{...row,inputLimits:{maxReferences:-1,startFrame:'true' as unknown as boolean},observedQuote:{amount:'1.2',currency:'USD',seconds:4,resolution:'720p',quotedAt}}]);expect(bad.inputLimits).toBeUndefined();expect(bad.observedQuote).toBeUndefined()
 })
})
