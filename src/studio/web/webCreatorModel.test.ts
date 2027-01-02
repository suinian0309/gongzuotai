import {describe,it,expect} from 'vitest'
import {buildWebOrderDraft,createDemoWebCatalog,estimateModelPrice,filterWebModels,groupWebModels,initialCreatorOptions,modelPrice,projectWebCatalog,validCreatorPrefill,type ModelFilter,type WebModel} from './webCreatorModel'
const catalog=createDemoWebCatalog(),filters:ModelFilter={query:'',kind:'all',vendor:'',favoritesOnly:false,availableOnly:false,sort:'catalog'}
describe('web creative model directory and draft',()=>{
 it('groups supplied vendors, filters by category/query/favorite and sorts authorized models only by evidence',()=>{
  expect(groupWebModels(catalog).map(g=>[g.vendor,g.models.length])).toEqual([['Studio 本地示例',2],['创作演示目录',3]])
  expect(filterWebModels(catalog,{...filters,kind:'video',query:'短片'},new Set()).map(m=>m.id)).toEqual(['demo-video-shot','demo-video-locked'])
  expect(filterWebModels(catalog,{...filters,favoritesOnly:true},new Set(['demo-image-detail'])).map(m=>m.id)).toEqual(['demo-image-detail'])
  const real={...catalog[1],id:'real',evidence:'gateway' as const}
  expect(filterWebModels([...catalog,real],{...filters,sort:'authorized'},new Set())[0].id).toBe('real')
 })
 it('rejects ambiguous or invalid ids and invalid price metadata; no default prices',()=>{
  expect(projectWebCatalog([catalog[0],{...catalog[0],invokable:false}])).toEqual([])
  expect(projectWebCatalog([{...catalog[0],id:' ',vendor:'x'}])).toEqual([])
  const list=projectWebCatalog([{...catalog[0],billing:{amount:-2,basis:'item',unit:'USD'}}])
  expect(list[0].billing).toBeUndefined()
  expect(catalog.every(m=>!m.billing)).toBe(true)
  expect(modelPrice(list[0])).toBeUndefined()
 })
 it('pre-fills only present specifications and rejects stale/unsupported choices',()=>{
  const m=catalog[1],opts=initialCreatorOptions(m)
  expect(opts).toEqual({ratio:'16:9',seconds:'5',resolution:'540p'})
  expect(buildWebOrderDraft(m,'  原稿  ',opts)).toEqual({modelId:m.id,prompt:'原稿',ratio:'16:9',seconds:5,resolution:'540p'})
  expect(()=>buildWebOrderDraft(m,'稿',{...opts,seconds:'6'})).toThrow(/时长/)
  expect(()=>buildWebOrderDraft(m,'稿',{...opts,resolution:'1080p'})).toThrow(/分辨率/)
  expect(()=>buildWebOrderDraft(catalog[4],'稿',initialCreatorOptions(catalog[4]))).toThrow(/权限/)
  expect(()=>buildWebOrderDraft(undefined,'稿',opts)).toThrow(/请选择模型/)
  expect(buildWebOrderDraft(catalog[3],'文字',opts)).toEqual({modelId:catalog[3].id,prompt:'文字'})
  expect(()=>buildWebOrderDraft(m,'',opts)).toThrow()
 })
 it('validates editable prefill without truncating authored text',()=>{
  expect(validCreatorPrefill({id:'source-1',text:'  保留空白与原稿\n'})).toBe(true)
  expect(validCreatorPrefill({id:'',text:'稿'})).toBe(false);expect(validCreatorPrefill({id:'x',text:' '.repeat(20)})).toBe(false)
  expect(validCreatorPrefill({id:'y',text:'字'.repeat(16001)})).toBe(false)
 })
 it('uses provided amount and unit without guessing across billing modes or model types',()=>{
  const m:WebModel={...catalog[1],evidence:'gateway',billing:{basis:'second',amount:.035,unit:'USD'}}
  expect(modelPrice(m)).toBe('0.035 USD / 秒');expect(estimateModelPrice(m,'10')).toBe('0.35 USD')
  expect(estimateModelPrice(m,'11')).toBeUndefined()
  const item={...m,billing:{basis:'item' as const,amount:0,unit:'CNY'}}
  expect(estimateModelPrice(item,'')).toBe('0 CNY')
  expect(modelPrice({...m,kind:'text'})).toBeUndefined()
 })
})
