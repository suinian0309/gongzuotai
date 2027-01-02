import {describe,expect,it} from 'vitest'
import {blankCanvas,type CanvasDraftNode} from './WebCanvasModel'
import {appendCanvasTemplate,canvasToPrompt,layoutCanvasDraft,recordCanvasHistory,searchCanvasNodes,stepCanvasHistory,type CanvasHistory} from './WebCanvasTools'
const node=(id:string,x=0,text='文字'):CanvasDraftNode=>({id,kind:'text',title:id,text,position:{x,y:0},width:230,height:180})
describe('canvas workbench tools',()=>{
 it('steps immutable undo and redo snapshots without changing saved content',()=>{
  const initial={...blankCanvas(),nodes:[node('a')]},changed={...initial,nodes:[node('a',20,'后来编辑')]},next={...changed,nodes:[...changed.nodes,node('b',100)]}
  let history:CanvasHistory={past:[],future:[]}
  history=recordCanvasHistory(history,initial);history=recordCanvasHistory(history,changed)
  const undo=stepCanvasHistory(history,next,'undo');expect(undo.document).toBe(changed);expect(undo.history.future).toEqual([next])
  const redo=stepCanvasHistory(undo.history,changed,'redo');expect(redo.document).toBe(next);expect(redo.history.past).toEqual([initial,changed])
  const newEdit=recordCanvasHistory(undo.history,changed);expect(newEdit.future).toEqual([])
  for(let i=0;i<26;i++)history=recordCanvasHistory(history,{...initial,title:String(i)})
  expect(history.past).toHaveLength(20);expect(initial.nodes[0].position.x).toBe(0)
 })
 it('lays out dependencies before children, preserves all IDs, text and edges',()=>{
  const original={...blankCanvas(),nodes:[node('c'),node('a'),node('b')],edges:[{id:'e1',source:'a',target:'b'},{id:'e2',source:'b',target:'c'}]}
  const result=layoutCanvasDraft(original)
  expect(result.unresolved).toBe(0)
  const [c,a,b]=result.document.nodes;expect(a.position.x).toBeLessThan(b.position.x);expect(b.position.x).toBeLessThan(c.position.x)
  expect(result.document.edges).toBe(original.edges);expect(original.nodes[0].position.x).toBe(0)
  const cycle=layoutCanvasDraft({...original,edges:[...original.edges,{id:'loop',source:'c',target:'a'}]})
  expect(cycle.unresolved).toBe(3);expect(cycle.document.edges).toHaveLength(3)
 })
 it('appends original templates without overwriting existing nodes or creating hidden tasks',()=>{
  const doc={...blankCanvas(),nodes:[node('existing',30,'手工草稿')]}
  const next=appendCanvasTemplate(doc,'video')
  expect(next.nodes[0]).toBe(doc.nodes[0]);expect(next.nodes).toHaveLength(5);expect(next.edges).toHaveLength(4)
  expect(new Set(next.nodes.map(n=>n.id)).size).toBe(5);expect(next.nodes.every(n=>n.kind==='text')).toBe(true)
  expect(()=>appendCanvasTemplate({...doc,nodes:Array.from({length:80},(_,i)=>node('n'+i))},'creative')).toThrow('容量')
 })
 it('finds text across line breaks and produces editable deterministic prompt only',()=>{
  const png='data:image/png;base64,onlyEmbeddedBytes'
  const doc={...blankCanvas(),nodes:[node('a',30,'KEY\nWord'),{...node('b',40,'图片描述'),kind:'image' as const,image:png}],edges:[{id:'e',source:'a',target:'b'}]}
  expect(searchCanvasNodes(doc,'keyword').map(n=>n.id)).toEqual(['a']);expect(searchCanvasNodes(doc,'onlyEmbeddedBytes')).toHaveLength(0)
  const prompt=canvasToPrompt(doc);expect(prompt).toContain('步骤 1 → 步骤 2');expect(prompt).toContain('KEY\nWord');expect(prompt).not.toContain(png);expect(prompt).toContain('未附图片')
  const single=canvasToPrompt(doc,['a']);expect(single).not.toContain('图片描述');expect(single).not.toContain('步骤 1 →')
  expect(()=>canvasToPrompt({...doc,nodes:[node('huge',0,'x'.repeat(32768))],edges:[]})).toThrow('超')
 })
})