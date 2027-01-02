import {useEffect,useState} from 'react'
import {audioIssues,audioLabel,cutAudioKinds,type CutAudioKind,type CutAudioLane} from './cutAudio'
import {cutClock} from './cutTimelineHead'

type Props={lanes:CutAudioLane[];shotMs:number;playheadMs:number;attach:(kind:CutAudioKind,file?:File)=>void;matched:(digest:string)=>boolean;save:(lane:CutAudioLane)=>void;remove:(kind:CutAudioKind)=>void;listen:(lane:CutAudioLane)=>void;stop:()=>void}
const asMs=(s:string)=>s.trim()&&Number.isFinite(Number(s))?Math.round(Number(s)*1000):-1
function AudioLane({kind,props}:{kind:CutAudioKind;props:Props}){
 const {lanes,shotMs,playheadMs,attach,matched,save,remove,listen,stop}=props,a=lanes.find(l=>l.kind===kind),label=audioLabel(kind)
 const [inText,setIn]=useState('0'),[atText,setAt]=useState('0'),[duration,setDuration]=useState(''),[gain,setGain]=useState('0')
 useEffect(()=>{setIn(String((a?.inMs||0)/1000));setAt(String((a?.atMs||0)/1000));setDuration(a?String(a.durationMs/1000):'');setGain(String(a?.gain||0))},[a?.source.digest,a?.inMs,a?.atMs,a?.durationMs,a?.gain])
 const ready=a&&matched(a.source.digest)
 return <section className="ks-cut-audio-lane" aria-label={label+'轨'}>
  <h4>{label}</h4>
  <label>选择有权使用的{label}原件<input aria-label={label+'原音频'} type="file" accept=".wav,.mp3,.m4a,.ogg,.webm,.flac" onChange={e=>{attach(kind,e.currentTarget.files?.[0]);e.currentTarget.value=''}}/></label>
  {a?<><p>{a.source.name} · {cutClock(a.source.durationMs)} · {ready?'音频原件已匹配':'待重新选择音频原件'}</p>
   <div className="ks-cut-fields">
    <label>{label}源入点（秒）<input type="number" min="0" step=".001" value={inText} onChange={e=>setIn(e.target.value)}/></label>
    <label>{label}镜头内起点（秒）<input type="number" min="0" step=".001" value={atText} onChange={e=>setAt(e.target.value)}/></label>
    <label>{label}时长（秒）<input type="number" min=".05" step=".001" value={duration} onChange={e=>setDuration(e.target.value)}/></label>
    <label>{label}音量（%）<input type="number" min="0" max="100" step="1" value={gain} onChange={e=>setGain(e.target.value)}/></label>
   </div>
   <div className="ks-cut-actions"><button type="button" onClick={()=>setAt(String(playheadMs/1000))}>播放头设为{label}起点</button><button type="button" onClick={()=>save({...a,inMs:asMs(inText),atMs:asMs(atText),durationMs:asMs(duration),gain:gain.trim()?Number(gain):-1})}>保存{label}轨设置</button>
    <button type="button" disabled={!ready||a.gain===0||audioIssues([a],shotMs).length>0} onClick={()=>listen(a)}>试听{label}</button><button type="button" onClick={stop}>停止{label}试听</button><button type="button" onClick={()=>remove(kind)}>移除{label}轨</button>
   </div><small>试听使用已经保存的源入点、时长与音量；连续预览与带声音导出使用镜头内起点同步。</small></>:<small>未添加{label}。仅手动导入本地有权使用的声音。</small>}
 </section>
}
export default function CutAudioDesk(props:Props){
 return <><p>原视频自带声音始终忽略。每镜头可独立添加一条配音和一条环境声（0.05–180 秒，≤16 MiB/文件，当前标签解码 PCM 总计 ≤96 MiB）。声音不会上传，刷新后需要重新选择原件。</p>
 {cutAudioKinds.map(kind=><AudioLane key={kind} kind={kind} props={props}/>)}
 {audioIssues(props.lanes,props.shotMs).map(text=><p role="alert" key={text}>{text}</p>)}</>
}
