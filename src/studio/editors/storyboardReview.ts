import type {Shot} from './storyboard'
export type ReviewFrame={shot:Shot;ordinal:number;startMs:number;endMs:number}
export function reviewFrames(shots:Shot[]):ReviewFrame[]{
 let elapsed=0
 return shots.map((shot,i)=>{const startMs=elapsed;elapsed+=Math.round(shot.seconds*1000);return{shot,ordinal:i+1,startMs,endMs:elapsed}})
}
export function frameAt(frames:ReviewFrame[],ms:number):ReviewFrame|undefined{
 if(!frames.length)return undefined
 return frames.find(f=>Math.max(0,Number.isFinite(ms)?ms:0)<f.endMs)||frames[frames.length-1]
}
export function reviewTime(ms:number){
 const ds=Math.floor(Math.max(0,ms)/100),mins=Math.floor(ds/600)
 return String(mins).padStart(2,'0')+':'+String(Math.floor(ds/10)%60).padStart(2,'0')+'.'+ds%10
}
export const reviewGaps=(s:Shot)=>[...(!s.visual.trim()&&!s.image?['缺画面说明或参考图']:[]),...(!s.clipWorkId?['尚未关联成片']:[])]
export function productionSheet(frames:ReviewFrame[]){
 const notes=(s:string)=>s.replace(/[\u0000-\u0008\u000b-\u001f]/g,' ').trim()||'（未填写）'
 return [
  '分镜制作交接单（本地导出）',
  '镜头数：'+frames.length+'；计划总时长：'+reviewTime(frames.at(-1)?.endMs||0),
  '已关联作品：'+frames.filter(f=>f.shot.clipWorkId).length+'/'+frames.length+'。作品引用是当前项目本地 ID，不包含媒体文件。',
  '本表是分镜计划，不是已渲染成片；“待办”仅按当前项目字段判断。',
  ...frames.map(f=>{const s=f.shot;return [
   '镜 '+String(f.ordinal).padStart(2,'0')+' | '+notes(s.title),
   reviewTime(f.startMs)+' → '+reviewTime(f.endMs)+'；'+s.seconds+' 秒；'+s.type+' / '+s.movement,
   '画面：'+notes(s.visual),'对白：'+notes(s.dialogue),'制作备注：'+notes(s.notes),
   '参考图：'+(s.image?'项目内已附（需随分镜 JSON 一起交付）':'未附')+'；本地作品 ID：'+(s.clipWorkId||'无'),
   '待办：'+(reviewGaps(s).join('；')||'未发现缺画面或未链接成片')
  ].join('\r\n')})
 ].join('\r\n\r\n')
}
