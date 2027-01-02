import {useEffect,useRef,useState} from 'react'
import './webProjectVault.css'
import type {Workspace} from '../workspace'
import {exportProjectArchive,readProjectArchive,type ProjectArchive} from '../ProjectTransfer'
import {loadSnapshot,projectDirectory,projectVersions,writeSnapshot,type ProjectDirectory,type ProjectHead} from './webProjectClient'
type Props={workspace:Workspace;onRestore:(a:ProjectArchive)=>Promise<void>}
export function WebProjectVault({workspace,onRestore}:Props){
 const [dir,setDir]=useState<ProjectDirectory>(),[local,pickLocal]=useState(''),[remote,pickRemote]=useState(''),[versions,setVersions]=useState<ProjectHead[]>([]),[rev,pickRev]=useState(0)
 const [prepared,prepare]=useState<{raw:string;title:string;works:number;size:number;base:number;id:string}>(),[busy,loading]=useState(false),[note,say]=useState('')
 const sequence=useRef(0),op=useRef<AbortController>(),busyLock=useRef(false)
 function hide(){sequence.current++;op.current?.abort();op.current=undefined;busyLock.current=false;loading(false);setDir(undefined);pickRemote('');setVersions([]);pickRev(0);prepare(undefined);say('')}
 useEffect(()=>{const clear=()=>hide(),vis=()=>{if(document.visibilityState==='hidden')clear()};window.addEventListener('pagehide',clear);document.addEventListener('visibilitychange',vis);window.addEventListener('offline',clear)
 return ()=>{window.removeEventListener('pagehide',clear);document.removeEventListener('visibilitychange',vis);window.removeEventListener('offline',clear);sequence.current++;op.current?.abort()}},[])
 useEffect(()=>{if(!dir)return;const t=setTimeout(()=>{hide();say('账户视图已过期。请重新读取，未自动发送内容。')},5*60_000);return()=>clearTimeout(t)},[dir?.context])
 async function run(fn:(s:AbortSignal,current:()=>boolean)=>Promise<void>,writing=false){if(busyLock.current)return;busyLock.current=true;const n=++sequence.current,c=new AbortController();op.current=c;loading(true);say('')
 const current=()=>n===sequence.current&&!c.signal.aborted
 try{await fn(c.signal,current)}catch(e){if(current()){hide();say((e instanceof Error?e.message:'无法完成账户工程操作。')+(writing?' 若连接在保存中断开，请先查目录；不会自动重传。':''))}}
 finally{if(current()){busyLock.current=false;op.current=undefined;loading(false)}}}
 const read=()=>{hide();void run(async(s,ok)=>{const d=await projectDirectory(s);if(ok()){setDir(d);say(d.projects.length?'已读取本人账户的工程索引；正文尚未下载。':'当前账户尚未保存工程。')}})}
 function preflight(){if(!dir?.canWrite||!local||busy)return;prepare(undefined);try{const raw=exportProjectArchive(workspace,local),a=readProjectArchive(raw);prepare({raw,title:a.project.title,id:local,works:a.works.length,size:new Blob([raw]).size,base:dir.projects.find(p=>p.id===local)?.revision||0});say('仅完成本机预检。请确认把此版本保存到当前账户。')}catch(e){say(e instanceof Error?e.message:'无法准备工程包。')}}
 const save=()=>{const p=prepared,d=dir;if(!p||!d)return;void run(async(s,ok)=>{
 // The preview is the exact bytes sent; later local edits never silently travel.
 const h=await writeSnapshot(d,p.id,p.base,p.raw,s);if(!ok())return;prepare(undefined);setVersions([]);pickRev(0);pickRemote(h.id);setDir({...d,projects:[h,...d.projects.filter(x=>x.id!==h.id)]});say('账户已确认保存：'+h.title+' · 第 '+h.revision+' 版。')},true)}
 const listVersions=()=>{const d=dir;if(!d||!remote)return;void run(async(s,ok)=>{const v=await projectVersions(d,remote,s);if(ok()){setVersions(v);pickRev(0);say('请选择一个版本。读取为本机副本不会替换原工程。')}})}
 const restore=()=>{const d=dir,h=versions.find(x=>x.id===remote&&x.revision===rev);if(!d||!h)return;void run(async(s,ok)=>{const a=await loadSnapshot(d,h.id,h.revision,s);if(!ok())return
 if(a.project.title!==h.title||a.project.type!==h.type)throw Error('工程与所选版本不一致，未恢复。')
 await onRestore(a);if(ok())say('已把第 '+h.revision+' 版恢复为单独的本机工程；原件和账户版本未改动。')})}
 return <section className="kw-panel" aria-label="我的账户工程"><h2>我的账户工程</h2><p>把选中的工坊工程和关联作品保存为账户版本，或在另一台浏览器恢复为本机副本。本机项目不会自动上传，服务未登记时仍可用工程文件备份。</p>
 <button disabled={busy} onClick={read}>{dir?'重新读取账户工程':'读取我的账户工程'}</button>{dir&&<button onClick={hide}>隐藏账户工程</button>}
 {dir&&<div className="kw-vault-grid"><fieldset disabled={busy||!dir.canWrite}><legend>从本机保存一个版本</legend>
 {!dir.canWrite&&<p>当前账户只有读取权限。</p>}<label>本机工程<select aria-label="待保存的本机工程" value={local} onChange={e=>{pickLocal(e.target.value);prepare(undefined);say('')}}><option value="">选择要保存的工程</option>{workspace.projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
 <button disabled={!local} onClick={preflight}>预检此次上传</button>
 {prepared&&<div><p>《{prepared.title}》，含 {prepared.works} 项关联作品，{prepared.size.toLocaleString()} 字节。将以第 {prepared.base} 版为基准。只上传预检时的内容；不含账号、任务队列或日志。</p><button onClick={save}>确认保存到当前账户</button><button onClick={()=>{prepare(undefined);say('已取消，本机内容未上传。')}}>取消此次上传</button></div>}</fieldset>
 <fieldset disabled={busy}><legend>从账户恢复为本机副本</legend><label>账户工程<select aria-label="待恢复的账户工程" value={remote} onChange={e=>{pickRemote(e.target.value);setVersions([]);pickRev(0);say('')}}><option value="">选择账户工程</option>{dir.projects.map(p=><option key={p.id} value={p.id}>{p.title} · v{p.revision}</option>)}</select></label>
 <button disabled={!remote} onClick={listVersions}>查看可恢复版本</button>{!!versions.length&&<><label>已保存版本<select aria-label="待恢复版本" value={rev||''} onChange={e=>pickRev(Number(e.target.value))}><option value="">选择一个版本</option>{versions.map(v=><option key={v.revision} value={v.revision}>{v.title} · v{v.revision} · {new Date(v.updatedAt).toLocaleString()}</option>)}</select></label><button disabled={!rev} onClick={restore}>恢复为新的本机副本</button></>}</fieldset></div>}
 <p role="status">{busy?'正在处理，请稍候。':note}</p></section>
}
