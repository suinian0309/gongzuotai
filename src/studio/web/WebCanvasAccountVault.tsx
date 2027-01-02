import {useEffect,useRef,useState} from 'react'
import {canvasId,type CanvasDraft} from './WebCanvasModel'
import {canvasProjectByteLimit,freshCanvasFromAccount,graphOfCanvasArchive,prepareCanvasProject} from './WebCanvasProjectArchive'
import {loadSnapshot,projectDirectory,projectVersions,writeSnapshot,type ProjectDirectory,type ProjectHead} from './webProjectClient'
import type {ProjectArchive} from '../ProjectTransfer'

type Base={id:string;revision:number;createdAt:number;title:string}
type Prepared={archive:ProjectArchive;raw:string;base:number;includeText:boolean;destination:string}
type Loaded={head:ProjectHead;archive:ProjectArchive}
export function WebCanvasAccountVault({document:canvas,disabled,privateLinkActive=false,onRestore}:{document:CanvasDraft;disabled:boolean;privateLinkActive?:boolean;onRestore:(copy:CanvasDraft)=>Promise<boolean>}){
 const [dir,setDir]=useState<ProjectDirectory>(),[remote,setRemote]=useState(''),[versions,setVersions]=useState<ProjectHead[]>([]),[revision,setRevision]=useState(0)
 const [loaded,setLoaded]=useState<Loaded>(),[base,setBase]=useState<Base>(),[prepared,setPrepared]=useState<Prepared>(),[includeText,setIncludeText]=useState(false)
 const [busy,setBusy]=useState(false),[note,setNote]=useState(''),[error,setError]=useState(false)
 const sequence=useRef(0),op=useRef<AbortController>(),lock=useRef(false),submitting=useRef(false)
 const report=(s:string,bad=false)=>{setNote(s);setError(bad)}
 function hide(){const uncertain=submitting.current;submitting.current=false;sequence.current++;op.current?.abort();op.current=undefined;lock.current=false;setBusy(false);setDir(undefined);setRemote('');setVersions([]);setRevision(0);setLoaded(undefined);setBase(undefined);setPrepared(undefined);setIncludeText(false);report(uncertain?'保存回执尚未确认。请重新读取账户画布目录核对，系统不会自动重传。':'',uncertain);return uncertain}
 useEffect(()=>{
  const clear=()=>hide(),vis=()=>{if(document.visibilityState==='hidden')clear()}
  window.addEventListener('pagehide',clear);document.addEventListener('visibilitychange',vis);window.addEventListener('offline',clear)
  return()=>{window.removeEventListener('pagehide',clear);document.removeEventListener('visibilitychange',vis);window.removeEventListener('offline',clear);sequence.current++;op.current?.abort()}
 },[])
 useEffect(()=>{if(!dir)return;const timer=setTimeout(()=>{const uncertain=hide();report('账户画布视图已过期，请重新读取。'+(uncertain?' 保存回执未确认，不自动重传。':''),uncertain)},5*60_000);return()=>clearTimeout(timer)},[dir?.context])
 async function action(fn:(signal:AbortSignal,ok:()=>boolean)=>Promise<void>,writing=false){
  if(lock.current)return
  lock.current=true;submitting.current=writing;const n=++sequence.current,c=new AbortController();op.current=c;setBusy(true);report('')
  const ok=()=>n===sequence.current&&!c.signal.aborted
  try{await fn(c.signal,ok)}catch(e){if(ok()){hide();report((e instanceof Error?e.message:'账户画布操作失败。')+(writing?' 保存中如连接中断，请先重新读目录核对；不会自动重传。':''),true)}}
  finally{if(ok()){lock.current=false;submitting.current=false;op.current=undefined;setBusy(false)}}
 }
 function read(){
  hide();void action(async(s,ok)=>{const d=await projectDirectory(s,'canvas');if(ok()){setDir(d);report(d.projects.length?'已读取当前账户的纯文字画布目录。正文尚未下载。':'当前账户尚未保存画布工程。')}})
 }
 useEffect(()=>{if(privateLinkActive)setPrepared(undefined)},[privateLinkActive])
 function preflight(update:boolean){
  if(privateLinkActive){setPrepared(undefined);report('当前画布有临时私有图片引用或缺失标记。账户画布 v1 只支持纯文字，先解除临时引用；不会上传图片、编号或偷偷忽略引用。',true);return}
  if(!dir?.canWrite||busy||disabled||update&&!base)return
  setPrepared(undefined)
  try{
   const now=Math.max(1,Date.now(),update?base!.createdAt:0)
   const identity=update?{id:base!.id,createdAt:base!.createdAt,updatedAt:now}:{id:canvasId(),createdAt:now,updatedAt:now}
   const p=prepareCanvasProject(canvas,includeText,identity)
   setPrepared({...p,base:update?base!.revision:0,includeText,destination:update?base!.title:'新建独立账户画布'})
   report('仅完成本机预检，尚未上传。请核对确切快照及目标版本。')
  }catch(e){report(e instanceof Error?e.message:'账户画布预检失败。',true)}
 }
 function save(){
  const d=dir,p=prepared;if(!d?.canWrite||!p||disabled||privateLinkActive)return
  void action(async(s,ok)=>{
   const h=await writeSnapshot(d,p.archive.project.id,p.base,p.raw,s)
   if(!ok())return
   if(h.title!==p.archive.project.title)throw Error('保存标题回执不一致，请重新读目录。')
   setDir({...d,projects:[h,...d.projects.filter(x=>x.id!==h.id)]})
   setBase({id:h.id,revision:h.revision,createdAt:p.archive.project.createdAt,title:h.title})
   setRemote(h.id);setVersions([]);setRevision(0);setLoaded(undefined);setPrepared(undefined)
   report('账户已确认保存画布：'+h.title+' · 第 '+h.revision+' 版。')
  },true)
 }
 function choose(id:string){setRemote(id);setVersions([]);setRevision(0);setLoaded(undefined);setBase(undefined);setPrepared(undefined);report('')}
 function listVersions(){
  const d=dir;if(!d||!remote)return
  setLoaded(undefined);setBase(undefined);setPrepared(undefined)
  void action(async(s,ok)=>{const v=await projectVersions(d,remote,s);if(ok()){setVersions(v);setRevision(0);report('请选择明确的账户画布版本。')}})
 }
 function readVersion(){
  const d=dir,h=versions.find(v=>v.id===remote&&v.revision===revision);if(!d||!h)return
  setLoaded(undefined);setBase(undefined);setPrepared(undefined)
  void action(async(s,ok)=>{
   const a=await loadSnapshot(d,h.id,h.revision,s)
   if(!ok())return
   if(h.title!==a.project.title||a.project.type!=='canvas')throw Error('返回画布与所选版本不匹配。')
   setLoaded({head:h,archive:a})
   if(d.projects.find(p=>p.id===h.id)?.revision===h.revision&&Math.max(...versions.map(v=>v.revision))===h.revision)
    setBase({id:h.id,revision:h.revision,createdAt:a.project.createdAt,title:h.title})
   report('已读取指定画布版本，仅预览。恢复需再明确确认，不会执行任何节点。')
  })
 }
 function restore(){
  const d=dir,l=loaded;if(!d||!l||disabled)return
  void action(async(s,ok)=>{
   // Reconfirm the same authenticated context immediately before copying an immutable version locally.
   const a=await loadSnapshot(d,l.head.id,l.head.revision,s)
   if(!ok())return
   if(JSON.stringify(a)!==JSON.stringify(l.archive))throw Error('账户画布版本内容变化，未恢复。')
   const copied=await onRestore(freshCanvasFromAccount(a))
   if(ok()){setPrepared(undefined);report(copied?'已将第 '+l.head.revision+' 版恢复为独立、可编辑的本机画布版本；账户原件未改。':'已取消恢复，原画布未改。')}
  })
 }
 const preview=prepared?graphOfCanvasArchive(prepared.archive):undefined,restored=loaded?graphOfCanvasArchive(loaded.archive):undefined
 return <section className="ks-canvas-template-library ks-canvas-account" aria-label="我的账户画布工程"><h3>我的账户画布工程</h3>
 <p>主动保存纯文字画布结构和经你确认的普通文稿。含本机图片或待授权模型步骤的画布一律不能上传；任务、授权、输出和运行档案不进入工程。并不是自动同步，也未接通真实账户前不得使用。</p>
 <div className="ks-canvas-actions"><button type="button" disabled={busy||disabled} onClick={read}>{dir?'重新读取账户画布':'读取我的账户画布'}</button>{dir&&<button type="button" onClick={hide}>隐藏账户画布</button>}</div>
 {privateLinkActive&&<p role="status">当前临时私有图片引用不支持账户同步，纯文字账户画布预检暂停。</p>}
 {dir&&<>
 <fieldset disabled={busy||disabled||!dir.canWrite}><legend>保存当前画布为账户版本</legend>{!dir.canWrite&&<p>当前账户只有读取权限。</p>}
 <label className="ks-template-check"><input type="checkbox" checked={includeText} onChange={e=>{setIncludeText(e.target.checked);setPrepared(undefined)}}/>同时上传普通节点的明文文稿（默认仅标题和结构）</label>
 <div className="ks-canvas-actions"><button type="button" disabled={!canvas.nodes.length} onClick={()=>preflight(false)}>预检新账户画布</button>{base&&<button type="button" disabled={!canvas.nodes.length} onClick={()=>preflight(true)}>预检同一账户画布的新版本</button>}</div>
 {base&&<p>可追加版本：{base.title} · 基准第 {base.revision} 版（已读取最新版本或上次保存回执）。</p>}
 {prepared&&preview&&<div className="ks-template-preview" aria-label="账户画布上传预检"><strong>{prepared.destination} · 基准第 {prepared.base} 版</strong><p>《{preview.title}》 · {preview.nodes.length} 节点 / {preview.edges.length} 连接 · {new TextEncoder().encode(prepared.raw).byteLength.toLocaleString()} / {canvasProjectByteLimit.toLocaleString()} 字节。{prepared.includeText?'包括经确认的普通明文。':'不包含文稿正文。'}上传将采用这一确切预检快照，后续本机编辑不会改变它。</p>
 <details><summary>核对本次上传的全部标题和文稿</summary><ol>{preview.nodes.map(n=><li key={n.id}><b>{n.title}</b> · {n.action==='outline'?'整理要点':'汇集文稿'}{n.text&&<pre>{n.text}</pre>}</li>)}</ol></details>
 <div className="ks-canvas-actions"><button type="button" onClick={save}>确认保存到当前账户画布</button><button type="button" onClick={()=>{setPrepared(undefined);report('已取消，画布没有上传。')}}>取消账户画布上传</button></div></div>}</fieldset>
 <fieldset disabled={busy||disabled}><legend>从账户恢复独立本机画布</legend><label>账户画布<select aria-label="待恢复的账户画布" value={remote} onChange={e=>choose(e.target.value)}><option value="">选择账户画布</option>{dir.projects.map(h=><option value={h.id} key={h.id}>{h.title} · v{h.revision}</option>)}</select></label>
 <button type="button" disabled={!remote} onClick={listVersions}>查看账户画布版本</button>
 {!!versions.length&&<><label>版本<select aria-label="待恢复的账户画布版本" value={revision||''} onChange={e=>{setRevision(Number(e.target.value));setLoaded(undefined);setBase(undefined);setPrepared(undefined)}}><option value="">选择一个版本</option>{versions.map(v=><option key={v.revision} value={v.revision}>{v.title} · v{v.revision} · {new Date(v.updatedAt).toLocaleString()}</option>)}</select></label><button type="button" disabled={!revision} onClick={readVersion}>读取此账户画布版本</button></>}
 {loaded&&restored&&<div className="ks-template-preview"><p>已读取《{restored.title}》第 {loaded.head.revision} 版 · {restored.nodes.length} 个文字节点 / {restored.edges.length} 条连接。</p><details><summary>查看该版本的文稿</summary><ol>{restored.nodes.map(n=><li key={n.id}>{n.title}{n.text&&<pre>{n.text}</pre>}</li>)}</ol></details>
 <button type="button" onClick={restore}>恢复为独立本机画布</button><p>恢复会在本机版本库新建一份副本，重建节点标识后进入可编辑画布；不修改账户版本、不自动运行。旧版本保留，如空间不足会明确停止。</p></div>}</fieldset></>}
 {note&&<p role={error?'alert':'status'}>{busy?'正在处理，请稍候。':note}</p>}
 {busy&&!note&&<p role="status">正在处理，请稍候。</p>}</section>
}
