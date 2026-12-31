import {it,expect} from 'vitest'
import {createStudioProject,updateProjectDocument} from '../workflows'
import {applyEditorResult,listEditorTargets} from '../editorTargets'
import {normalizeArticleDraft,restoreArticleVersion,exportArticleHtml,exportArticleMarkdown} from './articleDraft'

const project=updateProjectDocument(createStudioProject('gzh','测试'),{title:'山',content:'提纲'})
const [body,cover]=listEditorTargets(project)
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvGyAAAAABJRU5ErkJggg=='
it('archives the previous article and skips stale body and cover jobs',()=>{
  const next=applyEditorResult(project,body!,'新正文')
  const doc=normalizeArticleDraft(next.document)
  expect(doc.content).toBe('新正文')
  expect(restoreArticleVersion(doc,doc.versions[0]!.id,'').content).toBe('提纲')
  expect(applyEditorResult(next,body!,'旧回包')).toBe(next)
  expect(applyEditorResult(next,cover!,png)).toBe(next)
  expect(applyEditorResult(project,body!,'字'.repeat(100001))).toBe(project)
})
it('embeds local cover for export and rejects remote or malformed images',()=>{
  const next=applyEditorResult(project,cover!,png)
  const doc=normalizeArticleDraft(next.document)
  expect(exportArticleHtml(doc)).toContain(png)
  expect(exportArticleMarkdown(doc)).toContain(png)
  expect(applyEditorResult(next,cover!,png)).toBe(next)
  for(const bad of ['https://example.org/image','data:image/png;base64,AAAA']){
    expect(applyEditorResult(project,cover!,bad)).toBe(project)
    expect(exportArticleHtml({...doc,cover:bad})).not.toContain(bad)
  }
})
