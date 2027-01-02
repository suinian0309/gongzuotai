import {it,expect} from 'vitest'
import {createStudioProject} from './workflows'
import {emptyWorkspace,type Work} from './workspace'
import {deliverySummary,deliveryNote} from './projectDelivery'
it('separates stages checked, outputs, missing IDs and other project private media',()=>{const a=createStudioProject('video','演示'),b=createStudioProject('video','其他'),s=a.stages[0];s.workIds=['w','w','missing'];s.status='done';const work:Work={id:'w',kind:2,createdAt:1,prompt:'private original text',source:'https://fixture.invalid/media?not-for-report',link:{projectId:a.id,stageId:s.id}};const r=deliverySummary(a,{...emptyWorkspace(),works:[work,{...work,id:'b',link:{projectId:b.id,stageId:b.stages[0].id}}]});expect(r.items).toHaveLength(1);expect(r.stages[0].assets).toHaveLength(1);expect(r.checked).toBe(1);expect(r.missing).toBe(1);expect(r.remoteItems).toBe(1);expect(deliveryNote(r)).not.toMatch(/fixture.invalid|private original text|其他/)})
it('empty project never claims delivery/payment complete',()=>{const p=createStudioProject('gzh','空项目'),r=deliverySummary(p,emptyWorkspace());expect(r.items).toHaveLength(0);expect(r.checked).toBe(0);expect(deliveryNote(r)).toContain('未关联作品')})
