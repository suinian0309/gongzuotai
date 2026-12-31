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

const refPng={name:'../unsafe\r\n.png',type:'image/png',base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvGyAAAAABJRU5ErkJggg=='}
const refJpg={name:'photo.jpg',type:'image/jpeg',base64:'/9j/2Q=='}
const editBody={model:'image-test',prompt:'fixture reference edit',size:'1024x1024',n:1,response_format:'b64_json'}

it.each([
  [[refPng],'image',['reference-1.png']],
  [[refPng,refJpg],'image[]',['reference-1.png','reference-2.jpg']]
] as const)('sends bounded image references using multipart form',async(references,field,names)=>{
  const stub=vi.fn().mockResolvedValue(Response.json({data:[{b64_json:'mock'}]}))
  vi.stubGlobal('fetch',stub)
  expect(await relay(base,{op:'edit',key:'example',body:editBody,images:[...references]})).toEqual({data:[{b64_json:'mock'}]})
  expect(stub).toHaveBeenCalledTimes(1)
  const [url,request]=stub.mock.calls[0]!
  expect(url).toBe(base+'/images/edits')
  expect(request.method).toBe('POST')
  expect(request.redirect).toBe('error')
  expect(request.headers).toEqual({Authorization:'Bearer example'}) // fetch must supply the multipart boundary
  expect(request.body).toBeInstanceOf(FormData)
  const form=request.body as FormData
  expect(form.get('model')).toBe(editBody.model)
  expect(form.get('prompt')).toBe(editBody.prompt)
  expect(form.get('n')).toBe('1')
  expect(form.get('response_format')).toBe('b64_json')
  expect(form.getAll(field)).toHaveLength(references.length)
  for(const [i,entry] of form.getAll(field).entries()) {
    expect(entry).toBeInstanceOf(Blob)
    const file=entry as File
    expect(file.name).toBe(names[i])
    expect(file.type).toBe(references[i].type)
    expect(Buffer.from(await file.arrayBuffer()).toString('base64')).toBe(references[i].base64)
  }
})

it('rejects invalid reference input locally, before any network operation', async()=>{
  const stub=vi.fn()
  vi.stubGlobal('fetch',stub)
  const edit={op:'edit' as const,key:'example',body:editBody}
  for(const images of [
    [],[refPng,refPng,refPng,refPng,refPng],
    [{...refPng,base64:'not-base64'}],
    [{...refPng,base64:'YQ=='}],
    [{...refPng,type:'image/svg+xml'}],
    [{...refPng,base64:'data:image/png;base64,'+refPng.base64}],
    [{...refPng,type:'image/jpeg'}],
  ]) await expect(relay(base,{...edit,images})).rejects.toThrow()
  const big=Buffer.alloc(4*1024*1024+1)
  Buffer.from(refPng.base64,'base64').copy(big)
  await expect(relay(base,{...edit,images:[{...refPng,base64:big.toString('base64')}]})).rejects.toThrow()
  const validSize=big.subarray(0,3*1024*1024).toString('base64')
  await expect(relay(base,{...edit,images:[1,2,3].map(()=>({...refPng,base64:validSize}))})).rejects.toThrow()
  await expect(relay(base,{...edit,images:[refPng],body:{...editBody,n:2}})).rejects.toThrow()
  await expect(relay(base,{...edit,images:[refPng],body:{...editBody,image:'https://example.org'}})).rejects.toThrow()
  await expect(relay(base,{op:'image',key:'example',images:[refPng],body:editBody})).rejects.toThrow()
  expect(stub).not.toHaveBeenCalled()
})
