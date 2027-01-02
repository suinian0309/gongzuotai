import {describe,it,expect} from 'vitest'
import {newShot} from './storyboard'
import {reviewFrames,frameAt,productionSheet,reviewTime,reviewGaps} from './storyboardReview'

describe('silent storyboard review and handoff',()=>{
 const image='data:image/png;base64,AAAA'
 const s=[{...newShot(),seconds:.5},{...newShot(),seconds:1.3,image,dialogue:'再见',clipWorkId:'work-2'},{...newShot(),seconds:300,visual:'远处山丘'}]
 const frames=reviewFrames(s)
 it('seeks the next shot at the exact boundary and keeps the final shot at end',()=>{
  expect(frames.map(f=>[f.startMs,f.endMs])).toEqual([[0,500],[500,1800],[1800,301800]])
  for(const [ms,n] of [[-1,1],[0,1],[499.9,1],[500,2],[1799.9,2],[1800,3],[900000,3]])expect(frameAt(frames,ms)?.ordinal).toBe(n)
  expect(frameAt([],3)).toBeUndefined();expect(frameAt(frames,NaN)?.ordinal).toBe(1)
  expect(reviewTime(301800)).toBe('05:01.8')
 })
 it('separates missing visuals from unlinked video and never exports attachment bytes',()=>{
  expect(reviewGaps(s[0])).toEqual(['缺画面说明或参考图','尚未关联成片'])
  expect(reviewGaps(s[1])).toEqual([])
  const text=productionSheet(frames);expect(text).toContain('已关联作品：1/3');expect(text).toContain('00:00.5 → 00:01.8');expect(text).toContain('work-2');expect(text).toContain('对白：再见');expect(text).not.toContain('data:image');expect(text).toContain('不是已渲染成片')
 })
})
