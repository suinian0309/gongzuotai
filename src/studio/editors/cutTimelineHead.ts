import {ms,type CutShot} from './cutTimeline'

export type CutHead={shotId:string;atMs:number}
export type CutSpan={shot:CutShot;index:number;startMs:number;endMs:number;durationMs:number}
export function cutSpans(shots:CutShot[]):CutSpan[]{
 let offset=0
 return shots.map((shot,index)=>{const durationMs=ms(shot),startMs=offset;offset+=durationMs;return {shot,index,startMs,endMs:offset,durationMs}})
}
export function clampCutHead(span:CutSpan,atMs:number):CutHead{
 return {shotId:span.shot.id,atMs:Math.max(0,Math.min(span.durationMs,Number.isFinite(atMs)?Math.round(atMs):0))}
}
/** Interior boundaries belong to the following shot; the final boundary belongs to the last shot. */
export function globalCutHead(spans:CutSpan[],atMs:number):CutHead|undefined{
 if(!spans.length)return
 const last=spans[spans.length-1],time=Math.max(0,Math.min(last.endMs,Number.isFinite(atMs)?Math.round(atMs):0))
 const span=spans.find(s=>time<s.endMs)||last
 return clampCutHead(span,time-span.startMs)
}
export function cutClock(atMs:number):string{
 const ms=Math.max(0,Math.round(atMs)),z=(n:number)=>String(n).padStart(2,'0')
 return [z(Math.floor(ms/3600000)),z(Math.floor(ms/60000)%60),z(Math.floor(ms/1000)%60)].join(':')+'.'+String(ms%1000).padStart(3,'0')
}
