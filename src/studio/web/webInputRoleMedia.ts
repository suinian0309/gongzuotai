import {loadLocalImage} from './webImageEditRender'
import {detectMaterialMime} from '../materials'
import {identifyCutFile} from '../editors/cutTimelineRender'
import {decodeCutAudio} from '../editors/cutAudioRender'
import {inputRoleInfo,validateRoleSlots,type InputRole,type LocalInputSlot} from './webInputRoleModel'
const audioExt:Record<string,{mime:string;aliases:string[]}>={
 wav:{mime:'audio/wav',aliases:['audio/x-wav','audio/wave','audio/vnd.wave']},mp3:{mime:'audio/mpeg',aliases:['audio/mp3']},m4a:{mime:'audio/mp4',aliases:['audio/x-m4a']},ogg:{mime:'audio/ogg',aliases:['application/ogg']},flac:{mime:'audio/flac',aliases:['audio/x-flac']}
}
const videoExt:Record<string,{mime:string;aliases:string[]}>={
 mp4:{mime:'video/mp4',aliases:[]},webm:{mime:'video/webm',aliases:[]},mov:{mime:'video/quicktime',aliases:['video/mp4']}
}
const tag=(a:Uint8Array,start:number,n:number)=>String.fromCharCode(...a.slice(start,start+n))
function fileName(name:string){const clean=name.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g,'_').trim()||'本机素材',ext=clean.match(/\.[A-Za-z0-9]{1,8}$/)?.[0]||'';return clean.length<=120?clean:clean.slice(0,120-ext.length)+ext}
const sha=async(file:File)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('')
function mediaMime(ext:string,a:Uint8Array,kind:'audio'|'video'){
 const spec=(kind==='audio'?audioExt:videoExt)[ext];if(!spec)return
 const ok=(ext==='wav'&&tag(a,0,4)==='RIFF'&&tag(a,8,4)==='WAVE')||
  (ext==='mp3'&&(tag(a,0,3)==='ID3'||a[0]===255&&(a[1]&224)===224))||(ext==='ogg'&&tag(a,0,4)==='OggS')||
  (ext==='flac'&&tag(a,0,4)==='fLaC')||(['m4a','mp4','mov'].includes(ext)&&tag(a,4,4)==='ftyp')||
  (ext==='webm'&&a[0]===0x1a&&a[1]===0x45&&a[2]===0xdf&&a[3]===0xa3)
 return ok?spec:undefined
}
export async function openRoleFile(role:InputRole,file:File,signal:AbortSignal,id:string=crypto.randomUUID()):Promise<LocalInputSlot>{
 const info=inputRoleInfo[role];if(!info||!file.size||file.size>info.bytes)throw Error('所选文件超出'+(info?.label||'角色')+'的本机大小限制。')
 if(signal.aborted)throw Error('已取消')
 const head=new Uint8Array(await file.slice(0,32).arrayBuffer()),ext=file.name.split('.').pop()?.toLowerCase()||'',name=fileName(file.name)
 const common={id,role,kind:info.kind,name,bytes:file.size}
 let slot:LocalInputSlot
 if(info.kind==='image'){
  const mime=detectMaterialMime(head)
  if(!mime||file.type&&file.type!==mime)throw Error('所选角色需要真实的静态 PNG、JPEG 或 WebP 图片。')
  const local=new File([file],name,{type:mime}),img=await loadLocalImage(local,signal)
  try{slot={...common,mime,file:local,digest:await sha(local),width:img.size.width,height:img.size.height}}finally{img.close()}
 }else{
  const spec=mediaMime(ext,head,info.kind)
  if(!spec||file.type&&file.type!==spec.mime&&!spec.aliases.includes(file.type))throw Error('文件扩展名、媒体实际文件头或声明类型不符合所选角色。')
  const local=new File([file],name,{type:spec.mime})
  if(info.kind==='video'){
   const identity=await identifyCutFile(local,signal);slot={...common,mime:spec.mime,file:local,digest:identity.digest,durationMs:identity.durationMs}
  }else{
   const identity=await decodeCutAudio(local,signal);slot={...common,mime:spec.mime,file:local,digest:identity.source.digest,durationMs:identity.source.durationMs}
  }
  if(!slot.durationMs||slot.durationMs>info.durationMs!)throw Error('本机参考音视频最长 60 秒。')
 }
 if(signal.aborted)throw Error('已取消')
 validateRoleSlots([slot]);return slot
}
