import {describe,expect,it} from 'vitest'
import {completedStatus,failedStatus,modelKind,modelsForPage,normalizeWorkspace,restoreWorkspace,validTaskID} from './workspace'
import {createStudioProject} from './workflows'
describe('workspace persistence boundaries',()=>{
  it('filters invalid records and keeps valid data only',()=>{
    const work={kind:1,prompt:'p',source:'data:image/png;base64,AAAA',id:'1',createdAt:1}
    const task={id:'video_1',prompt:'p',model:'video',status:'queued'}
    expect(normalizeWorkspace({works:[work,{...work,source:'javascript:alert(1)'}],task,key:'not stored'})).toEqual({works:[work],task,projects:[],logs:[]})
    expect(normalizeWorkspace({works:[],task:{...task,id:'../danger'}})).toEqual({works:[],task:null,projects:[],logs:[]})
  })
  it('restricts task IDs and detects terminal states',()=>{
    expect(validTaskID('abc_123')).toBe(true)
    expect(validTaskID('../abc')).toBe(false)
    expect(completedStatus('COMPLETED')).toBe(true)
    expect(failedStatus('CANCELED')).toBe(true)
    expect(completedStatus('queued')).toBe(false)
  })
  it('classifies strong model-name hints and leaves unknown selectable',()=>{
    const ids=['gpt-image-2','seedance-2','kimi-k3.2-flash','custom-model','qwen-image-edit','veo-3.1']
    expect(ids.map(modelKind)).toEqual(['image','video','chat','unknown','image','video'])
    expect(modelsForPage(ids,1)).toEqual(['gpt-image-2','custom-model','qwen-image-edit'])
    expect(modelsForPage(ids,2)).toEqual(['seedance-2','custom-model','veo-3.1'])
    expect(modelsForPage(ids,3)).toEqual(['kimi-k3.2-flash','custom-model'])
  })
  it('restores a project and linked work/task records without secrets or automatic replay',()=>{
    const p=createStudioProject('gzh','离线项目')
    const link={projectId:p.id,stageId:p.stages[0].id}
    const work={kind:3,prompt:'p',source:'draft',id:'work1',createdAt:1,link,apiKey:'discard'}
    const task={id:'video_1',prompt:'p',model:'video',status:'queued',link,logId:'log1',key:'discard'}
    const log={id:'log1',kind:2,prompt:'p',model:'m',createdAt:1,updatedAt:2,status:'running',link,key:'discard'}
    const w=restoreWorkspace(normalizeWorkspace({works:[work],task,projects:[p],logs:[log,log],key:'discard'}))
    expect(w.projects).toEqual([p])
    expect(w.works[0].link).toEqual(link)
    expect(w.task?.link).toEqual(link)
    expect(w.logs).toHaveLength(1)
    expect(w.logs[0].status).toBe('interrupted')
    expect(JSON.stringify(w)).not.toContain('discard')
    expect(w.task?.status).toBe('queued')
  })

})
