import {useEffect,useMemo,useRef,useState,type RefObject} from 'react'
import {ArrowsOutSimple,At,NotePencil,MicrophoneSlash} from '@phosphor-icons/react'
import {addLocalReference,buildLocalPromptTemplate,insertLocalMarker,localPromptTemplates,projectReferenceAssets,referenceMarker,referenceNumbers,removeLocalMarker,type PromptTemplate,type WebLocalReference,type WebReferenceAsset} from './webPromptTools'

type Props={prompt:string;onPrompt:(text:string)=>void;assets:readonly WebReferenceAsset[];references:WebLocalReference[];onReferences:(r:WebLocalReference[])=>void;editor:RefObject<HTMLTextAreaElement>;onAssets:()=>void;preferredTemplate:PromptTemplate}
const kindLabel={image:'图片',video:'视频',text:'文字'}
export default function WebPromptToolbar({prompt,onPrompt,assets,references,onReferences,editor,onAssets,preferredTemplate}:Props){
 const available=useMemo(()=>projectReferenceAssets(assets),[assets]),activeNumbers=referenceNumbers(prompt)
 const [picker,setPicker]=useState(false),[selected,setSelected]=useState(''),[permission,setPermission]=useState(false),[note,setNote]=useState('')
 const asset=available.find(a=>a.id===selected)
 const [dialogKind,setDialogKind]=useState<'expand'|'template'|undefined>(),[base,setBase]=useState(''),[draft,setDraft]=useState(''),[template,setTemplate]=useState<PromptTemplate>(preferredTemplate),[dialogNote,setDialogNote]=useState('')
 const dialog=useRef<HTMLDialogElement>(null)
 useEffect(()=>{
  const node=dialog.current
  if(dialogKind&&node&&!node.open){try{node.showModal()}catch{node.setAttribute('open','')}}
  else if(!dialogKind&&node?.open)node.close()
 },[dialogKind])
 function openDialog(kind:'expand'|'template'){
  setBase(prompt);setDraft(prompt);setTemplate(preferredTemplate);setDialogNote('')
  if(kind==='template')try{setDraft(buildLocalPromptTemplate(prompt,preferredTemplate))}catch(e){setDialogNote(e instanceof Error?e.message:'无法整理本地文本')}
  setDialogKind(kind)
 }
 function applyDialog(){
  if(draft.length>16000){setDialogNote('超过提示词上限，原稿未改变。');return}
  if(prompt!==base&&!window.confirm('主输入框在你编辑时发生了变化。仍确定用弹窗中的文字替换现在的提示词吗？')){setDialogNote('没有修改主输入框，可继续编辑或取消。');return}
  onPrompt(draft);setDialogKind(undefined);setNote('已将可编辑草稿应用到主输入框；未请求报价或生成。')
 }
 function insert(){
  if(!asset||!permission)return
  try{
   const {references:next,reference}=addLocalReference(references,asset,prompt)
   const {text,cursor}=insertLocalMarker(prompt,reference.index,editor.current?.selectionEnd??prompt.length)
   onReferences(next);onPrompt(text);setPermission(false);setSelected('');setNote('已插入 '+referenceMarker(reference.index)+'；仅记录本机素材授权说明，未上传内容。')
   requestAnimationFrame(()=>{editor.current?.focus();editor.current?.setSelectionRange(cursor,cursor)})
  }catch(e){setNote(e instanceof Error?e.message:'无法加入参考引用')}
 }
 function remove(index:number){
  onReferences(references.filter(r=>r.index!==index));onPrompt(removeLocalMarker(prompt,index));setNote('已移除该绑定及提示词中的编号。')
 }
 return <div className="kc-wc-prompt-tools">
  <div className="kc-wc-tools-row"><button type="button" className="kc-wc-secondary" onClick={()=>openDialog('expand')}><ArrowsOutSimple size={17}/>扩展编辑</button>
   <button type="button" className="kc-wc-secondary" onClick={()=>openDialog('template')}><NotePencil size={17}/>本地模板整理</button>
   <button type="button" className="kc-wc-secondary" aria-expanded={picker} onClick={()=>setPicker(v=>!v)}><At size={17}/>引用本机素材</button>
   <button type="button" className="kc-wc-secondary" disabled title="浏览器语音可能使用云端服务；未启用、不申请麦克风权限"><MicrophoneSlash size={17}/>语音未启用</button><small>文字上限 16000；仅本地操作，未申请麦克风权限</small></div>
  {picker&&<section className="kc-wc-reference-picker" aria-label="绑定本机参考素材">
   <p>从已归档素材中选取编号（最多 12 项）。仅记录名称、类型和参考授权说明；不会读取、上传媒体或把文件 ID 写进提示词。</p>
   {available.length?<><label>参考素材<select aria-label="选择本机参考素材" value={asset?.id||''} onChange={e=>{setSelected(e.target.value);setPermission(false)}}><option value="">请选择已归档素材</option>{available.map(a=><option value={a.id} key={a.id}>{a.label} · {kindLabel[a.kind]}</option>)}</select></label>
    <label className="kc-wc-reference-permission"><input type="checkbox" checked={permission} onChange={e=>setPermission(e.target.checked)}/>我有权使用所选素材作为本机参考；不代表允许向模型服务上传内容</label>
    <button type="button" className="kc-wc-primary" disabled={!asset||!permission} onClick={insert}>插入 @编号</button></>:
    <><p>当前没有可用的本机素材元数据。</p><button type="button" className="kc-wc-secondary" onClick={onAssets}>前往我的素材</button></>}
  </section>}
  {!!references.length&&<div className="kc-wc-reference-tags" aria-label="本机参考绑定">
   {references.map(r=>{const current=available.find(a=>a.id===r.assetId&&a.kind===r.kind)
    return <div key={r.index}><b>{referenceMarker(r.index)}</b><span>{current?.label||r.label} · {kindLabel[r.kind]}</span><small>{!current?'素材已缺失':activeNumbers.includes(r.index)?'仅本机参考，未上传':'未写入当前提示词'}</small><button type="button" aria-label={'移除引用 '+referenceMarker(r.index)} onClick={()=>remove(r.index)}>移除引用</button></div>})}
  </div>}
  {note&&<p role="status" className="kc-wc-tool-note">{note}</p>}
  <dialog ref={dialog} className="kc-wc-editor-dialog" aria-label={dialogKind==='template'?'本地提示词草稿比较':'扩展提示词编辑'} onCancel={e=>{e.preventDefault();setDialogKind(undefined)}} onClose={()=>setDialogKind(undefined)}>
   {dialogKind&&<><header><div><h3>{dialogKind==='template'?'本地提示词整理 · 比较草稿':'扩展提示词编辑'}</h3><small>{dialogKind==='template'?'按确定性模板增加可编辑栏目；不是 AI 改写，不扣费。':'只修改这里的未应用草稿；应用后才覆盖主输入框。'}</small></div><button type="button" className="kc-wc-secondary" onClick={()=>setDialogKind(undefined)}>关闭</button></header>
    {dialogKind==='template'&&<div className="kc-wc-template-picker"><label>整理方式<select aria-label="本地整理模板" value={template} onChange={e=>setTemplate(e.target.value as PromptTemplate)}>{Object.entries(localPromptTemplates).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select></label><button type="button" className="kc-wc-secondary" onClick={()=>{try{setDraft(buildLocalPromptTemplate(base,template));setDialogNote('已按选定模板重新排列，可继续编辑。')}catch(e){setDialogNote(e instanceof Error?e.message:'整理失败')}}}>按模板整理</button></div>}
    <div className={'kc-wc-dialog-fields'+(dialogKind==='template'?' is-compare':'')}>
     {dialogKind==='template'&&<label>原始描述（只读）<textarea aria-label="原始提示词" readOnly rows={10} value={base}/></label>}
     <label>{dialogKind==='template'?'整理后的可编辑草稿':'放大编辑提示词'}<textarea autoFocus aria-label={dialogKind==='template'?'整理草稿':'扩展提示词'} rows={10} value={draft} maxLength={16000} onChange={e=>setDraft(e.target.value)}/><small>{draft.length} / 16000</small></label></div>
    {dialogNote&&<p role="status">{dialogNote}</p>}
    <footer><button type="button" className="kc-wc-secondary" onClick={()=>setDialogKind(undefined)}>取消并保留原稿</button><button type="button" className="kc-wc-primary" onClick={applyDialog}>{dialogKind==='template'?'采用整理草稿':'应用扩展编辑'}</button></footer>
   </>}
  </dialog>
 </div>
}
