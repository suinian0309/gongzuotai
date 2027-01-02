import {useEffect,useMemo,useRef,useState} from 'react'
import type {Shot} from './storyboard'
import {animaticLimits,animaticSizes,planAnimatic,renderSilentAnimatic,webmSupport,type AnimaticPlan,type AnimaticSize} from './silentAnimatic'
import {downloadEditorFile} from './downloadEditorFile'
import './silentAnimatic.css'

type Result={blob:Blob;url:string;plan:AnimaticPlan}
const androidBridge=()=>!!(window as Window&{StudioAndroid?:{saveEditor?:unknown}}).StudioAndroid?.saveEditor
export default function AnimaticExport({shots}:{shots:Shot[]}){
 const [first,setFirst]=useState('1'),[last,setLast]=useState(String(shots.length)),[size,setSize]=useState<AnimaticSize>('landscape')
 const [allow,setAllow]=useState(false),[rights,setRights]=useState(false),[busy,setBusy]=useState(false),[saving,setSaving]=useState(false)
 const [progress,setProgress]=useState(0),[stage,setStage]=useState(''),[message,setMessage]=useState(''),[result,setResult]=useState<Result>()
 const owner=useRef<AbortController>(),url=useRef<string>(),alive=useRef(true)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;owner.current?.abort();if(url.current)URL.revokeObjectURL(url.current)}},[])
 const supported=!!webmSupport()&&!androidBridge()
 const {plan,error}=useMemo(()=>{try{return {plan:planAnimatic(shots,Number(first),Number(last),size),error:''}}catch(e){return {plan:undefined,error:e instanceof Error?e.message:'预演计划无效'}}},[shots,first,last,size])
 const clear=()=>{if(url.current){URL.revokeObjectURL(url.current);url.current=undefined}setResult(undefined)}
 const generate=async()=>{
  if(!plan||busy||saving||!supported||!rights||plan.missing.length&&!allow)return
  clear();const controller=new AbortController();owner.current=controller;setBusy(true);setMessage('');setProgress(0);setStage('准备预演')
  try{
   const blob=await renderSilentAnimatic(plan,{signal:controller.signal,allowPlaceholders:allow,progress:(label,n)=>{if(alive.current){setStage(label);setProgress(n)}}})
   if(!alive.current||controller.signal.aborted)return
   const objectUrl=URL.createObjectURL(blob);url.current=objectUrl
   setResult({blob,url:objectUrl,plan});setMessage('预演片生成完成，解码检查通过。可播放并手动保存。')
  }catch(e){if(alive.current)setMessage(controller.signal.aborted?'已取消，本次没有生成或保存任何文件。':e instanceof Error?e.message:'预演生成失败')}
  finally{if(alive.current){setBusy(false);owner.current=undefined}}
 }
 const save=async()=>{
  if(!result||busy||saving)return
  setSaving(true);setMessage('')
  try{await downloadEditorFile(result.blob,'静音分镜预演-'+result.plan.first+'-'+result.plan.last+'.webm');if(alive.current)setMessage('已发起 WebM 文件保存。')}catch(e){if(alive.current)setMessage(e instanceof Error?e.message:'保存失败，可重新尝试')}
  finally{if(alive.current)setSaving(false)}
 }
 const disable=busy||saving||!supported
 return <section className="ks-animatic" aria-label="导出静音分镜预演片">
  <h4>静音分镜预演片 <small>WebM · 本地</small></h4>
  <p>用当前镜头的本地参考图和文本说明制成定时图卡；包含镜号、计划时长、景别、运镜和对白字幕。不是生成的实拍成片，不含音轨，不获取外链。超长文字会以省略号提示，完整对白另见 SRT。</p>
  {!supported&&<p role="status">{androidBridge()?'此 Android 客户端的文件桥尚不支持 WebM 保存，请使用桌面客户端。':'本客户端没有可用的 WebM 编码能力，请使用支持 Canvas 录制的桌面浏览器。'}</p>}
  <div className="ks-animatic-settings"><label>首镜<input type="number" aria-label="预演首镜" min="1" max={shots.length} step="1" value={first} disabled={disable} onChange={e=>setFirst(e.target.value)}/></label>
   <label>末镜<input type="number" aria-label="预演末镜" min="1" max={shots.length} step="1" value={last} disabled={disable} onChange={e=>setLast(e.target.value)}/></label>
   <label>画面规格<select aria-label="预演画面规格" value={size} disabled={disable} onChange={e=>setSize(e.target.value as AnimaticSize)}>{Object.entries(animaticSizes).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select></label>
  </div>
  {plan?<div className="ks-animatic-plan"><b>{plan.shots.length} 镜 · {plan.durationMs/1000} 秒 · {animaticSizes[size].label} · {animaticLimits.fps} fps</b><p>每次不超过 20 镜 / 60 秒 / 24 MiB。生成约需实际片长，请保持本窗口前台。</p>{!!plan.missing.length&&<p>下列镜头没有可用的本地参考图：{plan.missing.join('、')}。不访问其外部地址。</p>}</div>:<p role="alert">{error}</p>}
  {!!plan?.missing.length&&<label className="ks-animatic-check"><input type="checkbox" disabled={disable} checked={allow} onChange={e=>setAllow(e.target.checked)}/>明确用「占位 · 未提供画面」的原创新色卡代替缺图</label>}
  <label className="ks-animatic-check"><input type="checkbox" disabled={disable} checked={rights} onChange={e=>setRights(e.target.checked)}/>我有权使用所选参考图及文本；仅制作本地预演</label>
  <div className="ks-animatic-actions"><button type="button" className="ks-sb-primary" disabled={disable||!plan||!rights||!!plan.missing.length&&!allow} onClick={()=>void generate()}>生成静音预演 WebM</button>{busy&&<button type="button" onClick={()=>owner.current?.abort()}>取消生成</button>}</div>
  {busy&&<div><p role="status">{stage} · {Math.round(progress*100)}%</p><progress value={progress} max={1} aria-label="预演生成进度"/></div>}
  {result&&<div className="ks-animatic-result"><video controls muted playsInline preload="metadata" aria-label="已生成静音预演" src={result.url}/><p>生成时的第 {result.plan.first}–{result.plan.last} 镜 · 计划 {result.plan.durationMs/1000} 秒 · {(result.blob.size/(1024*1024)).toFixed(2)} MiB。之后的工程编辑需重新生成。</p>
   <div className="ks-animatic-actions"><button type="button" disabled={saving} onClick={()=>void save()}>保存 WebM 文件</button><button type="button" disabled={saving} onClick={clear}>清除预演文件</button></div></div>}
  {message&&<p role="status">{message}</p>}
 </section>
}
