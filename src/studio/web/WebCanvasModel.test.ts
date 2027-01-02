import {describe,expect,it} from 'vitest'
import {blankCanvas,canvasByteLimit,canConnect,decodeCanvas,parseCanvas,serializeCanvas,type CanvasDraftNode} from './WebCanvasModel'
import {computeNodeAlignment} from './vendor/infinite-canvas/alignment-guides'
import {fitNodeSize} from './vendor/infinite-canvas/canvas-node-size'
function node(id:string,x=0):CanvasDraftNode{return {id,kind:'text',title:'合成节点',text:'原创策划文字',position:{x,y:20},width:250,height:180}}
describe('portable canvas draft',()=>{
 it('round trips editable content, connection graph and viewport only',()=>{
  const doc={...blankCanvas(),title:'测试画布',nodes:[node('a'),node('b',300)],edges:[{id:'e',source:'a',target:'b'}],viewport:{x:40,y:20,zoom:1.2}}
  expect(parseCanvas(serializeCanvas(doc))).toEqual(doc)
  expect(canConnect(doc,'a','b')).toBe(false);expect(canConnect(doc,'b','a')).toBe(true)
  expect(canConnect(doc,'x','a')).toBe(false);expect(canConnect(doc,'a','a')).toBe(false)
 })
 it('does not accept external media, unsupported fields or dangling graph edges',()=>{
  const doc={...blankCanvas(),nodes:[node('a')]}
  expect(()=>decodeCanvas({...doc,apiKey:'synthetic label'})).toThrow()
  expect(()=>decodeCanvas({...doc,nodes:[{...node('a'),kind:'image',image:'https://example.invalid/picture.png'}]})).toThrow('本地')
  expect(()=>decodeCanvas({...doc,nodes:[{...node('a'),kind:'image',image:'data:image/svg+xml;base64,QQ=='}]})).toThrow('本地')
  expect(()=>decodeCanvas({...doc,edges:[{id:'e',source:'a',target:'missing'}]})).toThrow('缺失')
  expect(()=>decodeCanvas({...doc,nodes:[node('a'),node('a')]})).toThrow('重复')
  expect(()=>decodeCanvas({...doc,viewport:{x:0,y:0,zoom:10}})).toThrow('缩放')
  expect(()=>parseCanvas(' '.repeat(canvasByteLimit+1))).toThrow('8 MiB')
 })
 it('accepts validated local raster and rejects bad signatures; text remains inert data',()=>{
  const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvGyAAAAABJRU5ErkJggg=='
  const doc={...blankCanvas(),nodes:[{...node('img'),kind:'image' as const,image}]}
  expect(parseCanvas(serializeCanvas(doc)).nodes[0].image).toBe(image)
  expect(()=>decodeCanvas({...doc,nodes:[{...doc.nodes[0],image:'data:image/png;base64,YmFkLWltYWdl'}]})).toThrow()
  expect(decodeCanvas({...blankCanvas(),nodes:[{...node('text'),text:'文字示例 <b>保持原样</b>'}]}).nodes[0].text).toContain('<b>')
 })
 it('actually reuses upstream snap and size algorithms',()=>{
  const moving=node('a',0),target=node('b',300),initial=new Map([['a',{x:0,y:20}]])
  const snap=computeNodeAlignment([moving,target],initial,46,0,1)
  expect(snap.dx).toBe(50);expect(snap.guides.length).toBeGreaterThan(0)
  expect(computeNodeAlignment([moving,target],initial,46,0,1,true).dx).toBe(46)
  expect(fitNodeSize(1000,500,360,220)).toEqual({width:360,height:180})
 })
})