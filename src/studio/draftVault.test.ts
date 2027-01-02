import {describe,expect,it} from 'vitest'
import {draftTTL,maxDraftChars,maxDraftCopies,writeDraft,listDrafts,getDraft,deleteDraft,isExpiredDraft,removeOwnDraft,type DraftCopy} from './draftVault'
function memory(){
 const m=new Map<string,string>()
 return {m,get length(){return m.size},key:(i:number)=>Array.from(m.keys())[i]??null,getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v)},removeItem:(k:string)=>{m.delete(k)}}
}
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`
const draft=(n=2,owner=1,text='合成正文'):DraftCopy=>({schema:1,owner:id(owner),id:id(n),text,savedAt:100})
describe('local draft vault',()=>{
 it('stores only writing text and minimal metadata; independent scopes and IDs',()=>{
  const s=memory(),value={...draft(),apiKey:'fake',account:{name:'not retained'}}
  expect(writeDraft(s,'device',value)).toBe('saved')
  const raw=[...s.m.values()][0]
  expect(raw).not.toContain('apiKey');expect(raw).not.toContain('account')
  expect(listDrafts(s,'other').entries).toEqual([])
  expect(writeDraft(s,'device',draft(4,3,'另一窗口'))).toBe('saved')
  expect(listDrafts(s,'device').entries.map(x=>x.text)).toEqual(['合成正文','另一窗口'])
 })
 it('preserves old copy on full, oversized body, blank body or failed write',()=>{
  const s=memory();writeDraft(s,'device',draft())
  expect(writeDraft(s,'device',draft(2,1,'x'.repeat(maxDraftChars+1)))).toBe('oversize')
  expect(()=>writeDraft(s,'device',draft(2,1,'   '))).toThrow()
  const failed={...s,setItem(){throw Error('quota')}}
  expect(()=>writeDraft(failed,'device',draft(2,1,'new'))).toThrow()
  for(let i=3;i<maxDraftCopies+2;i++) expect(writeDraft(s,'device',draft(i))).toBe('saved')
  expect(writeDraft(s,'device',draft(maxDraftCopies+2))).toBe('full')
  expect(getDraft(s,'device',id(2))?.text).toBe('合成正文')
 })
 it('expires inactive copies on declared date; refuses stale compare-and-delete and foreign owner',()=>{
  const s=memory(),old=draft();writeDraft(s,'device',old)
  expect(isExpiredDraft(old,old.savedAt+draftTTL-1)).toBe(false)
  expect(isExpiredDraft(old,old.savedAt+draftTTL)).toBe(true)
  expect(removeOwnDraft(s,'device',old.id,id(6))).toBe(false)
  writeDraft(s,'device',{...old,savedAt:101,text:'更新'})
  expect(deleteDraft(s,'device',old)).toBe(false)
  expect(getDraft(s,'device',old.id)?.text).toBe('更新')
  expect(removeOwnDraft(s,'device',old.id,old.owner)).toBe(true)
  expect(getDraft(s,'device',old.id)).toBeNull()
 })
 it('bounds malformed data and fails closed on invalid scope or blocked storage',()=>{
  const s=memory();writeDraft(s,'device',draft())
  const k=[...s.m.keys()][0];s.m.set(k,'{"text":"junk"}')
  expect(listDrafts(s,'device')).toEqual({used:1,entries:[]})
  expect(()=>listDrafts(s,'device:other')).toThrow()
  expect(()=>listDrafts({...s,get length():number{throw Error('denied')}},'device')).toThrow()
 })
})
