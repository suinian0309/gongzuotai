import {describe,it,expect} from 'vitest'
import {applyProjectArchive,readProjectArchive,exportProjectArchive} from '../ProjectTransfer'
import {emptyWorkspace} from '../workspace'
import {createStudioProject,workflowTemplates} from '../workflows'
import {blankCanvas,type CanvasDraft} from './WebCanvasModel'
import {freshCanvasFromAccount,graphOfCanvasArchive,prepareCanvasProject,validateCanvasProjectArchive} from './WebCanvasProjectArchive'
import {compileCanvasRun,newCanvasRun,executeCanvasRun} from './WebCanvasRun'
const graph=():CanvasDraft=>({...blankCanvas(),title:'原创画布',nodes:[{id:'a',kind:'text',title:'原文',text:'自制文稿',position:{x:10,y:20},width:250,height:180},{id:'b',kind:'text',title:'编辑',text:'本机整理',action:'outline',position:{x:320,y:20},width:250,height:180}],edges:[{id:'e',source:'a',target:'b'}]})
const identity={id:'account-canvas',createdAt:100,updatedAt:100}
describe('dedicated Web account canvas contract',()=>{
 it('defaults to pure structure, optionally includes normal text, never carries a job, and is independently editable after restore',async()=>{
  const d=graph(),minimal=prepareCanvasProject(d,false,identity),exact=prepareCanvasProject(d,true,identity)
  expect(minimal.archive.project.type).toBe('canvas');expect(minimal.archive.project.stages).toEqual([]);expect(minimal.archive.works).toEqual([])
  expect(graphOfCanvasArchive(minimal.archive).nodes[0].text).toBe('')
  expect(graphOfCanvasArchive(exact.archive).nodes[0].text).toBe('自制文稿')
  expect(readProjectArchive(exact.raw)).toEqual(exact.archive)
  const copy=freshCanvasFromAccount(exact.archive)
  expect(copy.nodes[0].id).not.toBe('a');expect(copy.edges[0].source).toBe(copy.nodes[0].id)
  copy.nodes[0].text='恢复后已编辑';expect(graphOfCanvasArchive(exact.archive).nodes[0].text).toBe('自制文稿')
  const p=compileCanvasRun(copy),r=await executeCanvasRun(p,newCanvasRun(p,'copy-run'),new AbortController().signal,{checkpoint:async()=>{},yieldControl:async()=>{}})
  expect(r.steps[1].output).toBe('• 恢复后已编辑\n• 本机整理')
 })
 it('fails closed for image/model nodes, embedded/credential text, suspicious fields, cycle and nonempty project work arrays',()=>{
  const media=graph();media.nodes[0]={...media.nodes[0],kind:'image',image:'not copied'}
  const model=graph();model.nodes[0].action='model'
  for(const d of [media,model])for(const include of [false,true])expect(()=>prepareCanvasProject(d,include,identity)).toThrow(/图片或待授权模型/)
  for(const text of ['api_key: synthetic-secret','https://example.invalid/file','data:image/png;base64,AAA=']){
   const bad=graph();bad.nodes[0].text=text;expect(()=>prepareCanvasProject(bad,true,identity)).toThrow(/疑似凭据/)
  }
  const cyclic=graph();cyclic.edges.push({id:'back',source:'b',target:'a'});expect(()=>prepareCanvasProject(cyclic,true,identity)).toThrow(/循环/)
  const a=prepareCanvasProject(graph(),true,identity).archive
  for(const bad of [{...a,works:[{}]},{...a,excludedJobs:1},{...a,project:{...a.project,stages:[{}]}},
   {...a,project:{...a.project,document:{...a.project.document,schema:2}}},{...a,project:{...a.project,document:{...a.project.document,authorization:'fixture'}}}])expect(()=>validateCanvasProjectArchive(bad)).toThrow()
 })
 it('keeps all seven earlier project types and rejects canvas in ordinary workspace restore',()=>{
  for(const t of workflowTemplates){const p=createStudioProject(t.type,'合成工坊'),a=readProjectArchive(exportProjectArchive({...emptyWorkspace(),projects:[p]},p.id));expect(a.project.type).toBe(t.type);expect(applyProjectArchive(emptyWorkspace(),a,'copy').receipt?.project.type).toBe(t.type)}
  const a=prepareCanvasProject(graph(),true,identity).archive
  expect(()=>applyProjectArchive(emptyWorkspace(),a,'copy')).toThrow(/Web 无限画布/)
 })
})
