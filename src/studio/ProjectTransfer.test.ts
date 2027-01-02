import {describe,expect,it} from 'vitest'
import {applyProjectArchive as apply,archiveByteLimit,exportProjectArchive as pack,hasProjectConflict,readProjectArchive as read,undoProjectImport as undo} from './ProjectTransfer'
import {createStudioProject} from './workflows'
import {emptyWorkspace,type Workspace,type Work} from './workspace'

function example(){
 const ws=emptyWorkspace(),p=createStudioProject('video','合成故事板')
 const w:Work={id:'local-clip',kind:2,prompt:'合成离线样本',createdAt:1,source:'data:video/mp4;base64,AAAAGGZ0eXBpc29t',link:{projectId:p.id,stageId:p.stages[0].id}}
 ws.projects=[{...p,document:{kind:'storyboard',schema:1,shots:[{id:'shot-a',clipWorkId:w.id,title:'合成样片'}]}}];ws.works=[w]
 ws.task={id:'remote-waiting',status:'waiting',model:'fixture-model',prompt:'未发出',link:w.link}
 return ws
}
const fixture=()=>{const ws=example(),raw=pack(ws,ws.projects[0].id);return {ws,raw,a:read(raw)}}
describe('portable project archives',()=>{
 it('backups the editor graph while leaving unrelated projects, secrets and remote jobs behind',()=>{
  const w=example(),p=w.projects[0]
  w.works.push({kind:3,id:'other',prompt:'unrelated',source:'unrelated output',createdAt:3})
  const raw=pack(w,p.id),a=read(raw)
  expect(raw).not.toContain('remote-waiting');expect(raw).not.toContain('unrelated');expect(raw).not.toContain('fixture-model')
  expect(a.excludedJobs).toBe(1);expect(a.works).toHaveLength(1);expect(a.project.document).toEqual(p.document)
 })
 it('round-trips a project without changing active tasks; internal references are remapped',()=>{
  const {ws,a}=fixture(),orig=JSON.stringify(ws),res=apply(ws,a,'copy'),r=res.receipt!
  expect(r.project.id).not.toBe(a.project.id);expect(r.works[0].id).not.toBe(a.works[0].id)
  expect(r.works[0].link?.projectId).toBe(r.project.id);expect(r.project.document?.shots).toEqual([{id:'shot-a',clipWorkId:r.works[0].id,title:'合成样片'}])
  expect(res.workspace.task).toBe(ws.task);expect(res.workspace.logs).toBe(ws.logs);expect(JSON.stringify(ws)).toBe(orig)
  expect(undo(res.workspace,r)).toEqual(ws)
 })
 it('retains same-name projects by default and names subsequent copies uniquely',()=>{
  const {ws,a}=fixture();expect(hasProjectConflict(ws,a)).toBe(true);expect(apply(ws,a,'keep').workspace).toBe(ws)
  const r=apply(ws,a,'copy');const r2=apply(r.workspace,a,'copy');expect(r.receipt!.project.title).not.toBe(r2.receipt!.project.title)
  expect(r.workspace.projects[1]).toBe(ws.projects[0])
 })
 it('applies foreign prefixed stage IDs only when all linked works exist',()=>{
  const {a}=fixture();a.project.stages[0].workIds=[a.works[0].id]
  const r=apply(emptyWorkspace(),a,'copy');expect(r.receipt!.project.stages[0].workIds).toEqual([r.receipt!.works[0].id])
  a.works=[];expect(()=>apply(emptyWorkspace(),a,'copy')).toThrow('缺失作品')
 })
 it('fails closed for cloud media, unknown schema, corrupt JSON and malformed asset signatures',()=>{
  const {raw,a}=fixture()
  expect(()=>read('[]')).toThrow();expect(()=>read(raw.slice(0,-2))).toThrow()
  expect(()=>read(raw.replace('"version":1','"version":2'))).toThrow('支持')
  for(const source of ['https://assets.invalid/test.mp4','data:video/mp4;base64,aGVsbG8=']){
   const bad={...a,works:[{...a.works[0],source}]};expect(()=>read(JSON.stringify(bad))).toThrow()
  }
 })
 it('blocks runtime and credential fields in both directions; does not emit a partial backup',()=>{
  const {ws,a}=fixture();const before=JSON.stringify(ws)
  expect(()=>read(JSON.stringify({...a,account:{profile:'isolated fixture'}}))).toThrow()
  for(const doc of [{credentials:{label:'fixture only'}},{entry:{type:'picture',source:'https://example.invalid/photo.png'}},{command:'fixture only'}]){
   const bad={...a.project,document:doc};expect(()=>read(JSON.stringify({...a,project:bad}))).toThrow()
   expect(()=>pack({...ws,projects:[bad]},bad.id)).toThrow()
  }
  expect(JSON.stringify(ws)).toBe(before)
 })
 it('rejects oversized/missing entries and refuses to push existing records off limits',()=>{
  const {ws,a}=fixture();expect(()=>read(' '.repeat(archiveByteLimit+1))).toThrow('24 MiB')
  const full={...ws,works:Array.from({length:80},(_,i)=>({...a.works[0],id:'old-'+i}))}
  expect(()=>apply(full,a,'copy')).toThrow('空间');expect(full.works.length).toBe(80)
  expect(()=>read(JSON.stringify({...a,works:[...a.works,...a.works]}))).toThrow('重复')
 })
 it('does not delete later edits, or another project referencing the imported work',()=>{
  const {ws,a}=fixture(),{workspace:n,receipt:r}=apply(ws,a,'copy'),id=r!.works[0].id
  const changed={...n,projects:n.projects.map((p,i)=>i?p:{...p,title:'后来改的'})}
  expect(()=>undo(changed,r!)).toThrow('变化')
  const linked:Workspace={...n,projects:n.projects.map((p,i)=>i?{...p,document:{shots:[{clipWorkId:id}]}}:p)}
  expect(()=>undo(linked,r!)).toThrow('变化')
  const untouched={...n,works:[...n.works,{kind:3 as const,id:'legit-new',prompt:'',source:'later',createdAt:1}]}
  expect(undo(untouched,r!).works.at(-1)?.id).toBe('legit-new')
 })
})
