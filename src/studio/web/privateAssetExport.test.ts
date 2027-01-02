import {it,expect} from 'vitest'
import {exportPlan,exportSelected} from './privateAssetExport'
import type {AssetHead} from './webAssetClient'
const h=(id:string,name='自有文本.txt',bytes=4):AssetHead=>({id,name,mime:'text/plain',bytes,savedAt:1})
it('uses numbered paths, preserves duplicate display names, and rejects invalid or oversized selections before content reads',()=>{
 const a=h('a'),b=h('b');expect(exportPlan([a,b]).items.map(x=>x.path)).toEqual(['files/01.txt','files/02.txt'])
 expect(()=>exportPlan([])).toThrow();expect(()=>exportPlan([a,a])).toThrow();expect(()=>exportPlan([h('a','../private.txt')])).toThrow()
 expect(()=>exportPlan([h('a','a.txt',16*1024*1024),h('b','b.txt',12*1024*1024)])).toThrow();expect(()=>exportPlan(Array.from({length:9},(_,i)=>h(String(i))))).toThrow()
})
it('does not return a partial archive after an interrupted or inconsistent source',async()=>{
 let reads=0,active=true;await expect(exportSelected([h('a'),h('b')],async()=>{reads++;active=false;return new Blob(['file'])},()=>active)).rejects.toThrow();expect(reads).toBe(1)
 await expect(exportSelected([h('a')],async()=>new Blob(['short']),()=>true)).rejects.toThrow()
 const zip=await exportSelected([h('a')],async()=>new Blob(['file']),()=>true);expect(zip.type).toBe('application/zip');expect(new DataView(await zip.slice(0,4).arrayBuffer()).getUint32(0,true)).toBe(0x04034b50)
})
