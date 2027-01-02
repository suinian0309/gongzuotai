import {describe,it,expect} from 'vitest'
import {createStudioProject,normalizeProjects} from './workflows'
import {emptyWorkspace,normalizeWorkspace,type Work} from './workspace'
import {normalizeStudioWorkspace,StudioWorkspaceRepository} from '../host/storage/StudioWorkspaceRepository'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {captureProjectCheckpoint,putCheckpoint,removeCheckpoint,prepareHistoryCopy,addHistoryCopy,undoHistoryCopy,checkpointWorkIds,historyDifference,normalizeProjectHistory} from './projectHistory'
import {newShot} from './editors/storyboard'

const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvGyAAAAABJRU5ErkJggg=='
const vid='work-video'
const linked:Work={id:vid,kind:2,prompt:'样例',source:'data:video/mp4;base64,AAA=',createdAt:1}
function project(){
 const p=createStudioProject('video','初稿')
 return {...p,document:{kind:'storyboard',schema:1,shots:[{...newShot(),visual:'树影',image:png,clipWorkId:vid}],versions:[]}}
}
describe('project history',()=>{
 it('stores content without embedded data, old editor versions, or task records',async()=>{
  const p=project(),cp=await captureProjectCheckpoint(p,'开拍前')
  const next=putCheckpoint([p],p.id,cp),saved=normalizeWorkspace({...emptyWorkspace(),projects:next})
  expect(saved.projects[0].checkpoints).toEqual([cp]);expect(checkpointWorkIds(saved.projects[0]).has(vid)).toBe(true)
  expect(JSON.stringify(cp)).not.toContain(png)
  expect(cp.document).not.toHaveProperty('versions');expect(cp.media).toHaveLength(1)
  expect(()=>normalizeStudioWorkspace({...emptyWorkspace(),projects:next})).not.toThrow()
 })
 it('reports edits and uses the exact available image while sharing existing works',async()=>{
  const p=project(),cp=await captureProjectCheckpoint(p,'阶段一'),[withHistory]=putCheckpoint([p],p.id,cp)
  const changed={...withHistory,title:'修改后',stages:withHistory.stages.map((s,i)=>i===0?{...s,prompt:'新提示词',status:'done' as const}:s)}
  expect(historyDifference(cp,changed)).toMatchObject({titleChanged:true,documentChanged:false,stageChanges:[expect.stringContaining('提示词')]})
  const receipt=await prepareHistoryCopy(changed,cp,[linked],[changed])
  expect(receipt.missingWorks).toEqual([]);expect(receipt.missingMedia).toEqual([])
  expect((receipt.project.document?.shots as any[])[0].image).toBe(png)
  expect((receipt.project.document?.shots as any[])[0].clipWorkId).toBe(vid)
  const ws={...emptyWorkspace(),projects:[changed],works:[linked]},copy=addHistoryCopy(ws,receipt)
  expect(copy.projects).toHaveLength(2);expect(copy.projects[1]).toBe(changed);expect(copy.works).toBe(ws.works)
  expect(copy.projects[0].id).not.toBe(changed.id);expect(copy.projects[0].stages[0].prompt).toBe(p.stages[0].prompt)
  expect(undoHistoryCopy(copy,receipt)).toEqual(ws)
  expect(()=>undoHistoryCopy({...copy,projects:[{...copy.projects[0],title:'新修改'},changed]},receipt)).toThrow()
  expect(()=>undoHistoryCopy({...copy,works:[{...linked,link:{projectId:receipt.project.id,stageId:'clip'}}]},receipt)).toThrow()
 })
 it('marks missing media and works, never silently substitutes another current image',async()=>{
  const p=project(),cp=await captureProjectCheckpoint(p,'历史'),[source]=putCheckpoint([p],p.id,cp)
  const changed={...source,document:{...source.document,shots:[{...p.document.shots[0],image:undefined}]}}
  const receipt=await prepareHistoryCopy(changed,cp,[],[changed]),copy=receipt.project
  expect(receipt.missingMedia).toEqual(['shots / 1 / image']);expect(receipt.missingWorks).toEqual([vid])
  expect((copy.document?.shots as any)[0].image).toBeUndefined();expect((copy.document?.shots as any)[0].clipWorkId).toBeUndefined()
  expect(()=>addHistoryCopy({...emptyWorkspace(),projects:[source]},receipt)).toThrow()
  expect(()=>normalizeStudioWorkspace({...emptyWorkspace(),projects:[copy,changed]})).not.toThrow()
 })
 it('persists the exact checkpoint via Host repository and a real isolated on-disk SQLite database',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'history-host-')),file=join(dir,'fixture.sqlite')
  // node:sqlite adapter supplies the same synchronous immediate transaction
  // shape used by better-sqlite3, without rebuilding the user's native binding.
  function connect(){const db=new DatabaseSync(file)
   const adapter={exec:(sql:string)=>db.exec(sql),prepare:(sql:string)=>db.prepare(sql),transaction:<T>(fn:()=>T)=>({immediate:()=>{db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out}catch(e){db.exec('ROLLBACK');throw e}}})}
   return {db,repo:new StudioWorkspaceRepository(adapter as unknown as ConstructorParameters<typeof StudioWorkspaceRepository>[0])}
  }
  let handle=connect()
  try{
   const p=project(),cp=await captureProjectCheckpoint(p,'历史持久化'),projects=putCheckpoint([p],p.id,cp)
   const ws={...emptyWorkspace(),projects,works:[linked]}
   expect(handle.repo.save(0,ws).revision).toBe(1)
   handle.db.close();handle=connect()
   const saved=handle.repo.get();expect(saved.workspace.projects[0].checkpoints).toEqual([cp])
   const src=saved.workspace.projects[0],receipt=await prepareHistoryCopy(src,cp,saved.workspace.works,saved.workspace.projects)
   const next=addHistoryCopy(saved.workspace,receipt);expect(handle.repo.save(1,next).revision).toBe(2)
   handle.db.close();handle=connect();const restored=handle.repo.get()
   expect(restored.workspace.projects[1].checkpoints).toEqual([cp]);expect(restored.workspace.projects[0].document?.shots).toEqual(next.projects[0].document?.shots)
   expect(handle.repo.save(2,{...restored.workspace,projects:removeCheckpoint(restored.workspace.projects,src.id,cp.id)}).revision).toBe(3)
   expect(handle.repo.get().workspace.projects[1].checkpoints).toBeUndefined()
  }finally{handle.db.close();rmSync(dir,{recursive:true,force:true})}
 })
 it('rejects secret-bearing data, duplicates, and overlarge checkpoints without editing current state',async()=>{
  const p=project(),cp=await captureProjectCheckpoint(p,'可用'),next=putCheckpoint([p],p.id,cp)
  expect(()=>putCheckpoint(next,p.id,{...cp,id:'new',name:'另一名称'})).toThrow(/重复/)
  await expect(captureProjectCheckpoint({...p,document:{apiKey:'test'}},'坏')).rejects.toThrow()
  await expect(captureProjectCheckpoint({...p,document:{text:'X'.repeat(540000)}},'太大')).rejects.toThrow()
  const forged={...cp,media:[{path:['__proto__','data'],sha256:'a'.repeat(64)}]}
  expect(normalizeProjectHistory([forged],p.stages)).toEqual([])
  expect(removeCheckpoint(next,p.id,cp.id)[0]).toEqual(p)
 })
})
