import {describe,it,expect} from 'vitest'
import {filterGallery,galleryCategories,normalizeGalleryEntries,withPromptDefaults,mergeGallery,parseGalleryCsv,
  orientationOf,orderGallery,promptVariables,renderPromptVariables,relatedGallery,galleryKey} from './promptGalleryData'
import {normalizeGalleryPreferences,toggleGalleryFavorite,recordGalleryRecent} from './promptGalleryStorage'
describe('Studio prompt gallery data',()=>{
  it('imports published category arrays retaining text/metadata but never remote image paths',()=>{
    const r=normalizeGalleryEntries([{id:'14796',title:'城市建筑图',category:'建筑空间',prompt:'一座城市',image:'images/14796.jpg',thumb:'https://host/file',extra:'ignored',width:800,height:1200,subcategory:'城市'}],'prompt-gallery')
    expect(r).toEqual({entries:[{id:'14796',title:'城市建筑图',category:'建筑空间',prompts:['一座城市'],source:'prompt-gallery',model:undefined,width:800,height:1200,subcategory:'城市'}],skipped:0})
  })
  it('normalizes repository catalog formats, deduplicates and skips malformed oversized data',()=>{
    const r=normalizeGalleryEntries({items:[{id:1,title:'海报',prompts:['蓝色','红色'],description:'分类: 广告'},{id:1,title:'duplicate',prompt:'x'},{title:'bad',prompt:{}},{title:'long',prompt:'a'.repeat(32001)}]},'gpt-image-2')
    expect(r.entries).toHaveLength(1);expect(r.entries[0].category).toBe('广告');expect(r.skipped).toBe(3)
    expect(()=>normalizeGalleryEntries({invalid:[]},'prompt-gallery')).toThrow()
  })
  it('combines synonyms, text, source, category, subcategory, model and orientation filters',()=>{
    const {entries}=normalizeGalleryEntries([{id:1,title:'水果海报',category:'广告',subcategory:'产品',prompt:'Banana 可乐',model:'ChatGPT',width:1200,height:800,source:'curated'},{id:2,title:'城市',category:'建筑',prompt:'yellow'}],'prompt-gallery')
    expect(filterGallery(entries,'banana 可乐','广告').map(e=>e.id)).toEqual(['1'])
    expect(filterGallery(entries,'poster',{category:'广告',subcategory:'产品',model:'ChatGPT',orientation:'landscape',origin:'curated'}).map(e=>e.id)).toEqual(['1'])
    expect(filterGallery(entries,'banana','建筑')).toEqual([])
    expect(galleryCategories(entries)).toHaveLength(2)
    expect(orientationOf(entries[1])).toBe('unknown')
  })
  it('parses official CSV with quoted commas, doubled quotes, CRLF and newlines; does not import remote paths',()=>{
    const csv='\uFEFFid,seq,title,category,subcategory,width,height,image,thumb,prompt_chars,model,date,likes,source\r\n42,1,"你好, ""城市""","建筑",空间,1024,768,https://example.invalid,evil,99,ChatGPT,2026-12-31,2,curated\r\n43,2,"跨\n行",海报,设计,10,20,,,5,ChatGPT,,0,opennana'
    const result=parseGalleryCsv(csv)
    expect(result.entries).toHaveLength(2);expect(result.entries[0].title).toBe('你好, "城市"')
    expect(result.entries[0]).toMatchObject({metadataOnly:true,prompts:[],width:1024,height:768,likes:2,origin:'curated'})
    expect(JSON.stringify(result)).not.toContain('example.invalid')
    expect(result.entries[1].title).toBe('跨\n行')
    expect(()=>parseGalleryCsv('id,title,category\n1,"broken,城市')).toThrow()
  })
  it('merges CSV metadata and JSON full prompt by stable ID regardless of import order',()=>{
    const csv=parseGalleryCsv('id,title,category,seq,width,height,source,model\n42,城市,建筑,1,1024,768,curated,ChatGPT').entries
    const full=normalizeGalleryEntries([{id:'42',title:'城市',category:'建筑',prompt:'测试文本'}],'prompt-gallery').entries
    const a=mergeGallery(csv,full),b=mergeGallery(full,csv)
    for(const list of [a,b]){expect(list).toHaveLength(1);expect(list[0].prompts).toEqual(['测试文本']);expect(list[0].metadataOnly).toBeUndefined();expect(list[0].width).toBe(1024);expect(list[0].model).toBe('ChatGPT');expect(galleryKey(list[0])).toBe('prompt-gallery:42')}
  })
  it('fills documented variable defaults, supports user values safely, and leaves unsupported syntax unchanged',()=>{
    const prompt='a {argument name="location" default="west bengal"} city {argument name="location" default="other"} {unknown}'
    expect(withPromptDefaults(prompt)).toBe('a west bengal city other {unknown}')
    expect(promptVariables(prompt)).toEqual([{name:'location',defaultValue:'west bengal'}])
    expect(renderPromptVariables(prompt,{location:'上海 $& <b>'})).toBe('a 上海 $& <b> city 上海 $& <b> {unknown}')
  })
  it('sorts by upstream sequence and likes, provides seeded random order and same-category recommendations',()=>{
    const {entries}=normalizeGalleryEntries([{id:1,title:'1',category:'A',subcategory:'x',seq:2,likes:1,prompt:'x'},{id:2,title:'2',category:'A',subcategory:'x',seq:1,likes:9,prompt:'x'},{id:3,title:'3',category:'B',seq:3,prompt:'x'}],'prompt-gallery')
    expect(orderGallery(entries,'sequence').map(e=>e.id)).toEqual(['2','1','3'])
    expect(orderGallery(entries,'popular').map(e=>e.id)).toEqual(['2','1','3'])
    expect(orderGallery(entries,'random',4)).toEqual(orderGallery(entries,'random',4))
    expect(relatedGallery(entries,entries[0]).map(e=>e.id)).toEqual(['2'])
  })
  it('validates local favorites and recent keys, deduplicates and toggles',()=>{
    let p=normalizeGalleryPreferences({favorites:['prompt-gallery:1','prompt-gallery:1','untrusted'],recent:[]})
    expect(p.favorites).toEqual(['prompt-gallery:1'])
    p=toggleGalleryFavorite(p,'prompt-gallery:1');expect(p.favorites).toEqual([])
    p=recordGalleryRecent(p,'prompts:2');p=recordGalleryRecent(p,'prompt-gallery:1');p=recordGalleryRecent(p,'prompts:2')
    expect(p.recent).toEqual(['prompts:2','prompt-gallery:1'])
  })
})
