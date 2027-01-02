import {describe,it,expect,vi} from 'vitest'
import {appendDialogue,blankDialogue,dialogueContext,editDialogue,normalizeDialogue,synthesizeDialogue} from './webDialogue'
const ctx={context:'11111111-2222-4333-8444-555555555555',expiresAt:Date.now()+60000}
const user={role:'user',text:'第一轮纸片'} as const
const assistant={role:'assistant',source:'manual',text:'已核实资料',creatorDraft:'一束自然光',directorScript:'画面：纸灯。'} as const
const doc=appendDialogue(appendDialogue(blankDialogue(),user),assistant)
describe('dialogue editing/storage',()=>{
 it('holds multiple editable rounds and rejects hidden fields, stale roles, overlong items',()=>{
  const d=appendDialogue(doc,{role:'user',text:'第二轮'});expect(normalizeDialogue(JSON.parse(JSON.stringify(d)))).toEqual(d)
  expect(editDialogue(d,0,{role:'user',text:'新需求'}).turns.map(t=>t.text)).toEqual(['新需求'])
  for(const v of [{...d,token:'private'},{...d,turns:[assistant]},{...d,turns:[{...user,text:'字'.repeat(2501)}]},{...d,turns:[{...user,task:'not allowed'}]}])expect(()=>normalizeDialogue(v)).toThrow()
 })
 it('requires explicit alternating order, permits manual assistant structure but no fake other source',()=>{
  expect(()=>appendDialogue(doc,assistant)).toThrow()
  expect(()=>normalizeDialogue({...doc,turns:[user,{...assistant,source:'real-model'}]})).toThrow()
  expect(editDialogue(doc,1,{...assistant,directorScript:'画面：人工改稿。'}).turns[1]).toMatchObject({directorScript:'画面：人工改稿。'})
 })
})
describe('local-only strict result shape and cancel behavior',()=>{
 it('status default is unavailable and no ordinary Key path is attempted',async()=>{
  const f=vi.fn(async(_path:string)=>new Response(JSON.stringify({version:1,state:'unavailable'}),{status:501,headers:{'Content-Type':'application/json'}}));vi.stubGlobal('fetch',f)
  try{await expect(dialogueContext(new AbortController().signal)).rejects.toMatchObject({state:'unavailable'});expect(f.mock.calls[0]?.[0]).toBe('/studio/api/dialogue/status')}finally{vi.unstubAllGlobals()}
 })
 it('reply sends only visible roles/text and rejects malformed billing or stale context fields',async()=>{
  const d=appendDialogue(doc,{role:'user',text:'继续'});let sent:any
  vi.stubGlobal('fetch',vi.fn(async(path,init)=>{expect(path).toBe('/studio/api/dialogue/reply');sent=JSON.parse(init.body);const base={version:1,state:'ok',kind:'synthetic-local',context:ctx.context,requestId:sent.requestId,text:'合成回复',creatorDraft:'草稿',directorScript:'画面：纸片。'};return new Response(JSON.stringify(base),{headers:{'Content-Type':'application/json'}})}))
  try{const t=await synthesizeDialogue(d,ctx,new AbortController().signal);expect(t).toMatchObject({role:'assistant',source:'synthetic-local'});expect(sent.turns).toEqual(d.turns.map(t=>({role:t.role,text:t.text})));expect(sent.turns[1]).not.toHaveProperty('directorScript')}finally{vi.unstubAllGlobals()}
  vi.stubGlobal('fetch',vi.fn(async(_,init)=>new Response(JSON.stringify({version:1,state:'ok',kind:'synthetic-local',context:ctx.context,requestId:JSON.parse(init.body).requestId,text:'合成',creatorDraft:'草稿',directorScript:'分镜',actualCost:0}),{headers:{'Content-Type':'application/json'}})))
  try{await expect(synthesizeDialogue(d,ctx,new AbortController().signal)).rejects.toMatchObject({state:'invalid-response'})}finally{vi.unstubAllGlobals()}
 })
 it('cancelled context causes no send; do not infer success after abort',async()=>{
  const f=vi.fn();vi.stubGlobal('fetch',f)
  try{const c=new AbortController();c.abort();await expect(synthesizeDialogue(appendDialogue(blankDialogue(),user),ctx,c.signal)).rejects.toMatchObject({state:'aborted'});expect(f).not.toHaveBeenCalled()}finally{vi.unstubAllGlobals()}
 })
})
