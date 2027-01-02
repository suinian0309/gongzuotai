// KejiCode Studio offline storyboard, inspired by the original MIT licensed video workflow.
// The editor is intentionally independent of remote tasks and video rendering.
import {readCutTrack,type CutTrack} from './cutTimeline'
import {downloadEditorFile} from './downloadEditorFile'
export const maxStoryboardDocumentBytes=24*1024*1024
export const storyboardDocumentFits=(doc:Storyboard)=>new TextEncoder().encode(JSON.stringify(doc)).byteLength<=maxStoryboardDocumentBytes
export const storyboardShotTypes=['远景','全景','中景','近景','特写','大特写','俯拍','仰拍'] as const
export const storyboardMovements=['固定','推进','拉远','摇镜','横移','跟拍','升降','环绕','手持'] as const
export type Shot={id:string;title:string;seconds:number;type:string;movement:string;visual:string;dialogue:string;notes:string;image?:string;clipWorkId?:string;clipRevision?:string;sourceSegment?:string;cutTrack?:CutTrack}
export type Snapshot={id:string;label:string;createdAt:string;shots:Shot[]}
export type Storyboard={kind:'storyboard';schema:1;shots:Shot[];versions:Snapshot[];directorScript?:string}
export const maxStoryboardShots=100
export const maxStoryboardVersions=6
const id=()=>globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)
export const newClipRevision=id
export const newShot=():Shot=>({id:id(),clipRevision:newClipRevision(),title:'新镜头',seconds:5,type:'中景',movement:'固定',visual:'',dialogue:'',notes:''})
const text=(value:unknown,max:number)=>typeof value==='string'?value.slice(0,max):''
export const validStoryboardPointer=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_:-]{1,256}$/.test(value)
const cleanDuration=(value:unknown)=>Number.isFinite(Number(value))?Math.min(300,Math.max(.5,Math.round(Number(value)*10)/10)):5
const safeImage=(value:unknown)=>typeof value==='string'&&value.length<=2_800_000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)?value:undefined
const record=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{}
const shotFrom=(raw:unknown):Shot=>{
  const r=record(raw),cutTrack=readCutTrack(r.cutTrack)
  return {...newShot(),...(cutTrack?{cutTrack}:{}),...(validStoryboardPointer(r.sourceSegment)?{sourceSegment:r.sourceSegment}:{}),id:validStoryboardPointer(r.id)&&r.id.length<=100?r.id:id(),title:text(r.title,120)||'新镜头',seconds:cleanDuration(r.seconds),type: storyboardShotTypes.find(v=>v===r.type)||'中景',movement:storyboardMovements.find(v=>v===r.movement)||'固定',visual:text(r.visual,4000),dialogue:text(r.dialogue,3000),notes:text(r.notes,2000),image:safeImage(r.image),clipWorkId:validStoryboardPointer(r.clipWorkId)?r.clipWorkId:undefined,clipRevision:validStoryboardPointer(r.clipRevision)?r.clipRevision:undefined}
}
const parseShots=(value:unknown)=>{
  const seen=new Set<string>()
  return (Array.isArray(value)?value:[]).slice(0,maxStoryboardShots).map(v=>{
    const shot=shotFrom(v)
    if(seen.has(shot.id))shot.id=id()
    seen.add(shot.id)
    return shot
  })
}
export function normalizeStoryboard(raw:unknown):Storyboard{
  const r=record(raw)
  const shots=parseShots(r.shots)
  const versions=(Array.isArray(r.versions)?r.versions:[]).slice(0,maxStoryboardVersions).map(v=>{
    const s=record(v)
    return {id:text(s.id,100)||id(),label:text(s.label,100)||'分镜版本',createdAt:text(s.createdAt,100),shots:parseShots(s.shots)}
  }).filter(v=>v.shots.length)
  return {kind:'storyboard',schema:1,shots:shots.length?shots:[newShot()],versions,...(typeof r.directorScript==='string'&&r.directorScript?{directorScript:r.directorScript.slice(0,16000)}:{})}
}
export function moveShot(shots:Shot[],id:string,direction:-1|1):Shot[]{
  const from=shots.findIndex(s=>s.id===id),to=from+direction
  if(from<0||to<0||to>=shots.length)return shots
  const next=shots.slice();[next[from],next[to]]=[next[to],next[from]];return next
}
export const cloneShot=(shot:Shot):Shot=>({...shot,id:id(),sourceSegment:undefined,clipWorkId:undefined,clipRevision:newClipRevision(),title:(shot.title+' 副本').slice(0,120)})
export const totalSeconds=(shots:Shot[])=>Number(shots.reduce((sum,s)=>sum+s.seconds,0).toFixed(1))
export const formatSeconds=(seconds:number)=>{const min=Math.floor(seconds/60), sec=Number((seconds%60).toFixed(1));return String(min).padStart(2,'0')+':'+(sec<10?'0':'')+String(sec)}
export function makeSnapshot(doc:Storyboard,label:string):Storyboard{
  const snapshot={id:id(),label:label.trim().slice(0,100)||'版本 '+new Date().toLocaleString(),createdAt:new Date().toISOString(),shots:doc.shots.map(s=>({...s}))}
  return {...doc,versions:[snapshot,...doc.versions].slice(0,maxStoryboardVersions)}
}
export function restoreSnapshot(doc:Storyboard,id:string):Storyboard{
  const version=doc.versions.find(v=>v.id===id)
  return version?{...doc,shots:version.shots.map(s=>({...s,clipRevision:newClipRevision()}))}:doc
}
export function storyboardCSV(shots:Shot[]):string{
  // Neutralize spreadsheet formulas including leading whitespace/control characters.
  const csv=(v:unknown)=>{let s=String(v??'');if(/^\s*[=+\-@]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
  let elapsed=0
  const lines=shots.map((s,i)=>{const start=elapsed;elapsed+=s.seconds;return [i+1,s.title,formatSeconds(start),s.seconds,s.type,s.movement,s.visual,s.dialogue,s.notes,s.image?'本地参考图（JSON 内含）':'',s.clipWorkId??''].map(csv).join(',')})
  return '\uFEFF'+['序号,镜头名称,开始时间,时长（秒）,景别,运镜,画面,对白与旁白,制作备注,参考图,关联视频作品ID',...lines].join('\r\n')
}
export function identifyStoryboardImage(bytes:Uint8Array):string|null{
  if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return 'image/png'
  if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg'
  if(bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')return 'image/webp'
  return null
}
export async function loadStoryboardImage(file:File):Promise<string>{
  if(file.size<=0||file.size>2*1024*1024)throw Error('参考图不得超过 2 MB')
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer())
  const mime=identifyStoryboardImage(bytes)
  if(!mime)throw Error('请选择有效 PNG、JPEG 或 WebP 参考图')
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>{const result=String(reader.result); const comma=result.indexOf(','); const url='data:'+mime+';base64,'+result.slice(comma+1)
      const img=new Image();img.onload=()=>{if(img.naturalWidth*img.naturalHeight>16_000_000)reject(Error('参考图像素过大，请先缩放'));else resolve(url)};img.onerror=()=>reject(Error('参考图无法解码'));img.src=url}
    reader.onerror=()=>reject(Error('读取文件失败'));reader.readAsDataURL(file)
  })
}
export async function downloadStoryboard(content:string,extension:'csv'|'json'){
  const blob=new Blob([content],{type:extension==='csv'?'text/csv;charset=utf-8':'application/json;charset=utf-8'})
  await downloadEditorFile(blob,'分镜-'+new Date().toISOString().slice(0,10)+'.'+extension)
}
