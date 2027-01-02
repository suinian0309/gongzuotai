import {afterEach,describe,expect,it,vi} from 'vitest'
import {catalogAccessCurrent,parseCatalogAccess,readCatalogAccess,WEB_CATALOG_ACCESS_PATH} from './webCatalogAccessClient'
const now=Date.now(),expiresAt=now+60000
const granted={version:1,state:'granted',environment:'b-test',expiresAt}
const json=(status:number,value:unknown)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}})
afterEach(()=>vi.unstubAllGlobals())
describe('dedicated catalog grant status',()=>{
 it('distinguishes the original account from the explicit grant',()=>{
  for(const state of ['signed-out','expired','grant-required'] as const)expect(parseCatalogAccess(200,{version:1,state,environment:'b-test'})).toEqual({state,environment:'b-test'})
  expect(parseCatalogAccess(501,{version:1,state:'unavailable'})).toEqual({state:'unavailable'})
  const a=parseCatalogAccess(200,granted,now)
  expect(a).toEqual({state:'granted',environment:'b-test',expiresAt})
  expect(catalogAccessCurrent(a,expiresAt-1)).toBe(true)
  expect(catalogAccessCurrent(a,expiresAt)).toBe(false)
  expect(parseCatalogAccess(200,{...granted,expiresAt:now-1},now)).toEqual({state:'grant-required',environment:'b-test'})
 })
 it('rejects credential/URL/scope/generation fields, ambiguous envelope and impossible expiry',()=>{
  for(const v of [{...granted,token:'bad'},{...granted,scope:'media:invoke'},{...granted,redirect:'https://invalid.example'}, {...granted,expiresAt:'later'}, {...granted,expiresAt:Infinity}, {...granted,expiresAt:0}, {...granted,environment:'unknown'}, {...granted,state:'grant-required'}, {...granted,version:2}]) expect(parseCatalogAccess(200,v)).toEqual({state:'invalid-response'})
  expect(parseCatalogAccess(403,granted)).toEqual({state:'invalid-response'})
  expect(parseCatalogAccess(501,granted)).toEqual({state:'invalid-response'})
 })
 it('only reads fixed same-origin local status without fallback, credentials or retry',async()=>{
  vi.stubGlobal('navigator',{onLine:true})
  const request=vi.fn().mockResolvedValueOnce(json(200,granted)).mockResolvedValueOnce(json(501,{version:1,state:'unavailable'})).mockResolvedValueOnce(json(404,{})).mockResolvedValueOnce(json(403,{})).mockResolvedValueOnce(new Response('x'.repeat(2049),{headers:{'Content-Type':'application/json'}}))
  vi.stubGlobal('fetch',request)
  expect(await readCatalogAccess()).toMatchObject({state:'granted'})
  expect(await readCatalogAccess()).toEqual({state:'unavailable'})
  expect(await readCatalogAccess()).toEqual({state:'unavailable'})
  expect(await readCatalogAccess()).toEqual({state:'service-error'})
  expect(await readCatalogAccess()).toEqual({state:'invalid-response'})
  expect(request.mock.calls.map(c=>c[0])).toEqual(Array(5).fill(WEB_CATALOG_ACCESS_PATH))
  for(const call of request.mock.calls)expect(call[1]).toMatchObject({method:'GET',credentials:'same-origin',redirect:'error',cache:'no-store',headers:{Accept:'application/json'}})
  const abort=new AbortController();abort.abort()
  expect(await readCatalogAccess(abort.signal)).toEqual({state:'aborted'})
  vi.stubGlobal('navigator',{onLine:false});expect(await readCatalogAccess()).toEqual({state:'offline'});expect(request).toHaveBeenCalledTimes(5)
 })
})
