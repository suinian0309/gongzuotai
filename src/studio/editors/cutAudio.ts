/** User-selected local audio metadata only. No external locator, account data or media bytes. */
export type CutAudioKind='voice'|'ambient'
export type CutAudioSource={name:string;bytes:number;digest:string;durationMs:number}
export type CutAudioLane={kind:CutAudioKind;source:CutAudioSource;inMs:number;atMs:number;durationMs:number;gain:number}
export const cutAudioKinds=['voice','ambient'] as const
export const audioLabel=(kind:CutAudioKind)=>kind==='voice'?'配音':'环境声'
export const cutAudioLimits={fileBytes:16*1024*1024,sourceMs:180000,pcmBytes:96*1024*1024,sampleRate:48000,minClipMs:50}
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{}
const uint=(v:unknown,bound:number)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=bound
export const audioName=(value:string)=>value.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,160)
export function readCutAudio(raw:unknown):CutAudioLane[]{
 if(!Array.isArray(raw))return []
 const found=new Set<CutAudioKind>(),result:CutAudioLane[]=[]
 for(const item of raw.slice(0,cutAudioKinds.length)){const a=record(item),s=record(a.source)
  const kind=cutAudioKinds.find(k=>k===a.kind)
  if(!kind||found.has(kind)||typeof s.name!=='string'||!audioName(s.name)||typeof s.digest!=='string'||!/^[0-9a-f]{64}$/.test(s.digest)||!uint(s.bytes,cutAudioLimits.fileBytes)||!s.bytes||!uint(s.durationMs,cutAudioLimits.sourceMs)||!s.durationMs)continue
  if(!uint(a.inMs,cutAudioLimits.sourceMs)||!uint(a.atMs,300000)||!uint(a.durationMs,cutAudioLimits.sourceMs)||Number(a.durationMs)<cutAudioLimits.minClipMs||!uint(a.gain,100))continue
  found.add(kind);result.push({kind,source:{name:audioName(s.name),bytes:Number(s.bytes),digest:s.digest,durationMs:Number(s.durationMs)},inMs:Number(a.inMs),atMs:Number(a.atMs),durationMs:Number(a.durationMs),gain:Number(a.gain)})
 }
 return result
}
export function audioIssues(lanes:CutAudioLane[],shotMs:number):string[]{
 const bad:string[]=[]
 for(const a of lanes){if(a.durationMs<cutAudioLimits.minClipMs||a.inMs<0||a.inMs+a.durationMs>a.source.durationMs)bad.push(audioLabel(a.kind)+'裁切超出原音频')
  if(a.atMs<0||a.atMs+a.durationMs>shotMs)bad.push(audioLabel(a.kind)+'超出镜头范围')
  if(a.gain<0||a.gain>100||!Number.isInteger(a.gain))bad.push(audioLabel(a.kind)+'音量范围须为 0–100%')}
 if(lanes.length===2&&lanes[0].atMs<lanes[1].atMs+lanes[1].durationMs&&lanes[1].atMs<lanes[0].atMs+lanes[0].durationMs&&lanes[0].gain+lanes[1].gain>100)bad.push('重叠的两轨音量和不得超过 100%，以防混音过载')
 return bad
}
export function initialAudioLane(kind:CutAudioKind,source:CutAudioSource,shotMs:number,other?:CutAudioLane):CutAudioLane{
 return {kind,source,inMs:0,atMs:0,durationMs:Math.min(shotMs,source.durationMs),gain:Math.min(kind==='voice'?75:25,100-(other?.gain||0))}
}
export const replaceAudioLane=(lanes:CutAudioLane[],lane:CutAudioLane)=>[...lanes.filter(a=>a.kind!==lane.kind),lane].sort((a,b)=>cutAudioKinds.indexOf(a.kind)-cutAudioKinds.indexOf(b.kind))
