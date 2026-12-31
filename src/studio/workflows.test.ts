import {describe,it,expect} from 'vitest'
import {createStudioProject,workflowTemplates,normalizeProjects,updateProjectStage,maxStagePrompt,maxProjectTitle,maxProjects} from './workflows'

describe('professional workflow projects',()=>{
  it('seeds distinct stage flows for seven professional studios',()=>{
    expect(workflowTemplates.map(t=>t.type)).toEqual(['gzh','graphic','ecom','comic','storybook','video','muse'])
    for(const t of workflowTemplates){
      const project=createStudioProject(t.type,'  Fixture  ')
      expect(project.title).toBe('Fixture')
      expect(project.stages.length).toBe(t.stages.length)
      expect(new Set(project.stages.map(st=>st.id)).size).toBe(t.stages.length)
      expect(project.stages.every(st=>st.status==='todo'&&st.prompt.length>0&&st.workIds.length===0)).toBe(true)
      expect(new Set(project.stages.map(st=>st.kind))).toContain(3)
    }
    expect(createStudioProject('video','one').id).not.toBe(createStudioProject('video','two').id)
    expect(()=>createStudioProject('unknown','Fixture')).toThrow()
    expect(()=>createStudioProject('video',' ')).toThrow()
  })
  it('updates selected stages immutably, associates work and can undo completion',()=>{
    const original=createStudioProject('comic','Fixture')
    const target=original.stages[1]
    const changed=updateProjectStage(original,target.id,{prompt:'Edited',status:'done',workIds:['work1','work1','work2','../bad']})
    expect(changed).not.toBe(original)
    expect(changed.stages[1]).toEqual({...target,prompt:'Edited',status:'done',workIds:['work1','work2']})
    expect(original.stages[1].status).toBe('todo')
    expect(changed.stages[0]).toEqual(original.stages[0])
    expect(updateProjectStage(changed,target.id,{status:'todo'}).stages[1].workIds).toEqual(['work1','work2'])
    expect(updateProjectStage(changed,'absent',{status:'done'})).toBe(changed)
  })
  it('persists schema-only records and repairs missing/injected stages',()=>{
    const project=createStudioProject('gzh','Fixture')
    const patch={...project,type:'injection',id:'bad'}
    const malformed={...project,id:'../../bad'}
    const injected={...project,secret:'fixture-not-a-key',title:'x'.repeat(maxProjectTitle+10),stages:[
      {...project.stages[0],kind:2,status:'done',prompt:'forged'},
      {...project.stages[1],prompt:'kept',status:'done',workIds:['good','good',800]}
    ]}
    const normalized=normalizeProjects([patch,malformed,injected,project])
    expect(normalized).toHaveLength(1)
    expect(Object.keys(normalized[0]).sort()).toEqual(['id','title','type','createdAt','updatedAt','stages'].sort())
    expect(normalized[0].title).toHaveLength(maxProjectTitle)
    expect(normalized[0].stages[0]).toEqual(project.stages[0])
    expect(normalized[0].stages[1]).toEqual({...project.stages[1],prompt:'kept',status:'done',workIds:['good']})
    expect(normalized[0].stages.length).toEqual(project.stages.length)
    expect(normalizeProjects(undefined)).toEqual([])
  })
  it('bounds stored projects and oversized text',()=>{
    const project=createStudioProject('ecom','Fixture')
    expect(updateProjectStage(project,project.stages[0].id,{prompt:'x'.repeat(maxStagePrompt+1)}).stages[0].prompt).toHaveLength(maxStagePrompt)
    expect(normalizeProjects(Array.from({length:maxProjects+5},(_,i)=>({...project,id:'p'+i})))).toHaveLength(maxProjects)
  })
})
