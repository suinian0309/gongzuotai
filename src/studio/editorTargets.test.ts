import {expect,it} from 'vitest'
import {listEditorTargets,applyEditorResult,safeEditorRaster} from './editorTargets'
import {readBook,move} from './editors/book'
import {createStudioProject,updateProjectDocument} from './workflows'

const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvGyAAAAABJRU5ErkJggg=='
it('repairs legacy slot identifiers deterministically and follows reorders',()=>{
 const p=updateProjectDocument(createStudioProject('comic','故事'),{pages:[{panels:[{scene:'森林'}]},{panels:[{scene:'海边'}]}]})
 const [target]=listEditorTargets(p)
 expect(listEditorTargets(p)[0].slotId).toBe(target.slotId)
 const doc=readBook(p.document,true)
 const moved=updateProjectDocument(p,{...doc,pages:move(doc.pages,0,1)})
 const next=applyEditorResult(moved,target,png)
 const updated=readBook(next.document,true)
 expect(updated.pages[0].panels[0].image).toBe('')
 expect(updated.pages[1].panels[0].image).toBe(png)
})
it('does not overwrite edits or deleted slots',()=>{
 const p=updateProjectDocument(createStudioProject('storybook','故事'),{pages:[{panels:[{scene:'森林'}]},{panels:[{scene:'海边'}]}]})
 const [target]=listEditorTargets(p),doc=readBook(p.document,false)
 const changed=updateProjectDocument(p,{...doc,pages:doc.pages.map((pg,i)=>i===0?{...pg,panels:pg.panels.map(f=>({...f,scene:'雨天'}))}:pg)})
 const deleted=updateProjectDocument(p,{...doc,pages:[doc.pages[1]]})
 expect(applyEditorResult(changed,target,png)).toBe(changed)
 expect(applyEditorResult(deleted,target,png)).toBe(deleted)
 expect(applyEditorResult(p,target,'https://example.org/x.png')).toBe(p)
 expect(safeEditorRaster('data:image/png;base64,AAAA')).toBe(false)
 expect(safeEditorRaster('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false)
})
it('uses existing graphic page IDs across reorders and refuses changed image',()=>{
 const p=updateProjectDocument(createStudioProject('graphic','系列'),{pages:[{id:'first',title:'甲'},{id:'second',title:'乙'}]})
 const target=listEditorTargets(p)[0]
 const moved=updateProjectDocument(p,{pages:[{id:'second',title:'乙'},{id:'first',title:'甲'}]})
 const next=applyEditorResult(moved,target,png)
 expect(next.document?.pages).toEqual(expect.arrayContaining([expect.objectContaining({id:'first',image:png}),expect.objectContaining({id:'second',image:''})]))
 expect(applyEditorResult(next,target,png)).toBe(next)
})
