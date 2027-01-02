import {describe,it,expect,vi} from 'vitest'
import {createStudioProject} from '../workflows'
import type {Work,Workspace} from '../workspace'
import {workFile,workFileName,archiveKind,localWork,addAssetCopy} from './webWorkAssets'
const w:Work={id:'local-one',kind:3,prompt:'Private original prompt should not be in uploaded metadata',source:'原创作品正文',createdAt:10}
const ws:Workspace={projects:[],works:[],logs:[],task:null}
describe('private files vs editable local copies',()=>{
 it('archives only selected work bytes and explicit filename, never prompt or link',async()=>{
  const f=workFile(w,'文稿.txt');expect(f.name).toBe('文稿.txt');expect(await f.text()).toBe(w.source);expect(workFileName(w)).not.toContain(w.prompt)
  expect(()=>workFile(w,'文稿.jpg')).toThrow();const remote={...w,kind:1 as const,source:'https://outside.invalid/source.png'}
  const fetch=vi.spyOn(globalThis,'fetch');try{expect(archiveKind(remote)).toBeUndefined();expect(()=>workFile(remote,'参考.png')).toThrow();expect(fetch).not.toHaveBeenCalled()}finally{fetch.mockRestore()}
 })
 it('new local identity, can attach to real stage in one update; rejecting full or missing stage leaves original untouched',async()=>{
  const f=workFile(w,'文稿.txt'),h={id:crypto.randomUUID(),name:f.name,mime:f.type,bytes:f.size,savedAt:1},copy=await localWork(h,f)
  expect(copy.source).toBe(w.source);expect(copy.id).not.toBe(h.id);expect(copy.link).toBeUndefined()
  const p=createStudioProject('gzh','自有项目'),state={...ws,projects:[p]},target={projectId:p.id,stageId:p.stages[0].id}
  const next=addAssetCopy(state,copy,target);expect(next.works[0]).toEqual(copy);expect(next.projects[0].stages[0].workIds).toContain(copy.id);expect(state.works).toHaveLength(0);expect(p.stages[0].workIds).toHaveLength(0)
  expect(()=>addAssetCopy(next,copy,target)).toThrow();expect(()=>addAssetCopy(state,copy,{...target,stageId:'missing'})).toThrow();expect(()=>addAssetCopy({...ws,works:Array(80).fill(w)},copy)).toThrow()
 })
})
