import {describe,expect,it} from 'vitest'
import {applyImageCrop,beginImageHistory,centerImageCrop,commitImageRevision,initialImageRevision,lockRatioSize,resizeImageRevision,rotateImageRevision,shiftImageHistory,validCrop,validOutput} from './webImageEditModel'
const source={width:100,height:80}
describe('non-destructive image edits',()=>{
 it('rectangular crop, rotation and exact aspect-locked output refer to original coordinates',()=>{
  const initial=initialImageRevision(source),crop={x:20,y:20,width:60,height:40},cut=applyImageCrop(crop,source,initial),rotated=rotateImageRevision(cut,1)
  expect(cut.size).toEqual({width:60,height:40});expect(rotated.crop).toEqual(crop);expect(rotated.size).toEqual({width:40,height:60})
  expect(lockRatioSize(rotated,'width',80)).toEqual({width:80,height:120})
  const result=resizeImageRevision(rotated,{width:80,height:120});expect(result.crop).toEqual(crop)
  expect(initial.crop).toEqual({x:0,y:0,width:100,height:80})
  expect(rotateImageRevision(rotateImageRevision(initial,-1),1)).toEqual(initial)
 })
 it('rejects invalid frames, bounds and excessive output without implicit resizing',()=>{
  expect(validCrop({x:99,y:0,width:3,height:10},source)).toBe(false)
  expect(()=>applyImageCrop({x:99,y:0,width:3,height:10},source,initialImageRevision(source))).toThrow(/原图/)
  expect(()=>resizeImageRevision(initialImageRevision(source),{width:4097,height:1})).toThrow(/4096/)
  expect(validOutput({width:4096,height:4096})).toBe(true)
  expect(centerImageCrop(source,1,1)).toEqual({x:10,y:0,width:80,height:80})
  expect(initialImageRevision({width:8192,height:4096}).size).toEqual({width:4096,height:2048})
 })
 it('retains bounded immutable undo/redo history; new branch invalidates redo',()=>{
  const initial=beginImageHistory(source),a=commitImageRevision(initial,rotateImageRevision(initial.entries[0],1)),b=commitImageRevision(a,{...a.entries[a.index],flipX:true}),back=shiftImageHistory(b,-1)
  expect(back.entries[back.index]).toEqual(a.entries[a.index]);expect(shiftImageHistory(back,1).entries[b.index].flipX).toBe(true)
  const branch=commitImageRevision(back,{...back.entries[back.index],flipY:true});expect(branch.entries.length).toBe(3);expect(branch.entries[2].flipX).toBe(false)
  let h=branch;for(let n=0;n<60;n++)h=commitImageRevision(h,rotateImageRevision(h.entries[h.index],1));expect(h.entries.length).toBe(30);expect(h.index).toBe(29)
 })
})
