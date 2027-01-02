import {describe,expect,it} from 'vitest'
import {clampCutHead,cutClock,cutSpans,globalCutHead} from './cutTimelineHead'

const shots=[{id:'a',title:'镜头A',seconds:.5},{id:'b',title:'镜头B',seconds:1.3},{id:'c',title:'镜头C',seconds:2}]
describe('local cut head',()=>{
 it('maps each exact boundary forward except the final one',()=>{
  const spans=cutSpans(shots)
  expect(spans.map(s=>[s.startMs,s.endMs])).toEqual([[0,500],[500,1800],[1800,3800]])
  expect(globalCutHead(spans,499)).toEqual({shotId:'a',atMs:499})
  expect(globalCutHead(spans,500)).toEqual({shotId:'b',atMs:0})
  expect(globalCutHead(spans,500.6)).toEqual({shotId:'b',atMs:1})
  expect(globalCutHead(spans,3800)).toEqual({shotId:'c',atMs:2000})
  expect(globalCutHead(spans,-1)).toEqual({shotId:'a',atMs:0})
  expect(globalCutHead([],100)).toBeUndefined()
 })
 it('preserves the selected shot local time after reordering',()=>{
  const spans=cutSpans([shots[2],shots[0],shots[1]])
  const head=clampCutHead(spans[1],321)
  expect(spans[1].startMs+head.atMs).toBe(2321)
  expect(clampCutHead(spans[1],Infinity).atMs).toBe(0)
  expect(clampCutHead(spans[1],600).atMs).toBe(500)
  expect(cutClock(3723004)).toBe('01:02:03.004')
 })
})
