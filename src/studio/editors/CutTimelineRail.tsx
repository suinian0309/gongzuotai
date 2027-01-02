import {useEffect,useRef,useState} from 'react'
import {cutClock,globalCutHead,type CutHead,type CutSpan} from './cutTimelineHead'
import {audioLabel,cutAudioKinds} from './cutAudio'

type Target={kind:'cue'|'note';index:number}
type Props={spans:CutSpan[];head:CutHead;matched:(digest:string)=>boolean;seek:(head:CutHead,target?:Target)=>void}
export default function CutTimelineRail({spans,head,matched,seek}:Props){
 const span=spans.find(s=>s.shot.id===head.shotId)||spans[0],total=spans[spans.length-1].endMs,current=span.startMs+head.atMs
 const showAudio=spans.some(s=>s.shot.cutTrack?.audio?.length)
 const [zoom,setZoom]=useState(1),[draft,setDraft]=useState<string|null>(null),[error,setError]=useState('')
 const scroller=useRef<HTMLDivElement>(null),selected=useRef<HTMLDivElement>(null)
 useEffect(()=>{const root=scroller.current,cell=selected.current;if(!root||!cell)return
  const left=cell.offsetLeft,right=left+cell.offsetWidth,start=root.scrollLeft,end=start+root.clientWidth
  if(left<start||left>=end)root.scrollLeft=left
  else if(right>end&&cell.offsetWidth<=root.clientWidth)root.scrollLeft=right-root.clientWidth
 },[span.shot.id,span.index,zoom])
 const go=(atMs:number)=>{const next=globalCutHead(spans,atMs);if(next){setDraft(null);setError('');seek(next)}}
 const locate=()=>{const value=Number(draft??current/1000);if(draft?.trim()===''||!Number.isFinite(value)||value<0||value*1000>total+.001){setError('定位时间必须在工程时长内。');return}go(value*1000)}
 return <div className="ks-cut-rail">
  <div className="ks-cut-playhead-readout"><span role="timer" aria-label="全局播放头">{cutClock(current)}</span><span> / {cutClock(total)}</span><span>镜头 {span.index+1} · 镜头内 {cutClock(head.atMs)}</span></div>
  <div className="ks-cut-playhead-controls"><button type="button" onClick={()=>go(current-100)} aria-label="播放头后退0.1秒">−0.1s</button><button type="button" onClick={()=>go(current+100)} aria-label="播放头前进0.1秒">+0.1s</button>
   <label>全局定位（秒）<input type="number" step=".001" min="0" max={total/1000} value={draft??String(current/1000)} onChange={e=>{setDraft(e.target.value);setError('')}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();locate()}}}/></label><button type="button" onClick={locate}>定位播放头</button>
   <label>轨道缩放<select aria-label="轨道缩放" value={zoom} onChange={e=>setZoom(Number(e.target.value))}><option value={1}>标准</option><option value={2}>精细 ×2</option></select></label>
  </div>{error&&<p role="alert">{error}</p>}
  <label>全工程拖动定位<input className="ks-cut-scrubber" type="range" min="0" max={total} step="1" value={current} aria-valuetext={cutClock(current)} onChange={e=>go(Number(e.target.value))}/></label>
  <div className="ks-cut-rail-legend"><span>素材镜头</span><span>字幕块</span><span>● 审片标记</span>{showAudio&&<span>配音 / 环境声</span>}</div>
  <div ref={scroller} className="ks-cut-multitrack" role="region" tabIndex={0} aria-label="可横向滚动的多镜头轨道">
   {spans.map(s=>{const {shot,index,startMs,durationMs}=s,track=shot.cutTrack,isSelected=shot.id===head.shotId
    const fraction=(ms:number)=>Math.max(0,Math.min(100,ms/durationMs*100))
    const source=track?.source,available=source&&matched(source.digest)
    return <div key={shot.id} ref={isSelected?selected:undefined} className={'ks-cut-span'+(isSelected?' is-selected':'')} style={{width:Math.min(1200,Math.max(210,210+durationMs*.035)*zoom)}}>
      <div className="ks-cut-ruler"><span>{cutClock(startMs)}</span><span>{(durationMs/1000).toFixed(1)}s</span></div>
      <button type="button" className="ks-cut-clip" aria-pressed={isSelected} onClick={()=>seek({shotId:shot.id,atMs:0})} title={shot.title}><span>{String(index+1).padStart(2,'0')} · {shot.title}</span><small>{available?'本地源片就绪':source?'缺少原件':'未关联源片'}</small></button>
      <div className="ks-cut-time-row" title="单击本镜头任意位置定位播放头" onClick={e=>{const r=e.currentTarget.getBoundingClientRect();seek({shotId:shot.id,atMs:Math.max(0,Math.min(durationMs,Math.round((e.clientX-r.left)/Math.max(1,r.width)*durationMs)))})}}><span>00</span><span>{(durationMs/1000).toFixed(2)}s</span></div>
      <div className="ks-cut-cue-row">{track?.cues.length?track.cues.map((c,i)=><button type="button" key={i} style={{left:fraction(c.startMs)+'%',width:Math.max(0,fraction(c.endMs)-fraction(c.startMs))+'%'}} title={c.text} aria-label={`轨道编辑字幕：镜头 ${index+1}，${i+1}，${c.text}`} onClick={()=>seek({shotId:shot.id,atMs:Math.min(durationMs,c.startMs)},{kind:'cue',index:i})}>{c.text}</button>):<small>暂无字幕</small>}</div>
      <div className="ks-cut-note-row">{track?.notes.length?track.notes.map((n,i)=><button type="button" key={i} className={n.done?'is-done':''} title={n.text} aria-label={`定位审片标记：镜头 ${index+1}，${i+1}，${n.text}`} style={{left:'min('+fraction(n.atMs)+'%, calc(100% - 28px))'}} onClick={()=>seek({shotId:shot.id,atMs:Math.min(durationMs,n.atMs)},{kind:'note',index:i})}>{n.done?'✓':'●'}</button>):<small>暂无审片标记</small>}</div>
      {showAudio&&cutAudioKinds.map(kind=>{const lane=track?.audio?.find(a=>a.kind===kind);return <div key={kind} className={'ks-cut-sound-row '+kind}>{lane?<button type="button" title={lane.source.name+' · '+lane.gain+'%'} aria-label={'定位'+audioLabel(kind)+'：镜头 '+(index+1)} style={{left:fraction(lane.atMs)+'%',width:Math.max(0,fraction(lane.atMs+lane.durationMs)-fraction(lane.atMs))+'%'}} onClick={()=>seek({shotId:shot.id,atMs:Math.min(durationMs,lane.atMs)})}>{audioLabel(kind)} {lane.gain}%</button>:<small>暂无{audioLabel(kind)}</small>}</div>})}
      {isSelected&&<div aria-hidden="true" className="ks-cut-headline" style={{left:fraction(head.atMs)+'%'}}/>}
    </div>
   })}
  </div><small>点镜头选中，点时间刻度跳到镜头内位置，点字幕块直接进入编辑，点审片标记跳到对应时间。相近条目可在下方列表定位。</small>
 </div>
}
