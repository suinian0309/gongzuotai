/** Local-only role bindings. Capacity limits below are editor bounds, never
 * inferred supplier capability or creation authorization. */
export const inputRoles=['reference-image','start-frame','end-frame','reference-audio','reference-video'] as const
export type InputRole=typeof inputRoles[number]
export type InputKind='image'|'audio'|'video'
export const inputRoleInfo:Record<InputRole,{label:string;kind:InputKind;count:number;bytes:number;durationMs?:number;accept:string}>={
 'reference-image':{label:'普通参考图',kind:'image',count:4,bytes:8*1024*1024,accept:'.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp'},
 'start-frame':{label:'首帧图',kind:'image',count:1,bytes:8*1024*1024,accept:'.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp'},
 'end-frame':{label:'尾帧图',kind:'image',count:1,bytes:8*1024*1024,accept:'.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp'},
 'reference-audio':{label:'本机参考音频',kind:'audio',count:2,bytes:12*1024*1024,durationMs:60000,accept:'.wav,.mp3,.m4a,.ogg,.flac,audio/*'},
 'reference-video':{label:'本机参考视频',kind:'video',count:2,bytes:24*1024*1024,durationMs:60000,accept:'.mp4,.webm,.mov,video/mp4,video/webm,video/quicktime'}
}
export const totalInputBytes=64*1024*1024
export type LocalInputSummary={role:InputRole;kind:InputKind;bytes:number;width?:number;height?:number;durationMs?:number}
export type LocalInputSlot=LocalInputSummary&{id:string;name:string;mime:string;digest:string;file:File}
export type RoleCapability={maxReferences?:number;startFrame?:boolean;endFrame?:boolean;audioReference?:boolean;videoReference?:boolean}
const uint=(v:unknown,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0&&v<=max
const roleOf=(v:unknown):InputRole|undefined=>inputRoles.find(r=>r===v)
export const roleBytes=(slots:readonly LocalInputSummary[])=>slots.reduce((n,s)=>n+s.bytes,0)
export function roleSummary(s:LocalInputSummary):LocalInputSummary{
 return {role:s.role,kind:s.kind,bytes:s.bytes,...(s.kind==='image'?{width:s.width,height:s.height}:{durationMs:s.durationMs})}
}
export function verifyRoleSummary(raw:unknown):LocalInputSummary[]{
 if(!Array.isArray(raw)||raw.length>10)throw Error('素材角色组合最多 10 个本机槽位。')
 const list:LocalInputSummary[]=[],counts=new Map<InputRole,number>()
 for(const r of raw){if(!r||typeof r!=='object')throw Error('素材角色记录无效。')
  const s=r as LocalInputSummary,role=roleOf(s.role)
  if(!role||s.kind!==inputRoleInfo[role].kind||!uint(s.bytes,inputRoleInfo[role].bytes))throw Error('素材角色、类型或文件大小不合法。')
  const count=(counts.get(role)||0)+1;if(count>inputRoleInfo[role].count)throw Error(inputRoleInfo[role].label+'最多 '+inputRoleInfo[role].count+' 个本机槽位。');counts.set(role,count)
  if(s.kind==='image'){
   if(!uint(s.width,8192)||!uint(s.height,8192)||s.width*s.height>24_000_000)throw Error('图片尺寸不合法。')
   list.push({role,kind:'image',bytes:s.bytes,width:s.width,height:s.height})
  }else{
   if(!uint(s.durationMs,inputRoleInfo[role].durationMs!))throw Error('本机参考音视频最长 60 秒。')
   list.push({role,kind:s.kind,bytes:s.bytes,durationMs:s.durationMs})
  }
 }
 if(roleBytes(list)>totalInputBytes)throw Error('本机角色素材总计最多 64 MiB；原组合未改变。')
 return list
}
export function validateRoleSlots(slots:readonly LocalInputSlot[]){
 verifyRoleSummary(slots)
 const seen=new Set<string>()
 for(const s of slots){if(typeof s.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s.id)||seen.has(s.id)||typeof s.name!=='string'||!s.name||s.name.length>120||/[\u0000-\u001f\u007f]/.test(s.name)||typeof s.mime!=='string'||typeof s.digest!=='string'||!/^[0-9a-f]{64}$/.test(s.digest)||!(s.file instanceof Blob)||s.file.size!==s.bytes)throw Error('本机角色文件绑定无效。');seen.add(s.id)}
}
export function replaceRoleSlot(slots:readonly LocalInputSlot[],next:LocalInputSlot){
 const found=slots.some(s=>s.id===next.id),result=found?slots.map(s=>s.id===next.id?next:s):[...slots,next]
 validateRoleSlots(result);return result
}
export function changeSlotRole(slots:readonly LocalInputSlot[],id:string,role:InputRole){
 const old=slots.find(s=>s.id===id);if(!old||old.kind!==inputRoleInfo[role].kind)throw Error('角色类型必须与素材实际类型一致。')
 return replaceRoleSlot(slots,{...old,role})
}
export function summarizeRoleCounts(raw:unknown){
 const slots=verifyRoleSummary(raw);return inputRoles.flatMap(role=>{const n=slots.filter(s=>s.role===role).length;return n?[inputRoleInfo[role].label+' '+n]:[]}).join(' · ')
}
export type CapabilityState='declared'|'unknown'|'blocked'
export function slotCapability(slots:readonly LocalInputSummary[],role:InputRole,limits:RoleCapability|undefined,existingReferences=0):{state:CapabilityState;text:string}{
 if(role==='reference-image'){
  const max=limits?.maxReferences
  if(!Number.isInteger(max)||max===undefined||max<0)return {state:'unknown',text:'目录未提供参考图上限'}
  const count=slots.filter(s=>s.role===role).length+existingReferences
  return count>max?{state:'blocked',text:'超过目录明示的参考数量 '+max}:{state:'declared',text:'目录明示上限 '+max+'；不构成发送许可'}
 }
 const support=role==='start-frame'?limits?.startFrame:role==='end-frame'?limits?.endFrame:role==='reference-audio'?limits?.audioReference:limits?.videoReference
 return support===true?{state:'declared',text:'目录明示支持；不构成发送许可'}:support===false?{state:'blocked',text:'目录明确不支持此角色'}:{state:'unknown',text:'目录未提供此角色能力'}
}
