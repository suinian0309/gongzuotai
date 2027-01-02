import {describe,expect,it} from 'vitest'
import {assetBodyLimit,assetLibraryRows,assetPromptLimit,defaultAssetFilter,filterAssetRows,matchAssetRow,normalizedAssetQuery} from './AssetLibraryIndex'
import {createStudioProject,updateProjectStage} from './workflows'
import type {Work} from './workspace'

function fixture(){
 const a={...createStudioProject('gzh','来源工程甲'),id:'project-source'},b={...createStudioProject('video','引用工程乙'),id:'project-target'}
 const text:Work={id:'draft',kind:3,createdAt:3,prompt:'泵类产品简报',source:'第一段普通介绍\nUniQue\nPaper 主题\n第二段结束',link:{projectId:a.id,stageId:a.stages[0].id}}
 const graphic:Work={id:'image',kind:1,prompt:'图片素材示例',source:'data:image/png;base64,UniquePaperPayloadNotIndexed',createdAt:1}
 const remote:Work={id:'remote',kind:2,prompt:'初版视频',source:'https://example.invalid/private-path?private-field=UniquePaper',createdAt:2}
 const projects=[a,updateProjectStage(b,b.stages[0].id,{workIds:[text.id]})]
 return {text,graphic,remote,projects,rows:assetLibraryRows([text,graphic,remote],projects)}
}
describe('searchable local asset library',()=>{
 it('matches text from real body across line breaks, case insensitive, not media bytes or URL parameters',()=>{
  const {rows}=fixture(),q=normalizedAssetQuery('uniquepaper')
  expect(rows.flatMap(row=>matchAssetRow(row,q)?.field||[])).toEqual(['正文'])
  expect(matchAssetRow(rows[0],q)?.excerpt).toContain('UniQue Paper')
  expect(matchAssetRow(rows[0],normalizedAssetQuery('产品简报'))?.field).toBe('标题')
  expect(matchAssetRow(rows[2],normalizedAssetQuery('private-field'))).toBeUndefined()
 })
 it('combines type, storage and cross-project association with stable creation-date order',()=>{
  const {rows,projects}=fixture()
  expect(filterAssetRows(rows,defaultAssetFilter).map(row=>row.work.id)).toEqual(['draft','remote','image'])
  expect(filterAssetRows(rows,{...defaultAssetFilter,sort:'oldest'}).map(row=>row.work.id)).toEqual(['image','remote','draft'])
  expect(filterAssetRows(rows,{...defaultAssetFilter,project:projects[1].id,kind:3,storage:'text'}).map(row=>row.work.id)).toEqual(['draft'])
  expect(rows[0].origin).toContain('来源工程甲');expect(rows[0].otherProjects).toEqual(['引用工程乙'])
  expect(filterAssetRows(rows,{...defaultAssetFilter,storage:'remote'}).map(row=>row.work.id)).toEqual(['remote'])
  expect(filterAssetRows(rows,{...defaultAssetFilter,storage:'embedded',kind:2})).toHaveLength(0)
 })
 it('never reads media source when searching and does not use work metadata secrets',()=>{
  let reads=0
  const media={id:'opaque',kind:1 as const,prompt:'公开文字',createdAt:1,get source(){reads++;return 'data:image/png;base64,'+'A'.repeat(1024*1024)+'opaqueTail'}}
  const rows=assetLibraryRows([media],[])
  expect(reads).toBe(1)
  expect(matchAssetRow(rows[0],normalizedAssetQuery('opaqueTail'))).toBeUndefined()
  expect(matchAssetRow(rows[0],normalizedAssetQuery('公开文字'))?.field).toBe('标题')
  expect(reads).toBe(1)
 })
 it('does not index URL or common credential fragments of user-authored text',()=>{
  const w:Work={id:'safety',kind:3,prompt:'素材文本',source:'可以查这句\n链接 https://example.invalid/opaque?key=QueryOnly\n API_KEY=FixtureKey\nCookie: a=IgnoredA; b=IgnoredB\n说明：Authorization: Bearer IsolatedToken\n无标签 sk-fixturetokenonly\n另一个合规句子',createdAt:1}
  const [row]=assetLibraryRows([w],[])
  for(const q of ['QueryOnly','opaque','FixtureKey','IgnoredA','IgnoredB','IsolatedToken','fixturetokenonly','example.invalid'])expect(matchAssetRow(row,normalizedAssetQuery(q))).toBeUndefined()
  const m=matchAssetRow(row,normalizedAssetQuery('合规句子'))
  expect(m?.excerpt).not.toMatch(/QueryOnly|FixtureKey|IgnoredA|IsolatedToken/)
  expect(normalizedAssetQuery('https://example.invalid/opaque').needle).toBe('')
 })
 it('indicates capped documents and intentionally does not search beyond the caps',()=>{
  const w:Work={id:'large',kind:3,prompt:'x'.repeat(assetPromptLimit)+'unindexedPrompt',source:'a'.repeat(assetBodyLimit)+'unindexedBody',createdAt:1}
  const [row]=assetLibraryRows([w],[])
  expect(row.limited).toBe(true)
  expect(matchAssetRow(row,normalizedAssetQuery('unindexedPrompt'))).toBeUndefined()
  expect(matchAssetRow(row,normalizedAssetQuery('unindexedBody'))).toBeUndefined()
 })
 it('derives a title from first visible body line when prompt is empty and matches non-ASCII text',()=>{
  const w:Work={id:'notes',kind:3,prompt:'',source:'# 设备改良\n细节数据',createdAt:1}
  const [row]=assetLibraryRows([w],[])
  expect(row.title).toBe('设备改良')
  expect(matchAssetRow(row,normalizedAssetQuery('设备改良'))?.field).toBe('标题')
  expect(matchAssetRow(row,normalizedAssetQuery('细节数据'))?.field).toBe('正文')
 })
})