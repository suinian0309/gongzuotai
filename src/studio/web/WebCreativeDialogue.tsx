import {useEffect,useRef,useState} from 'react'
import {downloadEditorFile} from '../editors/downloadEditorFile'
import {fillSkill,skillCards,skillFields} from './webSkillKit'
import {appendDialogue,blankDialogue,dialogueContext,dialogueHistoryLimit,dialogueMaxTurns,dialogueTextLimit,dialogueBackupLimit,editDialogue,normalizeDialogue,synthesizeDialogue,DialogueIssue,type DialogueContext,type DialogueDoc,type DialogueTurn} from './webDialogue'
import './webCreativeDialogue.css'

const localKey='kejicode.studio.local-dialogue.v1',maxBytes=dialogueBackupLimit
const serialized=(doc:DialogueDoc)=>JSON.stringify(normalizeDialogue(doc))
const failText=(e:unknown)=>e instanceof Error?e.message:'未完成本次操作。'
type Props={onUseDraft:(s:string)=>void;onUseDirector:(s:string)=>void}
export function WebCreativeDialogue({onUseDraft,onUseDirector}:Props){
 const [doc,setDoc]=useState<DialogueDoc>(blankDialogue),[input,setInput]=useState(''),[error,say]=useState(''),[rights,consent]=useState(false),[context,setContext]=useState<DialogueContext>(),[busy,setBusy]=useState<'check'|'reply'|'file'>()
 const [skillId,pickSkill]=useState(skillCards[0].id),[skillValues,setValues]=useState<Record<string,string>>({})
 const [edit,setEdit]=useState<{index:number;turn:DialogueTurn}>(),[saved,setSaved]=useState('')
 const active=useRef<AbortController>(),sequence=useRef(0),docRef=useRef(doc);docRef.current=doc
 const skill=skillCards.find(s=>s.id===skillId)!,filled=fillSkill(skill,skillValues)
 const userNext=doc.turns.length%2===0,room=doc.turns.length<dialogueMaxTurns
 const stop=(message='已取消本次操作；未添加合成回复。',clearGrant=false)=>{sequence.current++;active.current?.abort();active.current=undefined;setBusy(undefined);consent(false);if(clearGrant)setContext(undefined);say(message)}
 useEffect(()=>{const clear=()=>stop('本机合成授权已清除；请主动重新检查。',true),vis=()=>{if(document.visibilityState==='hidden')clear()}
 window.addEventListener('pagehide',clear);window.addEventListener('offline',clear);document.addEventListener('visibilitychange',vis)
 return()=>{sequence.current++;active.current?.abort();window.removeEventListener('pagehide',clear);window.removeEventListener('offline',clear);document.removeEventListener('visibilitychange',vis)}},[])
 useEffect(()=>{if(!context)return;const t=setTimeout(()=>stop('本机合成会话已过期。',true),Math.max(0,context.expiresAt-Date.now()));return()=>clearTimeout(t)},[context])
 function apply(d:DialogueDoc){docRef.current=d;setDoc(d);consent(false)}
 function update(d:DialogueDoc){try{apply(normalizeDialogue(d));say('')}catch(e){say(failText(e))}}
 const start=(kind:'check'|'reply'|'file')=>{const c=new AbortController();active.current?.abort();active.current=c;const id=++sequence.current;setBusy(kind);say('');return {c,id}}
 const current=(id:number,c:AbortController)=>id===sequence.current&&!c.signal.aborted
 const finish=(id:number,c:AbortController)=>{if(current(id,c)){active.current=undefined;setBusy(undefined)}}
 async function register(){
  const {c,id}=start('check');setContext(undefined);consent(false)
  try{const result=await dialogueContext(c.signal);if(current(id,c)){setContext(result);say('已取得本机合成环境授权；没有真实模型或账单。')}}catch(e){if(current(id,c))say(failText(e))}finally{finish(id,c)}
 }
 async function respond(){
  if(busy||!context||!rights||userNext||!room||edit)return
  const {c,id}=start('reply');consent(false)
  try{const before=serialized(docRef.current),t=await synthesizeDialogue(docRef.current,context,c.signal)
   if(current(id,c)&&before===serialized(docRef.current)){apply(appendDialogue(docRef.current,t));say('已添加本机规则合成回复，可逐字段编辑；这不是实际模型推理。')}
  }catch(e){if(current(id,c)){say(failText(e));if(e instanceof DialogueIssue&&['signed-out','expired','forbidden','context-changed','unavailable','invalid-response'].includes(e.state))setContext(undefined)}}
  finally{finish(id,c)}
 }
 function add(){
  if(busy||!room||edit)return
  try{
   apply(appendDialogue(doc,userNext?{role:'user',text:input}:{role:'assistant',source:'manual',text:input,creatorDraft:input,directorScript:''}));setInput('');say(userNext?'已添加用户轮次，尚未请求任何服务。':'已追加手写回复；非模型生成。')
  }catch(e){say(failText(e))}
 }
 function insertSkill(){
  if(!userNext||!filled.valid||busy||edit)return
  if(input.trim()&&!window.confirm('用本技能文本替换尚未加入对话的输入？已添加的历史不变。'))return
  setInput(filled.text);say('已载入 Studio 原创技能文本；仍需手动加入对话。')
 }
 function commitEdit(){
  if(!edit||busy)return
  if(edit.index<doc.turns.length-1&&!window.confirm('保存旧轮修改将移除其后的旧回复与轮次，以免继续使用过期结果；请先备份需要保留的内容。'))return
  try{apply(editDialogue(doc,edit.index,edit.turn));setEdit(undefined);say('已保存本机编辑；后续旧轮不再参与。')}catch(e){say(failText(e))}
 }
 function dirty(){try{return serialized(doc)!==saved||!!input.trim()||!!edit}catch{return true}}
 function newConversation(){if(busy||dirty()&&!window.confirm('新建空白会话？未备份的当前编辑会清除，已保存本机副本不变。'))return;stop('',true);apply(blankDialogue());setSaved('');setInput('');setEdit(undefined);say('已新建空白会话，原保存副本未修改。')}
 function leave(fn:(s:string)=>void,s:string){
  if(!s.trim())return
  if(dirty()&&!window.confirm('当前会话或未提交输入可能未备份。离开本页会丢失未保存修改，确认继续交接？'))return
  fn(s)
 }
 function save(){
  if(busy||edit)return
  try{const raw=serialized(doc)
   if(new TextEncoder().encode(raw).byteLength>maxBytes)throw Error('对话备份容量超限，不会截断。')
   if(!window.confirm('手动保存当前已提交的会话到此浏览器的本机副本？会替换旧副本，同设备其他使用者可能看见；不属于账户隔离，不会保存授权、未提交输入或上传。'))return
   localStorage.setItem(localKey,raw);if(localStorage.getItem(localKey)!==raw)throw Error('本机保存未确认')
   setSaved(raw);say('本机已保存会话。未加入的输入不在副本内。')
  }catch(e){say(failText(e))}
 }
 function restore(){
  if(busy)return
  try{const raw=localStorage.getItem(localKey);if(!raw){say('本机尚未保存会话。');return}
   if(raw.length>maxBytes||new TextEncoder().encode(raw).byteLength>maxBytes)throw Error('本机副本过大。')
   const d=normalizeDialogue(JSON.parse(raw));if(!window.confirm('恢复本机已保存会话？当前尚未保存的输入与修改会替换，账户权限不会恢复。'))return
   stop('',true);apply(d);setSaved(serialized(d));setInput('');setEdit(undefined);say('已恢复独立本机副本；请按需重新检查合成环境授权。')
  }catch(e){say(failText(e))}
 }
 function remove(){
  if(busy||!window.confirm('删除此浏览器已保存的会话副本？当前页面编辑会保留。'))return
  try{localStorage.removeItem(localKey);if(localStorage.getItem(localKey)!==null)throw Error('删除未确认');setSaved('');say('已删除本机保存副本。')}catch(e){say(failText(e))}
 }
 async function exportDoc(){try{await downloadEditorFile(new Blob([serialized(doc)],{type:'application/json;charset=utf-8'}),'studio-dialogue.json');say('已请求下载当前已提交会话；未包含授权信息。')}catch(e){say(failText(e))}}
 async function importDoc(file?:File){
  if(!file||busy)return
  const {c,id}=start('file')
  try{if(file.size>maxBytes)throw Error('文件超过备份容量限制。');const d=normalizeDialogue(JSON.parse(await file.text()))
   if(!current(id,c)||!window.confirm('载入已核对的会话文件？当前尚未保存的会话会替换，既有本机副本不被覆盖。'))return
   setContext(undefined);apply(d);setSaved('');setInput('');setEdit(undefined);say('已载入会话文件，可继续修改；没有恢复授权。')
  }catch(e){if(current(id,c))say(failText(e))}finally{finish(id,c)}
 }
 const editing=!!edit
 return <main className="kw-section kd-dialogue" aria-label="AI 对话与技能创作">
  <header><small>STUDIO DIALOGUE / SKILLS</small><h1>AI 对话与技能</h1><p>使用同一会话整理创作需求与可编辑草稿，选择技能、留下多个轮次、审稿后交接。实际站内模型尚未开放，本机合成是明示的规则演练，不代表真实 AI 推理、用量或账单。</p></header>
  <section className="kw-panel"><h2>会话与本机备份</h2><label>会话名称<input aria-label="对话名称" maxLength={120} value={doc.title} disabled={!!busy||editing} onChange={e=>{const v=e.target.value;setDoc(old=>({...old,title:v}));say('')}} onBlur={()=>{if(!docRef.current.title.trim())update({...docRef.current,title:'未命名创作对话'})}}/></label>
   <div className="kd-dialogue-actions"><button type="button" disabled={!!busy} onClick={newConversation}>新建空白会话</button><button type="button" disabled={!!busy||editing} onClick={save}>保存会话到本机</button><button type="button" disabled={!!busy} onClick={restore}>恢复本机已保存会话</button><button type="button" disabled={!!busy} onClick={remove}>删除本机保存副本</button><button type="button" disabled={!!busy||editing} onClick={()=>void exportDoc()}>导出会话 JSON</button></div>
   <label>导入会话副本<input type="file" aria-label="导入对话 JSON" accept=".json,application/json" disabled={!!busy} onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';void importDoc(f)}}/></label><small>仅显式保存已提交轮次；默认不自动存储。同一浏览器用户可能访问本机副本，非账号隔离。</small>
  </section>
  <section className="kw-panel"><h2>本机合成环境</h2><p>{context?'已取得只用于本地规则的临时授权。':'尚未验证可用授权；不自动访问任何模型。'}</p><button type="button" disabled={!!busy} onClick={()=>void register()}>检查本机合成授权</button><small>必须由明确注册的回环 b-test 服务及当前会话授权共同允许。普通未配置网站或真实生产账号不能使用此合成入口。</small></section>
  <section className="kw-panel"><h2>创作技能</h2><label>选择技能<select aria-label="对话技能" disabled={!!busy||editing} value={skillId} onChange={e=>{pickSkill(e.target.value);setValues({});say('')}}>{skillCards.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
   {skillFields(skill.body).map(k=><label key={k}>{k}<input aria-label={'技能 '+k} maxLength={420} disabled={!!busy||editing} value={skillValues[k]||''} onChange={e=>setValues(old=>({...old,[k]:e.target.value}))}/></label>)}
   <p className="kd-dialogue-preview">{filled.text}</p><button type="button" disabled={!!busy||editing||!userNext||!filled.valid} onClick={insertSkill}>将技能填入对话输入</button>
  </section>
  <section className="kw-panel"><h2>创作对话 · {doc.turns.length} / {dialogueMaxTurns} 条</h2><small>历史消息最多 {dialogueHistoryLimit} 字。已添加消息可人工编辑；改旧轮次会明确清除之后的内容。</small>
   <ol className="kd-dialogue-turns">{doc.turns.map((t,i)=><li key={i} className={'kd-dialogue-turn kd-'+t.role}><header><b>{i+1}. {t.role==='user'?'创作者':t.source==='manual'?'手写回复':'本机规则合成回复'}</b><button type="button" disabled={!!busy||editing} onClick={()=>setEdit({index:i,turn:{...t}})}>编辑第 {i+1} 条</button></header>
    {edit?.index===i?<><label>消息正文<textarea rows={5} aria-label="编辑对话正文" maxLength={dialogueTextLimit} value={edit.turn.text} onChange={e=>setEdit({...edit,turn:{...edit.turn,text:e.target.value}})}/></label>
     {edit.turn.role==='assistant'&&<><label>创作台草稿<textarea aria-label="编辑创作台草稿" rows={4} maxLength={6000} value={edit.turn.creatorDraft} onChange={e=>{if(edit.turn.role==='assistant')setEdit({...edit,turn:{...edit.turn,creatorDraft:e.target.value}})}}/></label><label>导演剧本<textarea aria-label="编辑对话分镜" rows={5} maxLength={16000} value={edit.turn.directorScript} onChange={e=>{if(edit.turn.role==='assistant')setEdit({...edit,turn:{...edit.turn,directorScript:e.target.value}})}}/></label></>}
     <div className="kd-dialogue-actions"><button disabled={!edit.turn.text.trim()} type="button" onClick={commitEdit}>应用本轮修改</button><button type="button" onClick={()=>setEdit(undefined)}>取消编辑</button></div>
    </>:<><p className="kd-dialogue-preview">{t.text}</p>{t.role==='assistant'&&<details><summary>结构化交付草稿</summary><label>创作台草稿<textarea readOnly rows={4} value={t.creatorDraft}/></label><button type="button" disabled={!!busy||editing||!t.creatorDraft.trim()} onClick={()=>leave(onUseDraft,t.creatorDraft)}>第 {i+1} 条草稿带到创作台</button><label>导演剧本<textarea readOnly rows={4} value={t.directorScript}/></label><button type="button" disabled={!!busy||editing||!t.directorScript.trim()} onClick={()=>leave(onUseDirector,t.directorScript)}>第 {i+1} 条剧本带到导演台</button></details>}</>}
   </li>)}</ol>
   <label>{userNext?'输入创作需求或追问':'手写回复（可选）'}<textarea aria-label="创作对话输入" rows={5} disabled={!!busy||editing||!room} maxLength={dialogueTextLimit} value={input} onChange={e=>{setInput(e.target.value);say('')}}/></label>
   <button type="button" disabled={!!busy||editing||!room||!input.trim()} onClick={add}>{userNext?'添加用户轮次':'添加手写回复'}</button>
   {!userNext&&<div className="kd-dialogue-synthetic"><label><input type="checkbox" aria-label="确认本机合成内容权利" checked={rights} disabled={!context||!!busy||editing} onChange={e=>consent(e.target.checked)}/> 我有权使用当前已提交的对话文字，并理解本轮只发送至已授权的本机规则合成环境。</label>
    <button className="kw-primary" type="button" disabled={!context||!rights||!!busy||editing||!room||!!input.trim()} onClick={()=>void respond()}>运行本机合成回复</button><small>已提交的文字轮次将一起发送；没有真实模型调用、支付或自动重试。未提交手写输入不会混入请求。</small></div>}
   {busy&&<button type="button" onClick={()=>stop()}>取消当前操作</button>}
   {!room&&<p>当前会话已达上限，请导出再另行整理。</p>}
  </section>
  <p role="status" className="kd-dialogue-status">{busy?'正在处理 · 可取消。':error}</p>
 </main>
}
