import {describe,it,expect} from 'vitest'
import {newShot} from './storyboard'
import {animaticSizes,planAnimatic,rasterDimensions,wrapCardText} from './silentAnimatic'

describe('silent animatic plans and local raster constraints',()=>{
 it('uses a selected contiguous range and exact millisecond timing',()=>{
  const p=planAnimatic([{...newShot(),seconds:1.2},{...newShot(),seconds:2.1},{...newShot(),seconds:.5}],2,3,'portrait')
  expect(p.durationMs).toBe(2600);expect(p.missing).toEqual([2,3]);expect(p.first).toBe(2)
  expect(animaticSizes[p.size]).toMatchObject({width:540,height:960})
 })
 it('rejects invalid ranges, frame-count and elapsed-time limits',()=>{
  expect(()=>planAnimatic([newShot()],0,1,'square')).toThrow()
  expect(()=>planAnimatic(Array.from({length:21},newShot),1,21,'square')).toThrow(/20 镜/)
  expect(()=>planAnimatic([{...newShot(),seconds:61}],1,1,'square')).toThrow(/60 秒/)
  expect(()=>planAnimatic([{...newShot(),seconds:NaN}],1,1,'square')).toThrow()
  expect(()=>planAnimatic([newShot()],1,1,'bad' as never)).toThrow()
 })
 it('marks all external/unsupported content as placeholders rather than loading it',()=>{
  const p=planAnimatic([{...newShot(),image:'https://invalid.test/x.png'},{...newShot(),image:'data:image/svg+xml;base64,AAAA'},{...newShot(),image:'data:image/png;base64,AAAA'}],1,3,'landscape')
  expect(p.missing).toEqual([1,2])
 })
 it('inspects local PNG/JPEG/WebP dimensions before decoding, including malformed headers',()=>{
  const png=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvGyAAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0))
  expect(rasterDimensions(png,'image/png')).toEqual({width:1,height:1})
  const jpg=Uint8Array.from([255,216,255,192,0,8,8,0,12,0,24,3,255,217])
  expect(rasterDimensions(jpg,'image/jpeg')).toEqual({width:24,height:12})
  expect(rasterDimensions(Uint8Array.of(0,3),'image/jpeg')).toBeUndefined()
  const webp=new Uint8Array(30);webp.set(Array.from('VP8X',c=>c.charCodeAt(0)),12);webp[24]=63;webp[27]=31
  expect(rasterDimensions(webp,'image/webp')).toEqual({width:64,height:32})
 })
 it('makes caption truncation explicit and respects a single wrapped line',()=>{
  const ctx={measureText:(s:string)=>({width:Array.from(s).length*10})} as CanvasRenderingContext2D
  expect(wrapCardText(ctx,'甲乙丙丁戊',30,1)).toEqual(['甲乙…'])
  expect(wrapCardText(ctx,'甲乙\n丙',30,3)).toEqual(['甲乙','丙'])
 })
})
