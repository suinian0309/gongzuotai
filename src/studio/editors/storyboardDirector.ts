import {maxStoryboardShots,newShot, type Storyboard, type Shot} from './storyboard'

// Derived only from user-supplied text. No provider, tasks or network are involved.
export const maxDirectorScript=16000
export type DirectorCue={key:string;visual:string;dialogue:string}
export type DirectorArticle={id:string;title:string;content:string}
export function scriptCues(script:string):{cues:DirectorCue[];error?:string}{
 if(script.length>maxDirectorScript)return {cues:[],error:'原稿超过 16000 字。请分批导入，不会截断原文。'}
 const lines=script.split(/\r\n?|\n/).map(s=>s.trim()).filter(Boolean)
 if(lines.length>maxStoryboardShots)return {cues:[],error:'每批最多 100 段，请分批导入。'}
 const count=new Map<string,number>()
 const cues:DirectorCue[]=[]
 for(const [index,line] of lines.entries()){
  const match=line.match(/^(?:(?:画面[：:])?(.+?)[|｜]\s*)?(?:对白|旁白)[：:]\s*(.*)$/u)
  const visual=(match?match[1]||'':line.replace(/^画面[：:]\s*/u,'')).trim(),dialogue=(match?match[2]:'').trim()
  if(!visual&&!dialogue)return {cues:[],error:'第 '+(index+1)+' 段没有画面或对白。'}
  if(visual.length>4000||dialogue.length>3000)return {cues:[],error:'第 '+(index+1)+' 段太长，请分成多行。画面最多 4000 字，对白最多 3000 字。'}
  const raw=JSON.stringify([visual,dialogue]);let a=0x811c9dc5,b=2166136261
  for(let i=0;i<raw.length;i++){const c=raw.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^(c+i),1597334677)}
  const base='sc-'+(a>>>0).toString(36)+'-'+(b>>>0).toString(36)+'-'+raw.length
  const seq=(count.get(base)||0)+1;count.set(base,seq)
  cues.push({key:base+'-'+seq,visual,dialogue})
 }
 return {cues}
}
export function applyCues(doc:Storyboard,cues:DirectorCue[],chosen:ReadonlySet<string>,seconds:number){
 const seen=new Set(doc.shots.map(s=>s.sourceSegment).filter(Boolean))
 const add=cues.filter(c=>{if(!chosen.has(c.key)||seen.has(c.key))return false;seen.add(c.key);return true})
 if(!add.length)return {doc,added:0,message:'没有新镜头需要添加。'}
 if(!Number.isFinite(seconds)||seconds<0.5||seconds>300)return {doc,added:0,message:'每镜时长需在 0.5–300 秒之间。'}
 const s=doc.shots[0]
 const placeholder=doc.shots.length===1&&s.title==='新镜头'&&s.seconds===5&&s.type==='中景'&&s.movement==='固定'&&!s.visual&&!s.dialogue&&!s.notes&&!s.image&&!s.clipWorkId&&!s.sourceSegment
 const before=placeholder?[]:doc.shots
 if(before.length+add.length>maxStoryboardShots)return {doc,added:0,message:'当前项目最多 100 镜，请少选一些；本次未写入。'}
 const shots=add.map(c=>({...newShot(),sourceSegment:c.key,title:Array.from(c.visual||c.dialogue).slice(0,24).join(''),visual:c.visual,dialogue:c.dialogue,seconds:Math.round(seconds*10)/10}))
 return {doc:{...doc,shots:[...before,...shots]},added:shots.length,first:shots[0].id,message:'已添加 '+shots.length+' 镜。可继续编辑或手动加入待执行队列。'}
}
const stamp=(ms:number)=>{
 const time=new Date(ms).toISOString().slice(11,23)
 return time.replace('.',',')
}
export function storyboardSrt(shots:Shot[]):string{
 let elapsed=0,n=0
 return shots.flatMap(s=>{
  const from=elapsed;elapsed+=Math.round(s.seconds*1000)
  const text=s.dialogue.replace(/\r\n?/g,'\n').split('\n').map(l=>l.replace(/[\u0000-\u0008\u000b-\u001f]/g,'').trim()).filter(Boolean).join('\r\n')
  return text?[String(++n)+'\r\n'+stamp(from)+' --> '+stamp(elapsed)+'\r\n'+text+'\r\n']:[]
 }).join('\r\n')
}
