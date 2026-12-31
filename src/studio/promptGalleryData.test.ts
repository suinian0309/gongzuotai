import {describe,it,expect} from 'vitest'
import {filterGallery,galleryCategories,normalizeGalleryEntries,withPromptDefaults} from './promptGalleryData'
describe('Studio prompt gallery data',()=>{
  it('imports published category arrays, retaining only bounded text fields',()=>{
    const r=normalizeGalleryEntries([{id:'14796',title:'城市建筑图',category:'建筑空间',prompt:'一座城市',image:'images/14796.jpg',thumb:'https://host/file',extra:'ignored'}],'prompt-gallery')
    expect(r).toEqual({entries:[{id:'14796',title:'城市建筑图',category:'建筑空间',prompts:['一座城市'],source:'prompt-gallery',model:undefined}],skipped:0})
  })
  it('normalizes repository catalog formats, deduplicates and skips malformed oversized data',()=>{
    const r=normalizeGalleryEntries({items:[{id:1,title:'海报',prompts:['蓝色','红色'],description:'分类: 广告'},{id:1,title:'duplicate',prompt:'x'},{title:'bad',prompt:{}},{title:'long',prompt:'a'.repeat(32001)}]},'gpt-image-2')
    expect(r.entries).toHaveLength(1);expect(r.entries[0].category).toBe('广告');expect(r.skipped).toBe(3)
    expect(()=>normalizeGalleryEntries({invalid:[]},'prompt-gallery')).toThrow()
  })
  it('filters Chinese and English queries by category and all keywords',()=>{
    const {entries}=normalizeGalleryEntries([{id:1,title:'水果海报',category:'广告',prompt:'Banana 可乐'},{id:2,title:'城市',category:'建筑',prompt:'yellow'}],'prompt-gallery')
    expect(filterGallery(entries,'banana 可乐','广告').map(e=>e.id)).toEqual(['1'])
    expect(filterGallery(entries,'banana','建筑')).toEqual([])
    expect(galleryCategories(entries)).toHaveLength(2)
  })
  it('fills third-party documented defaults without evaluating code',()=>{
    expect(withPromptDefaults('a {argument name="location" default="west bengal"} city {unknown}')).toBe('a west bengal city {unknown}')
  })
})
