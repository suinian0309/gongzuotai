import {useEffect,useRef,useState} from 'react'
import type {Workspace} from './workspace'
import {downloadEditorFile} from './editors/downloadEditorFile'
import {buildMaterialHandoff,encodeMaterialHandoff,readMaterialHandoff,inspectHandoffFile,labelHandoffEntry,handoffManifestLimit,handoffSessionLimit,type HandoffManifest,type LocalAttachmentInfo} from './MaterialHandoff'
import './MaterialHandoffPanel.css'

type Props={workspace:Workspace;activeProjectId?:string|null;disabled?:boolean}
type LocalFile={file:File;info:LocalAttachmentInfo}
const kinds={image:'图片',video:'视频',unknown:'媒体类型未确认'}
const sources={embedded:'原处有内嵌素材',external:'原处为外部或临时引用',missing:'原处引用已缺失',unsupported:'原处格式未识别'}
const size=(bytes:number)=>bytes<1024?(bytes+' B'):bytes<1024*1024?(bytes/1024).toFixed(1)+' KiB':(bytes/1024/1024).toFixed(1)+' MiB'

/** Explicit per-slot file mapping for the current panel session only.
 * No document changes, persistent File handles, URLs in exports, or network operations. */
export function MaterialHandoffPanel({workspace,activeProjectId,disabled}:Props){
 const [chosen,setChosen]=useState(''),[manifest,setManifest]=useState<HandoffManifest>()
 const [linked,setLinked]=useState<Record<number,LocalAttachmentInfo>>({})
 const [preview,setPreview]=useState<{slot:number;url:string;mime:LocalAttachmentInfo['mime']}>()
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[bad,setBad]=useState(false)
 const files=useRef(new Map<number,LocalFile>()),url=useRef<string|undefined>(undefined),lock=useRef(false),alive=useRef(true)
 const selected=workspace.projects.find(p=>p.id===chosen)?.id??workspace.projects.find(p=>p.id===activeProjectId)?.id??workspace.projects[0]?.id??''
 const frozen=busy||!!disabled
 function report(message:string,error=false){if(alive.current){setNotice(message);setBad(error)}}
 function clearPreview(){if(url.current)URL.revokeObjectURL(url.current);url.current=undefined;setPreview(undefined)}
 function reset(next:HandoffManifest){clearPreview();files.current.clear();setLinked({});setManifest(next)}
 useEffect(()=>{
  alive.current=true
  return ()=>{alive.current=false;files.current.clear();if(url.current)URL.revokeObjectURL(url.current);url.current=undefined}
 },[])
 async function run(action:()=>void|Promise<void>){
  if(lock.current||disabled)return
  lock.current=true;setBusy(true)
  try{await action()}catch(e){report(e instanceof Error?e.message:'未完成操作，未修改工程',true)}
  finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 async function importList(file?:File){
  if(!file)return
  await run(async()=>{
   if(file.size<1||file.size>handoffManifestLimit)throw Error('请选择 512 KiB 以内的素材清单')
   const next=readMaterialHandoff(await file.text())
   if(!alive.current)return
   reset(next);report('清单已载入；请逐项选择有权使用的本地原件。尚未修改任何工程。')
  })
 }
 async function attach(slot:number,file?:File){
  if(!file||!manifest)return
  await run(async()=>{
   const info=await inspectHandoffFile(file,manifest.entries[slot]!.kind)
   if(!alive.current)return
   let total=0
   for(const [index,current] of files.current)if(index!==slot)total+=current.file.size
   if(total+file.size>handoffSessionLimit)throw Error('当前会话关联总量超过 512 MiB，请先取消部分关联')
   clearPreview()
   files.current.set(slot,{file,info});setLinked(prev=>({...prev,[slot]:info}))
   report('仅在当前面板关联素材 '+(slot+1)+'。已检查类型，未验证是否为同一原件。')
  })
 }
 function detach(slot:number){
  if(frozen)return
  clearPreview();files.current.delete(slot)
  setLinked(prev=>{const next={...prev};delete next[slot];return next})
  report('已取消本次关联，未删除本地文件')
 }
 function show(slot:number){
  if(frozen)return
  const item=files.current.get(slot)
  if(!item||!item.info.canPreview)return
  clearPreview()
  try{
   // File-backed Blob: no base64, full arrayBuffer, embedded media or React document mutation.
   const local=URL.createObjectURL(item.file.slice(0,item.file.size,item.info.mime))
   url.current=local;setPreview({slot,url:local,mime:item.info.mime})
  }catch{report('当前环境无法预览该文件，关联保留',true)}
 }
 return <section className="material-handoff" aria-label="素材交接清单">
  <header><small>本机 · 不含原件</small><h2>素材交接清单</h2>
  <p>超过 24 MiB 或包含外部媒体时，可另行交付只含引用位置与类型的清单。<strong>它不是工程备份、也不会恢复编辑器。</strong>需要另行交付有权分享的实际素材。</p></header>
  <fieldset disabled={frozen} className="material-handoff-controls"><legend>选择交接来源</legend>
   <label>生成清单的工程<select aria-label="生成清单的工程" value={selected} onChange={e=>setChosen(e.target.value)}>
    {!selected&&<option value="">暂无工程</option>}{workspace.projects.map(p=><option value={p.id} key={p.id}>{p.title}</option>)}
   </select></label>
   <button type="button" disabled={!selected} onClick={()=>void run(()=>{reset(buildMaterialHandoff(workspace,selected));report('已生成素材位置清单。不会读取外部地址或打包原件。')})}>生成素材清单</button>
   <label>导入交接清单<input aria-label="导入交接清单" type="file" accept=".json,application/json" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';void importList(file)}}/></label>
   {manifest&&<button type="button" onClick={()=>void run(async()=>{
    await downloadEditorFile(new Blob([encodeMaterialHandoff(manifest)],{type:'application/json'}),'Studio-material-handoff.json')
    report('已发起清单导出；未包含本次关联文件、路径、名称或账号信息。')
   })}>下载清单（不含文件）</button>}
  </fieldset>
  {manifest&&<div aria-label="素材关联工作区">
   <p className="material-handoff-summary">引用位置 {manifest.entries.length} 项 · 本次已关联 {Object.keys(linked).length} 项 · 尚未关联 {manifest.entries.length-Object.keys(linked).length} 项</p>
   <p>同一个文件可能对应多个位置。原处为空的未创作占位不列入；缺失的已有作品引用列入。内嵌大小根据编码长度估算，尺寸仅在文件头可识别时显示。</p>
   {!manifest.entries.length&&<p>当前没有可交接的媒体引用。</p>}
   <ol className="material-handoff-list">{manifest.entries.map((entry,i)=>{
    const info=linked[i]
    return <li key={entry.location+entry.position.join('.')} className="material-handoff-row">
     <div><strong>{i+1}. {labelHandoffEntry(entry)}</strong><span>{kinds[entry.kind]} · {sources[entry.source]}</span>
      {entry.mime&&<span>{entry.mime} · 约 {size(entry.bytes!)}{entry.width?' · '+entry.width+' × '+entry.height:''}</span>}
      {info?<span className="material-handoff-linked">本次已关联：{info.mime} · {size(info.bytes)}{info.width?' · '+info.width+' × '+info.height:''}{info.canPreview?'':' · 当前尺寸或格式不支持安全预览'}</span>:<span>尚未关联本地文件</span>}</div>
     <div className="material-handoff-actions"><label>{info?'更换本地文件':'选择本地文件'}<input type="file" aria-label={'选择素材 '+(i+1)} disabled={frozen} accept={entry.kind==='image'?'image/png,image/jpeg,image/webp':entry.kind==='video'?'video/mp4':'image/png,image/jpeg,image/webp,video/mp4'} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';void attach(i,file)}}/></label>
      {info?.canPreview&&<button type="button" disabled={frozen} onClick={()=>show(i)}>本地预览</button>}
      {info&&<button type="button" disabled={frozen} onClick={()=>detach(i)}>取消关联</button>}</div>
    </li>
   })}</ol>
   {preview&&<div className="material-handoff-preview" aria-label="本地素材预览">
    <div><strong>素材 {preview.slot+1} · 本地只读预览</strong><button type="button" disabled={frozen} onClick={clearPreview}>关闭预览</button></div>
    {preview.mime==='video/mp4'?<video key={preview.url} src={preview.url} controls preload="metadata" onError={()=>report('本机无法解码该视频，关联仍保留。',true)}/>:<img key={preview.url} src={preview.url} alt={'本地素材 '+(preview.slot+1)} onError={()=>report('本机无法解码该图片，关联仍保留。',true)}/>}
   </div>}
  </div>}
  {notice&&<p role={bad?'alert':'status'} className={bad?'material-handoff-error':''}>{notice}</p>}
  <small>本功能仅读取主动选择文件的有限文件头；不联网、不保存文件名或路径、不向工作区、SQLite 或支付服务写入关联。图片最多 64 MiB，MP4 最多 256 MiB，关联总量最多 512 MiB。关闭或离开面板后关联释放，需重新选择；仅凭类型不能证明原件相同。</small>
 </section>
}
