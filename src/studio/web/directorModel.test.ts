import {describe,it,expect} from 'vitest'
import {emptyDirectorForm,directorCategories,localDirectorScript,buildDirectorPreview,directorProject,validateDirectorForm,cameraAngles,type DirectorForm} from './directorModel'
import {normalizeStoryboard} from '../editors/storyboard'
const form:DirectorForm={...emptyDirectorForm,title:'合成导演测试',audience:'新手',goal:'演示一个真实步骤',subject:'虚构产品测试体',scene:'本机合成场景',detail:'未确认实际性能，仅测试界面',sources:'原创合成，没有第三方素材',script:'画面：产品出现｜旁白：你好\n画面：展示真实按钮'}
describe('web local director flow',()=>{
 it('six functional classifications each propose editable, source-aware local four-shot drafts',()=>{
  expect(directorCategories).toHaveLength(6)
  const drafts=directorCategories.map(c=>localDirectorScript({...form,category:c.id,script:''}))
  expect(new Set(drafts).size).toBe(6)
  for(const draft of drafts){expect(draft.split('\n')).toHaveLength(4);expect(draft).toContain(form.subject);expect(draft).toContain(form.scene)}
  expect(cameraAngles).toHaveLength(9)
 })
 it('requires real brief fields and never truncates excessive script',()=>{
  expect(()=>buildDirectorPreview({...form,sources:''})).toThrow('素材与授权说明')
  expect(()=>buildDirectorPreview({...form,script:'长'.repeat(16001)})).toThrow('不会截断')
  expect(()=>buildDirectorPreview({...form,script:'画面：测试\n'.repeat(101)})).toThrow('100 段')
  expect(()=>validateDirectorForm({...form,seconds:0})).toThrow()
 })
 it('requires deliberate handling of duplicate paragraphs; preserves original script',()=>{
  const repeated={...form,script:'画面：产品出现｜旁白：你好\n画面：产品出现｜旁白：你好\n画面：展示真实按钮'}
  expect(()=>buildDirectorPreview(repeated)).toThrow('1 个完全相同')
  const kept=buildDirectorPreview({...repeated,duplicates:'keep'}),omitted=buildDirectorPreview({...repeated,duplicates:'omit'})
  expect(kept.shots).toHaveLength(3);expect(omitted.shots).toHaveLength(2)
  const project=directorProject(omitted)
  const board=normalizeStoryboard(project.document)
  expect(board.directorScript).toBe(repeated.script);expect(board.shots).toHaveLength(2)
 })
 it('project imports editable shot and camera notes without creating model tasks',()=>{
  const p=buildDirectorPreview({...form,category:'drama'})
  p.shots[0]={...p.shots[0]!,title:'用户编辑镜',cameraIndex:8,seconds:2.5}
  const project=directorProject(p),doc=normalizeStoryboard(project.document)
  expect(project.type).toBe('video');expect(project.stages.every(s=>s.status==='todo'&&!s.workIds.length)).toBe(true)
  expect(doc.shots[0]).toMatchObject({title:'用户编辑镜',seconds:2.5})
  expect(doc.shots[0]?.notes).toContain(cameraAngles[8])
  expect(doc.shots.every(s=>!s.clipWorkId&&!s.image)).toBe(true)
  expect(project.stages[0]?.prompt).toContain(form.sources)
  p.shots[1]!.sourceSegment='bogus';expect(()=>directorProject(p)).toThrow('不一致')
 })
 it('manual restoration projects only bounded form fields, not session or API data',()=>{
  const value=validateDirectorForm({...form,apiKey:'synthetic-ignored',token:'synthetic-ignored'})
  expect('apiKey' in value).toBe(false);expect('token' in value).toBe(false)
  expect(()=>validateDirectorForm({...form,category:'bad'})).toThrow()
 })
})
