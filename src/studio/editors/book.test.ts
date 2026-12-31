import {it,expect} from 'vitest'
import {readBook,move,blankPage,scenePrompt,exportBook} from './book'

it('keeps cast links, captions, panel order and only embedded raster art',()=>{
 const frame={scene:'山顶',speech:'你好',character:'a',image:'data:image/png;base64,AA=='}
 const b=readBook({title:'起风',characters:[{id:'a',name:'小北',description:'橙衣'},{id:'a'}],
   pages:[{caption:'第一幕',panels:[frame,{character:'missing',image:'https://example.org/a'}]},blankPage()]},true)
 expect(b.characters).toHaveLength(1)
 expect(b.pages[0].panels[1]).toMatchObject({image:'',character:''})
 expect(scenePrompt(b,b.pages[0].panels[0])).toContain('小北，橙衣')
 expect(readBook(JSON.parse(JSON.stringify(b)),true)).toEqual(b)
 expect(move(b.pages,1,-1)[1].caption).toBe('第一幕')
 expect(exportBook(b)).toContain(frame.image)
})
it('limits panel layout and refuses to inject scripts into an exported book',()=>{
 const raw={title:'<script>x</script>',pages:Array(40).fill({panels:Array(7).fill({speech:'</main><script>'})})}
 const b=readBook(raw,false)
 expect(b.pages).toHaveLength(32)
 expect(b.pages[0].panels).toHaveLength(1)
 expect(readBook(raw,true).pages[0].panels).toHaveLength(4)
 expect(exportBook(b)).not.toContain('<script>')
 expect(exportBook(b)).toContain('&lt;script&gt;')
})
it('renders blank drafts and handles deleted characters without invalid references',()=>{
 expect(readBook(null,true).pages[0]).toMatchObject({caption:'',panels:[{scene:'',image:''}]})
 expect(readBook(null,true)).toEqual(readBook(null,true))
 expect(readBook({pages:[{panels:[{character:'missing'}]}]},false).pages[0].panels[0].character).toBe('')
})
