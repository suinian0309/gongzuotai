import {describe,it,expect} from 'vitest'
import {createStudioProject,updateProjectDocument} from '../workflows'
import {newEcomDocument,loadEcomDocument} from './ecomModel'
import {applyEcomResult,listEcomTargets} from './ecomTargets'
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOZ8AAAAASUVORK5CYII='
function project(){
 const d=newEcomDocument();d.products[0].name='茶杯';d.products[0].sellingPoints='带杯柄';d.products[0].photo=image
 return updateProjectDocument(createStudioProject('ecom','套图'),d)
}
describe('product suite targets',()=>{
 it('prepares distinct stable, grounded targets for an existing product',()=>{
  const p=project(),targets=listEcomTargets(p);expect(targets).toHaveLength(5);expect(new Set(targets.map(t=>t.slotId)).size).toBe(5)
  expect(targets[0].prompt).toContain('茶杯');expect(targets[0].prompt).toContain('带杯柄');expect(targets[0].reference).toBe(image)
  expect(listEcomTargets(p)).toEqual(targets)
 })
 it('retains independent slot results and refuses stale overwrite',()=>{
  const p=project(),targets=listEcomTargets(p);const first=applyEcomResult(p,targets[0],image);expect(first).not.toBe(p)
  const second=applyEcomResult(first,targets[1],image);expect(second).not.toBe(first)
  expect(loadEcomDocument(second.document).products[0].variants).toMatchObject({hero:{source:image},detail:{source:image}})
  expect(applyEcomResult(second,targets[0],image)).toBe(second)
 })
 it('refuses remote, wrong raster signature and updates to altered products',()=>{
  const p=project(),[target]=listEcomTargets(p)
  expect(applyEcomResult(p,target,'https://example.invalid/image.png')).toBe(p)
  expect(applyEcomResult(p,target,'data:image/png;base64,QUJDREVGR0hJSktM')).toBe(p)
  const d=loadEcomDocument(p.document);d.products[0].name='改名'
  const changed=updateProjectDocument(p,d);expect(applyEcomResult(changed,target,image)).toBe(changed)
 })
})
