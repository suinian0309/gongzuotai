import {describe,it,expect} from 'vitest'
import {addLocalReference,buildLocalPromptTemplate,insertLocalMarker,projectReferenceAssets,referenceNumbers,removeLocalMarker,selectedLocalReferences,type WebReferenceAsset} from './webPromptTools'
import {buildWebOrderDraft,createDemoWebCatalog,initialCreatorOptions} from './webCreatorModel'
const assets:WebReferenceAsset[]=[{id:'local-only-asset-id',label:'自有原图',kind:'image'},{id:'local-video-2',label:'参考片段',kind:'video'}]
describe('local prompt tools',()=>{
 it('projects only local reference metadata and rejects ambiguous ids',()=>{
  const projected=projectReferenceAssets([{...assets[0],source:'should-not-read'} as WebReferenceAsset])
  expect(projected).toEqual([assets[0]])
  expect(projectReferenceAssets([assets[0],{...assets[0],label:'冲突'}])).toEqual([])
 })
 it('adds a numbered marker at the cursor without exposing IDs or replacing text',()=>{
  const {references,reference}=addLocalReference([],assets[0],'原稿前后')
  const {text,cursor}=insertLocalMarker('原稿前后',reference.index,2)
  expect(text).toBe('原稿 @素材1 前后');expect(text).not.toContain(assets[0].id);expect(cursor).toBe(8)
  expect(addLocalReference(references,assets[0],text).references).toBe(references)
  expect(referenceNumbers('@素材1，@素材1 @素材12')).toEqual([1,12])
  expect(removeLocalMarker('@素材1 @素材12',1)).toBe(' @素材12')
  expect(()=>insertLocalMarker('x'.repeat(16000),1,0)).toThrow(/上限/)
 })
 it('passes only actively attached local reference metadata to the parent, refuses missing or unbound IDs',()=>{
  const a=addLocalReference([],assets[0],'稿'),b=addLocalReference(a.references,assets[1],'稿')
  const model=createDemoWebCatalog()[0],opts=initialCreatorOptions(model)
  const draft=buildWebOrderDraft(model,'主体 @素材1',opts,b.references,assets)
  expect(draft.prompt).toBe('主体 @素材1');expect(draft.localReferences).toEqual([a.reference]);expect(draft.prompt.includes(assets[0].id)).toBe(false)
  expect(buildWebOrderDraft(model,'普通稿',opts,b.references,assets)).not.toHaveProperty('localReferences')
  expect(()=>selectedLocalReferences('稿 @素材3',b.references,assets)).toThrow(/未绑定/)
  expect(()=>selectedLocalReferences('稿 @素材1000',b.references,assets)).toThrow(/无效素材编号/)
  expect(()=>buildWebOrderDraft(model,'稿 @素材1',opts,b.references,[assets[1]])).toThrow(/未绑定/)
  expect(()=>buildWebOrderDraft(model,'字'.repeat(2001),opts)).toThrow(/2000 字/)
 })
 it('makes a local editable template preserving original exact text and rejects overflow rather than truncation',()=>{
  const original='  主体的原稿\n@素材1  '
  const proposed=buildLocalPromptTemplate(original,'video')
  expect(proposed).toContain(original);expect(proposed).toContain('镜头动作与景别：')
  expect(proposed).not.toContain(assets[0].id)
  expect(()=>buildLocalPromptTemplate('字'.repeat(16000),'visual')).toThrow(/没有截断/)
 })
})
