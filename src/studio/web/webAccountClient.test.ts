import {afterEach,describe,expect,it,vi} from 'vitest'
import {loadWebAccountProfile,parseWebAccountEnvelope,WEB_ACCOUNT_PROFILE_PATH} from './webAccountClient'
const expiry=Date.now()+60_000
const fixture={version:1,state:'signed-in',environment:'b-test',fetchedAt:'2027-01-02T06:00:00Z',
 account:{signedIn:true,name:'Synthetic Web Account',billingMode:'wallet',currency:'USD',balance:'-0.00000000001',requests:0,appActualCost:'0.123456789012345678',expiresAt:expiry}}
const json=(code:number,body:unknown)=>new Response(JSON.stringify(body),{status:code,headers:{'Content-Type':'application/json'}})
afterEach(()=>vi.unstubAllGlobals())
describe('first-party read-only Web account client',()=>{
 it('constructs a single fixed same-origin request without a credential or group selector',async()=>{
  const request=vi.fn(async()=>json(200,fixture));vi.stubGlobal('fetch',request);vi.stubGlobal('navigator',{onLine:true})
  const result=await loadWebAccountProfile()
  expect(result).toMatchObject({status:'ready',snapshot:{session:'signed-in',environment:'b-test',account:{signedIn:true,balance:'-0.00000000001',requests:0,appActualCost:'0.123456789012345678'}}})
  expect(request).toHaveBeenCalledExactlyOnceWith(WEB_ACCOUNT_PROFILE_PATH,expect.objectContaining({method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'}}))
 })
 it('strictly disallows account-like extra fields and refuses to carry old account content on expiry',()=>{
  for(const invalid of [
   {...fixture,token:'fake'},
   {...fixture,account:{...fixture.account,accessToken:'fake'}},
   {...fixture,account:{...fixture.account,subject:'u_2'}},
   {...fixture,account:{...fixture.account,balance:0}},
   {...fixture,account:{...fixture.account,name:'Bearer synthetic-private-value'}},
   {...fixture,account:{...fixture.account,currency:'CNY'}},
  ])expect(parseWebAccountEnvelope(200,invalid)).toEqual({status:'invalid-response'})
  expect(parseWebAccountEnvelope(200,fixture,expiry+1)).toEqual({status:'expired',snapshot:{session:'expired',environment:'b-test'}})
  expect(parseWebAccountEnvelope(401,{version:1,state:'signed-out',account:fixture.account})).toEqual({status:'invalid-response'})
 })
 it('keeps missing service, offline, signed-out, expired, network error and service error distinct',async()=>{
  vi.stubGlobal('navigator',{onLine:true})
  const request=vi.fn()
  vi.stubGlobal('fetch',request)
  for(const [response,expected] of [
   [json(501,{version:1,state:'unavailable'}),'unavailable'],
   [new Response('missing',{status:404}),'unavailable'],
   [json(401,{version:1,state:'signed-out',environment:'b-test'}),'signed-out'],
   [json(401,{version:1,state:'expired',environment:'b-test'}),'expired'],
   [json(503,{version:1,state:'service-error'}),'service-error'],
   [new Response('<html>fallback',{status:200,headers:{'Content-Type':'text/html'}}),'invalid-response'],
  ] as const){
   request.mockResolvedValueOnce(response)
   const result=await loadWebAccountProfile()
   expect(result.status).toBe(expected)
   expect(result.snapshot?.account).toBeUndefined()
  }
  request.mockRejectedValueOnce(Error('private network message'))
  expect(await loadWebAccountProfile()).toEqual({status:'network-error'})
  const count=request.mock.calls.length
  vi.stubGlobal('navigator',{onLine:false})
  expect(await loadWebAccountProfile()).toEqual({status:'offline'})
  expect(request).toHaveBeenCalledTimes(count)
 })
 it('bounds actual response bytes, rejects malformed payloads, and exposes caller cancellation',async()=>{
  vi.stubGlobal('navigator',{onLine:true})
  const request=vi.fn()
  vi.stubGlobal('fetch',request)
  request.mockResolvedValueOnce(new Response('x'.repeat(65537),{headers:{'Content-Type':'application/json'}}))
  expect(await loadWebAccountProfile()).toEqual({status:'invalid-response'})
  const ctl=new AbortController();ctl.abort()
  const before=request.mock.calls.length
  expect(await loadWebAccountProfile(ctl.signal)).toEqual({status:'aborted'})
  expect(request).toHaveBeenCalledTimes(before)
  const late=new AbortController()
  request.mockImplementationOnce((_url,opts)=>new Promise((_resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(Error('aborted')))))
  const pending=loadWebAccountProfile(late.signal);late.abort()
  expect(await pending).toEqual({status:'aborted'})
 })
})
