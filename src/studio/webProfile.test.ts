import {describe,expect,it} from 'vitest'
import {buildProfileView,demoProfileSnapshot,localProfileTasks,type WebProfileSnapshot} from './webProfile'
import {emptyWorkspace} from './workspace'

describe('Web personal center evidence',()=>{
 it('defaults to unknown, and signed-out/expired snapshots hide old financial data',()=>{
  const blank=buildProfileView()
  expect(blank.state).toBe('unavailable')
  expect(blank.balance).toBeUndefined();expect(blank.requests).toBeUndefined();expect(blank.receiptRead).toBe(false)
  const sample=demoProfileSnapshot()
  for(const session of ['signed-out','expired','unavailable'] as const){
   const view=buildProfileView({...sample,session})
   expect(view.balance).toBeUndefined();expect(view.receipts).toEqual([]);expect(view.appActualCost).toBeUndefined()
  }
  const expired=buildProfileView({...sample,account:{...sample.account!,expiresAt:4}},5)
  expect(expired.state).toBe('expired');expect(expired.receipts).toEqual([])
 })
 it('does not invent a balance, amounts, or receipt count from absent fields',()=>{
  const blank:WebProfileSnapshot={session:'signed-in',environment:'b-test',account:{signedIn:true,currency:'USD',billingMode:'wallet',requests:0}}
  expect(buildProfileView(blank)).toMatchObject({state:'authorized',requests:0,receiptRead:false})
  expect(buildProfileView(blank).balance).toBeUndefined()
  const other:WebProfileSnapshot={...blank,account:{...blank.account!,currency:'UNKNOWN',balance:'99.9'}}
  expect(buildProfileView(other).balance).toBeUndefined()
  const subscribed:WebProfileSnapshot={...blank,account:{...blank.account!,billingMode:'subscription',balance:null,subscription:{dailyLimit:'10.000',weeklyLimit:null}}}
  expect(buildProfileView(subscribed)).toMatchObject({billingMode:'subscription',subscription:{dailyLimit:'10.000'}})
  expect(buildProfileView(subscribed).balance).toBeUndefined()
 })
 it('preserves exact decimal evidence and validates existing receipts without inferring actual payment',()=>{
  const sample=demoProfileSnapshot(),r=sample.receipts![0]!
  const snapshot:WebProfileSnapshot={...sample,account:{...sample.account!,balance:'-0.00000002345',appActualCost:'12345.123456789012345678'},receipts:[r,r,{...r,operationId:'bogus'}]}
  const view=buildProfileView(snapshot)
  expect(view.balance).toBe('-0.00000002345')
  expect(view.appActualCost).toBe('12345.123456789012345678')
  expect(view.invalidReceipts).toBe(2);expect(view.receipts).toHaveLength(1)
  expect(view.receipts[0]).toMatchObject({prechargedAmount:'0.50',state:'settled'})
  expect(view.receipts[0]).not.toHaveProperty('chargedAmount')
  expect(view.receipts[0]).not.toHaveProperty('refundAmount')
 })
 it('ignores unsafe account/model names and does not project local prompt or error fields',()=>{
  const sample=demoProfileSnapshot(),r=sample.receipts![0]!
  const view=buildProfileView({...sample,account:{...sample.account!,name:'Bearer synthetic-private-test'},receipts:[{...r,model:'https://secret.example/key'}]})
  expect(view.displayName).toBeUndefined();expect(view.receipts[0]?.model).toBe('型号未确认')
  const ws=emptyWorkspace()
  ws.logs=[{id:'local',kind:1,model:'sk-syntheticprivatekey0123',prompt:'private-prompt-never-projected',message:'private-error-never-projected',createdAt:1,updatedAt:2,status:'interrupted'}]
  const tasks=localProfileTasks(ws)
  expect(tasks[0]).toMatchObject({origin:'单次创作记录',model:'型号未确认',status:'中断，结果未知'})
  expect(JSON.stringify(tasks)).not.toContain('private-prompt')
  expect(JSON.stringify(tasks)).not.toContain('private-error')
  expect(JSON.stringify(tasks)).not.toContain('syntheticprivatekey')
  expect(tasks[0]).not.toHaveProperty('amount')
 })
})
