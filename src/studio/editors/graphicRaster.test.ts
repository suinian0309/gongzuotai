import {describe,expect,it} from 'vitest'
import {embeddedRasterDimensions,graphemes,inspectRasterBytes,rasterSize,maxGraphicPng,maxGraphicZip} from './graphicRaster'
import {graphicCrc32,graphicRasterName,graphicZipSize,makeGraphicZip} from './graphicZip'
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='
const pngBytes=()=>Uint8Array.from(atob(png.split(',')[1]!),x=>x.charCodeAt(0))
describe('bounded local graphic raster and zip',()=>{
 it('uses intended ratio, rejects oversized dimensions and non-raster input before decode',()=>{
  expect(rasterSize('4:5',1080)).toEqual({width:1080,height:1350})
  expect(rasterSize('3:4',1440)).toEqual({width:1440,height:1920})
  expect(rasterSize('1:1',1440)).toEqual({width:1440,height:1440})
  expect(embeddedRasterDimensions(png)).toEqual({width:1,height:1})
  const malicious=pngBytes();new DataView(malicious.buffer).setUint32(16,100000)
  expect(()=>inspectRasterBytes(malicious,'image/png')).toThrow('尺寸')
  expect(()=>embeddedRasterDimensions('https://example.invalid/image.png')).toThrow()
  expect(()=>embeddedRasterDimensions('data:image/svg+xml;base64,PHN2Zz4=')).toThrow()
 })
 it('keeps user Chinese text and complex emoji grapheme clusters intact',()=>{
  expect(graphemes('中文👩🏽‍💻🇨🇳e\u0301')).toEqual(['中','文','👩🏽‍💻','🇨🇳','e\u0301'])
 })
 it('uses standard ZIP stored entries, CRC32 and bounded names',async()=>{
  expect(graphicCrc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  const first=new Blob([pngBytes()],{type:'image/png'}),second=new Blob([pngBytes()],{type:'image/png'})
  const pages=[{index:1,blob:second},{index:0,blob:first}]
  const zip=await makeGraphicZip(pages),v=new DataView(await zip.arrayBuffer())
  expect(zip.type).toBe('application/zip');expect(zip.size).toBe(graphicZipSize(pages))
  expect(v.getUint32(0,true)).toBe(0x04034b50);expect(v.getUint32(14,true)).toBe(graphicCrc32(pngBytes()))
  expect(new TextDecoder().decode(new Uint8Array(v.buffer,30,v.getUint16(26,true)))).toBe(graphicRasterName(0))
  expect(v.getUint32(zip.size-22,true)).toBe(0x06054b50);expect(v.getUint16(zip.size-12,true)).toBe(2)
  expect(v.getUint32(v.getUint32(zip.size-6,true),true)).toBe(0x02014b50)
  expect(()=>graphicZipSize([{index:1,blob:first},{index:1,blob:second}])).toThrow()
  const large=new Blob([new Uint8Array(maxGraphicPng)],{type:'image/png'})
  expect(maxGraphicZip).toBeLessThan(4*large.size)
  expect(()=>graphicZipSize(Array.from({length:4},(_,index)=>({index,blob:large})))).toThrow('28 MiB')
 })
 it('rejects invalid or stale PNG packaging before any download',async()=>{
  await expect(makeGraphicZip([{index:0,blob:new Blob(['not a png'],{type:'image/png'})}])).rejects.toThrow()
  await expect(makeGraphicZip([{index:0,blob:new Blob([pngBytes()],{type:'image/png'})}],()=>false)).rejects.toThrow('项目已经变化')
 })
})
