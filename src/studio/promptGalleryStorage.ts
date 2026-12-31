import {normalizeGalleryEntries,type GalleryEntry} from './promptGalleryData'
export interface GalleryPreferences {favorites:string[];recent:string[]}
export const EMPTY_GALLERY_PREFERENCES:GalleryPreferences={favorites:[],recent:[]}
function validKeys(value:unknown,limit:number):string[]{
  return Array.isArray(value)?[...new Set(value.filter((x):x is string=>typeof x==='string'&&x.length<=160&&/^(prompts|gpt-image-2|prompt-gallery):/.test(x)))].slice(0,limit):[]
}
export function normalizeGalleryPreferences(value:unknown):GalleryPreferences{
  const x=value&&typeof value==='object'?value as Partial<GalleryPreferences>:{}
  return {favorites:validKeys(x.favorites,30000),recent:validKeys(x.recent,100)}
}
export function toggleGalleryFavorite(value:GalleryPreferences,key:string):GalleryPreferences{
  const favorites=value.favorites.includes(key)?value.favorites.filter(k=>k!==key):[key,...value.favorites]
  return normalizeGalleryPreferences({...value,favorites})
}
export function recordGalleryRecent(value:GalleryPreferences,key:string):GalleryPreferences{
  return normalizeGalleryPreferences({...value,recent:[key,...value.recent.filter(k=>k!==key)]})
}
let dbPromise:Promise<IDBDatabase>|undefined
function db():Promise<IDBDatabase>{
  if(!dbPromise)dbPromise=new Promise<IDBDatabase>((resolve,reject)=>{
    if(typeof indexedDB==='undefined'){reject(Error('当前客户端不支持提示词库离线缓存'));return}
    const req=indexedDB.open('kejicode-studio-gallery',1)
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('gallery'))req.result.createObjectStore('gallery')}
    req.onerror=()=>reject(req.error??Error('打开提示词库缓存失败'))
    req.onblocked=()=>reject(Error('提示词库缓存暂不可用'))
    req.onsuccess=()=>resolve(req.result)
  }).catch(e=>{dbPromise=undefined;throw e})
  return dbPromise!
}
async function read(key:string):Promise<unknown>{
  const d=await db()
  return new Promise((resolve,reject)=>{
    const tx=d.transaction('gallery','readonly'),req=tx.objectStore('gallery').get(key)
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error??Error('读取提示词库缓存失败'))
  })
}
let pending=Promise.resolve()
function write(key:string,value:unknown):Promise<void>{
  const save=async()=>{
    const d=await db()
    await new Promise<void>((resolve,reject)=>{
      const tx=d.transaction('gallery','readwrite')
      tx.oncomplete=()=>resolve()
      tx.onerror=()=>reject(tx.error??Error('保存提示词库缓存失败'))
      tx.onabort=()=>reject(tx.error??Error('保存提示词库缓存中断'))
      tx.objectStore('gallery').put(value,key)
    })
  }
  pending=pending.catch(()=>{}).then(save);return pending
}
export async function loadGalleryLocal():Promise<{entries:GalleryEntry[];preferences:GalleryPreferences}>{
  const [raw,preferences]=await Promise.all([read('imports'),read('preferences')])
  const entries=raw===undefined?[]:normalizeGalleryEntries(raw,'prompt-gallery',true).entries
  return {entries,preferences:normalizeGalleryPreferences(preferences)}
}
export function saveGalleryImports(entries:GalleryEntry[]):Promise<void>{
  // Store only normalized text/metadata from the user's own import, never remote images, API keys or arbitrary object properties.
  return write('imports',normalizeGalleryEntries(entries,'prompt-gallery',true).entries)
}
export function saveGalleryPreferences(value:GalleryPreferences):Promise<void>{return write('preferences',normalizeGalleryPreferences(value))}
