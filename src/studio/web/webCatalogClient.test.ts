import {afterEach,describe,expect,it,vi} from 'vitest'
import {loadWebCatalogGroups,loadWebCatalogModels,loadWebMediaSpec,loadWebMediaQuote,parseWebCatalogEnvelope,type WebCatalogQuery} from './webCatalogClient'
const observedAt='2027-01-02T06:00:00Z'
const closed={mediaInvoke:false,submissionAuthorized:false}
const response=(kind:string,data:unknown)=>({version:1,state:'ok',environment:'b-test',observedAt,kind,data})
const json=(status:number,value:unknown)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}})
const q={kind:'quote',groupId:8,modelId:'fixture-video+original',seconds:4,resolution:'720p'} as const
const quote={...closed,groupId:q.groupId,modelId:q.modelId,seconds:q.seconds,resolution:q.resolution,
 pricingUnit:'per_clip',amount:'6.12345678',currency:'USD',quotedAt:observedAt,snapshotOnly:true,requiresConfirmation:true}
const spec={...closed,groupId:q.groupId,modelId:q.modelId,mediaType:'video',minSeconds:2,maxSeconds:8,stepSeconds:2,
 resolution:'720p',explicitResolutionRequired:true,pricingUnit:'per_clip',quoteAvailable:false}
afterEach(()=>vi.unstubAllGlobals())
describe('read-only Web catalog client',()=>{
 it('fixed same-origin GETs only; uses group+actual model and explicit quote parameters',async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(json(200,response('groups',{...closed,groups:[{groupId:8,name:'Fixture group',isDefault:true,protocol:'openai_responses',billingMode:'wallet'}],mediaRead:true,mediaQuote:true})))
   .mockResolvedValueOnce(json(200,response('models',{...closed,groupId:8,models:[q.modelId,'fixture-other']})))
   .mockResolvedValueOnce(json(200,response('spec',spec)))
   .mockResolvedValueOnce(json(200,response('quote',quote)))
  vi.stubGlobal('fetch',fetcher);vi.stubGlobal('navigator',{onLine:true})
  expect(await loadWebCatalogGroups()).toMatchObject({status:'ready',data:{mediaQuote:true,mediaInvoke:false}})
  expect(await loadWebCatalogModels(8)).toMatchObject({status:'ready',data:{groupId:8,models:[q.modelId,'fixture-other']}})
  expect(await loadWebMediaSpec(8,q.modelId)).toMatchObject({status:'ready',data:{mediaType:'video',quoteAvailable:false}})
  expect(await loadWebMediaQuote(q)).toMatchObject({status:'ready',data:{amount:'6.12345678',snapshotOnly:true,submissionAuthorized:false}})
  expect(fetcher.mock.calls.map(c=>c[0])).toEqual([
   '/studio/api/session/catalog/groups',
   '/studio/api/session/catalog/models?groupId=8',
   '/studio/api/session/catalog/spec?groupId=8&modelId=fixture-video%2Boriginal',
   '/studio/api/session/catalog/quote?groupId=8&modelId=fixture-video%2Boriginal&seconds=4&resolution=720p'
  ])
  for(const call of fetcher.mock.calls)expect(call[1]).toMatchObject({method:'GET',credentials:'same-origin',redirect:'error',cache:'no-store',headers:{Accept:'application/json'}})
 })
 it('response group/model/seconds/resolution must match; exact eight decimal strings; no invocation or hidden pricing',()=>{
  for(const invalid of [
   {...quote,groupId:7},{...quote,modelId:'other'},{...quote,seconds:6},{...quote,resolution:'1080p'},
   {...quote,amount:6.12345678},{...quote,amount:'6.1234567'},{...quote,amount:'0.00000000'},
   {...quote,submissionAuthorized:true},{...quote,mediaInvoke:true},{...quote,quoteId:'invalid'},
   {...quote,credential:'not-forwarded'},
  ])expect(parseWebCatalogEnvelope(200,response('quote',invalid),q)).toEqual({status:'invalid-response'})
  expect(parseWebCatalogEnvelope(200,response('spec',{...spec,amount:'1.23456789'}),{kind:'spec',groupId:q.groupId,modelId:q.modelId})).toEqual({status:'invalid-response'})
  expect(parseWebCatalogEnvelope(200,response('models',{...closed,groupId:8,models:['duplicate','duplicate']}),{kind:'models',groupId:8})).toEqual({status:'invalid-response'})
  expect(parseWebCatalogEnvelope(200,response('models',{...closed,groupId:7,models:[q.modelId]}),{kind:'models',groupId:8})).toEqual({status:'invalid-response'})
 })
 it('unconfigured, unauthorized, expired, ambiguous pricing and rate-limit are distinct without data',async()=>{
  vi.stubGlobal('navigator',{onLine:true});const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher)
  for(const [status,state] of [[501,'unavailable'],[403,'forbidden'],[401,'expired'],[401,'signed-out'],[409,'not-determined'],[429,'rate-limited'],[400,'invalid-request']] as const){
   fetcher.mockResolvedValueOnce(json(status,{version:1,state}))
   expect(await loadWebMediaQuote(q)).toEqual({status:state})
  }
  fetcher.mockResolvedValueOnce(json(502,{version:1,state:'service-error'}))
  expect(await loadWebCatalogGroups()).toEqual({status:'service-error'})
  fetcher.mockResolvedValueOnce(new Response('x'.repeat(128*1024+1),{headers:{'Content-Type':'application/json'}}))
  expect(await loadWebCatalogGroups()).toEqual({status:'invalid-response'})
 })
 it('rejects invalid group/model/spec before fetch; offline/cancel never issue a request or retry',async()=>{
  vi.stubGlobal('navigator',{onLine:true});const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher)
  expect(await loadWebCatalogModels(0)).toEqual({status:'invalid-request'})
  expect(await loadWebMediaSpec(8,'https://invalid.example')).toEqual({status:'invalid-request'})
  expect(await loadWebMediaQuote({...q,seconds:0})).toEqual({status:'invalid-request'})
  const ctl=new AbortController();ctl.abort()
  expect(await loadWebCatalogGroups(ctl.signal)).toEqual({status:'aborted'})
  vi.stubGlobal('navigator',{onLine:false})
  expect(await loadWebCatalogGroups()).toEqual({status:'offline'})
  expect(fetcher).not.toHaveBeenCalled()
  const malformed:WebCatalogQuery={kind:'spec',groupId:8,modelId:q.modelId}
  expect(parseWebCatalogEnvelope(200,response('quote',quote),malformed)).toEqual({status:'invalid-response'})
 })
})
