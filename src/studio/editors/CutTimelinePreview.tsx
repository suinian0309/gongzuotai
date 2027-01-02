import {useEffect,useRef,useState} from 'react'
import type {SubtitleCue} from './cutTimeline'

export type CutPlayMode='none'|'shot'|'sequence'
type Props={file:File;inMs:number;durationMs:number;atMs:number;seekVersion:number;mode:CutPlayMode;cues:SubtitleCue[];progress:(atMs:number,finished:boolean)=>void;fail:(text:string)=>void}
export default function CutTimelinePreview(props:Props){
 const {file,inMs,durationMs,seekVersion,mode,cues,atMs}=props
 const latest=useRef(props);latest.current=props
 const video=useRef<HTMLVideoElement>(null),alive=useRef(false),ended=useRef(false),last=useRef(-1),generation=useRef(0)
 const [loaded,setLoaded]=useState(false),[seeking,setSeeking]=useState(false),[problem,setProblem]=useState('')
 function apply(){
  const v=video.current,p=latest.current
  if(!v||v.readyState<2||!Number.isFinite(v.duration))return
  const gen=++generation.current
  v.pause();ended.current=false;last.current=-1
  const target=Math.max(0,Math.min(v.duration-.001,(p.inMs+Math.min(p.atMs,Math.max(0,p.durationMs-1)))/1000))
  if(Math.abs(v.currentTime-target)>.002){try{v.currentTime=target}catch{p.fail('无法定位本地源片。');return}}
  if(p.mode!=='none'){
   void v.play().catch(()=>{if(alive.current&&generation.current===gen&&latest.current.mode!=='none'){setProblem('浏览器阻止了播放，请重新点击预览。');latest.current.fail('无法播放本地源片。')}})
  }
 }
 useEffect(()=>{const v=video.current;if(!v)return
  const u=URL.createObjectURL(file);alive.current=true;setLoaded(false);setProblem('')
  v.src=u
  return()=>{alive.current=false;++generation.current;v.pause();v.removeAttribute('src');v.load();URL.revokeObjectURL(u)}
 },[file])
 useEffect(()=>{apply()},[inMs,durationMs,seekVersion,mode])
 useEffect(()=>{
  if(mode==='none')return
  let raf=0
  const tick=()=>{
   const v=video.current,p=latest.current
   if(v&&!v.seeking&&v.readyState>=2&&!ended.current){
    const local=Math.max(0,Math.round(v.currentTime*1000-p.inMs)),finished=local>=p.durationMs-2||v.ended
    if(v.ended&&local<p.durationMs-150){ended.current=true;p.fail('源片提前结束，预览已停止。');return}
    if(finished){ended.current=true;v.pause();p.progress(p.durationMs,true);return}
    if(!v.paused&&(last.current<0||Math.abs(local-last.current)>=33)){last.current=local;p.progress(local,false)}
   }
   raf=requestAnimationFrame(tick)
  }
  const hidden=()=>{if(document.hidden){video.current?.pause();latest.current.fail('已暂停：回到当前页面后可继续预览。')}}
  document.addEventListener('visibilitychange',hidden);raf=requestAnimationFrame(tick)
  return()=>{cancelAnimationFrame(raf);document.removeEventListener('visibilitychange',hidden)}
 },[mode,inMs,durationMs,seekVersion])
 const active=atMs<durationMs?cues.find(c=>c.startMs<=atMs&&atMs<c.endMs):undefined
 return <div className="ks-cut-monitor">
  <video ref={video} muted playsInline preload="auto" aria-label="本地剪辑预览" onLoadedData={()=>{setLoaded(true);apply()}} onSeeking={()=>setSeeking(true)} onSeeked={()=>setSeeking(false)} onError={()=>{setProblem('本地源片无法解码');latest.current.fail('本地源片无法解码。')}}/>
  {active&&loaded&&!seeking&&!problem&&<div aria-label="实时字幕" role="note" className="ks-cut-monitor-caption">{active.text}</div>}
  {(!loaded||seeking||problem)&&<div className="ks-cut-monitor-state" aria-live="polite">{problem||(!loaded?'正在读取本地原片…':'正在定位…')}</div>}
 </div>
}
