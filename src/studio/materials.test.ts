import {describe,it,expect} from 'vitest'
import {detectMaterialMime,filterMaterials,materialReference,materialSource} from './materials'
import type {Work} from './workspace'
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/rpoAAAAASUVORK5CYII='
const work:Work={id:'a',kind:1,prompt:'Product image',source:png,createdAt:1,link:{projectId:'p',stageId:'s'}}
describe('local materials',()=>{
 it('accepts only raster data with matching signatures',()=>{
   expect(materialReference(work)?.type).toBe('image/png')
   expect(materialSource(png.replace('image/png','image/jpeg'))).toBeUndefined()
   expect(materialSource('https://example.org/a.png')).toBeUndefined()
   expect(materialSource('data:image/svg+xml;base64,PHN2Zz4=')).toBeUndefined()
   expect(materialSource('data:image/png;base64,aaaa')).toBeUndefined()
   expect(detectMaterialMime(new Uint8Array([255,216,255]))).toBe('image/jpeg')
 })
 it('rejects oversized, truncated or noncanonical data and other work kinds',()=>{
   expect(materialSource('data:image/png;base64,'+'A'.repeat(6*1024*1024))).toBeUndefined()
   expect(materialSource('data:image/png;base64,abc')).toBeUndefined()
   expect(materialReference({...work,kind:2})).toBeUndefined()
 })
 it('filters images by keyword and project and orders latest first',()=>{
   const list:Work[]=[work,{...work,id:'b',createdAt:5,prompt:'product 2'},{...work,id:'c',kind:3},{...work,id:'d',link:undefined,prompt:'Product 3'}]
   expect(filterMaterials(list,'PRODUCT','p').map(w=>w.id)).toEqual(['b','a'])
   expect(filterMaterials(list,'','').length).toBe(3)
 })
})
