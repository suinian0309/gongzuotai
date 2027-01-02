import {lazy,Suspense,useEffect,useRef,useState} from 'react'
import {directory,upload,contents,removeAsset,fileType,type AssetDir,type AssetHead} from './webAssetClient'
import type {Workspace,Work} from '../workspace'
import {localWork,type WorkTarget} from './webWorkAssets'
import {FromWork,ToWork} from './WebWorkAssetExchange'
import {WebAssetExport} from './WebAssetExport'
import {equalAsset,exportSelected} from './privateAssetExport'
import {WebPrivateAssetShelf} from './WebPrivateAssetShelf'
import {preparePeek,type Peek} from './webAssetShelfModel'
import './webProjectVault.css'
const ReferenceStudy=lazy(()=>import('./WebReferenceDesk').then(m=>({default:m.WebReferenceDesk})))
const size=(n:number)=>n>=1048576?(n/1048576).toFixed(1)+' MiB':n>=1024?(n/1024).toFixed(1)+' KiB':n+' 字节'
export function WebAssetVault({onText,workspace,onCopy}:{onText:(s:string)=>void;workspace:Workspace;onCopy:(w:Work,t?:WorkTarget)=>Promise<void>}){
 const [d,dir]=useState<AssetDir>(),[file,pick]=useState<File>(),[owned,own]=useState(false),[selected,select]=useState(''),[remove,confirmRemove]=useState(false),[study,openStudy]=useState<{id:string;file:File}>(),[peek,preview]=useState<Peek>(),[exporting,pack]=useState(false),[busy,work]=useState(false),[status,say]=useState('')
 const generation=useRef(0),active=useRef<AbortController>(),picker=useRef<HTMLInputElement>(null),studyPanel=useRef<HTMLElement>(null),studyButton=useRef<HTMLButtonElement>(null)
 useEffect(()=>{if(study)studyPanel.current?.focus()},[study])
 function clearFile(){pick(undefined);own(false);if(picker.current)picker.current.value=''}
 function clear(){generation.current++;active.current?.abort();active.current=undefined;dir(undefined);clearFile();select('');openStudy(undefined);preview(undefined);confirmRemove(false);pack(false);work(false);say('')}
 useEffect(()=>{const hidden=()=>{if(document.visibilityState==='hidden')clear()};document.addEventListener('visibilitychange',hidden);window.addEventListener('pagehide',clear);window.addEventListener('offline',clear);return()=>{document.removeEventListener('visibilitychange',hidden);window.removeEventListener('pagehide',clear);window.removeEventListener('offline',clear);generation.current++;active.current?.abort()}},[])
 useEffect(()=>{if(!d)return;const t=setTimeout(()=>{clear();say('账户视图已过期；请重新读取。')},300000);return()=>clearTimeout(t)},[d?.context])
 async function run(f:(s:AbortSignal,current:()=>boolean)=>Promise<void>,mutates=false){if(active.current)return;const c=new AbortController(),n=++generation.current;active.current=c;const ok=()=>n===generation.current&&!c.signal.aborted;work(true);say('')
 try{await f(c.signal,ok)}catch(e){if(ok()){clear();say((e instanceof Error?e.message:'无法完成素材操作。')+(mutates?' 请先重新读取目录核对结果，不会自动重试。':''))}}finally{if(ok()){active.current=undefined;work(false)}}}
 const reload=()=>{clear();void run(async(s,ok)=>{const v=await directory(s);if(ok()){dir(v);say('已读取本人素材目录，尚未下载文件。')}})}
 const capacityIssue=file&&d?(d.assets.length>=d.maxFiles?'当前目录的文件数已满。':d.used+file.size>d.capacity?'所选文件大于账户剩余空间。':''):''
 const save=()=>{if(!file||!d||!owned||!d.canWrite||capacityIssue)return;const f=file;void run(async(s,ok)=>{const h=await upload(d,crypto.randomUUID(),f,s);if(ok()){dir({...d,assets:[h,...d.assets],used:d.used+h.bytes});clearFile();openStudy(undefined);preview(undefined);confirmRemove(false);select(h.id);say('账户已确认保存：'+h.name)}},true)}
 const item=d?.assets.find(a=>a.id===selected)
 const showPeek=(h:AssetHead)=>{if(!d)return;openStudy(undefined);preview(undefined);void run(async(s,ok)=>{const b=await contents(d,h,s);if(!ok())return;const v=await preparePeek(h,b);if(ok())preview(v)})}
 const analyzeFile=(h:AssetHead)=>{if(!d||h.mime!=='video/mp4')return;openStudy(undefined);preview(undefined);void run(async(s,ok)=>{const b=await contents(d,h,s);if(ok()){openStudy({id:h.id,file:new File([b],h.name,{type:'video/mp4'})});say('已为本次观察读取一个文件，尚未取帧。')}})}
 const fetchItem=(h:AssetHead,toEditor=false)=>{if(!d)return;void run(async(s,ok)=>{const blob=await contents(d,h,s);if(!ok())return
 if(toEditor){if(h.mime!=='text/plain'||h.bytes>64000)throw Error('仅短文本可带入创作台。');const value=await blob.text();if(!ok())return;if(!value.trim()||value.length>16000)throw Error('文本为空或超过 16,000 字，请下载编辑。');onText(value);return}
 const link=document.createElement('a'),url=URL.createObjectURL(blob);link.href=url;link.download=h.name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);say('已将原始文件交给浏览器下载：'+h.name)})}
 const copy=(h:AssetHead,target?:WorkTarget)=>{if(!d)return;void run(async(s,ok)=>{const blob=await contents(d,h,s);if(!ok())return;const w=await localWork(h,blob);if(!ok())return;await onCopy(w,target);if(ok())say(target?'已保存独立本机作品，并关联到所选工程阶段。':'已保存独立本机作品。可在创作台引用，本机副本不随账户文件移除。')})}
 const cancelExport=()=>{if(!exporting)return;generation.current++;active.current?.abort();active.current=undefined;pack(false);work(false);say('已停止本次导出，没有提供部分 ZIP。')}
 const exportFiles=(rows:AssetHead[])=>{if(!d||active.current)return;pack(true);void run(async(s,ok)=>{try{if(rows.some(x=>!equalAsset(x,d.assets.find(a=>a.id===x.id))))throw Error('清单已变化，请重新预检。')
 const zip=await exportSelected(rows,h=>contents(d,h,s),ok);if(!ok())return
 const current=await directory(s);if(!ok())return;if(current.context!==d.context||rows.some(x=>!equalAsset(x,current.assets.find(a=>a.id===x.id))))throw Error('账户或文件目录已变化，不生成下载。')
 const link=document.createElement('a'),url=URL.createObjectURL(zip);link.href=url;link.download='Studio-private-assets.zip';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);say('已将 '+rows.length+' 个已核对原文件的 ZIP 交给浏览器下载。未更改账户。')}finally{if(ok())pack(false)}})}
 const erase=()=>{if(!item||!d||!remove)return;void run(async(s,ok)=>{await removeAsset(d,item,s);if(ok()){dir({...d,assets:d.assets.filter(x=>x.id!==item.id),used:d.used-item.bytes});select('');openStudy(undefined);preview(undefined);confirmRemove(false);say('已移除所选账户文件，本机副本未改变。')}},true)}
 return <section className="kw-panel kw-assets" aria-label="我的私有素材"><h2>我的私有素材</h2><p>把自己有权保存的原文件放在账户里。在另一台浏览器可以取回原文件；文本还可直接带入创作台。本机作品不会自动上传。</p>
 <button onClick={reload} disabled={busy}>{d?'刷新私有素材':'读取我的私有素材'}</button>{d&&<button onClick={clear}>隐藏账户素材</button>}
 {d&&<><p>{d.assets.length} / {d.maxFiles} 个文件 · 已用 {size(d.used)} / {size(d.capacity)}</p><div className="kw-private-quota"><progress aria-label="当前私有素材空间占用" value={d.used} max={d.capacity}/><small>剩余 {size(d.capacity-d.used)} · 单文件上限 {size(d.fileLimit)}。以服务端最终核对为准。</small></div><WebPrivateAssetShelf key={d.context} rows={d.assets} selected={selected} busy={busy} peek={peek} open={showPeek} close={()=>preview(undefined)} pick={id=>{select(id);openStudy(undefined);preview(undefined);confirmRemove(false);say('')}}/>{item?.mime==='video/mp4'&&!study&&<button ref={studyButton} disabled={busy} onClick={()=>analyzeFile(item)}>在本机做镜头观察</button>}{study&&study.id===item?.id&&<section ref={studyPanel} tabIndex={-1} className="kw-private-study" aria-label="当前账户片段观察"><button onClick={()=>{openStudy(undefined);requestAnimationFrame(()=>studyButton.current?.focus())}}>关闭本次片段观察</button><Suspense fallback={<p>正在打开本机观察工具…</p>}><ReferenceStudy key={study.id} accountFile={study.file} onBrief={onText}/></Suspense></section>}<WebAssetExport key={d.context} assets={d.assets} busy={busy} exporting={exporting} onCancel={cancelExport} onSave={exportFiles}/><div className="kw-vault-grid">
 <fieldset disabled={busy||!d.canWrite}><legend>存入一个文件</legend>{!d.canWrite&&<p>当前授权为只读。</p>}<label>选择本机原文件<input ref={picker} aria-label="待保存的素材文件" type="file" accept=".png,.jpg,.jpeg,.webp,.mp4,.txt" onChange={e=>{const f=e.target.files?.[0];own(false);pick(undefined);say('');if(!f)return;if(!fileType(f.name)||!f.size||f.size>d.fileLimit){e.target.value='';say('请选择 16 MiB 以内、名称有效的 PNG、JPEG、WebP、MP4 或 UTF-8 TXT 文件。');return}pick(f)}}/></label>
 {file&&<><p>已选《{file.name}》，{size(file.size)}。原文件可能包含拍摄地点、作者等信息，不会自动去除。</p><label><span><input type="checkbox" aria-label="确认文件权利与上传" checked={owned} onChange={e=>own(e.target.checked)}/> 我有权保存此文件，并同意上传至当前账户。</span></label>{capacityIssue&&<p role="status">{capacityIssue} 未发送文件。请移除不再需要的账户文件，或缩小文件后再试。</p>}<button disabled={!owned||!!capacityIssue} onClick={save}>确认上传此素材</button><button onClick={clearFile}>取消选择</button></>}</fieldset>
 <FromWork key={d.context} works={workspace.works} disabled={busy||!d.canWrite} clear={clearFile} onPrepare={f=>{clearFile();pick(f);say('仅在本机准备，尚未上传。')}}/>
 <fieldset disabled={busy}><legend>使用所选素材</legend>{item?<p>当前文件：{item.name}</p>:<p>先从上方目录选一个账户文件。</p>}
 {item&&<><button onClick={()=>fetchItem(item)}>下载原文件</button><ToWork key={item.id} h={item} projects={workspace.projects} onCopy={target=>copy(item,target)}/>{item.mime==='text/plain'&&item.bytes<=64000&&<button onClick={()=>fetchItem(item,true)}>带入可编辑提示词</button>}{d.canWrite&&!remove&&<button onClick={()=>confirmRemove(true)}>移除账户文件</button>}{remove&&<><p>只移除账户中的《{item.name}》。此操作不可撤销，本机下载和已归档工程不变。</p><button onClick={erase}>确认永久移除此素材</button><button onClick={()=>confirmRemove(false)}>保留此素材</button></>}</>}</fieldset></div></>}
 <p role="status">{busy?'正在处理所选素材。':status}</p></section>
}
