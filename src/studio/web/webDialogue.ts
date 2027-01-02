export const dialogueTextLimit=2500,dialogueMaxTurns=24,dialogueHistoryLimit=18000,dialogueBackupLimit=512*1024
export type DialogueTurn={role:'user';text:string}|{role:'assistant';text:string;source:'manual'|'synthetic-local';creatorDraft:string;directorScript:string}
export type DialogueDoc={version:1;title:string;turns:DialogueTurn[]}
const plain=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const exact=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
const text=(s:unknown,max=dialogueTextLimit,empty=false):s is string=>typeof s==='string'&&s.length<=max&&(empty||!!s.trim())&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(s)
const uuid=(s:unknown):s is string=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s)
export const blankDialogue=():DialogueDoc=>({version:1,title:'未命名创作对话',turns:[]})
export function normalizeDialogue(raw:unknown):DialogueDoc{
 if(!plain(raw)||!exact(raw,['version','title','turns'])||raw.version!==1||!text(raw.title,120)||!Array.isArray(raw.turns)||raw.turns.length>dialogueMaxTurns)throw Error('对话格式、标题或轮数不符合限制。')
 const turns=raw.turns.map((v,i):DialogueTurn=>{
  if(!plain(v)||!text(v.text)||v.role!==(i%2?'assistant':'user'))throw Error('第 '+(i+1)+' 条对话不符合角色或文字限制。')
  if(v.role==='user'&&exact(v,['role','text']))return {role:'user',text:v.text}
  if(v.role!=='assistant'||!exact(v,['role','text','source','creatorDraft','directorScript'])||!['manual','synthetic-local'].includes(String(v.source))||!text(v.creatorDraft,6000,true)||!text(v.directorScript,16000,true))throw Error('回复正文或结构化草稿格式无效。')
  return {role:'assistant',text:v.text,source:v.source as 'manual'|'synthetic-local',creatorDraft:v.creatorDraft,directorScript:v.directorScript}
 })
 if(turns.reduce((n,t)=>n+t.text.length,0)>dialogueHistoryLimit)throw Error('对话历史超过 18000 字，请先备份并分段。')
 const doc:DialogueDoc={version:1,title:raw.title,turns}
 if(new TextEncoder().encode(JSON.stringify(doc)).byteLength>dialogueBackupLimit)throw Error('对话含结构化草稿的完整备份超过容量限制。')
 return doc
}
export function appendDialogue(doc:DialogueDoc,turn:DialogueTurn){return normalizeDialogue({...doc,turns:[...doc.turns,turn]})}
export function editDialogue(doc:DialogueDoc,index:number,turn:DialogueTurn){
 if(!Number.isInteger(index)||index<0||index>=doc.turns.length||turn.role!==doc.turns[index].role)throw Error('原轮次已改变，不能替换。')
 // Later turns reflect the old input and must be explicitly discarded by the caller.
 return normalizeDialogue({...doc,turns:[...doc.turns.slice(0,index),turn]})
}
export type DialogueContext={context:string;expiresAt:number}
const BASE='/studio/api/dialogue',LIMIT=64*1024
export class DialogueIssue extends Error{constructor(public state:string){super(dialogueIssueMessage(state))}}
export function dialogueIssueMessage(s:string){return ({
 unavailable:'当前未注册本机合成对话服务。你仍可手写、编辑和保存会话。',
 'signed-out':'本机合成会话未登录或已失效。请重新检查授权。',
 expired:'本机合成会话已过期，未添加回复。',
 forbidden:'没有本机合成对话权限。',
 'context-changed':'本机授权上下文已更改；请重新检查。旧回复不加入对话。',
 'rate-limited':'请求过快，请稍后手动选择；不会自动重试。',
 'invalid-request':'会话格式或输入不符合限制。',
 'too-large':'请求超出本机合成服务长度限制。',
 aborted:'已取消本次本机合成回复。',
 'service-error':'本机合成服务未取得有效结果；没有加入任何回复。',
 'invalid-response':'本机合成结果未通过格式核对。'
 } as Record<string,string>)[s]||'未能取得本机合成服务结果。'}
async function getJson(r:Response){
 if(!/^application\/json(?:\s*;|$)/i.test(r.headers.get('content-type')||'')||!r.body)throw new DialogueIssue('invalid-response')
 const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let b=0,s=''
 try{for(;;){const item=await reader.read();if(item.done)break;b+=item.value.byteLength;if(b>LIMIT){await reader.cancel().catch(()=>{});throw new DialogueIssue('invalid-response')}s+=decoder.decode(item.value,{stream:true})}return JSON.parse(s+decoder.decode()) as unknown}
 finally{reader.releaseLock()}
}
async function call(path:string,signal:AbortSignal,body?:unknown){
 const c=new AbortController(),abort=()=>c.abort()
 if(signal.aborted)throw new DialogueIssue('aborted')
 signal.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,12000)
 try{
 const r=await fetch(BASE+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json',Accept:'application/json'}:{Accept:'application/json'},...(body?{body:JSON.stringify(body)}:{}),credentials:'same-origin',cache:'no-store',redirect:'error',signal:c.signal})
 if(r.status===404)throw new DialogueIssue('unavailable')
 const v=await getJson(r);if(!plain(v)||v.version!==1||typeof v.state!=='string')throw new DialogueIssue('invalid-response')
 if(r.status!==200)throw new DialogueIssue(v.state)
 return v
 }catch(e){if(signal.aborted)throw new DialogueIssue('aborted');if(e instanceof DialogueIssue)throw e;throw new DialogueIssue('service-error')}
 finally{clearTimeout(timer);signal.removeEventListener('abort',abort)}
}
export async function dialogueContext(signal:AbortSignal):Promise<DialogueContext>{
 const v=await call('/status',signal)
 if(!exact(v,['version','state','kind','context','expiresAt'])||v.state!=='ready'||v.kind!=='synthetic-local'||!uuid(v.context)||typeof v.expiresAt!=='number'||!Number.isSafeInteger(v.expiresAt)||v.expiresAt<=Date.now()||v.expiresAt>Date.now()+300000)throw new DialogueIssue('invalid-response')
 return {context:v.context,expiresAt:v.expiresAt}
}
export async function synthesizeDialogue(doc:DialogueDoc,ctx:DialogueContext,signal:AbortSignal):Promise<DialogueTurn>{
 const validated=normalizeDialogue(doc);if(!validated.turns.length||validated.turns.at(-1)?.role!=='user'||validated.turns.length>=dialogueMaxTurns)throw new DialogueIssue('invalid-request')
 if(ctx.expiresAt<=Date.now()||!uuid(ctx.context))throw new DialogueIssue('expired')
 const requestId=crypto.randomUUID()
 const body={version:1,context:ctx.context,requestId,turns:validated.turns.map(({role,text})=>({role,text}))}
 const raw=await call('/reply',signal,body)
 if(!exact(raw,['version','state','kind','context','requestId','text','creatorDraft','directorScript'])||raw.state!=='ok'||raw.kind!=='synthetic-local'||raw.context!==ctx.context||raw.requestId!==requestId||!text(raw.text)||!text(raw.creatorDraft,6000)||!text(raw.directorScript,16000))throw new DialogueIssue('invalid-response')
 if(signal.aborted)throw new DialogueIssue('aborted')
 if(ctx.expiresAt<=Date.now())throw new DialogueIssue('expired')
 return {role:'assistant',source:'synthetic-local',text:raw.text,creatorDraft:raw.creatorDraft,directorScript:raw.directorScript}
}
