import {describe,it,expect} from 'vitest'
import {createStudioProject,normalizeProjects,updateProjectDocument,normalizeProjectDocument} from './workflows'
import {normalizeWorkspace,emptyWorkspace} from './workspace'
describe('P1 project document persistence',()=>{
 it('legacy documents remain valid and editor records survive workspace reload',()=>{
  const old=createStudioProject('graphic','legacy')
  expect(normalizeProjects([old])[0].document).toBeUndefined()
  const value={pages:[{title:'page one'}],versions:[{date:1}]}
  const next=updateProjectDocument(old,value)
  value.pages[0].title='mutated externally'
  const restored=normalizeWorkspace({...emptyWorkspace(),projects:[next]})
  expect(restored.projects[0].document).toEqual({pages:[{title:'page one'}],versions:[{date:1}]})
  expect(restored.projects[0].stages).toEqual(old.stages)
 })
 it('updates preserve prior stage and reject invalid documents',()=>{
  const p=updateProjectDocument(createStudioProject('ecom','catalog'),{product:{id:'x'}})
  expect(updateProjectDocument(p,[])).toBe(p)
  expect(normalizeProjectDocument(null)).toBeUndefined()
  const cycle:Record<string,unknown>={};cycle.self=cycle
  expect(normalizeProjectDocument(cycle)).toBeUndefined()
  expect(p.document).toEqual({product:{id:'x'}})
 })
})
