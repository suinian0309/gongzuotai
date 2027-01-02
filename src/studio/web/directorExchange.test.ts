import {describe,expect,it} from 'vitest'
import {directorRequest,reviewDirectorResponse,maxPlanBytes} from './directorExchange'
import {emptyDirectorForm,directorProject} from './directorModel'
const form={...emptyDirectorForm,title:'纸片',audience:'创作者',goal:'展示折叠',subject:'纸张',scene:'桌面',detail:'自制',sources:'不外传的本地素材位置',script:'一个镜头'}
const pack=directorRequest(form,'02345678-abcd-4abc-8def-0123456789ab')
const one={title:'窗边',visual:'纸片移动。',dialogue:'就从这里开始。',seconds:2.5,shotType:'近景',movement:'推进',cameraIndex:3}
const value={schema:'kejicode.director.plan.v1',requestId:pack.requestId,shots:[one,{...one,title:'结尾',visual:'纸角合拢',dialogue:''}]}
const review=(v:unknown)=>reviewDirectorResponse(form,pack,JSON.stringify(v))
describe('author-controlled director interchange',()=>{
 it('hands over minimal plain text without sources, environment or media fields',()=>{
  expect(JSON.stringify(pack)).not.toContain(form.sources);expect(Object.keys(pack.brief)).toEqual(['title','audience','goal','subject','scene','detail','script']);expect(pack.expected.requestId).toBe(pack.requestId)
 })
 it('preserves the author’s order, framing, original lines and editability in a real studio project',()=>{
  const p=review(value);expect(p.shots).toHaveLength(2);expect(p.origin).toBe('reviewed-import');expect(p.shots[0]).toMatchObject({title:one.title,seconds:2.5,type:'近景',movement:'推进',cameraIndex:3,dialogue:one.dialogue});p.shots[0].title='人工修改';const out=directorProject(p);expect(out.document?.shots).toMatchObject([{title:'人工修改',visual:one.visual},{title:'结尾',dialogue:''}])
 })
 it('rejects stale input and foreign request IDs without altering form',()=>{
  expect(()=>reviewDirectorResponse({...form,goal:'另一个需求'},pack,JSON.stringify(value))).toThrow('简报已改变');expect(()=>review({...value,requestId:'other'})).toThrow();expect(form.script).toBe('一个镜头')
 })
 it('rejects malformed or unsupported data, extraneous fields and unbounded replies',()=>{
  for(const v of [{...value,schema:2},{...value,externalUrl:'https://never.invalid'}, {...value,shots:[]},{...value,shots:Array(49).fill(one)},{...value,shots:[{...one,taskId:'foreign'}]},{...value,shots:[{...one,seconds:3.05}]},{...value,shots:[{...one,visual:'first\nsecond'}]},{...value,shots:[{...one,movement:'invalid'}]},{...value,shots:[{...one,cameraIndex:9}]}])expect(()=>review(v)).toThrow()
  expect(()=>reviewDirectorResponse(form,pack,'木'.repeat(maxPlanBytes/2))).toThrow('112 KiB');expect(()=>reviewDirectorResponse(form,pack,'not JSON')).toThrow('有效 JSON')
 })
 it('requires deliberate duplicate selection and rejects ambiguous cue delimiters',()=>{
  expect(()=>review({...value,shots:[one,one]})).toThrow('重复');expect(()=>review({...value,shots:[{...one,visual:'纸片｜旁白：前半'}]})).toThrow('分隔符')
 })
})
