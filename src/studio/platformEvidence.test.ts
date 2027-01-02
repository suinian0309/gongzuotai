import {describe,it,expect} from 'vitest'
import {canTestFileExport,getCapabilityRows,getRuntimeKind,type RuntimeEvidence,type WorkspaceEvidence} from './platformEvidence'
const native={sender:false,workspace:false,exporter:false,account:false,catalog:false}
const android={sender:false,exporter:false}
const fixture=(override:Partial<RuntimeEvidence>={}):RuntimeEvidence=>({native,android,dsh:false,loopbackWeb:false,browserDownload:true,locks:true,endpointConfigured:false,...override})
const work:WorkspaceEvidence={loaded:true,storageReady:true,hostConfigured:false,hostBlocked:false,deviceOnly:false,saveWarning:false}
const row=(e:RuntimeEvidence,title:string,w=work,auth:'unchecked'|'available'|'unavailable'|'failed'='unchecked')=>getCapabilityRows(e,w,auth).find(r=>r.title===title)!
describe('device capability gates',()=>{
 it('has no platform ready state merely because a browser can download',()=>{
  const e=fixture()
  expect(getRuntimeKind(e)).toBe('web')
  expect(row(e,'站点 OAuth').status).toBe('不可用')
  expect(row(e,'实际生成与计费').status).toBe('不可用')
  expect(row(e,'跨设备协作与正式发行').status).toBe('待验证')
 })
 it('desktop bridge reports only unverified account/price access',()=>{
  const e=fixture({native:{sender:true,workspace:true,exporter:true,account:true,catalog:true},endpointConfigured:true})
  expect(getRuntimeKind(e)).toBe('desktop')
  expect(row(e,'文件导出').status).toBe('已检测')
  expect(row(e,'站点 OAuth').status).toBe('待验证')
  expect(row(e,'授权组 / 模型 / 规格 / 价格').status).toBe('待验证')
  expect(row(e,'实际生成与计费').status).toBe('待验证')
  expect(canTestFileExport(e,work)).toBe(true)
 })
 it('android native generation/SAF hooks do not open OAuth',()=>{
  const e=fixture({android:{sender:true,exporter:true},endpointConfigured:true,locks:false})
  expect(getRuntimeKind(e)).toBe('android')
  expect(row(e,'文件导出').detail).toContain('系统文件选择器')
  expect(row(e,'站点 OAuth').status).toBe('不可用')
  expect(row(e,'正文防丢').status).toBe('不可用')
 })
 it('reports DSH Host trust separately from the candidate deployment',()=>{
  const e=fixture({dsh:true})
  expect(row(e,'站点 OAuth').status).toBe('待验证')
  expect(row(e,'站点 OAuth',work,'available').status).toBe('待验证')
  expect(row(e,'站点 OAuth',work,'available').detail).toContain('真实账号')
  expect(row(e,'站点 OAuth',work,'unavailable').status).toBe('不可用')
  expect(row(e,'授权组 / 模型 / 规格 / 价格').status).toBe('不可用')
 })
 it('storage failure/device fallback never masquerades as successful Host save',()=>{
  const e=fixture({dsh:true})
  expect(row(e,'本机工作区',{...work,hostConfigured:true,deviceOnly:true}).detail).toContain('设备本机')
  expect(row(e,'本机工作区',{...work,hostConfigured:true,hostBlocked:true}).status).toBe('有限')
  expect(row(e,'本机工作区',{...work,saveWarning:true}).status).toBe('有限')
  expect(row(e,'本机工作区',{...work,loaded:false}).status).toBe('待验证')
  expect(row(e,'本机工作区',{...work,storageReady:false}).status).toBe('不可用')
 })
 it('fails closed for incompatible or partial file export bridges',()=>{
   const e=fixture({native:{...native,sender:true,exporter:true},android:{sender:true,exporter:true}})
   expect(getRuntimeKind(e)).toBe('ambiguous')
   expect(canTestFileExport(e,work)).toBe(false)
   expect(row(e,'文件导出').status).toBe('不可用')
   expect(row(e,'站点 OAuth').status).toBe('不可用')
   expect(canTestFileExport(fixture({native:{...native,exporter:true}}),work)).toBe(false)
 })
 it('loopback web exposes only manual gateway verification',()=>{
  const e=fixture({loopbackWeb:true,endpointConfigured:true})
  expect(getRuntimeKind(e)).toBe('local-web')
  expect(row(e,'实际生成与计费').status).toBe('待验证')
  expect(row(e,'站点 OAuth').status).toBe('不可用')
 })
})
