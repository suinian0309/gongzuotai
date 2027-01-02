import {useEffect,useRef,useState} from 'react'
import type {CanvasDraft} from './WebCanvasModel'
import {parseCanvasTemplate,prepareCanvasTemplate,serializeCanvasTemplate,templateByteLimit,type CanvasTemplate} from './WebCanvasTemplates'
import {deleteLocalTemplate,listLocalTemplates,saveLocalTemplate,templateFamilyLimit,templateVersionLimit,type LocalTemplate} from './WebCanvasTemplateStore'
import {downloadEditorFile} from '../editors/downloadEditorFile'

type Preview={recipe:CanvasTemplate;source:'draft'|'file';imagesExcluded?:number;modelsEmptied?:number;textIncluded?:boolean}
export function WebCanvasTemplateLibrary({document,selectedIds,disabled,onApply}:{document:CanvasDraft;selectedIds:string[];disabled:boolean;onApply:(recipe:CanvasTemplate,mode:'append'|'replace')=>boolean}){
 const [open,setOpen]=useState(false),[families,setFamilies]=useState<LocalTemplate[]>([]),[id,setId]=useState(''),[revision,setRevision]=useState(0)
 const [name,setName]=useState(''),[includeText,setIncludeText]=useState(false),[onlySelected,setOnlySelected]=useState(false),[preview,setPreview]=useState<Preview>()
 const [busy,setBusy]=useState(false),[note,setNote]=useState(''),[error,setError]=useState(false)
 const alive=useRef(true),lock=useRef(false)
 useEffect(()=>{alive.current=true;return ()=>{alive.current=false}},[])
 const family=families.find(f=>f.id===id),head=family?.versions.at(-1),picked=family?.versions.find(v=>v.revision===revision)
 const blocked=disabled||busy
 function report(s:string,bad=false){if(alive.current){setNote(s);setError(bad)}}
 async function work(fn:()=>Promise<void>){
  if(lock.current||disabled)return
  lock.current=true;setBusy(true);report('')
  try{await fn()}catch(e){report(e instanceof Error?e.message:'模板操作没有完成。',true)}
  finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 async function read(prefer?:string){
  const list=await listLocalTemplates();if(!alive.current)return
  const chosen=list.find(f=>f.id===(prefer??id))??list[0]
  setFamilies(list);setId(chosen?.id??'');setRevision(chosen?.versions.at(-1)?.revision??0)
 }
 function prepare(){
  try{
   if(blocked)return
   const p=prepareCanvasTemplate(document,{name,includeText,...(onlySelected?{selectedIds}:{})})
   setPreview({...p,source:'draft',textIncluded:includeText})
   report('仅完成模板预检；不改变当前画布、不运行步骤。')
  }catch(e){setPreview(undefined);report(e instanceof Error?e.message:'模板预检失败。',true)}
 }
 async function importFile(file?:File){
  if(!file)return
  await work(async()=>{
   setPreview(undefined)
   if(!file.size||file.size>templateByteLimit)throw Error('请选择512 KiB以内的模板 JSON。')
   const recipe=parseCanvasTemplate(await file.text())
   if(!alive.current)return;setPreview({recipe,source:'file'})
   report('文件预检通过；尚未加入模板库、未打开画布。')
  })
 }
 function save(update:boolean){
  if(blocked||!preview)return
  const p=preview,base=update&&family&&head&&p.source==='draft'?{id:family.id,revision:head.revision}:undefined
  if(update&&!base)return
  if(base&&!window.confirm('把预检快照保存为「'+head!.recipe.name+'」的一个新版本？原历史版本不覆盖。'))return
  void work(async()=>{
   const next=await saveLocalTemplate(p.recipe,base)
   if(!alive.current)return
   setPreview(undefined);await read(next.id);report('已保存本机模板：'+p.recipe.name+' · v'+next.versions.at(-1)!.revision+'；当前画布未改动。')
  })
 }
 function usePicked(mode:'append'|'replace'){
  if(blocked||!picked)return
  try{if(onApply(picked.recipe,mode))report('模板已作为独立、可编辑的节点副本'+(mode==='append'?'追加到当前画布。':'打开为新草稿。')+'未执行任何步骤。')}
  catch(e){report(e instanceof Error?e.message:'模板无法打开。',true)}
 }
 return <section className="ks-canvas-template-library" aria-label="我的本机工作流模板"><h3>我的本机工作流模板</h3>
 <p>复用自己的节点结构与依赖。默认不保存文稿，图片仅转换为文字素材说明，模型步骤只保留待授权占位及标题，不保留其提示词或任何供应商凭据。模板不会自动执行或上传到账号。</p>
 <div className="ks-canvas-actions"><button type="button" disabled={blocked} onClick={()=>{if(open)setOpen(false);else{setOpen(true);void work(()=>read())}}}>{open?'收起本机模板库':'打开本机模板库'}</button>{open&&<button type="button" disabled={blocked} onClick={()=>void work(()=>read())}>刷新模板列表</button>}</div>
 {open&&<><fieldset disabled={blocked}><legend>提炼当前草稿</legend><label>模板名称<input aria-label="新模板名称" maxLength={100} value={name} onChange={e=>{setName(e.target.value);setPreview(undefined)}} placeholder="例如，产品内容整理"/></label>
 <label className="ks-template-check"><input type="checkbox" checked={onlySelected} disabled={!selectedIds.length&&!onlySelected} onChange={e=>{setOnlySelected(e.target.checked);setPreview(undefined)}}/>只取选中的节点及它们之间的连接（已选 {selectedIds.length} 个）</label>
 <label className="ks-template-check"><input type="checkbox" checked={includeText} onChange={e=>{setIncludeText(e.target.checked);setPreview(undefined)}}/>也保留普通节点的明文文稿 / 图像说明（默认不保留；确认内容可复用）</label>
 <button type="button" disabled={!name.trim()||!document.nodes.length||onlySelected&&!selectedIds.length} onClick={prepare}>预检当前画布模板</button>
 <label className="ks-template-file">从文件导入模板<input type="file" aria-label="选择模板包" accept=".json,application/json" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';void importFile(f)}}/></label>
 {preview&&<div className="ks-template-preview" aria-label="模板预检结果"><strong>{preview.recipe.name}</strong><p>{preview.recipe.document.nodes.length} 个文字/占位节点 · {preview.recipe.document.edges.length} 条依赖 · {preview.source==='draft'?(preview.textIncluded?'包含普通明文文稿':'结构及标题，不含文稿'):'文件中的普通明文与结构'}{preview.imagesExcluded!==undefined?' · 排除 '+preview.imagesExcluded+' 张图片、'+preview.modelsEmptied+' 个模型提示词':''}。保存使用这份预检快照；后续画布编辑不会自动加入。</p>
 <details><summary>核对模板节点与文稿</summary><ol>{preview.recipe.document.nodes.map(n=><li key={n.id}><b>{n.title}</b> · {n.action==='model'?'模型待授权':n.action==='outline'?'整理要点':'汇集文稿'}{n.text&&<pre>{n.text}</pre>}</li>)}</ol></details>
 <div className="ks-canvas-actions"><button type="button" onClick={()=>save(false)}>保存为新模板</button>{preview.source==='draft'&&head&&<button type="button" disabled={picked?.revision!==head.revision} onClick={()=>save(true)}>保存为所选模板的新版本</button>}<button type="button" onClick={()=>{setPreview(undefined);report('已取消模板预检。')}}>取消模板预检</button></div></div>}</fieldset>
 <fieldset disabled={blocked}><legend>管理与使用模板（{families.length}/{templateFamilyLimit} 组）</legend>
 {!families.length&&<p>暂无自定义本机模板。</p>}
 <label>模板<select aria-label="我的模板" value={family?.id??''} onChange={e=>{const f=families.find(x=>x.id===e.target.value);setId(e.target.value);setRevision(f?.versions.at(-1)?.revision??0)}}><option value="">选择模板</option>{families.map(f=><option value={f.id} key={f.id}>{f.versions.at(-1)!.recipe.name} · {f.versions.length}/{templateVersionLimit} 版</option>)}</select></label>
 {head&&<label>版本<select aria-label="我的模板版本" value={revision||''} onChange={e=>setRevision(Number(e.target.value))}>{[...family!.versions].reverse().map(v=><option value={v.revision} key={v.revision}>v{v.revision} · {v.recipe.name}{v===head?'（最新）':''}</option>)}</select></label>}
 {picked&&family&&head&&<div className="ks-template-preview"><p>{picked.recipe.name} · v{picked.revision} · {picked.recipe.document.nodes.length} 节点 / {picked.recipe.document.edges.length} 连接 · {new Date(picked.savedAt).toLocaleString()}</p>
 <p>模板文件包含上述名称与文字内容，不包含运行记录、账户或图像。导出前请自行核对文稿。</p><div className="ks-canvas-actions"><button type="button" onClick={()=>usePicked('append')}>追加所选模板</button><button type="button" onClick={()=>usePicked('replace')}>从模板打开新草稿</button>
 <button type="button" onClick={()=>void work(async()=>{await downloadEditorFile(new Blob([serializeCanvasTemplate(picked.recipe)],{type:'application/json'}),'Studio-template.json');report('已发起所选模板版本的本机文件下载。')})}>导出所选模板版本</button>
 {picked.revision!==head.revision&&<button type="button" onClick={()=>{if(window.confirm('只删除此历史模板版本？'))void work(async()=>{await deleteLocalTemplate({id:family.id,revision:head.revision},picked.revision);await read(family.id);report('已删除所选历史模板版。')})}}>删除此历史模板版</button>}
 <button type="button" onClick={()=>{if(window.confirm('删除此模板及其全部本机版本？已打开的画布不受影响。'))void work(async()=>{await deleteLocalTemplate({id:family.id,revision:head.revision});await read();report('已删除所选本机模板；画布不受影响。')})}}>删除整组模板</button></div></div>}
 <p>模板库支持每组最多6版；旧版独立保留，不覆盖。不是账户跨端同步。</p></fieldset></>}
 {note&&<p role={error?'alert':'status'}>{note}</p>}</section>
}
