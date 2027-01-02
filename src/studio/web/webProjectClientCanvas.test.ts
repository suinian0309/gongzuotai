import {afterEach,describe,expect,it,vi} from 'vitest'
import {projectDirectory,projectVersions} from './webProjectClient'
const ctx='12345678-1234-1234-1234-123456789abc'
const project=(type:string)=>({id:'fixture',type,title:'合成素材',revision:1,updatedAt:1,bytes:200})
const response=(body:unknown)=>new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}})
describe('canvas-specific account client negotiation',()=>{
 afterEach(()=>vi.unstubAllGlobals())
 it('does not treat a legacy directory response as canvas capability or submit any write',async()=>{
  const fetcher=vi.fn(async()=>response({version:1,state:'ok',context:ctx,canWrite:true,projects:[project('gzh')]}))
  vi.stubGlobal('fetch',fetcher)
  await expect(projectDirectory(new AbortController().signal,'canvas')).rejects.toThrow(/尚未确认/)
  expect(fetcher).toHaveBeenCalledTimes(1)
  const old=await projectDirectory(new AbortController().signal)
  expect(old.projects[0].type).toBe('gzh');expect(old.family).toBeUndefined()
 })
 it('rejects mixed type responses even with a valid account family capability',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>response({version:1,state:'ok',context:ctx,canWrite:true,family:'canvas',projects:[project('video')]})))
  await expect(projectDirectory(new AbortController().signal,'canvas')).rejects.toThrow(/目录无效/)
  vi.stubGlobal('fetch',vi.fn(async()=>response({version:1,state:'ok',versions:[project('gzh')]})))
  await expect(projectVersions({context:ctx,canWrite:true,projects:[],family:'canvas'},'fixture',new AbortController().signal)).rejects.toThrow(/版本列表无效/)
 })
})
