import {useRef,useState} from 'react'
import type {StudioProject} from '../workflows'
import {storyboardMovements,storyboardShotTypes,totalSeconds} from '../editors/storyboard'
import {NINE_GRID_CELL_LABELS} from './aidNineGridCameraAngles'
import {buildDirectorPreview,cameraAngles,directorCategories,directorCategory,directorFieldLabels,directorFieldLimits,directorMissing,directorProject,emptyDirectorForm,localDirectorScript,validateDirectorForm,type DirectorField,type DirectorForm,type DirectorPreview,type DirectorPreviewShot} from './directorModel'
import WebDirectorExchange from './WebDirectorExchange'
import './WebDirectorDesk.css'

type Props={onCreateProject:(p:StudioProject)=>boolean;onOpenWorkshop:()=>void;importedDraft?:{id:string;text:string};onDismissDraft?:()=>void}
const localDraftKey='kejicode.studio.web.director.unsent.v1'
const perPage=8
const signature=(p:DirectorPreview)=>JSON.stringify([p.source,p.shots.map(({id,clipRevision,...shot})=>shot)])
function readLocalDraft(){
 const value=localStorage.getItem(localDraftKey)
 if(!value)return undefined
 if(value.length>120_000)throw Error('本机草稿文件过大')
 const raw=JSON.parse(value)
 if(!raw||raw.schema!==1||!Number.isSafeInteger(raw.savedAt))throw Error('本机草稿格式不受支持')
 return {raw:value,form:validateDirectorForm(raw.form),savedAt:raw.savedAt as number}
}
export function WebDirectorDesk({onCreateProject,onOpenWorkshop,importedDraft,onDismissDraft}:Props){
 const [form,setForm]=useState<DirectorForm>({...emptyDirectorForm}),[preview,setPreview]=useState<DirectorPreview>(),[offset,setOffset]=useState(0),[message,setMessage]=useState(''),[accepted,setAccepted]=useState(false)
 const creating=useRef(false),submitted=useRef(new Set<string>())
 const cat=directorCategory(form.category)!,missing=directorMissing(form,false),invalid=(Object.keys(directorFieldLimits) as DirectorField[]).filter(k=>form[k].length>directorFieldLimits[k])
 const validPreview=preview&&JSON.stringify(preview.source)===JSON.stringify(form)?preview:undefined
 const dup=validPreview?.duplicateCount??0
 const locked=accepted||!!(validPreview&&submitted.current.has(signature(validPreview)))
 const change=(patch:Partial<DirectorForm>)=>{setForm(old=>({...old,...patch}));setPreview(undefined);setAccepted(false);setMessage('')}
 const issue=(e:unknown)=>setMessage(e instanceof Error?e.message:'本次操作未完成')
 function scriptTemplate(){
  if(form.script.trim()&&!window.confirm('用本机分类规则提纲替换当前未提交剧本？已有正式项目不变。'))return
  try{change({script:localDirectorScript(form) });setMessage('已生成可编辑的本机规则提纲。请逐段核实内容、补充真实对白；并非模型生成。')}catch(e){issue(e)}
 }
 function split(){
  try{const p=buildDirectorPreview(form);setPreview(p);setOffset(0);setMessage('已按本机逐行规则拆出 '+p.shots.length+' 镜。检查后手动创建项目；未调用模型。');setAccepted(submitted.current.has(signature(p)))}catch(e){setPreview(undefined);issue(e)}
 }
 function editShot(index:number,patch:Partial<DirectorPreviewShot>){
  setPreview(old=>old?{...old,shots:old.shots.map((s,i)=>i===index?{...s,...patch}:s)}:undefined);setAccepted(false);setMessage('')
 }
 function saveDraft(){
   try{
     const ready=validateDirectorForm(form),prior=localStorage.getItem(localDraftKey)
     if(!window.confirm(prior?'替换此设备上已有的未提交导演草稿？同一浏览器使用者可能看到，非账号隔离。':'在此浏览器本机保存未提交导演表单？同一设备使用者可能看到，非账号隔离，不会上传。'))return
     const value=JSON.stringify({schema:1,savedAt:Date.now(),form:ready})
     localStorage.setItem(localDraftKey,value)
     if(localStorage.getItem(localDraftKey)!==value)throw Error('本机草稿写入未确认')
     setMessage('当前未提交表单已手动保留在本机；分镜预览修改未存入正式作品。')
   }catch(e){issue(e)}
 }
 function restoreDraft(){
   try{
     const prior=readLocalDraft()
     if(!prior){setMessage('本机没有已手动保留的导演表单。');return}
     if(!window.confirm('查看并恢复 '+new Date(prior.savedAt).toLocaleString()+' 的本机未提交导演表单？当前尚未保存的编辑将替换。'))return
     setForm(prior.form);setPreview(undefined);setAccepted(false);setMessage('已恢复本机表单，需重新检查并预览分镜。')
   }catch(e){issue(e)}
 }
 function discardDraft(){
   try{if(!window.confirm('删除此浏览器保留的导演表单？不会删除任何已创建项目。'))return
    localStorage.removeItem(localDraftKey);if(localStorage.getItem(localDraftKey)!==null)throw Error('本机清理未确认');setMessage('已删除本机导演表单；当前编辑仍在此页。')
   }catch(e){issue(e)}
 }
 function create(){
  if(!validPreview||locked||creating.current)return
  const key=signature(validPreview)
  if(submitted.current.has(key))return
  if(!window.confirm('将当前已核对的 '+validPreview.shots.length+' 镜一次创建为本机视频工坊项目？不会生成付费媒体。'))return
  creating.current=true
  try{
    const project=directorProject(validPreview)
    if(!onCreateProject(project)){setMessage('工作区未接受项目，请检查本机存储或项目数量；本次未确认创建，预览仍保留。');return}
    submitted.current.add(key);setAccepted(true);setMessage('已交给本机视频工坊，继续检查素材、分镜和静音预演。')
    try{const saved=readLocalDraft();if(saved&&JSON.stringify(saved.form)===JSON.stringify(form)&&localStorage.getItem(localDraftKey)===saved.raw)localStorage.removeItem(localDraftKey)}catch{}
    onOpenWorkshop()
  }catch(e){issue(e)}
  finally{creating.current=false}
 }
 const fields:(Exclude<DirectorField,'script'>)[]=['title','audience','goal','subject','scene','detail','sources']
 return <main className="kd-webdirector" aria-label="Web 导演与短剧片场">
  <header className="kd-dir-hero"><div><span className="kd-dir-kicker">DIRECTOR / PRE-PRODUCTION</span><h2>导演与短剧片场</h2><p>确定创作类型，补齐事实与人物设定，拆成可交付给视频工坊的镜头单。</p></div><button type="button" className="kd-dir-quiet" onClick={onOpenWorkshop}>打开已有项目工坊</button></header>
  <section className="kd-dir-panel"><div className="kd-dir-step"><b>01</b><div><h3>选择导演方向</h3><p>不同方向使用不同的本机镜头提纲，不调用 AI，也不虚构事实。</p></div></div>
   <div className="kd-dir-categories">{directorCategories.map(c=><button key={c.id} type="button" aria-pressed={form.category===c.id} onClick={()=>change({category:c.id})}><strong>{c.label}</strong><small>{c.summary}</small></button>)}</div>
   <div className="kd-dir-brief"><p><strong>当前方向的导演补问：</strong> {cat.question}</p><small>切换方向不会覆盖你的剧本。如需按新方向制作提纲，请主动点击。</small></div>
  </section>
  <section className="kd-dir-panel"><div className="kd-dir-step"><b>02</b><div><h3>角色与创作简报</h3><p>用户填写的事实进入项目资料，未知内容写「待核实」，不可假称授权。</p></div></div>
   <div className="kd-dir-fields">{fields.map(k=>{
      const label=k==='detail'?cat.detailLabel:directorFieldLabels[k],multi=['goal','subject','scene','detail','sources'].includes(k)
      return <label key={k}>{label}<span>{form[k].length}/{directorFieldLimits[k]}</span>{multi?<textarea aria-label={directorFieldLabels[k]} rows={k==='sources'?3:2} value={form[k]} maxLength={directorFieldLimits[k]} onChange={e=>change({[k]:e.target.value})} placeholder={k==='sources'?'例如：自拍并取得必要许可；未核实来源标待核实；暂无配图写清楚。':k==='detail'?cat.question:'填写已确认信息'}/>:<input aria-label={directorFieldLabels[k]} value={form[k]} maxLength={directorFieldLimits[k]} onChange={e=>change({[k]:e.target.value})}/>}</label>
   })}</div>
   {missing.length?<p className="kd-dir-warn" role="status">目前仍需补充：{missing.join('、')}</p>:<p className="kd-dir-ok">简报字段齐全，可整理本机剧本提纲。事实与许可仍由创作者核对。</p>}
  </section>
  <section className="kd-dir-panel"><div className="kd-dir-step"><b>03</b><div><h3>剧本编辑</h3><p>每行一个镜头：直接写画面，或使用「画面：…｜旁白：…」格式。明确实际角色、场景、动作和对白。</p></div></div>
   <div className="kd-dir-actions"><button type="button" disabled={!!missing.length} onClick={scriptTemplate}>按简报生成本机规则提纲</button><button type="button" onClick={saveDraft}>手动保留本机表单</button><button type="button" onClick={restoreDraft}>恢复本机表单</button><button type="button" onClick={discardDraft}>删除本机表单副本</button></div>
   <small>未提交表单默认不保存。只有明确同意后才留在此浏览器，其他同设备使用者可能访问；不是站点账号隔离，不含 API Key。</small>
   {importedDraft&&<section className="kd-dir-brief" aria-label="对话传入待审剧本"><h4>对话带来的待审剧本</h4><textarea aria-label="传入对话剧本预览" readOnly rows={5} value={importedDraft.text}/><div className="kd-dir-actions"><button type="button" disabled={!importedDraft.text.trim()||importedDraft.text.length>directorFieldLimits.script} onClick={()=>{if(form.script.trim()&&!window.confirm('用对话带来的待审剧本替换当前未提交剧本？已有工程不变。'))return;change({script:importedDraft.text});onDismissDraft?.();setMessage('已填入对话剧本，仍需要填写真实简报并核对镜头。')}}>填入导演剧本</button><button type="button" onClick={onDismissDraft}>保留现有剧本</button></div></section>}
   <WebDirectorExchange form={form} onApply={p=>{setForm(p.source);setPreview(p);setOffset(0);setAccepted(submitted.current.has(signature(p)));setMessage('已导入 '+p.shots.length+' 镜的结构化分镜，尚未创建项目。请逐镜核对并编辑。')}}/>
   <label className="kd-dir-script">导演剧本 <span>{form.script.length}/{directorFieldLimits.script}</span><textarea aria-label="导演剧本" rows={12} value={form.script} onChange={e=>change({script:e.target.value})} placeholder="画面：主角进入熟悉的场景｜旁白：在此填写真实对白或说明"/></label>
   {!!invalid.length&&<p role="alert" className="kd-dir-warn">输入超限：{invalid.map(k=>directorFieldLabels[k]).join('、')}。请先分拆原文，不会截断。</p>}
   <div className="kd-dir-settings"><label>建议每镜时长（秒）<input aria-label="建议每镜时长" type="number" min=".5" max="30" step=".5" value={form.seconds} onChange={e=>change({seconds:Number(e.target.value)})}/></label>
    <label>完全相同的重复段落<select aria-label="重复段落处理" value={form.duplicates} onChange={e=>change({duplicates:e.target.value as DirectorForm['duplicates']})}><option value="ask">先检查并请我选择</option><option value="keep">有意重复，全部保留</option><option value="omit">确认去重，仅保留首次</option></select></label></div>
   <button type="button" className="kd-dir-primary" disabled={!!missing.length||!form.script.trim()||!!invalid.length} onClick={split}>按本机规则拆分并预览镜头</button>
   <small>16,000 字 / 100 段上限。原剧本保留；重复处理仅影响镜头表。不使用外部 API、第三方素材、AI 生成或配音。</small>
  </section>
  {validPreview&&<section className="kd-dir-panel"><div className="kd-dir-step"><b>04</b><div><h3>审阅镜头 · {validPreview.shots.length} 镜 / {totalSeconds(validPreview.shots)} 秒</h3><p>{validPreview.origin==='reviewed-import'?'分镜来自手动导入的外部回复；本网站没有运行或验证外部模型。机位、时长与对白仍可逐镜编辑。':'原始拆分来自用户剧本与本机规则；景别、运镜和九宫格机位是可编辑建议，非模型推断。'}{dup?' 发现 '+dup+' 个完全重复段落，按已确认规则处理。':''}</p></div></div>
   <p>机位选项直接使用 AID 开源九宫格机位参数（MIT，非3D模拟）。</p>
   <div className="kd-dir-shot-list">{validPreview.shots.slice(offset,offset+perPage).map((s,i)=>{
      const index=offset+i,update=(patch:Partial<DirectorPreviewShot>)=>editShot(index,patch),labels=['景别','运镜']
      return <article className="kd-dir-shot" key={s.sourceSegment}><div className="kd-dir-shot-head"><b>镜 {String(index+1).padStart(2,'0')}</b><span>{s.seconds}秒 · {s.type} / {s.movement}</span></div>
       <div className="kd-dir-shot-fields">
        <label>镜头名称<input aria-label={'镜 '+(index+1)+' 名称'} maxLength={120} value={s.title} onChange={e=>update({title:e.target.value})}/></label>
        <label>时长（秒）<input aria-label={'镜 '+(index+1)+' 时长'} type="number" min=".5" max="30" step=".5" value={s.seconds} onChange={e=>update({seconds:Number(e.target.value)})}/></label>
        {[storyboardShotTypes,storyboardMovements].map((opts,k)=><label key={k}>{labels[k]}<select value={k?s.movement:s.type} onChange={e=>update(k?{movement:e.target.value}:{type:e.target.value})}>{opts.map(x=><option key={x}>{x}</option>)}</select></label>)}
        <label className="kd-dir-full">机位建议<select aria-label={'镜 '+(index+1)+' 机位'} value={s.cameraIndex} onChange={e=>update({cameraIndex:Number(e.target.value)})}>{cameraAngles.map((a,n)=><option key={n} value={n}>{NINE_GRID_CELL_LABELS[n]} · {a}</option>)}</select></label>
        <label className="kd-dir-full">画面<textarea rows={3} maxLength={4000} value={s.visual} onChange={e=>update({visual:e.target.value})}/></label>
        <label className="kd-dir-full">对白 / 旁白<textarea rows={2} maxLength={3000} value={s.dialogue} onChange={e=>update({dialogue:e.target.value})}/></label></div><small>{s.notes}</small>
      </article>
   })}</div>
   <div className="kd-dir-actions"><button type="button" disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-perPage))}>上一组镜头</button><span>{offset+1}–{Math.min(validPreview.shots.length,offset+perPage)} / {validPreview.shots.length}</span><button type="button" disabled={offset+perPage>=validPreview.shots.length} onClick={()=>setOffset(offset+perPage)}>下一组镜头</button></div>
   <div className="kd-dir-create"><button className="kd-dir-primary" type="button" disabled={locked} onClick={create}>{locked?'此预览已交给工作坊':'确认镜头并创建一个本机视频项目'}</button><p>进入现有视频工坊后，可继续实编、上传有权使用的参考图、导出镜头表及静音预演 WebM。要使用真实供应商生成、配音或付费模型时，请在创作台重新核实可用性并明确确认费用。</p></div>
  </section>}
  {message&&<div role="status" className="kd-dir-message">{message}</div>}
 </main>
}
export default WebDirectorDesk
