import {useEffect,useRef,useState} from 'react'
import type {CanvasDraftNode} from './WebCanvasModel'
import {contents,directory,type AssetDir,type AssetHead} from './webAssetClient'
import {createPrivatePreviewUrl,missingPrivateBindings,privateChoices,privatePreviewLimit,reconcilePrivateBindings,samePrivateHead,validatePrivateHead,type PrivateBinding,type PrivateCanvasView} from './webCanvasPrivateReference'

type Preview={nodeId:string;url:string}
export function WebCanvasPrivateReferences({nodes,disabled,onNewPlaceholder,onFocus,onViews}:{nodes:CanvasDraftNode[];disabled:boolean;onNewPlaceholder:()=>string;onFocus?:(id:string)=>void;onViews:(views:Record<string,PrivateCanvasView>)=>void}){
 const [dir,setDir]=useState<AssetDir>(),[selected,setSelected]=useState(''),[target,setTarget]=useState(''),[links,setLinks]=useState<PrivateBinding[]>([]),[preview,setPreview]=useState<Preview>()
 const [busy,setBusy]=useState(false),[note,setNote]=useState(''),[error,setError]=useState(false)
 const liveNodes=useRef(nodes),liveLinks=useRef<PrivateBinding[]>([]),previewRef=useRef<Preview>(),epoch=useRef(0),op=useRef<AbortController>(),lock=useRef(false)
 liveNodes.current=nodes
 function report(text:string,bad=false){setNote(text);setError(bad)}
 function updateLinks(next:PrivateBinding[]){liveLinks.current=next;setLinks(next)}
 function revokePreview(){if(previewRef.current)URL.revokeObjectURL(previewRef.current.url);previewRef.current=undefined;setPreview(undefined)}
 function invalidate(message:string,bad=false){epoch.current++;op.current?.abort();op.current=undefined;lock.current=false;setBusy(false);setDir(undefined);setSelected('');revokePreview();updateLinks(missingPrivateBindings(liveLinks.current));report(message,bad)}
 useEffect(()=>{
  const clear=()=>invalidate('私有图片授权视图已清理；文字占位仍保留，需重新选择。'),hidden=()=>{if(document.visibilityState==='hidden')clear()}
  window.addEventListener('pagehide',clear);window.addEventListener('offline',clear);document.addEventListener('visibilitychange',hidden)
  return()=>{epoch.current++;op.current?.abort();if(previewRef.current)URL.revokeObjectURL(previewRef.current.url);previewRef.current=undefined;onViews({});window.removeEventListener('pagehide',clear);window.removeEventListener('offline',clear);document.removeEventListener('visibilitychange',hidden)}
 },[onViews])
 useEffect(()=>{if(!dir)return;const timer=setTimeout(()=>invalidate('原素材会话视图已过期，临时引用已清理。'),300000);return()=>clearTimeout(timer)},[dir?.context])
 useEffect(()=>{if(!preview)return;const timer=setTimeout(()=>{revokePreview();report('本机图片临时预览已到期，需手动重新读取。')},120000);return()=>clearTimeout(timer)},[preview])
 useEffect(()=>{
  const known=new Set(nodes.filter(n=>n.kind==='text').map(n=>n.id)),keep=liveLinks.current.filter(l=>known.has(l.nodeId))
  if(keep.length!==liveLinks.current.length)updateLinks(keep)
  if(previewRef.current&&!known.has(previewRef.current.nodeId))revokePreview()
 },[nodes])
 useEffect(()=>{
  const map:Record<string,PrivateCanvasView>=Object.create(null)
  for(const l of links)map[l.nodeId]={state:l.state,...(l.state==='linked'&&preview?.nodeId===l.nodeId?{previewUrl:preview.url}:{})}
  onViews(map)
 },[links,preview,onViews])
 async function run(fn:(signal:AbortSignal,current:()=>boolean)=>Promise<void>){
  if(disabled||lock.current)return
  lock.current=true;setBusy(true);report('');const n=++epoch.current,c=new AbortController();op.current=c;const ok=()=>n===epoch.current&&!c.signal.aborted
  try{await fn(c.signal,ok)}catch(e){if(ok())invalidate((e instanceof Error?e.message:'私有图片操作失败。')+' 旧引用已清理，请明确重新读取和选择。',true)}
  finally{if(ok()){lock.current=false;op.current=undefined;setBusy(false)}}
 }
 function read(){
  const previous=dir;revokePreview()
  void run(async(signal,ok)=>{
   const fresh=await directory(signal);if(!ok())return
   const reconciled=reconcilePrivateBindings(liveLinks.current,previous?.context,fresh)
   updateLinks(reconciled);setSelected('');setDir(fresh)
   report(previous&&previous.context!==fresh.context?'素材会话已变化；旧引用显示缺失，当前目录必须重新选择。':reconciled.some(r=>r.state==='missing')?'已重新核对目录；缺失引用已解除，不会自动恢复。':'已读取当前账号的图片元数据，未下载任何文件。')
  })
 }
 const choices=dir?privateChoices(dir):[],picked=choices.find(h=>h.id===selected),node=nodes.find(n=>n.id===target&&n.kind==='text')
 function bind(create:boolean){
  const before=dir,expected=picked,existing=target
  if(!before||!expected||!create&&!node||!create&&liveLinks.current.some(l=>l.nodeId===existing&&l.state==='linked'))return
  revokePreview()
  void run(async(signal,ok)=>{
   const fresh=await directory(signal);if(!ok())return
   const head=validatePrivateHead(before,fresh,expected)
   const nodeId=create?onNewPlaceholder():existing
   if(!create&&!liveNodes.current.some(n=>n.id===nodeId&&n.kind==='text'))throw Error('所选文字占位已变化。')
   const next=reconcilePrivateBindings(liveLinks.current,before.context,fresh).filter(l=>l.nodeId!==nodeId)
   updateLinks([...next,{nodeId,state:'linked',head}]);setDir(fresh);report('已明确绑定临时图片引用，仅显示授权时点的元数据；尚未下载图片。')
  })
 }
 function inspect(link:PrivateBinding){
  const before=dir
  if(!before||link.state!=='linked'||link.head.bytes>privatePreviewLimit)return
  const expected=link.head;revokePreview()
  void run(async(signal,ok)=>{
   let url:string|undefined
   try{
    const current=await directory(signal);if(!ok())return
    const head=validatePrivateHead(before,current,expected),blob=await contents(current,head,signal);if(!ok())return
    url=await createPrivatePreviewUrl(head,blob,signal);if(!ok())return
    // The second metadata check catches deletion/identity changes during the read/decode.
    const latest=await directory(signal);if(!ok())return
    validatePrivateHead(current,latest,head)
    if(!liveNodes.current.some(n=>n.id===link.nodeId&&n.kind==='text')||
       !liveLinks.current.some(l=>l.nodeId===link.nodeId&&l.state==='linked'&&samePrivateHead(l.head,head)))throw Error('私有图片对应占位已解除。')
    updateLinks(reconcilePrivateBindings(liveLinks.current,before.context,latest));setDir(latest)
    const ready={nodeId:link.nodeId,url};previewRef.current=ready;setPreview(ready);url=undefined;report('已在当前文字占位显示临时只读图片；没有复制原件到画布或本机作品库。')
   }finally{if(url)URL.revokeObjectURL(url)}
  })
 }
 return <section className="ks-canvas-template-library" aria-label="画布临时私有图片引用"><h3>画布临时私有图片引用</h3>
 <p>只通过现有私有素材服务和当前真实账户授权读取本人图片。图中仅保留文字占位与说明；私有图片、资产标识、文件名和临时地址不进入本机版本、模板、PNG、JSON或账户工程。重新打开占位须重新明确选择；这是本机临时引用，不是跨设备素材同步。</p>
 <div className="ks-canvas-actions"><button type="button" disabled={disabled||busy} onClick={read}>{dir?'重新核对私有图片目录':'读取我的私有图片'}</button>{dir&&<button type="button" onClick={()=>invalidate('已隐藏目录与临时图片引用；原文件和文字占位未改。')}>隐藏私有图片与引用</button>}</div>
 {dir&&<fieldset disabled={disabled||busy}><legend>从已授权图片选择引用</legend><label>本人私有图片<select aria-label="画布私有图片选择" value={picked?.id??''} onChange={e=>setSelected(e.target.value)}><option value="">选择本人账户图片</option>{choices.map(h=><option value={h.id} key={h.id}>{h.name} · {h.bytes.toLocaleString()} 字节{h.bytes>privatePreviewLimit?'（超过临时预览上限）':''}</option>)}</select></label>
 <div className="ks-canvas-actions"><button type="button" disabled={!picked||nodes.length>=80} onClick={()=>bind(true)}>添加私有图片文字占位</button></div>
 <label>或绑定现有文字节点<select aria-label="私有图片绑定的文字节点" value={node?.id??''} onChange={e=>setTarget(e.target.value)}><option value="">选择一个现有文字节点</option>{nodes.filter(n=>n.kind==='text').map(n=><option key={n.id} value={n.id}>{n.title||'未命名文字节点'}</option>)}</select></label>
 <button type="button" disabled={!picked||!node||links.some(l=>l.nodeId===target&&l.state==='linked')} onClick={()=>bind(false)}>绑定所选文字节点（仅本机）</button><small>绑定和重新核对只查元数据；明确打开预览时才读取单张图片，最多4 MiB。</small></fieldset>}
 {!!links.length&&<div aria-label="当前画布临时引用"><h4>当前临时引用</h4>{links.map(l=><div key={l.nodeId} className="ks-canvas-version-row"><span>{nodes.find(n=>n.id===l.nodeId)?.title||'文字占位'} · {l.state==='missing'?'引用缺失或授权已清除，需重新绑定':l.head.name+' · 已绑定（不进入存档）'}</span>{l.state==='linked'&&<button type="button" disabled={disabled||busy||!dir||l.head.bytes>privatePreviewLimit} onClick={()=>inspect(l)}>{preview?.nodeId===l.nodeId?'重新读取此私有图片':'读取此私有图片预览'}</button>}
 {preview?.nodeId===l.nodeId&&<button type="button" onClick={()=>revokePreview()}>关闭此私有图片预览</button>}
 {onFocus&&<button type="button" disabled={disabled||busy} onClick={()=>onFocus(l.nodeId)}>定位对应文字占位</button>}
 <button type="button" disabled={busy} onClick={()=>{if(preview?.nodeId===l.nodeId)revokePreview();updateLinks(liveLinks.current.filter(x=>x.nodeId!==l.nodeId));report('已解除本机临时引用；原账户文件与文字占位未改。')}}>解除此临时引用</button></div>)}</div>}
 <p><small>切换/恢复画布版本、离开或隐藏页面、离线、授权过期时移除私有元数据和预览；删除或授权变化在下一次明确重新核对/读取时显示缺失。不会自动重联、轮询、上传或调用模型。</small></p>
 {note&&<p role={error?'alert':'status'}>{note}</p>}{busy&&<p role="status">正在核对，只读请求…</p>}</section>
}
