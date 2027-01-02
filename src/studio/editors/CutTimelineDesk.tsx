import {useEffect,useRef,useState} from 'react'
import {blankCut,cutLimits,issues,ms,reviewManifest,tracksVtt,type CutTrack} from './cutTimeline'
import {exportCutVideo,identifyCutFile} from './cutTimelineRender'
import {moveShot,newClipRevision,type Storyboard} from './storyboard'
import {downloadEditorFile} from './downloadEditorFile'
import './cutTimeline.css'

type Props={doc:Storyboard;selected:string;select:(id:string)=>void;current:()=>Storyboard;save:(doc:Storyboard)=>boolean}
const sec=(n:number)=>(n/1000).toFixed(2)
const numberMs=(v:string)=>v.trim()&&Number.isFinite(Number(v))?Math.round(Number(v)*1000):-1
export default function CutTimelineDesk({doc,selected,select,current,save}:Props){
 const shot=doc.shots.find(s=>s.id===selected)||doc.shots[0],t=shot.cutTrack||blankCut(),idx=doc.shots.findIndex(s=>s.id===shot.id)
 const live=useRef(true),operation=useRef<AbortController>(),files=useRef(new Map<string,File>()),video=useRef<HTMLVideoElement>(null)
 const [rev,redraw]=useState(0),[open,setOpen]=useState(false),[busy,working]=useState(false),[progress,setProgress]=useState(0),[notice,msg]=useState('')
 const [url,setUrl]=useState(''),[inText,setInText]=useState('0'),[duration,setDuration]=useState(''),[start,setStart]=useState('0'),[end,setEnd]=useState('1'),[text,setText]=useState(''),[edit,setEdit]=useState<number|null>(null),[at,setAt]=useState('0'),[note,setNote]=useState('')
 const hasFile=!!(t.source&&files.current.has(t.source.digest))
 useEffect(()=>{live.current=true;return()=>{live.current=false;operation.current?.abort();files.current.clear()}},[])
 useEffect(()=>{setDuration(String(shot.seconds));setInText(String(t.inMs/1000))},[shot.id,shot.seconds,t.inMs])
 useEffect(()=>{setText('');setEdit(null);setNote('');setAt('0');setStart('0');setEnd(String(Math.min(1,shot.seconds)))},[shot.id])
 useEffect(()=>{const f=t.source&&files.current.get(t.source.digest);if(!open||!f){setUrl('');return}const u=URL.createObjectURL(f);setUrl(u);return()=>URL.revokeObjectURL(u)},[t.source?.digest,open,rev])
 function write(fn:(old:CutTrack)=>CutTrack,seconds?:number,id=shot.id){
  const d=current(),s=d.shots.find(s=>s.id===id);if(!s){msg('该镜头已移除，未写入');return false}
  return save({...d,shots:d.shots.map(k=>k.id===id?{...k,...(seconds===undefined||seconds===k.seconds?{}:{seconds,clipWorkId:undefined,clipRevision:newClipRevision()}),cutTrack:fn(k.cutTrack||blankCut())}:k)})
 }
 const run=async(fn:(signal:AbortSignal)=>Promise<void>)=>{if(operation.current)return;const ac=new AbortController();operation.current=ac;working(true);setProgress(0);try{await fn(ac.signal)}catch(e){if(live.current)msg(e instanceof Error?e.message:'操作失败')}finally{operation.current=undefined;if(live.current)working(false)}}
 const attach=(file?:File)=>{if(!file)return;const id=shot.id,prior=t.source;void run(async sig=>{
  const desc=await identifyCutFile(file,sig);if(!live.current||sig.aborted)return
  if(prior&&prior.digest!==desc.digest&&!window.confirm('所选文件与原件不同。替换素材并从 0 秒开始？'))return
  let sum=file.size;const used=new Set(current().shots.map(s=>s.cutTrack?.source?.digest).filter(Boolean))
  for(const [digest,f] of files.current){if(!used.has(digest)){files.current.delete(digest);continue}if(digest!==desc.digest)sum+=f.size}
  if(sum>128*1024*1024)throw Error('已载入的源片超过 128 MiB；请减少镜头或分开工程。')
  if(write(v=>({...v,source:desc,inMs:desc.digest===v.source?.digest?v.inMs:0}),undefined,id)){files.current.set(desc.digest,file);redraw(v=>v+1);msg('已核对本地原件；工程仅保存剪辑参数，不保存视频字节。')}
 })}
 const trim=()=>{const n=numberMs(inText),len=numberMs(duration);if(n<0||len<500||len>300000||len%100!==0||(!t.source&&n!==0)){msg('入点不得小于 0；时长 0.5–300 秒，步进 0.1 秒。');return}
  if(t.source&&n+len>t.source.durationMs){msg('出点超过本地素材时长，原剪辑未改变。');return}
  if(write(v=>({...v,inMs:n}),len/1000))msg('剪辑范围已保存，其他镜头的时间码已自动重排。')
 }
 const putCue=()=>{const a=numberMs(start),b=numberMs(end),str=text.trim().replace(/[\x00-\x1f\x7f]/g,' ')
  if(!str||a<0||b<=a||b>ms(shot)){msg('请填写字幕，起止须落在本镜头内。');return}
  if((edit===null&&t.cues.length>=cutLimits.cues)||t.cues.some((c,i)=>i!==edit&&a<c.endMs&&b>c.startMs)){msg('字幕轨已满或时间与另一条字幕重叠。');return}
  const cues=t.cues.slice(),cue={startMs:a,endMs:b,text:str};if(edit===null)cues.push(cue);else cues[edit]=cue
  if(write(v=>({...v,cues:cues.sort((l,r)=>l.startMs-r.startMs)}))){setText('');setEdit(null);msg('字幕已写入镜头时间线。')}
 }
 const addNote=()=>{const n=numberMs(at),value=note.trim().replace(/[\x00-\x1f\x7f]/g,' ');if(n<0||n>=ms(shot)||!value||t.notes.length>=cutLimits.notes){msg('请填写镜头范围内的时间与审片意见（最多32项）。');return}
  if(write(v=>({...v,notes:[...v.notes,{atMs:n,text:value,done:false}]}))){setNote('');msg('审片意见已保存。')}
 }
 const deliver=async(kind:'vtt'|'manifest'|'video')=>void run(async sig=>{const shots=current().shots
  const blob=kind==='video'?await exportCutVideo(shots,files.current,sig,setProgress):kind==='vtt'?new Blob([tracksVtt(shots)],{type:'text/vtt;charset=utf-8'}):new Blob([JSON.stringify(reviewManifest(shots),null,2)],{type:'application/json'})
  if(sig.aborted)return;await downloadEditorFile(blob,kind==='video'?'时间线剪辑-静音.webm':kind==='vtt'?'时间线字幕.vtt':'剪辑与审片清单.json');msg('已导出'+(kind==='video'?'本地静音剪辑。':kind==='vtt'?'定时字幕。':'剪辑与审片清单（不包含原片）。'))
 })
 return <details className="ks-cut" onToggle={e=>{const next=e.currentTarget.open;setOpen(next);if(!next){video.current?.pause();operation.current?.abort()}}}>
 <summary>专业时间线 · 源片剪辑、字幕与审片</summary>
 {open&&<><p>使用你有权编辑的本地原片。剪辑参数随项目保存；刷新后需重新选择原片，不上传，也不保留原声。</p>
 <fieldset disabled={busy}><legend>镜头时间线</legend><div className="ks-cut-tracks">{doc.shots.map((s,i)=><button type="button" aria-pressed={s.id===shot.id} key={s.id} onClick={()=>select(s.id)}>{i+1} · {s.title}<small>{s.seconds}s · {s.cutTrack?.source?'源片':'无源片'} · {s.cutTrack?.cues?.length||0} 条字幕</small></button>)}</div>
 <button type="button" disabled={!idx} onClick={()=>save({...current(),shots:moveShot(current().shots,shot.id,-1)})}>镜头前移</button>
 <button type="button" disabled={idx===doc.shots.length-1} onClick={()=>save({...current(),shots:moveShot(current().shots,shot.id,1)})}>镜头后移</button></fieldset>
 <fieldset disabled={busy}><legend>素材轨 · {shot.title}</legend>
 <label>选择有权使用的源片<input type="file" aria-label="时间线源片" accept=".mp4,.webm,.mov" onChange={e=>{attach(e.currentTarget.files?.[0]);e.currentTarget.value=''}}/></label>
 <p>{t.source?t.source.name+' · '+sec(t.source.durationMs)+'s · '+(hasFile?'原件已匹配':'待重新选择原件'):'未关联源片'}</p>
 {url&&<video ref={video} muted playsInline src={url} aria-label="本地剪辑预览" onTimeUpdate={e=>{if(e.currentTarget.currentTime*1000>=t.inMs+ms(shot))e.currentTarget.pause()}}/>}
 <div className="ks-cut-fields"><label>源片入点（秒）<input type="number" min="0" step=".01" value={inText} onChange={e=>setInText(e.target.value)}/></label>
 <label>剪辑时长（秒）<input type="number" min=".5" max="300" step=".1" value={duration} onChange={e=>setDuration(e.target.value)}/></label><button type="button" onClick={trim}>保存剪辑范围</button>
 <button type="button" disabled={!hasFile} onClick={()=>{const v=video.current;if(v){v.currentTime=t.inMs/1000;void v.play().catch(()=>msg('无法预览。'))}}}>预览本段</button></div>
 {issues(shot).map(s=><p key={s} role="alert">{s}</p>)}</fieldset>
 <fieldset disabled={busy}><legend>字幕轨 · 镜头内时间</legend>
 <div className="ks-cut-fields"><label>字幕起点（秒）<input type="number" min="0" step=".01" value={start} onChange={e=>setStart(e.target.value)}/></label>
 <label>字幕终点（秒）<input type="number" min=".01" step=".01" value={end} onChange={e=>setEnd(e.target.value)}/></label></div>
 <label>字幕文本<input value={text} maxLength={500} onChange={e=>setText(e.target.value)}/></label><button type="button" onClick={putCue}>{edit===null?'添加时间字幕':'保存字幕修改'}</button>
 {edit!==null&&<button type="button" onClick={()=>{setEdit(null);setText('')}}>取消编辑</button>}
 <ul>{t.cues.map((c,i)=><li key={i}><time>{sec(c.startMs)}–{sec(c.endMs)}s</time> {c.text} <button type="button" onClick={()=>{setEdit(i);setStart(String(c.startMs/1000));setEnd(String(c.endMs/1000));setText(c.text)}}>编辑字幕 {i+1}</button><button type="button" onClick={()=>{if(write(v=>({...v,cues:v.cues.filter((_,j)=>i!==j)}))){setEdit(null);setText('')}}}>删除字幕 {i+1}</button></li>)}</ul></fieldset>
 <fieldset disabled={busy}><legend>审片标记</legend><div className="ks-cut-fields"><label>标记位置（秒）<input type="number" min="0" step=".01" value={at} onChange={e=>setAt(e.target.value)}/></label><label>审片意见<input value={note} maxLength={500} onChange={e=>setNote(e.target.value)}/></label><button type="button" onClick={addNote}>记录审片意见</button></div>
 <ul>{t.notes.map((n,i)=><li key={i}><label><input type="checkbox" checked={n.done} onChange={()=>write(v=>({...v,notes:v.notes.map((it,j)=>i===j?{...it,done:!it.done}:it)}))}/>{sec(n.atMs)}s · {n.text} · {n.done?'已处理':'待处理'}</label><button type="button" onClick={()=>write(v=>({...v,notes:v.notes.filter((_,j)=>i!==j)}))}>删除标记 {i+1}</button></li>)}</ul></fieldset>
 <div className="ks-cut-actions"><button type="button" disabled={busy} onClick={()=>deliver('vtt')}>导出定时字幕 VTT</button><button type="button" disabled={busy} onClick={()=>deliver('manifest')}>导出剪辑与审片清单</button>
 <button type="button" disabled={busy} onClick={()=>deliver('video')}>导出源片剪辑 WebM（静音）</button>{busy&&<button type="button" onClick={()=>operation.current?.abort()}>取消当前操作 {progress}%</button>}</div><small>按镜头顺序硬切，输出 640×360，字幕烧录，无声音。一次最多 12 镜、60 秒。无匹配源片不会生成占位片代替。</small><p role="status">{notice}</p></>}</details>
}
