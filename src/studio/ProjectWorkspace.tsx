import {lazy,Suspense,useEffect,useState} from 'react'
const EcommerceEditor=lazy(()=>import('./editors/EcommerceEditor'))
const BookEditor=lazy(()=>import('./editors/BookEditor'))
const GraphicEditor=lazy(()=>import('./editors/GraphicEditor'))
const ArticleEditor=lazy(()=>import('./editors/ArticleEditor'))
const StoryboardEditor=lazy(()=>import('./editors/StoryboardEditor'))
import type {Work} from './workspace'
import {ProjectAssetReferencePanel,type AssetRefHandler} from './ProjectAssetReferencePanel'
import {projectDeletionMessage} from './ProjectAssetReferences'
import {workflowTemplates,maxProjectTitle,maxStagePrompt,maxProjects,type StudioProject} from './workflows'
type LinkedTarget={slotId:string;slotKind:string;prompt:string;label:string;fingerprint:string;reference?:string;kind?:'video'|'chat'}
type Props={
  onOpenClip:(workId:string)=>void; editorReload?:number; onBatch:(projectId:string,targets:LinkedTarget[])=>void; onPickMaterial:(projectId:string,target:LinkedTarget)=>void
  works?:Work[]; assetRefsDisabled?:boolean; onAssetRef?:AssetRefHandler
  projects:StudioProject[]; activeId:string|null|undefined; onSelect:(id:string)=>void
  onCreate:(type:string,title:string)=>void; onRename:(id:string,title:string)=>void
  onPrompt:(projectId:string,stageId:string,prompt:string)=>void
  onRun:(projectId:string,stageId:string,text?:string)=>void; onMarkDone:(projectId:string,stageId:string)=>void
  onDelete:(projectId:string)=>void; onBack:()=>void; onDocument:(projectId:string,document:Record<string,unknown>)=>void
}
const kindLabel={1:'图片创作',2:'视频创作',3:'文字创作'}
export function ProjectWorkspace({projects,activeId,onSelect,onCreate,onRename,onPrompt,onRun,onMarkDone,onDelete,onBack,onDocument,editorReload=0,onBatch,onPickMaterial,onOpenClip,works=[],assetRefsDisabled,onAssetRef}:Props){
  const [selectedType,selectType]=useState(workflowTemplates[0].type)
  const [newTitle,setNewTitle]=useState('')
  const project=projects.find(p=>p.id===activeId)
  const [title,setTitle]=useState('')
  const [panel,setPanel]=useState<'workflow'|'editor'>('workflow')
  const book=project?.type==='comic'||project?.type==='storybook'
  const Editor=project?.type==='ecom'?EcommerceEditor:project?.type==='graphic'?GraphicEditor:project?.type==='gzh'?ArticleEditor:project?.type==='video'?StoryboardEditor:null
  useEffect(()=>{setPanel('workflow')},[project?.id])

  useEffect(()=>{setTitle(project?.title||'')},[project?.id,project?.title])
  const template=workflowTemplates.find(t=>t.type===project?.type)
  const complete=project?.stages.filter(st=>st.status==='done').length||0
  const total=project?.stages.length||0
  const submitTitle=()=>{if(project){const text=title.trim();if(text&&text!==project.title)onRename(project.id,text);else setTitle(project.title)}}
  const deleteProject=()=>{if(project&&window.confirm(projectDeletionMessage(projects,works,project.id)))onDelete(project.id)}
  return <div className="ks-project">
    <header className="ks-project-header">
      <button type="button" onClick={onBack}>返回创作首页</button>
      <div><h2>专业工坊 · 项目工作区</h2><p>从原版工坊的流程拆分创作任务，按阶段执行、记录作品、继续上次项目。引擎/自动排版能力以实际接入为准。</p></div>
    </header>
    <div className={"ks-project-layout"+((Editor||book)&&panel==='editor'?' ks-editor-layout':'')}>
      <aside className="ks-project-sidebar">
        <h3>新建项目</h3>
        <form className="ks-project-create" onSubmit={e=>{e.preventDefault();if(newTitle.trim()){onCreate(selectedType,newTitle.trim());setNewTitle('')}}}>
          <label>工坊类型<select aria-label="工坊类型" value={selectedType} onChange={e=>selectType(e.target.value)}>{workflowTemplates.map(t=><option key={t.type} value={t.type}>{t.title}</option>)}</select></label>
          <p>{workflowTemplates.find(t=>t.type===selectedType)?.description}</p>
          <label>项目名称<input value={newTitle} aria-label="项目名称" maxLength={maxProjectTitle} placeholder="例如：产品宣传系列" onChange={e=>setNewTitle(e.target.value)} required/></label>
          <button type="submit" className="ks-action" disabled={!newTitle.trim()||projects.length>=maxProjects}>创建项目</button>
          {projects.length>=maxProjects&&<p role="status">项目数量已达本地上限，请先清理。</p>}
        </form>
        <h3>我的项目 <small>{projects.length}</small></h3>
        {!projects.length&&<p>选择一种专业工坊并创建项目即可开始。</p>}
        <div className="ks-project-list">{projects.map(p=>{
          const count=p.stages.filter(stage=>stage.status==='done').length
          const label=workflowTemplates.find(t=>t.type===p.type)?.title||p.type
          return <button type="button" key={p.id} onClick={()=>onSelect(p.id)} className={'ks-project-list-item'+(p.id===activeId?' ks-project-active':'')} aria-pressed={p.id===activeId}>
            <strong>{p.title}</strong><span>{label} · {count}/{p.stages.length} 阶段</span><progress value={count} max={p.stages.length||1} aria-label={p.title+'完成进度'}/>
          </button>
        })}</div>
      </aside>
      <section className="ks-project-detail">
        {!project?<div className="ks-project-empty"><h3>选择专业创作流程</h3><div className="ks-project-templates">{workflowTemplates.map(t=><button key={t.type} type="button" onClick={()=>selectType(t.type)} className={'ks-project-template'+(selectedType===t.type?' ks-project-active':'')}><strong>{t.title}</strong><span>{t.description}</span><small>{t.stages.length} 个阶段</small></button>)}</div></div>:
        <>
          <div className="ks-project-summary"><div><small>{template?.title||project.type}</small><label>项目名称<input aria-label="编辑项目名称" maxLength={maxProjectTitle} value={title} onChange={e=>setTitle(e.target.value)} onBlur={submitTitle} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}}}/></label></div><button type="button" className="ks-project-delete" onClick={deleteProject}>删除项目</button></div>
          <div className="ks-project-progress"><span>{complete}/{total} 阶段完成 · {Math.round(complete*100/(total||1))}%</span><progress value={complete} max={total||1} aria-label="项目完成进度"/></div>
          <p className="ks-project-note">点击「进入创作」仅将提示词带到对应编辑器；确认模型和费用后再生成。阶段可手动完成或撤销，已生成作品可直接从本地素材库关联或解除，原素材不会被复制。</p>
          {(Editor||book)&&<div className="ks-editor-tabs" aria-label="项目工作区"><button type="button" aria-pressed={panel==='workflow'} onClick={()=>setPanel('workflow')}>创作流程</button><button type="button" aria-pressed={panel==='editor'} onClick={()=>setPanel('editor')}>专业编辑器</button></div>}
          {book&&panel==='editor'?<Suspense fallback={<p>正在载入书稿…</p>}>
            <BookEditor key={project.id+":"+editorReload} onBatch={targets=>onBatch(project.id,targets)} onPickMaterial={target=>onPickMaterial(project.id,target)} comic={project.type==='comic'} document={project.document}
              onSave={doc=>onDocument(project.id,doc)}
              onIllustrate={text=>onRun(project.id,project.type==='comic'?'panel':'illustration',text)}/>
          </Suspense>:Editor&&panel==='editor'?<Suspense fallback={<p role="status">正在载入本地编辑器…</p>}>{project.type==='ecom'?<EcommerceEditor key={project.id+":"+editorReload} projectId={project.id} document={project.document} onSave={document=>onDocument(project.id,document)} onBatch={targets=>onBatch(project.id,targets)} onPickMaterial={target=>onPickMaterial(project.id,target)}/>:project.type==='graphic'?<GraphicEditor key={project.id+":"+editorReload} projectId={project.id} document={project.document} onSave={document=>onDocument(project.id,document)} onBatch={targets=>onBatch(project.id,targets)} onPickMaterial={target=>onPickMaterial(project.id,target)}/>:project.type==='video'?<StoryboardEditor articles={projects.flatMap(p=>p.type==='gzh'&&typeof p.document?.content==='string'&&p.document.content.trim()?[{id:p.id,title:p.title,content:p.document.content}]:[])} key={project.id+":"+editorReload} projectId={project.id} document={project.document} onSave={document=>onDocument(project.id,document)} onBatch={targets=>onBatch(project.id,targets)} onOpenClip={onOpenClip}/>:<ArticleEditor onBatch={targets=>onBatch(project.id,targets)} onPickMaterial={target=>onPickMaterial(project.id,target)} key={project.id+":"+editorReload} projectId={project.id} document={project.document} onSave={document=>onDocument(project.id,document)}/>}</Suspense>:
          <ol className="ks-project-stages">{project.stages.map((stage,index)=><li key={stage.id} className={'ks-project-stage'+(stage.status==='done'?' ks-project-stage-done':'')}>
            <header className="ks-project-stage-header"><span className="ks-project-stage-number">{String(index+1).padStart(2,'0')}</span><div><h3>{stage.title}</h3><span>{kindLabel[stage.kind]} · {stage.status==='done'?'已完成':'待处理'} · {stage.workIds.length} 个关联作品</span></div></header>
            <label>本阶段提示词<textarea aria-label={stage.title+'提示词'} maxLength={maxStagePrompt} rows={4} value={stage.prompt} onChange={e=>onPrompt(project.id,stage.id,e.target.value)}/></label>
            <div className="ks-project-actions"><button type="button" disabled={!stage.prompt.trim()} className="ks-action" onClick={()=>onRun(project.id,stage.id)}>进入{kindLabel[stage.kind]}</button><button type="button" onClick={()=>onMarkDone(project.id,stage.id)}>{stage.status==='done'?'撤销完成':'标记完成'}</button></div>
            {onAssetRef&&<ProjectAssetReferencePanel key={project.id+':'+stage.id} project={project} stage={stage} projects={projects} works={works} disabled={assetRefsDisabled} onChange={onAssetRef}/>}
          </li>)}</ol>}
        </>}
      </section>
    </div>
  </div>
}