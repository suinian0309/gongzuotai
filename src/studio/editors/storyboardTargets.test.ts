import {describe,it,expect} from 'vitest'
import {createStudioProject,updateProjectDocument} from '../workflows'
import {normalizeStoryboard,newShot,moveShot,makeSnapshot,restoreSnapshot,cloneShot} from './storyboard'
import {listStoryboardTargets,applyStoryboardVideoResult} from './storyboardTargets'
function project(){
 const d=normalizeStoryboard(undefined)
 d.shots=[{...d.shots[0],title:'产品镜头',visual:'水杯缓慢旋转',seconds:8},{...newShot(),title:'细节镜头',visual:'杯柄近景'}]
 return updateProjectDocument(createStudioProject('video','测试'),d)
}
describe('storyboard clips',()=>{
 it('creates stable text-only video targets and safely returns work pointers after reordering',()=>{
  const p=project(),targets=listStoryboardTargets(p);expect(targets).toHaveLength(2);expect(targets[0]).toMatchObject({kind:'video',slotKind:'storyboard-clip'})
  expect(targets[0].prompt).toContain('水杯缓慢旋转');expect(targets[0]).not.toHaveProperty('reference')
  const d=normalizeStoryboard(p.document);const moved=updateProjectDocument(p,{...d,shots:moveShot(d.shots,d.shots[0].id,1)})
  const result=applyStoryboardVideoResult(moved,targets[0],'work-1')
  expect(normalizeStoryboard(result.document).shots[1]).toMatchObject({clipWorkId:'work-1'})
  expect(applyStoryboardVideoResult(result,targets[0],'work-rerun')).toBe(result)
 })
 it('rejects wrong slot, remote pointer, altered and deleted shots',()=>{
  const p=project(),[t]=listStoryboardTargets(p),d=normalizeStoryboard(p.document)
  expect(applyStoryboardVideoResult(p,{...t,slotKind:'book-panel'},'work-1')).toBe(p)
  expect(applyStoryboardVideoResult(p,t,'https://example.invalid/clip')).toBe(p)
  const edited=updateProjectDocument(p,{...d,shots:d.shots.map(s=>({...s,visual:s.visual+'变更'}))})
  expect(applyStoryboardVideoResult(edited,t,'work-1')).toBe(edited)
  const removed=updateProjectDocument(p,{...d,shots:d.shots.slice(1)})
  expect(applyStoryboardVideoResult(removed,t,'work-1')).toBe(removed)
 })
 it('restores snapshot links, rejects old pending result, and never copies clip link to a cloned shot',()=>{
  const p=project(),[t]=listStoryboardTargets(p),done=applyStoryboardVideoResult(p,t,'clip-1')
  const snap=makeSnapshot(normalizeStoryboard(done.document),'已链接');const restored=restoreSnapshot(snap,snap.versions[0].id)
  expect(restored.shots[0].clipWorkId).toBe('clip-1')
  expect(cloneShot(restored.shots[0]).clipWorkId).toBeUndefined()
  const restoredProject=updateProjectDocument(done,restored)
  const beforeRestore=listStoryboardTargets(done)[0]
  expect(applyStoryboardVideoResult(restoredProject,beforeRestore,'clip-2')).toBe(restoredProject)
 })
})
