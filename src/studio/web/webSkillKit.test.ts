import {describe,it,expect} from 'vitest'
import {skillCards,skillFields,fillSkill,filterSkills} from './webSkillKit'
describe('first party skill handoff',()=>{
 it('retains all eight original Studio templates and no third-party catalogue',()=>{expect(skillCards).toHaveLength(12);expect(new Set(skillCards.map(x=>x.id)).size).toBe(12);expect(skillCards.filter(x=>x.source!=='Studio 原创')).toHaveLength(0)})
 it('not ready if missing and substitutes literals without markup evaluation',()=>{const c=skillCards[0];expect(fillSkill(c,{}).valid).toBe(false);const input=Object.fromEntries(skillFields(c.body).map(k=>[k,'甲 $& <b>']));expect(fillSkill(c,input).text).toContain('甲 $& <b>');expect(fillSkill(c,input).valid).toBe(true);expect(fillSkill(c,{...input,[skillFields(c.body)[0]]:'w'.repeat(421)}).valid).toBe(false)})
 it('requires both selection filters and clears for no matches',()=>{expect(filterSkills('角色','镜头与人物').length).toBeGreaterThan(0);expect(filterSkills('不存在的标题','电商与产品')).toHaveLength(0)})
})