import {expect,it} from 'vitest'
import {projectForCatalog} from './catalogProject'
it('creates only an offline project with the selected group, never an order or held quote',()=>{const p=projectForCatalog({source:'oauth-catalog',model:'video-test',groupId:4,seconds:6,resolution:'720p'});expect(p.type).toBe('video');expect(p.stages[0].prompt).toContain('授权分组：4');expect(p.stages[0].prompt).toContain('6 秒');expect(p.stages.every(s=>s.workIds.length===0)).toBe(true)})
it('rejects incomplete or invalid selections',()=>{expect(()=>projectForCatalog({source:'oauth-catalog',model:'m',groupId:0})).toThrow()})
