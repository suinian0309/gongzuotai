import {describe,it,expect} from 'vitest'
import {applyCues,scriptCues,storyboardSrt} from './storyboardDirector'
import {newShot,normalizeStoryboard,cloneShot,makeSnapshot} from './storyboard'
import {storyboardTargets} from './storyboardTargets'
describe('local director workflow',()=>{
 const script='画面：临水长堤｜对白：出发。\r\n\r\n树影穿过车窗\n旁白：到站了\n树影穿过车窗'
 const {cues}=scriptCues(script),selection=new Set(cues.map(c=>c.key))
 it('does not rewrite source, invent dialogue or collapse intentional repetitions',()=>{
  expect(cues.map(c=>[c.visual,c.dialogue])).toEqual([['临水长堤','出发。'],['树影穿过车窗',''],['','到站了'],['树影穿过车窗','']])
  expect(new Set(cues.map(c=>c.key)).size).toBe(4)
  expect(scriptCues(script.replace(/\r/g,'')).cues).toEqual(cues)
 })
 it('selects a subset, saves original script, reopens and refuses a duplicate import even after editing',()=>{
  const doc={...normalizeStoryboard({}),directorScript:script}
  const partial=applyCues(doc,cues,new Set([cues[0].key,cues[2].key]),3.5)
  expect(partial.doc.shots).toHaveLength(2);expect(partial.doc.shots[0].visual).toBe('临水长堤')
  partial.doc.shots[0].visual='已编辑'
  const reopened=normalizeStoryboard(JSON.parse(JSON.stringify(partial.doc)))
  expect(reopened.directorScript).toBe(script)
  expect(applyCues(reopened,cues,new Set([cues[0].key]),4).doc).toBe(reopened)
  const rest=applyCues(reopened,cues,selection,2)
  expect(rest.added).toBe(2);expect(rest.doc.shots[0].visual).toBe('已编辑');expect(rest.doc.shots[2].seconds).toBe(2)
  expect(cloneShot(rest.doc.shots[0]).sourceSegment).toBeUndefined()
 })
 it('keeps manual projects, versions and stable task slots/fingerprints intact',()=>{
  const prev=makeSnapshot(normalizeStoryboard({shots:[{...newShot(),title:'原镜',visual:'树',clipWorkId:'work1'}]}),'计划甲')
  const before=storyboardTargets(prev),next=applyCues(prev,cues,selection,6).doc
  expect(next.shots[0]).toBe(prev.shots[0]);expect(next.versions).toBe(prev.versions);expect(storyboardTargets(next)[0]).toEqual(before[0]);expect(next.shots).toHaveLength(5)
 })
 it('rejects out-of-range imports atomically, without losing source or existing clip IDs',()=>{
  const doc=normalizeStoryboard({shots:Array.from({length:99},newShot)})
  expect(applyCues(doc,cues,selection,5).doc).toBe(doc)
  expect(applyCues(doc,cues,selection,0).doc).toBe(doc)
  expect(scriptCues('X'.repeat(4001)).error).toBeTruthy();expect(scriptCues('旁白：'+'X'.repeat(3001)).error).toBeTruthy()
  expect(scriptCues('X\n'.repeat(101)).error).toBeTruthy();expect(scriptCues('X'.repeat(16001)).error).toBeTruthy()
 })
 it('exports only authored subtitles; silent shots keep their original time',()=>{
  const shots=[{...newShot(),seconds:1.5},{...newShot(),seconds:2.3,dialogue:'纯文字\n\n没有音轨'},{...newShot(),seconds:1},{...newShot(),seconds:1.2,dialogue:'收尾'}]
  expect(storyboardSrt(shots)).toBe('1\r\n00:00:01,500 --> 00:00:03,800\r\n纯文字\r\n没有音轨\r\n\r\n2\r\n00:00:04,800 --> 00:00:06,000\r\n收尾\r\n')
  expect(storyboardSrt([newShot()])).toBe('')
 })
})
