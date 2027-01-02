import {describe,expect,it} from 'vitest'
import {createStudioProject} from '../workflows'
import {addSources,claimRow,dropRow,editRow,normalizeRows,sourceExists,sources} from './webMediaBatch'
import {emptyWorkspace} from '../workspace'
const stageProject=()=>createStudioProject('graphic','本机原创图文')
describe('isolated batch draft journal',()=>{
 it('reads real media stages, de-duplicates selected sources and excludes external references',()=>{
  const p=stageProject(),items=sources(p)
  expect(items.map(s=>s.stageId)).toEqual(['cover','page'])
  const rows=addSources([],items)
  expect(addSources(rows,items)).toEqual(rows)
  expect(rows.every(r=>!r.operationId&&r.mediaKind==='image'&&r.groupId===0)).toBe(true)
  p.stages[2]!.prompt='https://fixture.invalid/source'
  expect(sources(p)[0]!.prompt).toBe('')
 })
 it('creates rows from exact authored pages without reading picture bytes, and rejects deleted source',()=>{
  const p=stageProject()
  p.document={kind:'graphic',version:1,pages:[{id:'a',layout:'cover',title:'原创标题',subtitle:'第一段',body:'第一页',image:'data:image/png;base64,UNUSED'},{id:'b',layout:'feature',title:'第二页',subtitle:'',body:'内容',image:'不读取'}]}
  const items=sources(p);expect(items.map(x=>[x.sourceId,x.stageId])).toEqual([['a','cover'],['b','page']]);expect(JSON.stringify(items)).not.toMatch(/UNUSED|不读取|data:image/)
  expect(sourceExists({...emptyWorkspace(),projects:[p]},items[1]!)).toBe(true)
  p.document={...p.document,pages:[(p.document.pages as unknown[])[0]]};expect(sourceExists({...emptyWorkspace(),projects:[p]},items[1]!)).toBe(false)
 })
 it('atomic claim uses exact reviewed revision and fields, drops confirmed prompt, never reclaims or removes the original',()=>{
  const a=addSources([],sources(stageProject())),row=a[0]!
  const drafted=editRow(a,row,{prompt:'原创测试',groupId:7,scenario:'success'}),d=drafted[0]!,op=crypto.randomUUID()
  expect(()=>claimRow(drafted,{...d,prompt:'另一段文字'},op)).toThrow()
  const claimed=claimRow(drafted,d,op)
  expect(claimed[0]).toMatchObject({operationId:op,prompt:'',groupId:7,revision:2})
  expect(()=>claimRow(claimed,d,crypto.randomUUID())).toThrow()
  expect(()=>dropRow(claimed,claimed[0]!)).toThrow()
  expect(dropRow(claimed,claimed[1]!).length).toBe(1)
  expect(normalizeRows(claimed)).toEqual(claimed)
  expect(()=>normalizeRows([...claimed,claimed[0]])).toThrow()
 })
 it('fails closed on malformed persisted records and refuses adding beyond bounded capacity',()=>{
  const rows=addSources([],sources(stageProject()))
  expect(()=>normalizeRows([{...rows[0],operationId:'new-untrusted'}])).toThrow()
  const all=Array.from({length:11},()=>sources(stageProject())).flat()
  expect(()=>addSources([],all)).toThrow(/最多 20/)
 })
})
