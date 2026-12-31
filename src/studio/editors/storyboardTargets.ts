import {updateProjectDocument,type StudioProject} from '../workflows'
import {normalizeStoryboard,newClipRevision,storyboardDocumentFits,validStoryboardPointer,type Shot,type Storyboard} from './storyboard'
export type StoryboardTarget={slotId:string;slotKind:'storyboard-clip';prompt:string;label:string;fingerprint:string;kind:'video'}
const hasBrief=(shot:Shot)=>!![shot.visual,shot.dialogue,shot.notes,shot.title==='新镜头'?'':shot.title].find(v=>v.trim())
export function storyboardShotFingerprint(shot:Shot):string{
 const raw=JSON.stringify([shot.id,shot.title,shot.seconds,shot.type,shot.movement,shot.visual,shot.dialogue,shot.notes,shot.image??'',shot.clipWorkId??'',shot.clipRevision??''])
 let a=0x811c9dc5,b=0x9e3779b9
 for(let i=0;i<raw.length;i++){const c=raw.charCodeAt(i);a=Math.imul(a^c,0x01000193);b=Math.imul(b^(c+i),1597334677)}
 return 'sb1-'+raw.length.toString(36)+'-'+(a>>>0).toString(16)+'-'+(b>>>0).toString(16)
}
export function storyboardTargets(doc:Storyboard):StoryboardTarget[]{
 return doc.shots.flatMap((shot,index)=>{
  if(!hasBrief(shot))return []
  const fields=[['镜头名称',shot.title],['目标时长（仅创作参考；以所选模型实际时长为准）',shot.seconds+'秒'],['景别',shot.type],['运镜',shot.movement],['视觉画面',shot.visual],['对白与旁白（文本参考）',shot.dialogue],['制作备注',shot.notes]].filter(([,value])=>value.trim()).map(([key,value])=>key+'：'+value)
  return [{slotId:shot.id,slotKind:'storyboard-clip' as const,kind:'video' as const,label:'第 '+(index+1)+' 镜 · '+shot.title,prompt:['制作一个独立视频镜头，按下列分镜文字描述呈现。',...fields,'保持构图与运动连续、不要凭空添加未经确认的文字或标识；无需配乐。'].join('\n'),fingerprint:storyboardShotFingerprint(shot)}]
 })
}
export function listStoryboardTargets(project:StudioProject):StoryboardTarget[]{
 if(project.type!=='video'||!project.document)return []
 return storyboardTargets(normalizeStoryboard(project.document))
}
/** Link only a local Work record, never a video payload or remote URL. */
export function applyStoryboardVideoResult(project:StudioProject,target:{slotId:string;slotKind:string;fingerprint:string},workId:string):StudioProject{
 if(project.type!=='video'||!project.document||target.slotKind!=='storyboard-clip'||!validStoryboardPointer(workId))return project
 const doc=normalizeStoryboard(project.document),shot=doc.shots.find(s=>s.id===target.slotId)
 if(!shot||storyboardShotFingerprint(shot)!==target.fingerprint)return project
 const next:Storyboard={...doc,shots:doc.shots.map(s=>s.id===shot.id?{...s,clipWorkId:workId,clipRevision:newClipRevision()}:s)}
 return storyboardDocumentFits(next)?updateProjectDocument(project,next):project
}
