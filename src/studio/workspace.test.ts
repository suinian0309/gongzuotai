import {describe,expect,it} from 'vitest'
import {completedStatus,failedStatus,modelKind,modelsForPage,normalizeWorkspace,validTaskID} from './workspace'
describe('workspace persistence boundaries',()=>{
  it('filters invalid records and keeps valid data only',()=>{
    const work={kind:1,prompt:'p',source:'data:image/png;base64,AAAA',id:'1',createdAt:1}
    const task={id:'video_1',prompt:'p',model:'video',status:'queued'}
    expect(normalizeWorkspace({works:[work,{...work,source:'javascript:alert(1)'}],task,key:'not stored'})).toEqual({works:[work],task})
    expect(normalizeWorkspace({works:[],task:{...task,id:'../danger'}})).toEqual({works:[],task:null})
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
})
