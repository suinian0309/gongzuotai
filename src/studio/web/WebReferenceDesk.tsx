import {useEffect,useRef,useState} from 'react'
import {extractVideoFrame} from './vendor/beatdesign/video-frame'
import {downloadEditorFile} from '../editors/downloadEditorFile'
const maxBytes=96*1024*1024
type Capture={time:number;url:string}
export function WebReferenceDesk({onBrief,accountFile}:{onBrief:(s:string)=>void;accountFile?:File}){
 const [file,choose]=useState<File>(),[right,permit]=useState(false),[shots,show]=useState<Capture[]>([]),[duration,length]=useState(0),[notes,annotate]=useState<string[]>([]),[busy,wait]=useState(false),[msg,notice]=useState(''),[lang,language]=useState('中文')
 const refs=useRef<string[]>([]),run=useRef(0),activeSource=useRef<string>()
 function releaseSource(){if(activeSource.current){URL.revokeObjectURL(activeSource.current);activeSource.current=undefined}}
 function clean(){run.current++;releaseSource();for(const url of refs.current)URL.revokeObjectURL(url);refs.current=[];wait(false);show([]);length(0);annotate([]);notice('')}
 useEffect(()=>()=>{run.current++;releaseSource();for(const url of refs.current)URL.revokeObjectURL(url)},[])
 function select(f?:File){clean();choose(undefined);permit(false);if(!f)return;if(f.size<12||f.size>maxBytes||!(/\.(mp4|mov|webm)$/i.test(f.name))){notice('仅支持不超过 96 MiB 的本机 MP4、MOV、WebM。');return}choose(f)}
 useEffect(()=>{if(accountFile)select(accountFile)},[accountFile])
 async function analyze(){if(!right||!file||busy)return;clean();const n=run.current;wait(true);const url=URL.createObjectURL(file),local:string[]=[];activeSource.current=url
 try{const head=new Uint8Array(await file.slice(0,16).arrayBuffer());const iso=String.fromCharCode(...head.slice(4,8))==='ftyp',webm=head[0]===0x1a&&head[1]===0x45&&head[2]===0xdf&&head[3]===0xa3;if(!iso&&!webm)throw Error('文件头与支持的媒体格式不一致')
 const a=await extractVideoFrame({url,position:'first'});if(n!==run.current)return
 const frames=[a];for(const p of [a.durationSeconds/3,2*a.durationSeconds/3,'last'] as const){if(n!==run.current)return;frames.push(await extractVideoFrame({url,position:p}))}
 if(n!==run.current)return
 const captures=frames.map(f=>{const u=URL.createObjectURL(f.file);local.push(u);return {time:f.timeSeconds,url:u}});refs.current=local;length(a.durationSeconds);show(captures);annotate(frames.map(()=>''));notice('已在浏览器中选取 4 个时间点，不代表智能场景识别。素材未上传。')
 }catch(e){local.forEach(u=>URL.revokeObjectURL(u));if(n===run.current)notice(e instanceof Error?e.message:'本机解码失败，请换支持的片段')}
 finally{if(activeSource.current===url)releaseSource();if(n===run.current)wait(false)}}
 function noteText(){return ['原创镜头观察笔记', '创作用语：'+lang,'片段：'+duration.toFixed(2)+' 秒（本机观察，无外传）',...shots.map((s,i)=>String(i+1)+'. '+s.time.toFixed(2)+'s ｜ '+(notes[i]?.trim()||'待人工补充'))].join('\n')}
 return <section className="kw-section kw-reference"><small>REFERENCE STUDY · LOCAL ONLY</small>{accountFile?<h2>私有片段观察</h2>:<h1>参考片段分析</h1>}<p>用自己拍摄或已经获准分析的视频，观察构图、动作和节奏，再写成新的创作方案。不复制原片，不识别人物，不生成音频，不上传文件。</p>
 {accountFile?<p>仅本次观察使用账户原文件：<b>{accountFile.name}</b>。没有复制到本机作品库，关闭即释放。开始取帧前请核实分析权利。</p>:<label>本机片段 <input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm" onChange={e=>select(e.target.files?.[0])}/></label>}<p>4–60 秒，最长边预览 720px；最多 96 MiB，超高像素或浏览器不支持的编码会给出错误。</p>
 <label><input type="checkbox" checked={right} onChange={e=>{permit(e.target.checked);if(!e.target.checked)clean()}}/> 我拥有该片段，或已获得分析和使用授权</label><div><button className="kw-primary" disabled={!file||!right||busy} onClick={analyze}>{busy?'正在本地取帧…':'读取四个采样帧'}</button>{busy&&<button onClick={clean}>取消本次分析</button>}</div>{msg&&<p role="status">{msg}</p>}
 {shots.length>0&&<><p>时长 {duration.toFixed(2)} 秒 · 4 个样本 · 不包含原视频声音</p><div className="kw-frames">{shots.map((s,i)=><label key={s.time}><img src={s.url} alt={'第 '+(i+1)+' 个采样'}/><b>{s.time.toFixed(2)}s</b><textarea aria-label={'镜头 '+(i+1)+' 的观察笔记'} maxLength={420} rows={3} placeholder="写下你观察到的机位、变化和启发" value={notes[i]||''} onChange={e=>annotate(values=>values.map((x,j)=>j===i?e.target.value:x))}/></label>)}</div><label>交付语言标记 <select value={lang} onChange={e=>language(e.target.value)}><option>中文</option><option>English</option><option>双语</option></select></label><p>语言标记不自动翻译。请先写一条自己的观察，再带入下一步。</p><button disabled={!notes.some(s=>s.trim())} onClick={()=>onBrief(noteText())}>带入创作台草稿</button> <button onClick={async()=>{try{await downloadEditorFile(new Blob([noteText()],{type:'text/plain;charset=utf-8'}),'原创镜头观察.txt');notice('已发起下载。')}catch{notice('导出未完成。')}}}>导出镜头笔记</button></>}</section>
}