import {describe,it,expect} from 'vitest'
import {blankCanvas,type CanvasDraft,type CanvasDraftNode} from './WebCanvasModel'
import {prepareCanvasTemplate,parseCanvasTemplate,serializeCanvasTemplate,applyCanvasTemplate,canvasFromTemplate,type CanvasTemplate} from './WebCanvasTemplates'
import {compileCanvasRun,executeCanvasRun,newCanvasRun} from './WebCanvasRun'
const node=(id:string,text='',patch:Partial<CanvasDraftNode>={}):CanvasDraftNode=>({id,kind:'text',title:id,text,position:{x:40,y:20},width:260,height:180,...patch})
const graph=(nodes:CanvasDraftNode[],pairs:[string,string][]=[]):CanvasDraft=>({...blankCanvas(),nodes,edges:pairs.map(([source,target],i)=>({id:'edge'+i,source,target}))})
describe('portable, versioned canvas recipe content',()=>{
 it('defaults to structure; excludes image bytes and model prompts even with text opt-in',()=>{
  const doc=graph([node('text','自有正文'),node('image','本机素材描述',{kind:'image',image:'DO_NOT_COPY_IMAGE_BYTES'}),node('model','DO_NOT_COPY_PROVIDER_PROMPT',{action:'model'}),node('outline','整理说明',{action:'outline',position:{x:340,y:20}})],[['text','image'],['image','model'],['text','outline']])
  const minimal=prepareCanvasTemplate(doc,{name:'常用模板',includeText:false})
  expect(minimal.recipe.document.nodes.map(n=>n.text)).toEqual(['','','',''])
  expect(minimal.imagesExcluded).toBe(1);expect(minimal.modelsEmptied).toBe(1)
  const opted=prepareCanvasTemplate(doc,{name:'常用模板',includeText:true})
  expect(opted.recipe.document.nodes.map(n=>n.text)).toEqual(['自有正文','本机素材描述','','整理说明'])
  expect(opted.recipe.document.nodes.every(n=>n.kind==='text')).toBe(true)
  const raw=serializeCanvasTemplate(opted.recipe)
  expect(raw).not.toContain('DO_NOT_COPY')
  expect(parseCanvasTemplate(raw)).toEqual(opted.recipe)
  expect(doc.nodes[1].image).toBe('DO_NOT_COPY_IMAGE_BYTES')
 })
 it('takes only explicitly selected nodes and internal dependencies',()=>{
  const doc=graph([node('a','a'),node('b','b'),node('c','c')],[['a','b'],['b','c']])
  const p=prepareCanvasTemplate(doc,{name:'局部',includeText:true,selectedIds:['b','c']}).recipe
  expect(p.document.nodes.map(n=>n.id)).toEqual(['b','c'])
  expect(p.document.edges.map(e=>[e.source,e.target])).toEqual([['b','c']])
  expect(()=>prepareCanvasTemplate(doc,{name:'坏选择',includeText:true,selectedIds:['missing']})).toThrow(/有效/)
 })
 it('rejects unknown fields, credentials, imported media, nonempty model prompts, cycles and excessive text',()=>{
  const recipe=prepareCanvasTemplate(graph([node('a','x')]),{name:'模板',includeText:true}).recipe
  const malformed=[{...recipe,providerJobId:'no'}, {...recipe,document:{...recipe.document,nodes:[node('a','x',{kind:'image',image:'data:image/png;base64,AA=='})]}},
   {...recipe,document:{...recipe.document,nodes:[node('a','model prompt',{action:'model'})]}},
   {...recipe,document:{...recipe.document,nodes:[node('a','api_key: synthetic-secret-value')]}}]
  for(const item of malformed)expect(()=>parseCanvasTemplate(JSON.stringify(item))).toThrow()
  expect(()=>prepareCanvasTemplate(graph([node('a'),node('b')],[['a','b'],['b','a']]),{name:'环',includeText:false})).toThrow(/循环/)
  expect(()=>prepareCanvasTemplate(graph(Array.from({length:20},(_,i)=>node('n'+i,'x'.repeat(32768)))),{name:'过大模板',includeText:true})).toThrow(/512 KiB/)
 })
 it('assigns fresh node/edge IDs on every application and leaves both source and current graph intact',async()=>{
  const doc=graph([node('a','第一行'),node('b','第二行',{action:'outline',position:{x:340,y:20}})],[['a','b']])
  const recipe=prepareCanvasTemplate(doc,{name:'可运行模板',includeText:true}).recipe
  const first=applyCanvasTemplate(doc,recipe),second=applyCanvasTemplate(first,recipe)
  expect(second.nodes).toHaveLength(6);expect(second.edges).toHaveLength(3)
  expect(new Set(second.nodes.map(n=>n.id)).size).toBe(6)
  expect(new Set(second.edges.map(e=>e.id)).size).toBe(3)
  expect(doc.nodes).toHaveLength(2)
  expect(second.edges[2].source).toBe(second.nodes[4].id);expect(second.edges[2].target).toBe(second.nodes[5].id)
  const fresh=canvasFromTemplate(recipe)
  expect(fresh.nodes[0].id).not.toBe('a');expect(fresh.title).toBe('可运行模板')
  const plan=compileCanvasRun(fresh),row=await executeCanvasRun(plan,newCanvasRun(plan,'recipe-test'),new AbortController().signal,{checkpoint:async()=>{},yieldControl:async()=>{}})
  expect(row.steps[1].output).toBe('• 第一行\n• 第二行')
  const poisoned={...recipe,document:{...recipe.document,unknown:'not allowed'}} as CanvasTemplate
  expect(()=>applyCanvasTemplate(doc,poisoned)).toThrow()
 })
})
