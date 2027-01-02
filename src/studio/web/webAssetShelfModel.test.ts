import {expect,it} from 'vitest'
import {filterShelf,preparePeek} from './webAssetShelfModel'
import type {AssetHead} from './webAssetClient'
const row=(id:string,name:string,mime:string,bytes:number,savedAt:number):AssetHead=>({id,name,mime,bytes,savedAt})
it('filters name/type and orders by bytes/name/date without mutating the private index',()=>{
 const rows=[row('a','画面2.png','image/png',30,1),row('b','脚本.txt','text/plain',90,3),row('c','画面10.png','image/png',40,2)]
 expect(filterShelf(rows,'画面','图片','文件名称').map(x=>x.id)).toEqual(['a','c']);expect(filterShelf(rows,'','全部','最大文件').map(x=>x.id)).toEqual(['b','c','a']);expect(filterShelf(rows,'','视频','最近保存')).toEqual([]);expect(rows.map(x=>x.id)).toEqual(['a','b','c'])
})
it('treats private text as text, slices at Unicode code points, and refuses unsupported media',async()=>{
 const text='<span>自有文字</span>'+'🌿'.repeat(3500),b=new Blob([text]);const p=await preparePeek(row('a','样本.txt','text/plain',b.size,1),b);expect(p.text?.startsWith('<span>')).toBe(true);expect(Array.from(p.text||'')).toHaveLength(2000);expect(p.shortened).toBe(true);expect(p.blob).toBeUndefined();await expect(preparePeek(row('a','bad.html','text/html',b.size,1),b)).rejects.toThrow()
})
