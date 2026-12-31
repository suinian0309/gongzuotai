import {afterEach,expect,it,vi} from 'vitest'
import {route,relay} from './gateway'

const base='https://gateway.example/v1'
afterEach(()=>vi.unstubAllGlobals())
it('rejects untrusted video paths and missing credentials before network I/O',async()=>{
  const stub=vi.fn()
  vi.stubGlobal('fetch',stub)
  for(const id of ['..','/models','x?key=1','http://example.org',''])expect(()=>route('content',id)).toThrow()
  await expect(relay(base,{op:'models',key:''})).rejects.toThrow()
  await expect(relay('http://gateway.example/v1',{op:'models',key:'example'})).rejects.toThrow()
  expect(stub).not.toHaveBeenCalled()
})
it.each([
  ['models','GET','/models'],['chat','POST','/chat/completions'],
  ['image','POST','/images/generations'],['video','POST','/videos'],
  ['status','GET','/videos/task_1']
] as const)('sends %s to the expected gateway route',async(op,method,path)=>{
  const stub=vi.fn().mockResolvedValue(Response.json({id:'task_1'}))
  vi.stubGlobal('fetch',stub)
  const body={model:'example',prompt:'example'}
  expect(await relay(base,{op,id:'task_1',key:'example',body})).toEqual({id:'task_1'})
  expect(stub).toHaveBeenCalledWith(base+path,expect.objectContaining({
    method,redirect:'error',headers:expect.objectContaining({Authorization:'Bearer example'}),
    body:method==='POST'?JSON.stringify(body):undefined
  }))
})
it('keeps server errors distinct from generated content',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('private',{status:402})))
  await expect(relay(base,{op:'image',key:'example'})).rejects.toThrow(/^中转站 HTTP 402$/)
})
it('only previews MP4 video content',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(new Response('bad')).mockResolvedValueOnce(
    new Response('abc',{headers:{'Content-Type':'video/mp4'}})))
  const q={op:'content' as const,key:'example',id:'job-2'}
  await expect(relay(base,q)).rejects.toThrow()
  expect(await relay(base,q)).toEqual({url:'data:video/mp4;base64,YWJj'})
})
