// Device-local writing recovery. This is not a work, account token or synced document.
export const draftTTL=7*24*60*60*1000
export const maxDraftChars=250_000
export const maxDraftCopies=8
const root='kejicode.studio.writing.recovery.v1:'
export const validDraftScope=(s:unknown):s is string=>typeof s==='string'&&/^[A-Za-z0-9._-]{1,80}$/.test(s)
export const validDraftID=(s:unknown):s is string=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s)
export type DraftCopy={schema:1;id:string;owner:string;savedAt:number;text:string}
type StorageLike=Pick<Storage,'length'|'key'|'getItem'|'setItem'|'removeItem'>
export const draftLock=(scope:string,owner:string)=>root+'lock:'+scope+':'+owner
function prefix(scope:string){if(!validDraftScope(scope))throw Error('invalid scope');return root+'copy:'+scope+':'}
function qualified(scope:string,id:string){if(!validDraftID(id))throw Error('invalid record id');return prefix(scope)+id}
function copyRecord(raw:string|null,id:string){
 if(!raw||raw.length>maxDraftChars*6+512)return null
 try{
  const v=JSON.parse(raw) as Partial<DraftCopy>|null
  if(!v||v.schema!==1||v.id!==id||!validDraftID(v.owner)||!Number.isSafeInteger(v.savedAt)||v.savedAt!<=0||typeof v.text!=='string'||v.text.length>maxDraftChars||!v.text.trim())return null
  return {schema:1,id,owner:v.owner,savedAt:v.savedAt!,text:v.text} satisfies DraftCopy
 }catch{return null}
}
// The parser projects ONLY body and retention metadata. Scope is an isolated local
// namespace supplied by the trusted caller, not guessed from a username.
export function listDrafts(storage:StorageLike,scope:string){
 const p=prefix(scope),entries:DraftCopy[]=[]
 let used=0
 for(let i=0;i<storage.length;i++){
   const k=storage.key(i)
   if(!k?.startsWith(p))continue
   used++
   const id=k.slice(p.length)
   if(validDraftID(id)){const v=copyRecord(storage.getItem(k),id);if(v)entries.push(v)}
 }
 return {used,entries}
}
export function writeDraft(storage:StorageLike,scope:string,copy:DraftCopy){
 if(!validDraftID(copy.id)||!validDraftID(copy.owner)||copy.schema!==1||!Number.isSafeInteger(copy.savedAt)||copy.savedAt<=0||typeof copy.text!=='string'||!copy.text.trim())throw Error('invalid draft')
 if(copy.text.length>maxDraftChars)return 'oversize' as const
 const k=qualified(scope,copy.id)
 if(storage.getItem(k)===null&&listDrafts(storage,scope).used>=maxDraftCopies)return 'full' as const
 // Explicit projection: spreading input could accidentally persist account/session fields.
 storage.setItem(k,JSON.stringify({schema:1,id:copy.id,owner:copy.owner,savedAt:copy.savedAt,text:copy.text}))
 return 'saved' as const
}
export function getDraft(storage:StorageLike,scope:string,id:string){return copyRecord(storage.getItem(qualified(scope,id)),id)}
export function deleteDraft(storage:StorageLike,scope:string,expected:DraftCopy){
 const copy=getDraft(storage,scope,expected.id)
 if(!copy||copy.owner!==expected.owner||copy.savedAt!==expected.savedAt||copy.text!==expected.text)return false
 storage.removeItem(qualified(scope,expected.id))
 return storage.getItem(qualified(scope,expected.id))===null
}
export function removeOwnDraft(storage:StorageLike,scope:string,id:string,owner:string){
 const copy=getDraft(storage,scope,id)
 if(!copy||copy.owner!==owner)return false
 return deleteDraft(storage,scope,copy)
}
export const isExpiredDraft=(copy:DraftCopy,now=Date.now())=>now>=copy.savedAt&&now-copy.savedAt>=draftTTL
