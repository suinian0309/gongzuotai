import {useEffect,useRef,useState} from 'react'
import {LabIssue,labSpecLabel,loadLabResultBlob,readLabTask,type LabIdentity,type LabKind,type LabScope,type LabTask} from './webMediaLab'
type Props={scope:LabScope;identity:LabIdentity;mediaKind:LabKind;disabled?:boolean;actionLabel?:string;onTask:(t:LabTask)=>void;onUnavailable:()=>void;onGrantLost:(message:string)=>void}
const authLost=(e:unknown)=>e instanceof LabIssue&&['expired','signed-out','forbidden','context-changed','unavailable'].includes(e.state)
const text=(e:unknown)=>e instanceof Error?e.message:'未能取得原测试文件。'
export function WebMediaLabResult({scope,identity,mediaKind,disabled,actionLabel='',onTask,onUnavailable,onGrantLost}:Props){
 const [busy,setBusy]=useState<'preview'|'download'>(),[note,say]=useState(''),[preview,setPreview]=useState<{url:string;bytes:number;sha:string}>()
 const active=useRef<AbortController>(),urlRef=useRef(''),alive=useRef(true)
 const clear=()=>{if(urlRef.current){URL.revokeObjectURL(urlRef.current);urlRef.current=''}setPreview(undefined)}
 const valid=(c:AbortController)=>alive.current&&active.current===c&&!c.signal.aborted
 useEffect(()=>{
  alive.current=true
  const release=()=>{active.current?.abort();active.current=undefined;if(urlRef.current)URL.revokeObjectURL(urlRef.current);urlRef.current=''}
  const hide=()=>{release();setPreview(undefined);setBusy(undefined);say('已隐藏原件预览，请重新核对原操作。')}
  const visibility=()=>{if(document.visibilityState==='hidden')hide()}
  window.addEventListener('pagehide',hide);window.addEventListener('offline',hide);document.addEventListener('visibilitychange',visibility)
  return()=>{alive.current=false;release();window.removeEventListener('pagehide',hide);window.removeEventListener('offline',hide);document.removeEventListener('visibilitychange',visibility)}
 },[scope.context,identity.operationId,identity.groupId,mediaKind])
 async function receive(intent:'preview'|'download'){
  if(disabled||active.current||scope.expiresAt<=Date.now())return
  if(intent==='download'&&!window.confirm('下载已校验的本机合成'+(mediaKind==='image'?'原创 PNG':'固定 MP4')+'原件？不会生成任务、归档作品或产生消费。'))return
  const c=new AbortController();active.current=c;setBusy(intent);clear();say('')
  try{
   const t=await readLabTask(scope,identity,c.signal)
   if(!valid(c))return
   if(t.mediaKind!==mediaKind)throw new LabIssue('invalid-response')
   onTask(t)
   if(!t.resultAvailable){onUnavailable();throw new LabIssue('result-unavailable')}
   const blob=await loadLabResultBlob(scope,identity,mediaKind,c.signal)
   if(!valid(c))return
   const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))).map(x=>x.toString(16).padStart(2,'0')).join('')
   if(!valid(c))return
   const url=URL.createObjectURL(blob)
   if(intent==='preview'){urlRef.current=url;setPreview({url,bytes:blob.size,sha});say('已取得并校验原始测试文件；未归档或扣费。')}
   else{
    const a=document.createElement('a');a.href=url;a.download='Studio-合成测试-'+identity.operationId+(mediaKind==='image'?'.png':'.mp4');a.rel='noopener';document.body.append(a);a.click();a.remove()
    window.setTimeout(()=>URL.revokeObjectURL(url),2000);say('已发起原件下载；SHA-256 '+sha+' · '+blob.size+' 字节。未归档或生成新任务。')
   }
  }catch(e){if(valid(c)){clear();if(authLost(e)){onGrantLost(text(e));return}if(e instanceof LabIssue&&e.state==='result-unavailable')onUnavailable();say(text(e)+' 只核对原操作，不重发、不推断费用或退款。')}}
  finally{if(valid(c)){active.current=undefined;setBusy(undefined)}}
 }
 const close=()=>{clear();say('已关闭临时预览；原测试记录及本机已归档作品未删除。')}
 function badVideo(){clear();say('当前浏览器不能验证此 MP4 的预览规格；不显示替代画面。可重新校验并直接下载原件。')}
 return <section className="kw-lab-delivery" aria-label={'原测试文件交付'+actionLabel}>
  <p>仅当前合成原操作的本机原始字节 · {labSpecLabel(mediaKind)}。预览与下载各需重新核对原任务及原摘要，不生成新任务；关闭预览不会删除作品；若要删除已归档的本机作品，请在作品库按原工程引用保护明确操作，原测试记录保留。</p>
  <div className="kw-lab-actions"><button type="button" disabled={!!busy||disabled} onClick={()=>void receive('preview')}>校验并预览原件{actionLabel}</button><button type="button" disabled={!!busy||disabled} onClick={()=>void receive('download')}>下载已校验原件{actionLabel}</button>{preview&&<button type="button" onClick={close}>关闭原件预览{actionLabel}</button>}</div>
  {preview&&<div className="kw-lab-preview">
   {mediaKind==='image'?<img aria-label={'原创合成PNG原件'+actionLabel} src={preview.url} alt="本机原创几何测试图"/>:<video aria-label={'固定合成MP4原件'+actionLabel} src={preview.url} controls muted playsInline preload="metadata" onError={badVideo} onLoadedMetadata={e=>{const v=e.currentTarget;if(v.videoWidth!==1280||v.videoHeight!==720||!Number.isFinite(v.duration)||Math.abs(v.duration-15)>.2)badVideo()}}/>}
   <p>原件 {preview.bytes} 字节 · SHA-256 <code>{preview.sha}</code></p>
  </div>}
  <p role="status">{busy?'正在核对本机原始文件…':note}</p>
 </section>
}
