import {readCutAudio,audioIssues,type CutAudioLane} from './cutAudio'
/** Local Web editing metadata. No source URLs, raw media bytes, credentials or account IDs here. */
export type CutSource={name:string;bytes:number;digest:string;durationMs:number}
export type SubtitleCue={startMs:number;endMs:number;text:string}
export type CutNote={atMs:number;text:string;done:boolean}
export type CutTrack={source?:CutSource;inMs:number;cues:SubtitleCue[];notes:CutNote[];audio?:CutAudioLane[]}
export type CutShot={id:string;title:string;seconds:number;cutTrack?:CutTrack}
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{}
const uint=(v:unknown,bound:number)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=bound
const single=(v:unknown,max:number)=>typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,max):''
export const cutLimits={sourceBytes:64*1024*1024,sourceMs:2*60*60*1000,cues:32,notes:32,exportMs:60000,exportShots:12}
export function readCutTrack(v:unknown):CutTrack|undefined{
 if(!v||typeof v!=='object')return undefined
 const r=obj(v),s=obj(r.source)
 const source=typeof s.digest==='string'&&/^[0-9a-f]{64}$/.test(s.digest)&&uint(s.bytes,cutLimits.sourceBytes)&&Number(s.bytes)>0&&uint(s.durationMs,cutLimits.sourceMs)&&Number(s.durationMs)>0&&single(s.name,160)?{name:single(s.name,160),digest:s.digest,bytes:Number(s.bytes),durationMs:Number(s.durationMs)}:undefined
 const arr=(val:unknown,n:number)=>Array.isArray(val)?val.slice(0,n).map(obj):[]
 const cues=arr(r.cues,cutLimits.cues).filter(c=>uint(c.startMs,300000)&&uint(c.endMs,300000)&&Number(c.endMs)>Number(c.startMs)&&single(c.text,500)).map(c=>({startMs:Number(c.startMs),endMs:Number(c.endMs),text:single(c.text,500)}))
 const notes=arr(r.notes,cutLimits.notes).filter(c=>uint(c.atMs,300000)&&single(c.text,500)).map(c=>({atMs:Number(c.atMs),text:single(c.text,500),done:c.done===true}))
 const inMs=uint(r.inMs,cutLimits.sourceMs)?Number(r.inMs):0,audio=readCutAudio(r.audio)
 return source||cues.length||notes.length||audio.length?{...(source?{source}:{}),inMs:source?inMs:0,cues,notes,...(audio.length?{audio}:{})}:undefined
}
export const blankCut=():CutTrack=>({inMs:0,cues:[],notes:[]})
export const ms=(shot:CutShot)=>Math.round(shot.seconds*1000)
export function issues(shot:CutShot):string[]{
 const cut=shot.cutTrack;if(!cut)return []
 const n=ms(shot),bad:string[]=[]
 if(cut.source&&cut.inMs+n>cut.source.durationMs)bad.push('素材出点超过源片时长')
 if(cut.cues.some(c=>c.endMs>n))bad.push('字幕超过镜头时长')
 if(cut.notes.some(c=>c.atMs>=n))bad.push('审片标记不在镜头内')
 const cues=[...cut.cues].sort((a,b)=>a.startMs-b.startMs)
 if(cues.some((c,i)=>i>0&&c.startMs<cues[i-1].endMs))bad.push('同轨字幕重叠')
 return bad
}
const stamp=(n:number)=>[Math.floor(n/3600000),Math.floor(n/60000)%60,Math.floor(n/1000)%60].map(k=>String(k).padStart(2,'0')).join(':')+'.'+String(n%1000).padStart(3,'0')
export function tracksVtt(shots:CutShot[]):string{
 let offset=0,count=0;const out=['WEBVTT','']
 for(const shot of shots){const bad=issues(shot).filter(e=>e.includes('字幕'));if(bad.length)throw Error(shot.title+'：'+bad.join('、'))
  for(const c of [...(shot.cutTrack?.cues||[])].sort((a,b)=>a.startMs-b.startMs)){
   const text=c.text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
   out.push(String(++count),stamp(offset+c.startMs)+' --> '+stamp(offset+c.endMs),text,'')
  }
  offset+=ms(shot)
 }
 if(!count)throw Error('请至少添加一条时间轴字幕。')
 return out.join('\n')+'\n'
}
export function reviewManifest(shots:CutShot[]){
 let offset=0
 return {schema:'kejicode.timeline.review.v1',unit:'ms',durationMs:shots.reduce((n,s)=>n+ms(s),0),audio:shots.some(s=>s.cutTrack?.audio?.length)?'local_manual_dual_lane':'none',method:'hard_cut',shots:shots.map(s=>{
  const duration=ms(s),start=offset;offset+=duration
  const t=s.cutTrack||blankCut()
  return {id:s.id,title:s.title,startMs:start,endMs:offset,source:t.source?{name:t.source.name,digest:t.source.digest,bytes:t.source.bytes,inMs:t.inMs,outMs:t.inMs+duration}:null,cues:t.cues,notes:t.notes,...(t.audio?.length?{audio:t.audio,audioIssues:audioIssues(t.audio,duration)}:{}),issues:issues(s)}
 })}
}
