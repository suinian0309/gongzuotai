import {useEffect,useMemo,useRef,useState} from 'react'
import type {Work} from '../workspace'
import {archiveKind,workFile,workFileName} from './webWorkAssets'
import {downloadEditorFile} from '../editors/downloadEditorFile'
import {changeSlotRole,inputRoleInfo,inputRoles,replaceRoleSlot,roleBytes,roleSummary,slotCapability,totalInputBytes,type InputRole,type LocalInputSlot,type RoleCapability} from './webInputRoleModel'
import {openRoleFile} from './webInputRoleMedia'
import {clearLocalInputCombination,restoreLocalInputCombination,saveLocalInputCombination} from './webInputRoleStorage'
import './webReferenceSlotsDesk.css'
type Props={slots:LocalInputSlot[];onSlots:(s:LocalInputSlot[])=>void;works:readonly Work[];limits?:RoleCapability;existingReferenceCount:number}
const formats={image:'静态 PNG / JPEG / WebP',audio:'WAV / MP3 / M4A / OGG / FLAC',video:'MP4 / WebM / MOV'} as const
const mb=(n:number)=>(n/(1024*1024)).toFixed(2)+' MiB'
const fileBytes=(n:number)=>n<1024?n+' B':n<1024*1024?(n/1024).toFixed(1)+' KiB':mb(n)
function MediaPreview({slot}:{slot:LocalInputSlot}){
 const [url,setUrl]=useState('')
 useEffect(()=>{const u=URL.createObjectURL(slot.file);setUrl(u);return()=>URL.revokeObjectURL(u)},[slot.file])
 if(!url)return null
 return slot.kind==='image'?<img src={url} alt={inputRoleInfo[slot.role].label+'本机预览'}/>:slot.kind==='video'?<video muted playsInline controls preload="metadata" aria-label={inputRoleInfo[slot.role].label+'本机预览'} src={url}/>:<audio controls preload="metadata" aria-label={inputRoleInfo[slot.role].label+'本机预览'} src={url}/>
}
function SlotPreview({slot}:{slot:LocalInputSlot}){
 const [open,setOpen]=useState(false)
 return <details className="kc-irs-preview" onToggle={e=>setOpen(e.currentTarget.open)}><summary>打开本机预览</summary>{open&&<MediaPreview slot={slot}/>}</details>
}
export default function WebReferenceSlotsDesk({slots,onSlots,works,limits,existingReferenceCount}:Props){
 const [role,setRole]=useState<InputRole>('reference-image'),[rights,setRights]=useState(false),[chosen,setChosen]=useState(''),[busy,setBusy]=useState(''),[note,say]=useState('')
 const active=useRef(true),operation=useRef<AbortController>(),latest=useRef(slots);latest.current=slots
 const choices=useMemo(()=>works.filter(w=>w.kind===1&&inputRoleInfo[role].kind==='image'&&archiveKind(w)?.startsWith('image/')||w.kind===2&&inputRoleInfo[role].kind==='video'&&archiveKind(w)==='video/mp4'),[works,role])
 const full=(r:InputRole)=>slots.filter(s=>s.role===r).length>=inputRoleInfo[r].count
 const head=slots.find(s=>s.role==='start-frame'),tail=slots.find(s=>s.role==='end-frame')
 const differentFrames=!!head&&!!tail&&(head.width!==tail.width||head.height!==tail.height)
 useEffect(()=>{active.current=true;return()=>{active.current=false;operation.current?.abort()}},[])
 function publish(next:LocalInputSlot[]){latest.current=next;onSlots(next)}
 async function open(r:InputRole,file?:File,replace?:LocalInputSlot){
  if(!file||!rights||busy)return
  const before=latest.current
  if(!replace&&before.filter(s=>s.role===r).length>=inputRoleInfo[r].count){say(inputRoleInfo[r].label+'槽位已满。');return}
  if(file.size+roleBytes(before)-(replace?.bytes||0)>totalInputBytes){say('本机组合总大小超过 64 MiB，未改变原组合。');return}
  setRights(false);setBusy('读取');say('正在校验所选原件的文件头、解码信息和哈希…')
  const ac=new AbortController();operation.current=ac
  try{const slot=await openRoleFile(r,file,ac.signal,replace?.id)
   if(!active.current||ac.signal.aborted)return
   if(latest.current!==before)throw Error('当前组合已经变化，未覆盖原组合。')
   publish(replaceRoleSlot(before,slot));say(inputRoleInfo[r].label+'已'+(replace?'替换':'加入')+'本机组合；文件未上传。');setChosen('')
  }catch(e){if(active.current)say(e instanceof Error?e.message:'所选文件无法加入，原组合保留。')}
  finally{if(operation.current===ac)operation.current=undefined;if(active.current)setBusy('')}
 }
 function selectWork(){
  try{const w=choices.find(w=>w.id===chosen);if(!w)throw Error('未找到可用的本机素材。')
   const f=workFile(w,workFileName(w));const ext=f.name.slice(f.name.lastIndexOf('.')),name=(w.prompt.replace(/\.[A-Za-z0-9]{1,8}$/,'').slice(0,90)||'本机素材')+ext
   void open(role,new File([f],name,{type:f.type}))
  }catch(e){say(e instanceof Error?e.message:'无法读取该本机素材。')}
 }
 async function save(){if(busy||!slots.length)return;setBusy('保存')
  try{await saveLocalInputCombination(slots);if(active.current)say('已保存本机参考组合及原件副本，仅在此浏览器。')}
  catch(e){if(active.current)say(e instanceof Error?e.message:'本机组合保存失败。')}
  finally{if(active.current)setBusy('')}
 }
 async function restore(){if(busy||slots.length&&!window.confirm('恢复将替换当前本机素材组合，原文件与已保存组合均不改变。继续？'))return
  const before=latest.current,ac=new AbortController();operation.current=ac;setBusy('恢复');say('正在读取本机已保存的组合…')
  try{const records=await restoreLocalInputCombination(ac.signal,(done,total)=>{if(active.current)say('正在核对原件 '+done+' / '+total)})
   if(!active.current||ac.signal.aborted)return
   if(latest.current!==before)throw Error('当前组合已经变化，未覆盖。')
   publish(records);say('已恢复并重新核对 '+records.length+' 个本机素材原件；未请求报价或发送媒体。')
  }catch(e){if(active.current)say(e instanceof Error?e.message:'组合未恢复。')}
  finally{if(operation.current===ac)operation.current=undefined;if(active.current)setBusy('')}
 }
 async function clearSaved(){if(busy||!window.confirm('删除此浏览器中保存的素材组合及其文件副本？当前已打开的组合不会被清空。'))return;setBusy('删除')
  try{await clearLocalInputCombination();if(active.current)say('已删除此浏览器保存的组合；当前打开的组合不变。')}
  catch(e){if(active.current)say(e instanceof Error?e.message:'无法清除已保存组合。')}
  finally{if(active.current)setBusy('')}
 }
 async function manifest(){try{await downloadEditorFile(new Blob([JSON.stringify({schema:'kejicode.local.input-roles.v1',mediaIncluded:false,submissionAuthorized:false,slots:slots.map(s=>({...roleSummary(s),name:s.name,mime:s.mime,digest:s.digest}))},null,2)],{type:'application/json'}),'本机参考素材角色清单.json');say('已导出本机角色和原件核对清单（不含文件数据）。')}catch(e){say(e instanceof Error?e.message:'无法下载清单。')}}
 return <section className="kc-irs" aria-label="本机参考素材角色装配">
  <header><div><h4>参考素材输入 · 角色装配</h4><p>{slots.length} / 10 槽 · {mb(roleBytes(slots))} / 64 MiB。只供本机核对、预览和组合，未授权真实发送。</p></div></header>
  <p className="kc-irs-note">与 @素材 的正文引用分开：这里选择文件及其输入角色，不会把文件名、路径或媒体字节写入提示词。数量上限是本地工作台容量，不等于模型接口支持。</p>
  <fieldset disabled={!!busy}><legend>添加或替换本机原件</legend>
   <label className="kc-irs-check"><input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)}/>我有权将本次选中的文件作为本机参考使用（不授权上传）</label>
   <div className="kc-irs-row"><label>输入角色<select aria-label="选择输入角色" value={role} onChange={e=>{setRole(e.target.value as InputRole);setChosen('')}}>{inputRoles.map(r=><option value={r} key={r}>{inputRoleInfo[r].label}（{slots.filter(s=>s.role===r).length}/{inputRoleInfo[r].count}）</option>)}</select></label>
   <label>选择本机参考原件<input type="file" aria-label="选择本机参考原件" accept={inputRoleInfo[role].accept} disabled={!rights||full(role)} onChange={e=>{void open(role,e.currentTarget.files?.[0]);e.currentTarget.value=''}}/></label></div>
   <small>{inputRoleInfo[role].label}：{formats[inputRoleInfo[role].kind]}，单个≤{mb(inputRoleInfo[role].bytes)}{inputRoleInfo[role].durationMs?'，时长≤60秒':''}。{full(role)?'槽位已满；可替换或移除下面对应槽位。':''}</small>
   {!!choices.length&&<div className="kc-irs-row"><label>或选已有本机作品<select aria-label="选已有本机参考作品" value={chosen} onChange={e=>setChosen(e.target.value)}><option value="">请选择实际本机作品</option>{choices.map(w=><option key={w.id} value={w.id}>{w.prompt.slice(0,100)||'本机作品'}</option>)}</select></label><button type="button" disabled={!rights||!chosen||full(role)} onClick={selectWork}>绑定选中作品副本</button></div>}
  </fieldset>
  <div className="kc-irs-slots">{slots.map((s,i)=>{const info=inputRoleInfo[s.role],cap=slotCapability(slots,s.role,limits,existingReferenceCount)
   return <article key={s.id} className="kc-irs-slot" aria-label={info.label+' 槽位 '+(i+1)}>
    <div><b>{info.label}</b><small>{s.name} · {s.width&&s.height?s.width+' × '+s.height+' px':((s.durationMs||0)/1000).toFixed(2)+' 秒'} · {fileBytes(s.bytes)}</small><p data-capability={cap.state}>{cap.text}</p></div>
    <SlotPreview key={s.digest} slot={s}/>
    <fieldset disabled={!!busy}><label>角色用途<select aria-label="调整素材角色" value={s.role} onChange={e=>{try{publish(changeSlotRole(latest.current,s.id,e.target.value as InputRole));say('已调整本机角色；原件不变。')}catch(err){say(err instanceof Error?err.message:'无法调整角色。')}}}>{inputRoles.filter(r=>inputRoleInfo[r].kind===s.kind).map(r=><option value={r} key={r}>{inputRoleInfo[r].label}</option>)}</select></label>
     <label>替换此槽原件<input type="file" aria-label="替换此槽原件" disabled={!rights||!!busy} accept={info.accept} onChange={e=>{void open(s.role,e.currentTarget.files?.[0],s);e.currentTarget.value=''}}/></label>
     <button type="button" onClick={()=>{publish(latest.current.filter(x=>x.id!==s.id));say('已解除当前槽位；原件未删除。')}}>移除此槽</button>
    </fieldset>
   </article>})}</div>
  {differentFrames&&<p className="kc-irs-note">首帧与尾帧的原图像素尺寸不同。本地允许保留；本站未提供真实模型对首尾帧尺寸一致性的要求，不能据此判断模型是否可接收。</p>}
  {slots.length===0&&<p>尚未加入角色素材。可准备普通参考图、首尾帧、音频或视频；真实模型支持情况以本站实际目录为准。</p>}
  <div className="kc-irs-actions"><button type="button" disabled={!!busy||!slots.length} onClick={save}>保存本机参考组合</button><button type="button" disabled={!!busy} onClick={restore}>恢复已保存组合</button><button type="button" disabled={!!busy} onClick={clearSaved}>删除本机保存</button><button type="button" disabled={!!busy||!slots.length} onClick={manifest}>下载角色清单 JSON</button><button type="button" disabled={!!busy||!slots.length} onClick={()=>{if(window.confirm('清空当前输入角色组合？原文件及以前保存的组合不变。')){publish([]);say('当前组合已清空。')}}}>清空当前组合</button></div>
  <small>保存会在当前浏览器中留存一份素材文件副本（最大64 MiB），不会跨设备同步；共享电脑请不要保存或使用后删除。恢复时逐件重新校验哈希和解码。关闭或离开未保存组合会丢失当前配置。</small>
  {busy&&operation.current&&<button type="button" onClick={()=>operation.current?.abort()}>取消本机操作</button>}
  {note&&<p role="status" className="kc-irs-status">{note}</p>}
 </section>
}
