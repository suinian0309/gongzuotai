import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {deleteDraft,draftLock,getDraft,isExpiredDraft,listDrafts,maxDraftChars,maxDraftCopies,removeOwnDraft,validDraftScope,writeDraft,type DraftCopy} from './draftVault'

type Consent={scope:string;keep:boolean;opened:boolean}
type Runtime={scope:string;owner:string;storage:Storage;locks:LockManager;live:boolean;held:boolean;slot?:string;last?:DraftCopy;owned:Set<string>;refresh:()=>Promise<void>;flush:()=>void}
type SaveStatus='off'|'initializing'|'ready'|'saved'|'oversize'|'full'|'failed'|'unavailable'
type Options={text:string;dirty:boolean;scope:string|null}
const randomID=()=>globalThis.crypto.randomUUID()

// Consent is intentionally not persisted. Opening a previous device copy and
// keeping new edits are two separate, explicit actions in the current window.
export function useDraftRecovery({text,dirty,scope}:Options){
 const [consent,setConsent]=useState<Consent>(),[status,setStatus]=useState<SaveStatus>('off'),[copies,setCopies]=useState<DraftCopy[]>([]),[issue,setIssue]=useState('')
 useEffect(()=>{setConsent(undefined)},[scope])
 const retain=!!(scope&&consent?.scope===scope&&consent.keep)
 const opened=!!(scope&&consent?.scope===scope&&consent.opened)
 const current=useRef<Runtime|null>(null)
 const latest=useRef({scope,text,dirty,retain});latest.current={scope,text,dirty,retain}
 const [savedAt,setSavedAt]=useState<number>()
 useEffect(()=>{
   setCopies([]);setIssue('');setSavedAt(undefined);setStatus(opened?'initializing':'off')
   if(!opened||!validDraftScope(scope))return
   let storage:Storage,locks:LockManager,owner:string
   try{storage=window.localStorage;locks=navigator.locks;owner=randomID();if(!locks||typeof locks.query!=='function')throw Error();listDrafts(storage,scope)}
   catch{setStatus('unavailable');return}
   let release=()=>{},refreshing=false
   const runtime:Runtime={scope,storage,locks,owner,live:true,held:false,owned:new Set(),refresh,flush}
   current.current=runtime
   function active(){return runtime.live&&current.current===runtime&&latest.current.scope===runtime.scope&&runtime.held}
   function flush(){
     if(!active()||!latest.current.retain)return
     const v=latest.current
     if(!v.dirty){runtime.slot=undefined;runtime.last=undefined;setStatus('ready');return}
     if(!v.text.trim()){setStatus('ready');return}
     if(v.text.length>maxDraftChars){setStatus('oversize');return}
     if(runtime.last?.text===v.text&&runtime.last.id===runtime.slot)return
     try{
       const id=runtime.slot??randomID(),copy:DraftCopy={schema:1,id,owner,savedAt:Date.now(),text:v.text}
       const result=writeDraft(storage,runtime.scope,copy)
       setStatus(result)
       if(result==='saved'){runtime.slot=id;runtime.last=copy;runtime.owned.add(id);setSavedAt(copy.savedAt)}
     }catch{setStatus('failed')}
   }
   async function refresh(){
     if(!active()||refreshing)return
     refreshing=true
     try{
       const all=listDrafts(storage,runtime.scope).entries
       const {held=[]}=await locks.query(),names=new Set(held.map(l=>l.name))
       if(!active())return
       // Only closed-window copies can be picked. Owners use browser-wide locks
       // until their window closes; a second lock check protects deletion.
       const inactive=all.filter(v=>v.owner!==owner&&!names.has(draftLock(runtime.scope,v.owner)))
       for(const v of inactive.filter(v=>isExpiredDraft(v))){
         if(!active())return
         await locks.request(draftLock(runtime.scope,v.owner),{ifAvailable:true},lock=>{if(lock&&active())deleteDraft(storage,runtime.scope,v)})
       }
       if(active())setCopies([...inactive.filter(v=>!isExpiredDraft(v)),...all.filter(v=>v.owner===owner&&v.id!==runtime.slot&&!isExpiredDraft(v))].sort((a,b)=>b.savedAt-a.savedAt))
     }catch{if(active())setIssue('不能读取本机恢复副本，请使用正文导出。')}
     finally{refreshing=false}
   }
   const stop=new Promise<void>(r=>release=r)
   void locks.request(draftLock(scope,owner),async()=>{
     if(!runtime.live)return
     runtime.held=true;setStatus('ready');flush();void refresh();await stop
   }).catch(()=>{if(runtime.live)setStatus('unavailable')})
   function onHide(){if(document.visibilityState==='hidden')flush()}
   function onStorage(){void refresh()}
   window.addEventListener('pagehide',flush)
   document.addEventListener('visibilitychange',onHide)
   window.addEventListener('storage',onStorage)
   const timer=window.setInterval(()=>void refresh(),3000)
   return ()=>{
     flush();runtime.live=false;release();clearInterval(timer)
     window.removeEventListener('pagehide',flush);document.removeEventListener('visibilitychange',onHide);window.removeEventListener('storage',onStorage)
     if(current.current===runtime)current.current=null
   }
 },[scope,opened])
 // Synchronously schedule a bounded body-only copy after React commits every
 // edit; no paid request, no remote sync, no reliance on beforeunload. A sudden
 // process/disk failure before this write cannot be promised recoverable.
 useLayoutEffect(()=>{const r=current.current;if(r&&r.scope===scope&&retain)r.flush()},[text,dirty,scope,retain])
 function start(keep:boolean){
   if(!validDraftScope(scope))return
   setConsent({scope,opened:true,keep})
 }
 function stop(){
   const r=current.current
   latest.current.retain=false
   if(scope)setConsent({scope,opened:true,keep:false})
   if(r&&r.scope===scope&&r.live)try{
     let failed=false
     for(const id of r.owned){if(getDraft(r.storage,r.scope,id)&&!removeOwnDraft(r.storage,r.scope,id,r.owner))failed=true}
     r.owned.clear();r.slot=undefined;r.last=undefined
     setIssue(failed?'部分本窗口副本未能删除，请核对本机存储。':'已停止保留并清除本窗口副本。');setSavedAt(undefined);setStatus('ready');void r.refresh()
   }catch{setIssue('未能清除全部本窗口副本，请核对本机存储。')}
 }
 // Serialize restore/deletion with the prior window's lock, not just a stale
 // list of copies. Never consume another open editor's working draft.
 async function inspect(v:DraftCopy,remove:boolean){
   const r=current.current
   if(!r||r.scope!==scope||!r.live||!r.held)return null
   const load=()=>{
     if(!r.live||latest.current.scope!==r.scope)return null
     const now=getDraft(r.storage,r.scope,v.id)
     if(!now||isExpiredDraft(now)||now.owner!==v.owner||now.savedAt!==v.savedAt||now.text!==v.text)return null
     if(remove){if(!deleteDraft(r.storage,r.scope,now))return null}
     return now
   }
   try{
    if(v.owner===r.owner&&r.slot===v.id)return null
    return v.owner===r.owner?load():await r.locks.request(draftLock(r.scope,v.owner),{ifAvailable:true},lock=>lock?load():null)
   }catch{return null}
 }
 async function restore(v:DraftCopy,apply:(text:string)=>void){
   const prior=await inspect(v,false),r=current.current
   if(!prior||!r||r.scope!==scope||!r.live||r.scope!==latest.current.scope){setIssue('副本已变更或不可用，请刷新。');return false}
   const vnow=latest.current
   if(vnow.dirty&&vnow.text.trim()&&!window.confirm('当前正文尚未另存。请先另存或导出；仍要把选定副本载入新的草稿吗？'))return false
   r.flush();r.slot=undefined;r.last=undefined
   apply(prior.text);setIssue('已载入一份新的未保存草稿，原作品和恢复副本不变。');void r.refresh();return true
 }
 async function discard(v:DraftCopy){
   if(!window.confirm('只删除这份本机恢复副本，不删除任何作品。确定？'))return false
   const deleted=await inspect(v,true)
   setIssue(deleted?'该副本已删除。':'副本未删除，可能仍在使用或已变更。');void current.current?.refresh();return !!deleted
 }
 function forgetCurrent(){
   const r=current.current;if(!r||r.scope!==scope||!r.slot)return
   try{
    if(!removeOwnDraft(r.storage,r.scope,r.slot,r.owner)){setIssue('当前恢复副本未删除，请检查存储。');return}
    r.owned.delete(r.slot);r.slot=undefined;r.last=undefined;setSavedAt(undefined);void r.refresh()
   }catch{setIssue('当前恢复副本未能删除。')}
 }
 return {scope,retain,opened,status:opened?status:'off',savedAt,copies:opened?copies:[],issue,dirty,start,stop,restore,discard,forgetCurrent,refresh:()=>{const r=current.current;if(r&&r.scope===scope){r.flush();void r.refresh()}}}
}

type Recovery=ReturnType<typeof useDraftRecovery>
const messages:Record<SaveStatus,string>={off:'默认不保留正文。',initializing:'正在初始化本机恢复空间…',ready:'暂无需要更新的非空草稿副本。',saved:'本机正文恢复副本已更新。',oversize:'正文超过恢复空间单份长度上限；此前副本仍保留，请及时导出或另存。',full:'已到恢复副本数量上限；请清理旧副本并立即另存。',failed:'本机保存失败（存储不足或权限限制），请立即另存或导出。',unavailable:'此平台缺少可用本机存储或跨窗口锁，不能安全自动保留；请另存或导出。'}
export function DraftRecoveryPanel({recovery:r,onRestore,disabled}:{recovery:Recovery;onRestore:(text:string)=>void;disabled?:boolean}){
 const [id,setId]=useState<string>(),[working,setWorking]=useState(false)
 useEffect(()=>setId(undefined),[r.scope,r.opened])
 const copy=r.copies.find(v=>v.id===id)
 const button={minHeight:44,maxWidth:'100%',margin:'3px 4px 3px 0'}
 return <section aria-label="正文恢复" style={{padding:'12px',border:'1px solid #e0e4eb',borderRadius:12,marginBlock:10,maxWidth:'100%',overflowWrap:'anywhere'}}>
  <h3>本机正文恢复</h3>
  <p>默认关闭。仅在当前设备和浏览器/系统用户的本机存储保留正文，非站点账号隔离；共享设备上的同一系统用户可能看到。不会上传、同步或覆盖作品。</p>
  <p>已关闭窗口的非空恢复副本保留七天，单份最多 {maxDraftChars.toLocaleString()} 字符，最多 {maxDraftCopies} 份。恢复副本不是正式另存，也不能保证断电或存储损坏时保留。</p>
  {!r.scope?<p role="status">当前空间暂不支持恢复。</p>:<>
  {r.retain?<button style={button} disabled={disabled||working} onClick={()=>{if(window.confirm('关闭本窗口的自动保留，并删除本窗口创建的恢复副本？'))r.stop()}}>停止保留并清除本窗口副本</button>:
  <button style={button} disabled={disabled||working||r.status==='unavailable'} onClick={()=>r.start(true)}>同意在此设备保留正文</button>}
  {!r.opened?<button style={button} disabled={disabled||working} onClick={()=>r.start(false)}>查看此设备的恢复副本</button>:
  <button style={button} disabled={disabled||working||r.status==='unavailable'} onClick={r.refresh}>刷新恢复副本</button>}
  <p role="status">{!r.retain&&r.opened&&['saved','ready'].includes(r.status)?'本窗口尚未启用自动保留。':messages[r.status]}{r.retain&&r.status==='saved'&&r.savedAt?' '+new Date(r.savedAt).toLocaleTimeString():''}</p>
  {r.opened&&r.status!=='unavailable'&&<>{r.copies.length?<>
    <label>选择一份此前副本 <select aria-label="恢复副本" style={{minHeight:44,maxWidth:'100%'}} value={id??''} disabled={disabled||working} onChange={e=>setId(e.target.value||undefined)}><option value="">请选择</option>{r.copies.map(v=><option value={v.id} key={v.id}>{new Date(v.savedAt).toLocaleString()} · {v.text.length} 字符</option>)}</select></label>
    {copy&&<div><label>只读预览<textarea aria-label="恢复预览" readOnly style={{display:'block',width:'100%',minHeight:100,maxHeight:180,resize:'vertical'}} value={copy.text}/></label>
      <button style={button} disabled={working||disabled} onClick={()=>{setWorking(true);void r.restore(copy,onRestore).then(ok=>{if(ok)setId(undefined)}).finally(()=>setWorking(false))}}>恢复为新草稿</button>
      <button style={button} disabled={working||disabled} onClick={()=>{setWorking(true);void r.discard(copy).then(ok=>{if(ok)setId(undefined)}).finally(()=>setWorking(false))}}>删除选中副本</button>
    </div>}
  </>:<small>暂无其他已关闭窗口留下的可恢复副本。</small>}</>}
  {r.issue&&<p role="status">{r.issue}</p>}</>}
 </section>
}
