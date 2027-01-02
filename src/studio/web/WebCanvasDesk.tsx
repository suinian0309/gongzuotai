import {createContext,useCallback,useContext,useDeferredValue,useEffect,useMemo,useRef,useState} from 'react'
import {ReactFlow,Background,Controls,Handle,Position,MarkerType,MiniMap,NodeResizer,ViewportPortal,applyNodeChanges,applyEdgeChanges,type Node,type NodeProps,type Edge,type Connection,type NodeChange,type EdgeChange,type OnNodeDrag,type ReactFlowInstance} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {importMaterial,fitEditorMaterial} from '../materials'
import {downloadEditorFile} from '../editors/downloadEditorFile'
import {blankCanvas,canvasId,canvasNodeLimit,canvasByteLimit,canvasVersionLimit,canConnect,parseCanvas,serializeCanvas,saveCanvasVersion,readCanvasVersions,deleteCanvasVersion,type CanvasDraft,type CanvasDraftNode,type CanvasVersion,type CanvasViewport} from './WebCanvasModel'
import {fitNodeSize} from './vendor/infinite-canvas/canvas-node-size'
import {computeNodeAlignment,type AlignmentGuide} from './vendor/infinite-canvas/alignment-guides'
import {appendCanvasTemplate,canvasTemplates,canvasToPrompt,exportCanvasPng,layoutCanvasDraft,recordCanvasHistory,searchCanvasNodes,stepCanvasHistory,type CanvasHistory,type TemplateId} from './WebCanvasTools'
import {canvasLicenses} from './vendor/CanvasLicenses'
import {WebCanvasRunner} from './WebCanvasRunner'
import type {StudioProject} from '../workflows'
import type {Work} from '../workspace'
import type {WorkTarget} from './webWorkAssets'
import {WebCanvasTemplateLibrary} from './WebCanvasTemplateLibrary'
import {WebCanvasAccountVault} from './WebCanvasAccountVault'
import {WebCanvasPrivateReferences} from './WebCanvasPrivateReferences'
import {privatePlaceholderTitle,privatePlaceholderText,type PrivateCanvasView} from './webCanvasPrivateReference'
import {WebCanvasTaskReviewPanel} from './WebCanvasTaskReviewPanel'
import {appendTaskReviewGraph,type CanvasTaskHandoff} from './webCanvasTaskHandoff'
import {canvasDraftFromCreator} from './webCanvasDraftBridge'
import {applyCanvasTemplate,canvasFromTemplate,type CanvasTemplate} from './WebCanvasTemplates'
import type {LocalAction} from './WebCanvasRun'
import './WebCanvasDesk.css'

type Info={kind:'text'|'image';title:string;text:string;image?:string;action?:LocalAction}
type DraftNode=Node<Info,'studioDraft'>
type Props={onUsePrompt?:(text:string)=>void;draftPrompt?:string;taskHandoff?:CanvasTaskHandoff;onDismissTaskHandoff?:()=>void;outputProjects?:StudioProject[];onSaveRunWork?:(work:Work,target:WorkTarget)=>Promise<void>;onOpenRunProject?:(id:string)=>boolean}
const CanvasEditing=createContext<{update:(id:string,patch:Partial<Info>)=>void;disabled:boolean;beginResize:()=>void;usePrompt?:Props['onUsePrompt'];privateViews:Record<string,PrivateCanvasView>}>({update:()=>{},disabled:false,beginResize:()=>{},privateViews:{}})
function CanvasCard({id,data,selected}:NodeProps<DraftNode>){
 const actions=useContext(CanvasEditing),privateView=actions.privateViews[id]
 return <div className="ks-canvas-node">
  <NodeResizer color="#547cb7" isVisible={selected&&!actions.disabled} minWidth={160} minHeight={120} maxWidth={900} maxHeight={900} onResizeStart={actions.beginResize}/>
  <Handle type="target" position={Position.Left} aria-label="连接输入"/>
  <header className="ks-canvas-node-handle"><b>{data.kind==='image'?'图像素材':'文字节点'}</b><small>草稿</small></header>
  <label className="nodrag">运行方式<select aria-label="节点运行方式" value={data.action??'gather'} disabled={actions.disabled} onChange={e=>actions.update(id,{action:e.target.value as LocalAction})}><option value="gather">汇集文稿</option><option value="outline">整理要点</option><option value="model">模型步骤（待授权）</option></select></label>
  <input className="nodrag" value={data.title} maxLength={120} aria-label="节点标题" onChange={e=>actions.update(id,{title:e.target.value})} disabled={actions.disabled}/>
  {data.kind==='text'&&(privateView||data.title===privatePlaceholderTitle)&&<div className="ks-canvas-private-view nodrag" aria-label="节点私有图片临时引用">
   <small>{privateView?.state==='linked'?'私有图片仅本机会话引用':'私有图片引用未绑定或已缺失，需重新选择'}</small>
   {privateView?.previewUrl&&<img src={privateView.previewUrl} alt="当前授权私有图片临时预览" draggable={false}/>}
  </div>}
  {data.kind==='image'&&data.image&&<img className="nodrag" src={data.image} alt={data.title||'本机图像'} draggable={false}/>}
  <textarea className="nodrag nowheel" value={data.text} maxLength={32768} aria-label={data.kind==='image'?'素材说明':'节点文稿'} placeholder={data.kind==='image'?'描述素材…':'输入你的创意、脚本或提示词…'} onChange={e=>actions.update(id,{text:e.target.value})} disabled={actions.disabled}/>
  {actions.usePrompt&&data.kind==='text'&&<button type="button" className="nodrag" disabled={actions.disabled||!data.text.trim()} onClick={()=>actions.usePrompt?.(data.text)}>带入创作</button>}
  <Handle type="source" position={Position.Right} aria-label="连接输出"/>
 </div>
}
const nodeTypes={studioDraft:CanvasCard}
const rfNode=(n:CanvasDraftNode):DraftNode=>({id:n.id,type:'studioDraft',position:{...n.position},width:n.width,height:n.height,dragHandle:'.ks-canvas-node-handle',data:{kind:n.kind,title:n.title,text:n.text,action:n.action,...(n.image?{image:n.image}:{})}})
const rfEdge=(e:{id:string;source:string;target:string}):Edge=>({...e,markerEnd:{type:MarkerType.ArrowClosed},style:{stroke:'#7892ac',strokeWidth:2}})
const widthOf=(n:DraftNode)=>n.width??n.measured?.width??270
const heightOf=(n:DraftNode)=>n.height??n.measured?.height??210
function unpack(n:DraftNode):CanvasDraftNode{return {id:n.id,kind:n.data.kind,title:n.data.title,text:n.data.text,...(n.data.action&&n.data.action!=='gather'?{action:n.data.action}:{}),position:{...n.position},width:Math.max(160,Math.min(900,widthOf(n))),height:Math.max(120,Math.min(900,heightOf(n))),...(n.data.image?{image:n.data.image}:{})}}
function EdgeGuide({g}:{g:AlignmentGuide}){
 const style=g.axis==='x'?{left:g.position,top:g.start,height:g.end-g.start,width:1}:{top:g.position,left:g.start,width:g.end-g.start,height:1}
 return <div className="ks-canvas-guide" style={style}/>
}
export function WebCanvasDesk({onUsePrompt,draftPrompt,taskHandoff,onDismissTaskHandoff,outputProjects,onSaveRunWork,onOpenRunProject}:Props){
 const creatorDraft=draftPrompt===undefined?undefined:canvasDraftFromCreator(draftPrompt)
 const [title,setTitle]=useState('未命名画布'),[nodes,setNodes]=useState<DraftNode[]>([]),[edges,setEdges]=useState<Edge[]>([])
 const [privateViews,setPrivateViews]=useState<Record<string,PrivateCanvasView>>({})
 const [viewport,setViewport]=useState<CanvasViewport>({x:0,y:0,zoom:1}),[mount,setMount]=useState(0),[dirty,setDirty]=useState(false)
 const [versions,setVersions]=useState<CanvasVersion[]>([]),[ready,setReady]=useState(false),[storageReady,setStorageReady]=useState(false)
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState(false),[pending,setPending]=useState<{name:string;doc:CanvasDraft}|null>(null)
 const [history,setHistory]=useState<CanvasHistory>({past:[],future:[]}),historyRef=useRef(history),historyGroup=useRef({key:'',time:0})
 const [search,setSearch]=useState(''),deferredSearch=useDeferredValue(search),[template,setTemplate]=useState<TemplateId>('creative')
 const [miniMap,setMiniMap]=useState(()=>typeof window==='undefined'||window.innerWidth>=600),[graphPrompt,setGraphPrompt]=useState('')
 const flow=useRef<ReactFlowInstance<DraftNode,Edge>|null>(null),pendingFit=useRef(false),dragBefore=useRef<CanvasDraft|null>(null)
 const [from,setFrom]=useState(''),[to,setTo]=useState(''),[guides,setGuides]=useState<AlignmentGuide[]>([])
 const lock=useRef(false),drag=useRef<Map<string,{x:number;y:number}>|null>(null),imageInput=useRef<HTMLInputElement>(null)
 const current=useMemo<CanvasDraft>(()=>({format:'kejicode.canvas',version:1,title,nodes:nodes.map(unpack),edges:edges.map(({id,source,target})=>({id,source,target})),viewport:{...viewport}}),[title,nodes,edges,viewport])
 const currentRef=useRef(current);currentRef.current=current
 const results=useMemo(()=>searchCanvasNodes(current,deferredSearch),[current.nodes,deferredSearch])
 const resultIds=useMemo(()=>new Set(results.map(n=>n.id)),[results])
 const displayNodes=useMemo(()=>deferredSearch.trim()?nodes.map(n=>resultIds.has(n.id)?{...n,className:'ks-canvas-search-hit'}:n):nodes,[nodes,resultIds,deferredSearch])
 const disabled=busy||!ready
 const record=useCallback((snapshot?:CanvasDraft,group='')=>{
  const now=Date.now(),previous=historyGroup.current
  historyGroup.current={key:group,time:now}
  if(group&&previous.key===group&&now-previous.time<900)return
  const next=recordCanvasHistory(historyRef.current,snapshot||currentRef.current)
  historyRef.current=next;setHistory(next)
 },[])
 function navigateHistory(mode:'undo'|'redo'){
  if(disabled)return
  const next=stepCanvasHistory(historyRef.current,currentRef.current,mode)
  if(!next.document)return
  historyGroup.current={key:'',time:0};historyRef.current=next.history;setHistory(next.history)
  restore(next.document,true);report(mode==='undo'?'已撤销画布编辑':'已重做画布编辑')
 }
 function focusNode(id:string){
  const n=nodes.find(x=>x.id===id);if(!n)return
  setNodes(old=>old.map(x=>({...x,selected:x.id===id})))
  void flow.current?.setCenter(n.position.x+widthOf(n)/2,n.position.y+heightOf(n)/2,{zoom:1,duration:0})
 }
 function arrange(){
  if(!nodes.length)return
  const result=layoutCanvasDraft(current);record();pendingFit.current=true;restore(result.document,true)
  report(result.unresolved?'已按依赖排列；'+result.unresolved+' 个循环或依赖节点保留在末列。':'已按连线依赖自动排列所有节点。')
 }
 function addTemplate(){
  try{const document=appendCanvasTemplate(current,template);record();pendingFit.current=true;restore(document,true);report('已追加本机模板，现有草稿及连接保留。')}
  catch(e){report(e instanceof Error?e.message:'模板添加失败',true)}
 }
 async function restoreAccountCanvas(copy:CanvasDraft){
  if(disabled||lock.current)return false
  if(dirty&&!window.confirm('将账户版本另存为独立本机画布并打开？当前未保存草稿不会自动存档，可先取消并保存。'))return false
  lock.current=true;setBusy(true)
  try{const saved=await saveCanvasVersion(copy);setVersions(old=>[saved,...old]);record();restore(saved.document);report('已在现有本机版本库新增账户画布副本。');return true}
  finally{lock.current=false;setBusy(false)}
 }
 function appendTaskReview(includeDemoDraft:boolean){
  if(disabled||!taskHandoff)return false
  try{const doc=appendTaskReviewGraph(current,taskHandoff,includeDemoDraft);record();pendingFit.current=true;restore(doc,true);report('已追加独立任务核对图，原记录仍为只读内存来源。没有运行任何步骤。');return true}
  catch(e){report(e instanceof Error?e.message:'任务核对图未追加。',true);return false}
 }
 function applyLocalTemplate(recipe:CanvasTemplate,mode:'append'|'replace'){
  if(disabled)return false
  if(mode==='replace'&&dirty&&!window.confirm('从模板开始独立新草稿？当前未保存的草稿不会自动存档，可先取消并保存。'))return false
  const next=mode==='append'?applyCanvasTemplate(current,recipe):canvasFromTemplate(recipe)
  record();pendingFit.current=true;restore(next,true);report('已打开所选模板的独立可编辑副本。');return true
 }
 function appendDraftRun(){
  if(!draftPrompt?.trim()||draftPrompt.length>16000)return
  try{
   const y=Math.max(0,...current.nodes.map(n=>n.position.y+n.height))+70
   const a:CanvasDraftNode={id:canvasId(),kind:'text',title:'创作台原稿',text:creatorDraft!.text,position:{x:30,y},width:280,height:250}
   const b:CanvasDraftNode={...a,id:canvasId(),title:'整理要点',action:'outline',text:'',position:{x:380,y}}
   const document:CanvasDraft={...current,nodes:[...current.nodes,a,b],edges:[...current.edges,{id:canvasId(),source:a.id,target:b.id}]}
   serializeCanvas(document);record();pendingFit.current=true;restore(document,true);report('已在现有画布追加两个可编辑步骤，尚未运行。')
  }catch(e){report(e instanceof Error?e.message:'无法添加草稿工作流',true)}
 }
 function prepareGraphPrompt(){
  try{
   if(graphPrompt.trim()&&!window.confirm('用当前图重新整理提示词？现有可编辑提示词草稿将被覆盖。'))return
   const text=canvasToPrompt(current,nodes.filter(n=>n.selected).map(n=>n.id));setGraphPrompt(text);report('工作流文字草稿已整理，可修改后带入创作；未调用模型。')
  }catch(e){report(e instanceof Error?e.message:'整理提示词失败',true)}
 }
 function report(msg:string,bad=false){setNotice(msg);setError(bad)}
 function restore(doc:CanvasDraft,isDirty=false){
  setPrivateViews({});setTitle(doc.title);setNodes(doc.nodes.map(rfNode));setEdges(doc.edges.map(rfEdge));setViewport(doc.viewport);setFrom('');setTo('');setGuides([]);drag.current=null;setMount(k=>k+1);setDirty(isDirty)
 }
 useEffect(()=>{let mounted=true
  readCanvasVersions().then(list=>{if(mounted){setVersions(list);setStorageReady(true);if(list[0]){restore(list[0].document);report('已打开最近保存的本机版本')}}}).catch(()=>{if(mounted)report('浏览器本机存储不可用；仍可创作并导出画布包。',true)}).finally(()=>{if(mounted)setReady(true)})
  return ()=>{mounted=false}
 },[])
 async function run(fn:()=>Promise<void>){if(lock.current||!ready)return;lock.current=true;setBusy(true);try{await fn()}catch(e){report(e instanceof Error?e.message:'操作失败',true)}finally{lock.current=false;setBusy(false)}}
 const update=useCallback((id:string,patch:Partial<Info>)=>{record(undefined,'node:'+id+':'+Object.keys(patch).join(','));setNodes(old=>old.map(n=>n.id===id?{...n,data:{...n.data,...patch}}:n));setDirty(true)},[record])
 const editing=useMemo(()=>({update,disabled,beginResize:()=>record(),usePrompt:onUsePrompt,privateViews}),[update,disabled,onUsePrompt,record,privateViews])
 const onNodesChange=useCallback((changes:NodeChange<DraftNode>[])=>{
  setNodes(old=>applyNodeChanges(changes,old))
  const removed=changes.flatMap(c=>c.type==='remove'?[c.id]:[])
  if(removed.length)setEdges(old=>old.filter(e=>!removed.includes(e.source)&&!removed.includes(e.target)))
  if(changes.some(c=>c.type==='position'||c.type==='remove'||c.type==='dimensions'&&c.resizing))setDirty(true)
 },[])
 const onEdgesChange=useCallback((changes:EdgeChange<Edge>[])=>{setEdges(old=>applyEdgeChanges(changes,old));if(changes.some(c=>c.type==='remove'))setDirty(true)},[])
 function create(kind:Info['kind'],image?:string,name?:string,width=280,height=220,text=''){
  if(nodes.length>=canvasNodeLimit)throw Error('画布最多 80 个节点')
  const idx=nodes.length,id=canvasId(),n:CanvasDraftNode={id,kind,title:name||(kind==='text'?'新文字节点':'本机图像'),text,position:{x:48+(idx%3)*340,y:48+Math.floor(idx/3)*300},width,height,...(image?{image}:{})}
  serializeCanvas({...current,nodes:[...current.nodes,n]})
  record();setNodes(old=>[...old.map(item=>({...item,selected:false})),{...rfNode(n),selected:true}]);setDirty(true)
 }
 function createPrivatePlaceholder(){
  if(!ready||lock.current)throw Error('画布正在处理操作，请稍后再绑定。')
  const d=currentRef.current;if(d.nodes.length>=canvasNodeLimit)throw Error('当前画布容量已满。')
  const id=canvasId(),n:CanvasDraftNode={id,kind:'text',title:privatePlaceholderTitle,text:privatePlaceholderText,position:{x:45,y:Math.max(0,...d.nodes.map(n=>n.position.y+n.height))+90},width:320,height:315}
  serializeCanvas({...d,nodes:[...d.nodes,n]})
  record();setNodes(old=>[...old.map(item=>({...item,selected:false})),{...rfNode(n),selected:true}]);setDirty(true);return id
 }
 async function addImage(file?:File){
  if(!file)return
  await run(async()=>{
   const material=await importMaterial(file),data=await fitEditorMaterial(material.source)
   if(!data)throw Error('本地图像无法压缩到画布可用大小')
   const img=new Image();img.src=data;await img.decode()
   const size=fitNodeSize(img.naturalWidth,img.naturalHeight,360,220)
   create('image',data,material.prompt,Math.max(230,size.width+24),Math.max(250,size.height+124))
   report('已添加本机图像副本，未上传或调用模型。')
  })
 }
 const connect=(link:Connection|{source:string;target:string})=>{
  if(disabled)return
  if(!link.source||!link.target||!canConnect(current,link.source,link.target)){report('请选择不同的有效节点；连接不能重复或超过上限。',true);return}
  record();setEdges(old=>old.some(e=>e.source===link.source&&e.target===link.target)?old:[...old,rfEdge({id:canvasId(),source:link.source!,target:link.target!})]);setDirty(true);report('已建立工作流草稿连接，不会自动执行。')
 }
 const startDrag:OnNodeDrag<DraftNode>=(_e,node,moving)=>{dragBefore.current=currentRef.current;drag.current=new Map([node,...moving].map(n=>[n.id,{...n.position}]))}
 function alignment(node:DraftNode,all:DraftNode[],ev:MouseEvent|TouchEvent){
  const initial=drag.current,start=initial?.get(node.id)
  if(!initial||!start)return null
  return computeNodeAlignment(all.map(n=>({id:n.id,position:n.position,width:widthOf(n),height:heightOf(n)})),initial,node.position.x-start.x,node.position.y-start.y,viewport.zoom,ev.altKey)
 }
 const movingDrag:OnNodeDrag<DraftNode>=(ev,node)=>{const result=alignment(node,nodes,ev);if(result)setGuides(result.guides)}
 const stopDrag:OnNodeDrag<DraftNode>=(ev,node)=>{
  const initial=drag.current,result=alignment(node,nodes,ev)
  if(initial&&result)setNodes(all=>all.map(n=>{const p=initial.get(n.id);return p?{...n,position:{x:p.x+result.dx,y:p.y+result.dy}}:n}))
  const before=dragBefore.current;const start=initial?.get(node.id)
  if(before&&start&&(node.position.x!==start.x||node.position.y!==start.y))record(before)
  dragBefore.current=null;drag.current=null;setGuides([]);setDirty(true)
 }
 async function verifyCanvasPictures(doc:CanvasDraft){
  // Explicitly decode only the validated, embedded rasters. No URL or network access.
  for(const n of doc.nodes)if(n.image){const img=new Image();img.src=n.image;try{await img.decode()}catch{throw Error('画布包包含无法解码的本机图像')};if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth>1280||img.naturalHeight>1280)throw Error('画布包图像尺寸超过 1280 像素，请先处理图片')}
 }
 function removeSelection(){
  const nodeIds=new Set(nodes.filter(n=>n.selected).map(n=>n.id)),edgeIds=new Set(edges.filter(e=>e.selected).map(e=>e.id))
  if(!nodeIds.size&&!edgeIds.size)return
  if(!window.confirm('只移除画布中选中的节点或连线？已保存本机版本不受影响。'))return
  record();setNodes(old=>old.filter(n=>!nodeIds.has(n.id)));setEdges(old=>old.filter(e=>!edgeIds.has(e.id)&&!nodeIds.has(e.source)&&!nodeIds.has(e.target)));setDirty(true)
 }
 async function importFile(file?:File){
  if(!file)return
  await run(async()=>{setPending(null);if(!file.size||file.size>canvasByteLimit)throw Error('请选择 8 MiB 以内的画布 JSON');const doc=parseCanvas(await file.text());await verifyCanvasPictures(doc);setPending({name:file.name,doc});report('画布包预检通过，尚未替换当前草稿。')})
 }
 const selected=nodes.some(n=>!!n.selected)||edges.some(e=>!!e.selected)
 return <section className="ks-web-canvas" aria-label="Web 无限画布" onKeyDown={e=>{const el=e.target as HTMLElement;if(el.matches("input,textarea,select,[contenteditable=true]"))return;if((e.ctrlKey||e.metaKey)&&["z","y"].includes(e.key.toLowerCase())){e.preventDefault();navigateHistory(e.key.toLowerCase()==="y"||e.shiftKey?"redo":"undo")}}}>
  <header className="ks-web-canvas-top"><div><small>本机工作流草稿 · 开源画布引擎</small><h2>无限画布</h2><p>组织文稿和本机图像、拖动与缩放节点、连接创作步骤。连接仅表达计划，不会调用模型或扣费。</p></div><label>画布名称<input aria-label="画布名称" maxLength={120} value={title} onChange={e=>{record(undefined,'canvas-title');setTitle(e.target.value);setDirty(true)}} disabled={disabled}/></label></header>
  {creatorDraft?.text.trim()&&<p className="ks-canvas-history-note" aria-label="创作草稿交接说明">本次仅交接文字文稿，不携带创作台素材、媒体角色或首尾帧绑定。{creatorDraft.unboundMarkers>0?'已将 '+creatorDraft.unboundMarkers+' 个本机素材标记转为待重绑占位；这是独立文字副本，不改写原文内容或原件。':''}</p>}
  {taskHandoff&&onDismissTaskHandoff&&<WebCanvasTaskReviewPanel key={taskHandoff.handoffId} handoff={taskHandoff} disabled={disabled} onDismiss={onDismissTaskHandoff} onAppend={appendTaskReview}/>}
  <div className="ks-canvas-actions">
   <button type="button" disabled={disabled||!history.past.length} onClick={()=>navigateHistory('undo')}>撤销 ({history.past.length})</button><button type="button" disabled={disabled||!history.future.length} onClick={()=>navigateHistory('redo')}>重做 ({history.future.length})</button>
   <button type="button" disabled={disabled||nodes.length>=canvasNodeLimit} onClick={()=>{try{create('text');report('已添加文字节点')}catch(e){report(String(e),true)}}}>＋ 文字节点</button>
   <button type="button" disabled={disabled||nodes.length>=canvasNodeLimit} onClick={()=>imageInput.current?.click()}>＋ 本机图像</button><input ref={imageInput} type="file" aria-label="选择本机画布图片" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" hidden onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';void addImage(f)}}/>
   <button type="button" disabled={disabled||!draftPrompt?.trim()} onClick={()=>{try{if(!draftPrompt||draftPrompt.length>32768)throw Error('创作台草稿超出32K字符，请先精简');create('text',undefined,'创作台草稿',300,240,creatorDraft!.text);report('已将创作台未提交草稿加入画布，未发起请求。')}catch(e){report(String(e),true)}}}>导入创作台草稿</button>
   {draftPrompt?.trim()&&<button type="button" onClick={appendDraftRun} disabled={disabled||draftPrompt.length>16000}>用创作台草稿追加工作流</button>}
   <button type="button" disabled={disabled||!selected} onClick={removeSelection}>移除选中</button>
   <button type="button" disabled={disabled} onClick={()=>{if(!dirty||window.confirm('清空未保存草稿？已保存版本保留。')){if(nodes.length||dirty)record();restore(blankCanvas());report('新画布已打开')}}}>新画布</button>
   <button type="button" disabled={disabled||!storageReady} onClick={()=>void run(async()=>{const saved=await saveCanvasVersion(current);setVersions(old=>[saved,...old]);setDirty(false);report('已保存新的本机版本。旧版本仍保留。')})}>保存本机版本</button>
   <button type="button" disabled={disabled} onClick={()=>void run(async()=>{const raw=serializeCanvas(current);await downloadEditorFile(new Blob([raw],{type:'application/json'}),'Studio-canvas.json');report('已发起明文画布包导出，请核对保存位置。')})}>导出画布</button>
   <button type="button" disabled={disabled||!nodes.length} onClick={()=>void run(async()=>{const png=await exportCanvasPng(current);await downloadEditorFile(png.blob,'Studio-canvas.png');report('已发起 PNG 导出'+(png.reduced?'（大画布按比例缩小）':'')+'。PNG仅展示可见内容，完整文字请导出画布包。')})}>导出 PNG</button>
   <label className="ks-canvas-file">导入画布<input type="file" aria-label="选择画布包" accept=".json,application/json" disabled={disabled} onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';void importFile(f)}}/></label>
  </div>
  {pending&&<div className="ks-canvas-version-row" role="status"><span>{pending.name} · {pending.doc.title} · {pending.doc.nodes.length} 节点 / {pending.doc.edges.length} 连接</span><button type="button" disabled={disabled} onClick={()=>{if(!dirty||window.confirm('替换未保存的当前草稿？本机历史版本仍保留。')){record();restore(pending.doc,true);setPending(null);report('已导入画布草稿，未调用模型。')}}}>确认导入画布</button><button type="button" onClick={()=>setPending(null)}>取消</button></div>}
  <div className="ks-canvas-tools">
   <label>图内搜索<input aria-label="图内搜索" type="search" value={search} maxLength={160} onChange={e=>setSearch(e.target.value)} placeholder="定位节点标题或文字"/></label>
   {search&&<><span>{results.length} 个匹配</span><button type="button" onClick={()=>setSearch('')}>清空搜索</button></>}
   <button type="button" disabled={disabled||!nodes.length} onClick={arrange}>自动布局</button>
   <button type="button" aria-pressed={miniMap} onClick={()=>setMiniMap(v=>!v)}>{miniMap?'隐藏小地图':'显示小地图'}</button>
   <label>工作流模板<select aria-label="画布模板" value={template} onChange={e=>setTemplate(e.target.value as TemplateId)}>{canvasTemplates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
   <button type="button" disabled={disabled} onClick={addTemplate}>添加模板</button>
  </div>
  {search.trim()&&<div className="ks-canvas-search-results" role="region" aria-label="图内搜索结果">{results.length?results.map(n=><button key={n.id} type="button" onClick={()=>focusNode(n.id)} disabled={disabled}>定位：{n.title||'未命名节点'}</button>):<small>没有匹配的节点。</small>}</div>}
  <div className="ks-canvas-connect" aria-label="键盘连接工具">
   <small>可拖动节点连接点，或使用下方选择建立连接：</small>
   <label>从<select aria-label="起点节点" value={from} onChange={e=>setFrom(e.target.value)} disabled={disabled}><option value="">选择起点</option>{nodes.map(n=><option value={n.id} key={n.id}>{n.data.title||'未命名节点'}</option>)}</select></label>
   <label>到<select aria-label="终点节点" value={to} onChange={e=>setTo(e.target.value)} disabled={disabled}><option value="">选择终点</option>{nodes.map(n=><option value={n.id} key={n.id}>{n.data.title||'未命名节点'}</option>)}</select></label>
   <button type="button" disabled={disabled||!from||!to} onClick={()=>connect({source:from,target:to})}>连接节点</button>
   <span>{nodes.length} 个节点 · {edges.length} 条连接 · {Math.round(viewport.zoom*100)}% · {dirty?'未保存':'无未保存编辑'}</span>
  </div>
  <WebCanvasPrivateReferences key={'private-'+mount} nodes={current.nodes} disabled={disabled} onNewPlaceholder={createPrivatePlaceholder} onFocus={focusNode} onViews={setPrivateViews}/>
  <div className="ks-canvas-viewport">
   <CanvasEditing.Provider value={editing}><ReactFlow<DraftNode,Edge> key={mount} nodes={displayNodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={connect}
    onNodeDragStart={startDrag} onNodeDrag={movingDrag} onNodeDragStop={stopDrag} defaultViewport={viewport} minZoom={.15} maxZoom={3} nodesDraggable={!disabled} nodesConnectable={!disabled} deleteKeyCode={null}
    onInit={instance=>{flow.current=instance;if(pendingFit.current){pendingFit.current=false;setTimeout(()=>{if(flow.current===instance)void instance.fitView({padding:.12,duration:0})},120)}}} onMoveEnd={(_event,v)=>{setViewport(v);if(_event)setDirty(true)}} proOptions={{hideAttribution:false}}>
    <Background gap={24} color="#dce3eb"/><Controls showInteractive={false}/>{miniMap&&<MiniMap pannable zoomable nodeColor={n=>n.type==='studioDraft'?'#6d87a0':'#dfe5eb'}/>}
    <ViewportPortal>{guides.map((g,i)=><EdgeGuide key={i} g={g}/>)}</ViewportPortal>
   </ReactFlow></CanvasEditing.Provider>
   {!nodes.length&&<div className="ks-canvas-empty">添加文字或图像节点，开始编排你的创作流程。</div>}
  </div>
  <WebCanvasAccountVault document={current} disabled={disabled} privateLinkActive={Object.keys(privateViews).length>0} onRestore={restoreAccountCanvas}/>
  <WebCanvasTemplateLibrary document={current} selectedIds={nodes.filter(n=>n.selected).map(n=>n.id)} disabled={disabled} onApply={applyLocalTemplate}/>
  <WebCanvasRunner document={current} disabled={disabled} onUsePrompt={onUsePrompt} projects={outputProjects} onSaveRunWork={onSaveRunWork} onOpenRunProject={onOpenRunProject}/>
  <div className="ks-canvas-prompt"><h3>工作流提示词草稿</h3><p>按连接关系整理选中的节点（未选则整理全图），包含文字与依赖关系，不附图片内容、不自动提交。你可以修改后带回创作台。</p><button type="button" disabled={disabled||!nodes.length} onClick={prepareGraphPrompt}>整理工作流提示词</button><textarea aria-label="可编辑工作流提示词" value={graphPrompt} maxLength={32768} rows={5} onChange={e=>setGraphPrompt(e.target.value)} placeholder="先整理画布内容，也可以自行输入…" disabled={disabled}/><button type="button" disabled={disabled||!graphPrompt.trim()||!onUsePrompt} onClick={()=>onUsePrompt?.(graphPrompt)}>将提示词带回创作台</button></div>
  <p className="ks-canvas-history-note">撤销/重做保留最多20步（大图按内存预算缩减），文本连续输入合并为一步；历史仅在当前打开的画布内，不覆盖已保存版本。PNG为可见节点与连接的快照，完整内容使用JSON画布包。</p>
  {notice&&<p role={error?'alert':'status'} className={error?'ks-canvas-error':'ks-canvas-status'}>{notice}</p>}
  <section className="ks-canvas-versions"><h3>本机版本 {versions.length}/{canvasVersionLimit}</h3><p>只保存在当前浏览器配置中，不是云同步。导出包含明文文字与本机图像副本，不包含账号配置。分享前请自行核对内容。按 Alt 可暂时取消节点吸附。</p>{versions.map(v=><div key={v.id} className="ks-canvas-version-row"><span>{v.document.title} · {v.document.nodes.length} 节点 · {new Date(v.savedAt).toLocaleString()}</span><button type="button" disabled={disabled} onClick={()=>{if(!dirty||window.confirm('打开该版本并替换未保存的草稿？')){record();restore(v.document);report('已恢复本机保存版本')}}}>打开版本</button><button type="button" disabled={disabled} onClick={()=>{if(window.confirm('删除该本机保存版本？当前画布不会被删除。'))void run(async()=>{await deleteCanvasVersion(v.id);setVersions(old=>old.filter(x=>x.id!==v.id));report('已删除指定历史版本')})}}>删除版本</button></div>)}</section>
  <details className="ks-canvas-licenses"><summary>开源许可与来源</summary><p>画布引擎 React Flow、吸附与尺寸工具来自 basketikun/infinite-canvas；保留原作者版权与许可证。其他插件、生成模块、供应商接口和原站素材未集成。</p><pre>{canvasLicenses}</pre></details>
 </section>
}