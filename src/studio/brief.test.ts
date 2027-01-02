import {describe,expect,it} from 'vitest'
import {emptyBrief,formatBrief,projectFromBrief} from './brief'
import {normalizeProjects} from './workflows'
const b={...emptyBrief,title:'客户演示',audience:'新客户',goal:'学会操作',sources:'自有说明书'}
describe('local creative brief',()=>{it('copies requirements to every real project stage and survives workspace normalization',()=>{const p=projectFromBrief(b),[restored]=normalizeProjects([p]);expect(restored.id).toBe(p.id);for(const s of restored.stages){expect(s.prompt).toContain('新客户');expect(s.prompt).toContain('自有说明书');expect(s.workIds).toEqual([]);expect(s.status).toBe('todo')}})
it('does not create duplicates with same identity or modify templates',()=>{const p=projectFromBrief(b),q=projectFromBrief({...b,sources:'另一份'});expect(p.id).not.toBe(q.id);expect(q.stages[0].prompt).not.toContain('自有说明书')})
it('validates inputs before project creation',()=>{for(const patch of [{goal:' '},{title:'a'.repeat(121)},{type:'bad'}])expect(()=>projectFromBrief({...b,...patch})).toThrow();expect(formatBrief({...b,sources:''})).toContain('未提供')})})
