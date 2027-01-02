import {useEffect,useMemo,useRef,useState} from 'react'
import {downloadEditorFile} from './downloadEditorFile'
import {frameAt,productionSheet,reviewFrames,reviewGaps,reviewTime} from './storyboardReview'
import type {Shot} from './storyboard'
import './storyboardReview.css'
import AnimaticExport from './AnimaticExport'

export default function StoryboardReview({shots,select}:{shots:Shot[];select:(id:string)=>void}){
 const [visible,setVisible]=useState(false),[playing,setPlaying]=useState(false),[position,setPosition]=useState(0),[notice,setNotice]=useState('')
 const cursor=useRef(0)
 const frames=useMemo(()=>reviewFrames(shots),[shots])
 const total=frames.at(-1)?.endMs||0
 const time=Math.min(position,total)
 const f=frameAt(frames,time)
 const timing=JSON.stringify(frames.map(r=>[r.shot.id,r.endMs]))
 const setAt=(value:number)=>{cursor.current=value;setPosition(value)}
 useEffect(()=>{setPlaying(false);setAt(0)},[timing])
 useEffect(()=>{const blur=()=>{if(document.hidden)setPlaying(false)};document.addEventListener('visibilitychange',blur);return()=>document.removeEventListener('visibilitychange',blur)},[])
 useEffect(()=>{
  if(!playing||!visible)return
  const start=performance.now(),base=cursor.current
  const tick=window.setInterval(()=>{
   const ms=Math.min(total,base+performance.now()-start)
   setAt(ms);if(ms>=total)setPlaying(false)
  },100)
  return()=>window.clearInterval(tick)
 },[playing,visible,total,timing])
 const seek=(value:number)=>{setPlaying(false);setAt(Math.min(total,Math.max(0,value)))}
 const toggle=()=>{if(playing){setPlaying(false);return}if(time>=total)setAt(0);setPlaying(true)}
 const deliver=async()=>{
  try{await downloadEditorFile(new Blob([productionSheet(frames)],{type:'text/plain;charset=utf-8'}),'分镜制作交接单.txt');setNotice('已发起交接单导出。')}catch(e){setNotice(e instanceof Error?e.message:'交接单导出失败')}
 }
 if(!f)return null
 const gaps=reviewGaps(f.shot)
 return <details className="ks-review" onToggle={e=>{const open=e.currentTarget.open;setVisible(open);if(!open)setPlaying(false)}}>
  <summary>审片台 · 检查镜头与交付</summary>
  {visible&&<><p>按分镜计划时长预览参考图和对白，不加载成片、不播放声音。拖动进度条或切镜会暂停。</p>
   <div className="ks-review-stage" aria-label="本地分镜预览"><strong>镜 {f.ordinal} / {frames.length} · {f.shot.title}</strong>
   {f.shot.image?<img src={f.shot.image} alt={'镜 '+f.ordinal+' 的本地参考图'}/>:<span>{f.shot.visual||'该镜头还没有画面说明或参考图。'}</span>}
   {f.shot.dialogue&&<span className="ks-review-caption">{f.shot.dialogue}</span>}</div>
   <label className="ks-review-time">预览位置：{reviewTime(time)} / {reviewTime(total)}<input type="range" aria-label="分镜预览位置" min="0" max={total} step="100" value={Math.round(time)} onChange={e=>seek(Number(e.currentTarget.value))}/></label>
   <div className="ks-review-actions"><button type="button" onClick={toggle}>{playing?'暂停预览':time>=total?'从头预览':'播放分镜'}</button>
    <button type="button" disabled={f.ordinal===1} onClick={()=>seek(frames[f.ordinal-2].startMs)}>上一镜</button><button type="button" disabled={f.ordinal===frames.length} onClick={()=>seek(frames[f.ordinal].startMs)}>下一镜</button>
    <button type="button" onClick={()=>{setPlaying(false);select(f.shot.id);setNotice('已在下方编辑器定位到镜头 '+f.ordinal+'。')}}>编辑当前镜头</button><button type="button" onClick={deliver}>导出制作交接单</button></div>
   <p>当前镜头：{gaps.length?gaps.join('；'):'已填画面并关联作品'}。已关联作品 {frames.filter(r=>r.shot.clipWorkId).length} / {frames.length} 镜。</p>{notice&&<p role="status">{notice}</p>}
   <AnimaticExport shots={shots}/>
  </>}
 </details>
}
