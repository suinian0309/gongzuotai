import type {StudioProject} from '../workflows'
import {storyboardMovements,storyboardShotTypes,maxStoryboardShots,type Shot} from '../editors/storyboard'

const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const bounded=(v:unknown,n:number):v is string=>typeof v==='string'&&v.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(v)
const identifier=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_:-]{1,160}$/.test(v)
export type SelectedShot=Pick<Shot,'id'|'title'|'visual'|'dialogue'|'seconds'|'type'|'movement'>
/** Read exact valid authored shots only. Do not normalize malformed fields or synthesize a default shot. */
export function authoredShots(project:StudioProject):SelectedShot[]{
 const d=project.document
 if(project.type!=='video'||!object(d)||d.kind!=='storyboard'||d.schema!==1||!Array.isArray(d.shots)||d.shots.length>maxStoryboardShots)return []
 const counts=new Map<string,number>()
 for(const shot of d.shots)if(object(shot)&&identifier(shot.id))counts.set(shot.id,(counts.get(shot.id)||0)+1)
 return d.shots.flatMap((r:unknown)=>{
  if(!object(r)||!identifier(r.id)||counts.get(r.id)!==1||!bounded(r.title,120)||!r.title.trim()||!bounded(r.visual,4000)||!r.visual.trim()||!bounded(r.dialogue,3000)||
   typeof r.seconds!=='number'||!Number.isFinite(r.seconds)||r.seconds<.5||r.seconds>300)return []
  const type=storyboardShotTypes.find(t=>t===r.type),movement=storyboardMovements.find(m=>m===r.movement)
  if(!type||!movement)return []
  const {id,title,visual,dialogue,seconds}=r
  return [{id,title,visual,dialogue,seconds,type,movement}]
 })
}
export function buildShotDraft(project:StudioProject,shotId:string,withDialogue=false){
 const s=authoredShots(project).find(v=>v.id===shotId)
 if(!s)throw Error('该镜头已被修改、删除或画面未填写，请重新选择并检查。')
 // The editor's time is a cut-planning note, not provider seconds. No provider, spec, assets or task data flows.
 const videoText=['画面：'+s.visual,'景别：'+s.type,'运镜：'+s.movement,...(withDialogue&&s.dialogue.trim()?['对白 / 旁白参考：'+s.dialogue]:[])].join('\n')
 if(videoText.length>16000)throw Error('此镜头提示词超出创作台限长，未传入。')
 return {videoText,editorSeconds:s.seconds,title:s.title}
}
