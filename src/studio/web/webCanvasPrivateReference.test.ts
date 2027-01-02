import {describe,it,expect} from 'vitest'
import {checkPrivateImageBlob,missingPrivateBindings,privateChoices,privatePlaceholderText,privatePlaceholderTitle,reconcilePrivateBindings,validatePrivateHead,type PrivateBinding} from './webCanvasPrivateReference'
import type {AssetDir,AssetHead} from './webAssetClient'
import {blankCanvas,parseCanvas,serializeCanvas} from './WebCanvasModel'
import {prepareCanvasProject,validateCanvasProjectArchive} from './WebCanvasProjectArchive'
import {prepareCanvasTemplate,serializeCanvasTemplate} from './WebCanvasTemplates'
const A='11111111-2222-4333-8444-555555555555',B='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const head:AssetHead={id:A,name:'private-original.png',mime:'image/png',bytes:12,savedAt:1}
const other:AssetHead={id:B,name:'other-private.png',mime:'image/png',bytes:12,savedAt:1}
const dir=(context:string,assets:AssetHead[]):AssetDir=>({context,assets,canWrite:true,used:assets.reduce((a,x)=>a+x.bytes,0),capacity:1000,maxFiles:10,fileLimit:16*1024*1024})
const owned=dir(A,[head]),foreign=dir(B,[other]),linked:PrivateBinding={nodeId:'node',state:'linked',head}
describe('transient private canvas link safety, account v1 unchanged',()=>{
 it('accepts only exact current directory metadata and never crosses context or changes type',()=>{
  expect(privateChoices(dir(A,[head,{...other,mime:'text/plain',name:'text.txt'}]))).toEqual([head])
  expect(validatePrivateHead(owned,owned,head)).toBe(head)
  expect(()=>validatePrivateHead(owned,foreign,head)).toThrow(/会话/)
  for(const changed of [dir(A,[]),dir(A,[{...head,bytes:14}]),dir(A,[{...head,mime:'image/jpeg',name:'changed.jpg'}])])expect(()=>validatePrivateHead(owned,changed,head)).toThrow(/缺失/)
  expect(()=>validatePrivateHead(owned,dir(A,[other]),other)).toThrow()
 })
 it('missing references lose all metadata and cannot revive after a new directory is read',()=>{
  const cleared=reconcilePrivateBindings([linked],A,dir(A,[]))
  expect(cleared).toEqual([{nodeId:'node',state:'missing'}]);expect(JSON.stringify(cleared)).not.toContain(A)
  expect(reconcilePrivateBindings(cleared,A,owned)).toEqual(cleared)
  expect(reconcilePrivateBindings([linked],A,foreign)).toEqual(cleared)
  expect(missingPrivateBindings([linked])).toEqual(cleared)
 })
 it('checks actual raster metadata and bytes before a bounded local preview',async()=>{
  const png=new Blob([Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0])])
  await expect(checkPrivateImageBlob(head,png)).resolves.toBeUndefined()
  await expect(checkPrivateImageBlob({...head,mime:'image/jpeg'},png)).rejects.toThrow(/类型/)
  await expect(checkPrivateImageBlob(head,new Blob(['wrong'] ))).rejects.toThrow(/大小/)
  await expect(checkPrivateImageBlob({...head,bytes:5*1024*1024},png)).rejects.toThrow(/4 MiB/)
 })
 it('only persists generic text placeholder; v1 account graph and template cannot carry a proposed asset reference or v2 document',()=>{
  const d={...blankCanvas(),title:'说明图',nodes:[{id:'node',kind:'text' as const,title:privatePlaceholderTitle,text:privatePlaceholderText,position:{x:0,y:0},width:320,height:315}],edges:[]}
  const raw=serializeCanvas(d),template=serializeCanvasTemplate(prepareCanvasTemplate(d,{name:'文字占位',includeText:true}).recipe)
  for(const v of [raw,template])for(const privateId of [A,head.name,'blob:'])expect(v).not.toContain(privateId)
  expect(parseCanvas(raw).nodes[0].kind).toBe('text')
  const a=prepareCanvasProject(d,true,{id:'local-text',createdAt:1,updatedAt:1}).archive
  expect(a.project.type).toBe('canvas')
  for(const invalid of [{...a,project:{...a.project,document:{...a.project.document,schema:2}}},{...a,project:{...a.project,document:{kind:'canvas',schema:1,graph:{...d,nodes:[{...d.nodes[0],assetId:A}]}}}}])
   expect(()=>validateCanvasProjectArchive(invalid)).toThrow()
 })
})
