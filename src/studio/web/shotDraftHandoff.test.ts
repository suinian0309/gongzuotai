import {describe,expect,it} from 'vitest'
import type {StudioProject} from '../workflows'
import {authoredShots,buildShotDraft} from './shotDraftHandoff'
const shot={id:'shot_1',title:'人工修订镜头',seconds:19,type:'特写',movement:'固定',visual:'纸片的折痕',dialogue:'这里有一条原创旁白。',image:'data:image/png;base64,xyz',notes:'PRIVATE_NOTE',clipWorkId:'private_task',clipRevision:'rev1'}
const project:StudioProject={id:'p1',title:'内部工程',type:'video',createdAt:1,updatedAt:1,stages:[],document:{kind:'storyboard',schema:1,shots:[shot],versions:[]}}
const withShots=(shots:unknown[])=>({...project,document:{...project.document,shots}})
describe('authored single-shot transfer',()=>{
 it('copies only authored visual/framing and explicitly chosen dialogue; seconds separate',()=>{
  const d=buildShotDraft(project,shot.id);expect(d.editorSeconds).toBe(19);expect(d.videoText).toBe('画面：纸片的折痕\n景别：特写\n运镜：固定')
  expect(d.videoText).not.toMatch(/PRIVATE_NOTE|private_task|data:image|原创旁白|19/)
  expect(buildShotDraft(project,shot.id,true).videoText).toContain(shot.dialogue)
  expect(project.document?.shots).toEqual([shot])
 })
 it('never synthesizes a shot, truncates source, or guesses missing motion/camera metadata',()=>{
  expect(authoredShots({...project,document:undefined})).toEqual([]);expect(authoredShots({...project,type:'graphic'})).toEqual([])
  for(const bad of [{...shot,title:''},{...shot,visual:' '},{...shot,visual:'字'.repeat(4001)},{...shot,type:'not-catalog'},{...shot,seconds:301}])expect(authoredShots(withShots([bad]))).toEqual([])
 })
 it('rejects ambiguous identity or missing old shot and carries latest saved content',()=>{
  expect(authoredShots(withShots([shot,{...shot,title:'dup'}]))).toEqual([])
  expect(()=>buildShotDraft(withShots([]),shot.id)).toThrow()
  expect(buildShotDraft(withShots([{...shot,visual:'最新画面'}]),shot.id).videoText).toContain('最新画面')
 })
})
