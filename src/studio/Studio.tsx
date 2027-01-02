import {lazy,Suspense,useEffect,useRef,useState} from 'react'
import {House,Image,VideoCamera,NotePencil,Gear,ArrowRight,ArrowLeft,Lightning,Folder,Key,SquaresFour,ListChecks,BookOpen,Plus,Stack,ChartBar,CaretRight,CheckCircle,MagnifyingGlass,CirclesFour} from '@phosphor-icons/react'
import {endpoint,type Transport,type Result,type RequestData} from './gateway'
import {completedStatus,failedStatus,loadWorkspace,restoreWorkspace,saveWorkspace,normalizeWorkspace,type Workspace,type WorkspaceHostTransport,modelsForPage,modelKind,validTaskID,validWork,maxWorks,type Work,type VideoTask,type StudioLog,type ProjectLink} from './workspace'
import {workflowTemplates,createStudioProject,updateProjectStage,updateProjectDocument,maxProjects,type StudioProject} from './workflows'
import type {WebRoute} from './web/webRoutes'
const WebStudioSurface=lazy(()=>import('./web/WebStudioSurface').then(x=>({default:x.WebStudioSurface})))
import {applyProjectArchive,type ProjectArchive} from './ProjectTransfer'
import {ProjectTransferPanel} from './ProjectTransferPanel'
import {projectForCatalog} from './catalogProject'
import {useDraftRecovery,DraftRecoveryPanel} from './DraftRecovery'
import {changeStageAssetReference,assetDeletionImpact,type StageAssetMode} from './ProjectAssetReferences'

import {putCheckpoint,removeCheckpoint,addHistoryCopy,undoHistoryCopy,checkpointWorkIds,historyWorkspaceFits} from './projectHistory'

import {ProjectToolShelf,type ProjectTool} from './ProjectToolShelf'
import {DeliveryDesk} from './DeliveryDesk'
import {PlatformCapabilities} from './PlatformCapabilities'
import {BriefDesk} from './BriefDesk'
import {AssetLibraryDesk} from './AssetLibraryDesk'
import {ProjectWorkspace} from './ProjectWorkspace'
import {VideoControls,WritingDesk} from './CreationTools'
import {defaultVideo,imageBody,videoBody} from './creation'
import {PromptGallery} from './PromptGallery'
import {MaterialPicker} from './MaterialPicker'
import {materialReference,materialSource,detectMaterialMime,fitEditorMaterial} from './materials'
import {BatchPanel,type BatchDraftItem} from './BatchPanel'
import {enqueueBatchJobs,getNextBatchJob,startBatchJob,settleBatchJob,interruptBatchJob,cancelBatchJob,retryBatchJob,removeBatchJob,recoverBatchQueue,submitBatchVideo,updateBatchVideoStatus,settleBatchVideo,type BatchJob,type BatchQueue,type BatchJobInput,type BatchTarget} from './batchQueue'
import {listEditorTargets,applyEditorResult} from './editorTargets'
import {listEcomTargets,applyEcomResult} from './editors/ecomTargets'
import {listStoryboardTargets,applyStoryboardVideoResult} from './editors/storyboardTargets'
import {AccountPanel,type DshAccountTransport} from './AccountPanel'
import {downloadEditorFile} from './editors/downloadEditorFile'
import {StarterPoster} from './StarterPoster'
import {MediaPanel} from './MediaPanel'
import {clipSpec} from './creation'
import css from './studio.css?raw'
import mediaStyle from './media.css?raw'

const ProjectHistoryPanel=lazy(()=>import('./ProjectHistoryPanel'))
const MaterialHandoffPanel=lazy(()=>import('./MaterialHandoffPanel').then(m=>({default:m.MaterialHandoffPanel})))
const presets=[
  ['雪峰之旅','金色晨光中的小人物站在山谷，远处雪山与日出染成粉色，电影摄影质感。'],
  ['运动写真','银色运动墨镜与蓝色背景，发丝迎风飞舞，清爽的人像摄影。'],
  ['电商海报','白色极简香水瓶与浅灰色展台，自然漫射阳光，商业产品摄影。'],
  ['海岸公路','海岸公路上一辆银色老车行驶，航拍镜头，海面波光粼粼。'],
  ['云朵舞台','粉色毛绒玩偶搭配黄色花朵，在蓝色云朵里，立体潮玩质感。'],
  ['静谧庭院','墨绿色森林中的木屋，阳光透过树叶，水面倒影静谧。']
]
const titles=['首页','图片','视频','写作','作品','连接','项目工坊','任务中心']
const icons=[House,Image,VideoCamera,NotePencil,Folder,Gear,SquaresFour,ListChecks]
const workflowIcons=[NotePencil,Image,Stack,CirclesFour,BookOpen,VideoCamera,Lightning]
const workflowColors=['#7c57c2','#2d6bd5','#d18b3f','#d46a82','#26948f','#7258b9','#39a47f']
const statusLabels:Record<StudioLog['status'],string>={running:'处理中',queued:'等待生成',paused:'暂停追踪',done:'完成',failed:'上游已失败',interrupted:'待核对'}
const featured=[0,3,4]
type Reference = NonNullable<RequestData['images']>[number]
function Artwork({index}:{index:number}) {
  return <StarterPoster index={index} label={presets[index][0]}/>
}
function safeMedia(value:string,kind:number){
  if(/^https:\/\//i.test(value)) return value
  if(kind===1 && /^data:image\/(png|jpeg|webp);base64,/.test(value)) return value
  if(kind===2 && value.startsWith('data:video/mp4;base64,')) return value
  throw Error('返回了不支持的媒体地址')
}
function toReference(file:File):Promise<Reference>{
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onerror=()=>reject(Error('无法读取参考图'))
    reader.onload=()=>{
      const source=String(reader.result)
      const i=source.indexOf(',')
      if(i<0)return reject(Error('参考图格式不支持'))
      resolve({name:file.name,type:file.type,base64:source.slice(i+1)})
    }
    reader.readAsDataURL(file)
  })
}
function workID(){return typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random().toString(36).slice(2)}
function when(t:number){return new Date(t).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}
export function Studio({send,legacy,workspaceHost,accountHost,webSurface=false}:{webSurface?:boolean;send:Transport;legacy?:(kind?:string)=>void;workspaceHost?:WorkspaceHostTransport;accountHost?:DshAccountTransport}){
  const localWeb=!legacy&&location.protocol==='http:'&&location.hostname==='127.0.0.1'
  const [page,go]=useState(0),[hero,slide]=useState(0)
  const [key,setKey]=useState(''),[models,setModels]=useState<string[]>([])
  const [quality,setQuality]=useState(''),[video,setVideo]=useState(defaultVideo)
  const [draft,setDraft]=useState(''),[original,setOriginal]=useState('')
  const [draftOrigin,setDraftOrigin]=useState<Work>()
  const dirty=draft!==original
  function loadDraft(work:Work){
    setDraft(work.source);setOriginal(work.source);setDraftOrigin(work)
  }
  function saveDraft(){
    if(!draft.trim()||!dirty||busy||!loaded)return
    if(works.length>=maxWorks){say('作品库已满，请先导出正文或清理作品');return}
    const work:Work={kind:3,id:workID(),createdAt:Date.now(),source:draft,
      prompt:draftOrigin?.prompt||draft.trim().slice(0,60),
      ...(draftOrigin?.link&&projectOf(draftOrigin.link.projectId)?{link:draftOrigin.link}:{})}
    if(!validWork(work)){say('正文过长，请先导出');return}
    save(old=>[work,...old]);loadDraft(work);view(work);say('已加入作品库，原稿保留')
  }
  const [chosen,choose]=useState<Record<number,string>>({}),[size,setSize]=useState('1536x1024')
  const [prompts,write]=useState<Record<number,string>>({})
  const [works,save]=useState<Work[]>([]),[current,view]=useState<Work>()
  const [projects,setProjects]=useState<StudioProject[]>([]),[activeId,setActiveId]=useState<string>('')
  const [stageLink,setStageLink]=useState<ProjectLink>(),[logs,setLogs]=useState<StudioLog[]>([])
  const [logQuery,setLogQuery]=useState(''),[logFilter,setLogFilter]=useState('')
  const [notice,say]=useState(''),[busy,wait]=useState(false)
  const [task,setTask]=useState<VideoTask|null>(null),[tracking,setTracking]=useState(false)
  const [loaded,setLoaded]=useState(false),[storageReady,setStorageReady]=useState(false),[storageWarning,setStorageWarning]=useState('')
  const draftRecovery=useDraftRecovery({text:draft,dirty,scope:loaded?'device':null})
  const [references,setReferences]=useState<Reference[]>([]),[allModels,setAllModels]=useState(false)
  const [gallery,showGallery]=useState(false),[mobileMenu,setMobileMenu]=useState(false)
  const [back,returnTo]=useState(0)
  const [batchQueue,setBatchQueue]=useState<BatchQueue>([]),[batchDraft,setBatchDraft]=useState<BatchDraftItem[]>([]),[batchRunning,setBatchRunning]=useState(false)
  const [batchPolling,setBatchPolling]=useState(false)
  const [materialPicking,setMaterialPicking]=useState(false),[editorMaterial,setEditorMaterial]=useState<{projectId:string;target:BatchDraftItem}>(),[editorReload,setEditorReload]=useState(0)
  const queueRef=useRef<BatchQueue>([]),pauseBatch=useRef(false)
  const deviceOnly=useRef(false)
  const [deviceApproved,approveDevice]=useState(false)
  const hostRevision=useRef(0),hostBlocked=useRef(false),hostWriting=useRef<Promise<void>>(Promise.resolve())
  const hostSavedSnapshot=useRef<string|undefined>(undefined)
  // Host normalizes objects; a missing queue is equivalent to an empty queue.
  // A string baseline is independent of edits to nested document objects.
  const workspaceSnapshotKey=(value:Workspace)=>{
    const normalized=normalizeWorkspace(value)
    return JSON.stringify({...normalized,batchQueue:normalized.batchQueue??[]},
      (_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)
        ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
  }
  const live=useRef({works,projects,logs,task});live.current={works,projects,logs,task}
  const locked=useRef(false)
  useEffect(()=>{
    let alive=true
    async function restore(){
      if(!workspaceHost)return loadWorkspace()
      try{
        const host=await workspaceHost.get()
        if(host.schema!==1||!Number.isSafeInteger(host.revision)||host.revision<0)throw Error('Host工作区版本无效')
        hostRevision.current=host.revision
        // First use copies the original browser project into an empty Host only. It never overwrites a nonempty Host.
        if(host.revision===0)return await loadWorkspace()
        const saved=normalizeWorkspace(host.workspace)
        hostSavedSnapshot.current=workspaceSnapshotKey(saved)
        return saved
      }catch(error){
        if(!alive)throw error
        if(error instanceof Error&&'code' in error&&error.code==='STUDIO_DEVICE_ONLY'&&'status' in error&&error.status===501){
          deviceOnly.current=true
          return loadWorkspace()
        }
        hostBlocked.current=true
        if(alive)setStorageWarning('Host工作区不可用。已保留浏览器/恢复副本，批量收费请求暂停；请另行核对Host连接。')
        const recovery=await loadWorkspace('host-recovery')
        return recovery.projects.length||recovery.works.length||recovery.batchQueue?.length?recovery:loadWorkspace()
      }
    }
    restore().then(raw=>{if(alive){const w=workspaceHost&&!hostBlocked.current&&hostRevision.current>0?raw:restoreWorkspace(raw);save(w.works);setTask(w.task);setProjects(w.projects);setLogs(w.logs);queueRef.current=w.batchQueue||[];setBatchQueue(queueRef.current);setStorageReady(true)}})
      .catch(()=>{if(alive)setStorageWarning('本地作品库不可用，本次结果仅保存在当前会话。')})
      .finally(()=>{if(alive)setLoaded(true)})
    return ()=>{alive=false}
  },[])
  useEffect(()=>{
    if(loaded&&storageReady)persistWorkspace({...live.current,batchQueue:queueRef.current}).catch(()=>setStorageWarning(hostBlocked.current?'Host 工作区不可用或版本冲突，已暂停批量请求。请核对 Host 版本并在设置中检查恢复副本。':'本地保存失败，请及时导出重要作品；已有作品不会被清空。'))
  },[works,task,projects,logs,batchQueue,loaded,storageReady])
  function persistWorkspace(value:Workspace):Promise<void>{
    if(!workspaceHost||deviceOnly.current)return saveWorkspace(value)
    const snapshot=normalizeWorkspace(value)
    const operation=hostWriting.current.catch(()=>{}).then(async()=>{
      if(hostBlocked.current){await saveWorkspace(snapshot,'host-recovery');throw Error('Host工作区未就绪')}
      try{
        const key=workspaceSnapshotKey(snapshot)
        if(key===hostSavedSnapshot.current)return
        const revision=hostRevision.current
        const record=await workspaceHost.save(revision,snapshot)
        // An idempotent save may return this or a later *matching* revision.
        // No newer revision can be adopted for a different document.
        if(record.schema!==1||!Number.isSafeInteger(record.revision)||record.revision<revision||
          (record.revision!==revision+1&&(!record.workspace||workspaceSnapshotKey(record.workspace)!==key)))
          throw Error('Host工作区版本冲突')
        hostRevision.current=record.revision
        hostSavedSnapshot.current=key
      }catch(e){
        hostBlocked.current=true
        // A separate recovery record preserves the old IndexedDB workspace and prevents silent overwrite after a conflict.
        await saveWorkspace(snapshot,'host-recovery').catch(()=>{})
        setStorageWarning('Host工作区保存冲突或失败，已尝试保留独立恢复副本，禁止后续批量提交；请核对最新Host版本。')
        throw e
      }
    })
    hostWriting.current=operation.catch(()=>{})
    return operation
  }
  const prompt=prompts[page]||'',model=chosen[page]||'',isMediaPage=page===1||page===2
  const visibleModels=allModels?models:modelsForPage(models,page)
  const projectOf=(id?:string)=>projects.find(p=>p.id===id)
  const activeProject=projectOf(stageLink?.projectId)
  const activeStage=activeProject?.stages.find(s=>s.id===stageLink?.stageId)
  const connect=()=>{if(page!==5)returnTo(page);setMobileMenu(false);showGallery(false);go(5);say('')}
  function open(n:number,retain=false){
    if(n===5)return connect()
    say('');showGallery(false);setMobileMenu(false);go(n);view(undefined);setAllModels(false);if(!retain)setStageLink(undefined)
  }
  function galleryOpen(){setMobileMenu(false);showGallery(true);say('')}
  function apply(i:number,n=[3,5].includes(i)?2:1){
    write(old=>({...old,[n]:presets[i][1]}));open(n)
  }
  function createProject(type:string,title:string){
    if(!loaded||!title.trim())return
    if(projects.length>=maxProjects){say('项目数量已达本地上限，请先整理已有项目');return}
    const p=createStudioProject(type,title.trim());setProjects(old=>[p,...old]);setActiveId(p.id);open(6)
  }
  function changeStage(projectId:string,stageId:string,patch:Parameters<typeof updateProjectStage>[2]){
    setProjects(old=>old.map(p=>p.id===projectId?updateProjectStage(p,stageId,patch):p))
  }
  function runStage(projectId:string,stageId:string,text?:string){
    const p=projectOf(projectId),s=p?.stages.find(x=>x.id===stageId)
    if(!s||!(text??s.prompt).trim())return
    setActiveId(projectId);open(s.kind);setStageLink({projectId,stageId});write(old=>({...old,[s.kind]:text??s.prompt}))
  }
  function updateLog(id:string,patch:Partial<StudioLog>){
    setLogs(old=>old.map(l=>l.id===id?{...l,...patch,updatedAt:Date.now()}:l))
  }
  async function chooseReferences(files:FileList|File[]|null){
    if(!files?.length){setReferences([]);return}
    const items=Array.from(files as ArrayLike<File>)
    if(items.length>4||items.some(f=>!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>4*1024*1024)||
      items.reduce((n,f)=>n+f.size,0)>8*1024*1024){
      say('最多4张 PNG、JPEG、WebP 参考图；每张最多4 MiB，合计最多8 MiB。');setReferences([]);return
    }
    try{setReferences(await Promise.all(items.map(toReference)));say('已选择 '+items.length+' 张参考图')}
    catch(e){setReferences([]);say(e instanceof Error?e.message:'读取参考图失败')}
  }
  async function run(op:'models'|'generate'|'check'){
    if(locked.current||!loaded)return
    if(!key.trim()){connect();say('请输入 API Key');return}
    if(op==='check'&&!task)return
    if(op==='generate'&&(works.length>=maxWorks||![1,2,3].includes(page)||!model||!prompt.trim())){say('请检查模型、提示词与本地作品容量');return}
    if(op==='generate'&&page===3&&dirty){say('请先另存正在编辑的正文，避免被生成结果覆盖');return}
    if(op==='generate'&&page===2&&task){say('已有未完成视频任务，请先完成或停止追踪');return}
    locked.current=true;wait(true);say('')
    let videoJob=task, logId:string|undefined, upstreamTerminal=false
    const link=op==='check'?task?.link:stageLink
    const kind=op==='check'?2:page as 1|2|3
    const submittedPrompt=op==='check'?task!.prompt:prompt
    const submittedModel=op==='check'?task!.model:model
    if(op!=='models'){
      logId=op==='check'?task?.logId:undefined
      if(!logId){logId=workID();const stamp=Date.now();setLogs(old=>[{id:logId!,kind,model:submittedModel,prompt:submittedPrompt,createdAt:stamp,updatedAt:stamp,status:'running',...(link?{link}:{})},...old])}
      else updateLog(logId,{status:'running'})
    }
    try{
      const ask:Transport=async q=>{
        const result=await send(q)
        if(result.error)throw Error('服务返回错误，请核对分组、模型权限及余额')
        return result
      }
      if(op==='models'){
        const res=await ask({op,key})
        const ids=Array.from(new Set((res.data||[]).flatMap(x=>x.id?[x.id]:[])))
        if(!ids.length)throw Error('没有可用模型，请检查密钥或分组')
        setModels(ids);say('已连接 · '+ids.length+' 个可用模型');return
      }
      let source=''
      if(kind===3){
        const res=await ask({op:'chat',key,body:{model,messages:[{role:'user',content:prompt}],stream:false}})
        source=res.choices?.[0]?.message?.content||''
      }else if(kind===1){
        const res=await ask({op:references.length?'edit':'image',key,body:imageBody(model,prompt,size,quality),...(references.length?{images:references}:{})})
        const img=res.data?.[0]
        source=img?.b64_json?'data:image/png;base64,'+img.b64_json:img?.url||''
      }else{
        const res:Result=op==='check'?await ask({op:'status',key,id:task!.id})
          :await ask({op:'video',key,body:videoBody(model,prompt,video)})
        const status=res.status||'queued'
        if(failedStatus(status)){upstreamTerminal=true;setTask(null);setTracking(false);throw Error('视频任务失败或已取消：'+status)}
        source=res.video_url||res.url||res.data?.[0]?.url||''
        const id=res.id||videoJob?.id
        const job=(id:string):VideoTask=>({id,prompt:submittedPrompt,model:submittedModel,status,...(link?{link}:{}),logId})
        if(!source&&id){
          if(!validTaskID(id))throw Error('服务器返回无效任务 ID')
          videoJob=job(id);setTask(videoJob);setTracking(true)
          if(!completedStatus(status)){if(logId)updateLog(logId,{status:'queued',message:status});say('视频任务状态 · '+status+'，将自动查询');return}
          source=(await ask({op:'content',key,id})).url||''
        }
        if(source&&id&&validTaskID(id)){videoJob=job(id);setTask(videoJob)}
      }
      if(!source)throw Error('服务未返回可识别作品')
      const work:Work={id:workID(),createdAt:Date.now(),kind,prompt:submittedPrompt,source:kind===1||kind===2?safeMedia(source,kind):source,...(link?{link}:{})}
      save(old=>[work,...old])
      if(kind===2){setTask(null);setTracking(false)}
      if(logId)updateLog(logId,{status:'done',workId:work.id,message:'生成结果已保存'})
      if(link)setProjects(old=>old.map(p=>{
        const stage=p.stages.find(s=>s.id===link.stageId)
        return p.id===link.projectId&&stage?updateProjectStage(p,stage.id,{prompt:submittedPrompt,status:'done',workIds:[...new Set([...stage.workIds,work.id])]}):p
      }))
      if(kind===3)loadDraft(work)
      view(work);say('已加入本地作品库')
    }catch(e){
      if(op==='check'||videoJob)setTracking(false)
      if(logId)updateLog(logId,{status:upstreamTerminal?'failed':op==='check'?'paused':'interrupted',message:'未取得完整结果；请先核对上游状态，不自动重复提交'})
      say(e instanceof Error?e.message:'请求失败')
    }finally{locked.current=false;wait(false)}
  }
  useEffect(()=>{
    if(!task||!tracking||!key||!models.length||busy)return
    const timer=setTimeout(()=>{void run('check')},8000)
    return ()=>clearTimeout(timer)
  },[task,tracking,key,models.length,busy])
  function changeQueue(q:BatchQueue){queueRef.current=q;setBatchQueue(q)}
  function archiveMaterial(w:Work){
    if(live.current.works.length>=maxWorks){say('素材库已达容量上限，请先导出并清理旧作品');return}
    const p=editorMaterial?.projectId||stageLink?.projectId;const tagged=p?{...w,link:{projectId:p,stageId:'material'}}:w
    const next=[tagged,...live.current.works];live.current={...live.current,works:next};save(next)
  }
  function allTargets(p:StudioProject){return p.type==='ecom'?listEcomTargets(p):p.type==='video'?listStoryboardTargets(p):listEditorTargets(p)}
  function stageFor(p:StudioProject){return ({comic:'panel',storybook:'illustration',graphic:'page',ecom:'hero',video:'clip'} as Record<string,string>)[p.type]}
  function prepareProjectBatch(projectId:string,targets:readonly {slotId:string;slotKind:string;fingerprint:string;prompt:string;label:string;reference?:string;kind?:'video'|'chat'}[]){
    const p=projectOf(projectId);if(!p)return
    setBatchDraft(targets.map(t=>({...t,projectId,stageId:p.type==='gzh'?(t.kind==='chat'?'article':'cover'):stageFor(p),kind:t.kind??'image' as const})));open(7)
  }
  function prepareEditorMaterial(projectId:string,target:{slotId:string;slotKind:string;fingerprint:string;prompt:string;label:string;reference?:string}){
    setEditorMaterial({projectId,target:{...target,projectId,kind:'image'}})
  }
  function applySlot(p:StudioProject,target:BatchDraftItem|BatchTarget,source:string){
    const slotId=target.slotId,slotKind=target.slotKind,fingerprint='slotFingerprint' in target?target.slotFingerprint:'fingerprint' in target?target.fingerprint:undefined
    if(!slotId||!slotKind||!fingerprint||!materialSource(source))return p
    if(p.type==='ecom'&&slotKind==='ecom-variant')return applyEcomResult(p,{slotId,slotKind,fingerprint},source)
    if(slotKind!=='article-cover'&&slotKind!=='book-panel'&&slotKind!=='graphic-page')return p
    return applyEditorResult(p,{slotId,slotKind,fingerprint},source)
  }
  async function useEditorMaterial(w:Work){
    if(!editorMaterial)return
    const selected=editorMaterial;const source=selected.target.slotKind==='ecom-variant'?w.source:await fitEditorMaterial(w.source)
    const current=live.current.projects.find(p=>p.id===selected.projectId)
    if(!current){say('项目已不存在');setEditorMaterial(undefined);return}
    const next=source?applySlot(current,selected.target,source):current
    if(next===current){say('该槽位已变化或图片不符合编辑器要求，请重新选择');return}
    const projects=live.current.projects.map(p=>p.id===next.id?next:p);live.current={...live.current,projects};setProjects(projects)
    setEditorMaterial(undefined);setEditorReload(n=>n+1);say('已将本地素材回填到当前编辑器')
  }
  function enqueueDraft(items:BatchDraftItem[],m:string){
    try{
      if(!items.length||!models.includes(m)||batchRunning)throw Error('请选择已授权模型与任务')
      const inputs:BatchJobInput[]=items.map(t=>{
        const ref=t.reference&&materialSource(t.reference)?t.reference:undefined
        const target=t.projectId?{projectId:t.projectId,stageId:t.stageId,slotId:t.slotId,slotKind:t.slotKind,slotFingerprint:t.fingerprint}:undefined
        return {kind:t.kind,model:m,prompt:t.prompt,...(target?{target}:{}),...(ref?{reference:ref}:t.referenceWorkId?{referenceWorkId:t.referenceWorkId}:{})}
      })
      changeQueue(enqueueBatchJobs(queueRef.current,inputs));setBatchDraft([]);say('已加入 '+items.length+' 项，尚未发送请求')
    }catch(e){say(e instanceof Error?e.message:'未能加入队列')}
  }
  async function runBatchQueue(){
    if(deviceOnly.current&&!deviceApproved){say('请先确认使用当前浏览器的本地队列');return}
    if(locked.current||!loaded||!storageReady||hostBlocked.current||!key||!models.length||!getNextBatchJob(queueRef.current)){say('请先连接模型并确认本地存储可用');return}
    const pending=queueRef.current.filter(j=>j.status==='queued')
    if(!window.confirm('即将顺序提交最多 '+pending.length+' 项请求，实际调用可能产生费用。任务不会自动重试，确认启动？'))return
    locked.current=true;pauseBatch.current=false;setBatchRunning(true);wait(true);say('')
    const persist=()=>persistWorkspace({...live.current,batchQueue:queueRef.current})
    try{
      while(!pauseBatch.current&&!hostBlocked.current){
        const job=getNextBatchJob(queueRef.current);if(!job)break
        if(live.current.works.length>=maxWorks){say('素材库容量已满，队列已暂停');break}
        if(!models.includes(job.model)){say('有任务模型不再授权或类型尚不支持批量运行，请核对队列');break}
        const target=job.target,project=target?live.current.projects.find(p=>p.id===target.projectId):undefined
        if(target&&(!project||(target.slotId&&!allTargets(project).some(t=>t.slotId===target.slotId&&t.slotKind===target.slotKind&&t.fingerprint===target.slotFingerprint)))){
          changeQueue(cancelBatchJob(queueRef.current,job.id));await persist();say('已跳过删除或已修改的回填目标，未提交请求');continue
        }
        const ref=job.reference?materialSource(job.reference):job.referenceWorkId?(()=>{const w=live.current.works.find(w=>w.id===job.referenceWorkId);return w?materialReference(w):undefined})():undefined
        if((job.reference||job.referenceWorkId)&&!ref){changeQueue(cancelBatchJob(queueRef.current,job.id));await persist();say('参考素材不存在或格式有误，已取消该次未发送请求');continue}
        changeQueue(startBatchJob(queueRef.current,job.id));const attempt=job.attempt+1
        try{await persist()}catch{changeQueue(interruptBatchJob(queueRef.current,job.id,'本地保存失败，未发送请求',attempt));say('本地队列保存失败，停止发送');break}
        try{
          if(job.kind==='video'){
            const result=await send({op:'video',key,body:videoBody(job.model,job.prompt,defaultVideo)})
            if(result.error)throw Error('上游提交响应异常，请核对消费；不会重复提交')
            if(result.id&&validTaskID(result.id)){
              changeQueue(submitBatchVideo(queueRef.current,job.id,result.id,result.status||'queued',attempt))
              await persist()
              const pendingJob=queueRef.current.find(j=>j.id===job.id)!
              await acceptVideoStatus(pendingJob,result)
              if(queueRef.current.some(j=>j.id===job.id&&j.status==='waiting'))setBatchPolling(true)
              continue
            }
            const source=result.video_url||result.url||result.data?.[0]?.url
            if(source){await archiveBatchVideo(job,source);continue}
            if(result.status&&failedStatus(result.status)){changeQueue(settleBatchJob(queueRef.current,job.id,{error:'服务确认视频失败'},attempt));await persist();continue}
            throw Error('未收到有效上游视频任务ID，结果未知')
          }
          const result=job.kind==='chat'?await send({op:'chat',key,body:{model:job.model,messages:[{role:'user',content:job.prompt}],stream:false}}):
            await send({op:ref?'edit':'image',key,body:{model:job.model,prompt:job.prompt,size:'1024x1024',n:1,response_format:'b64_json'},...(ref?{images:[{name:'reference',type:ref.type,base64:ref.base64}]}:{})})
          if(result.error)throw Error('服务未返回正常结果，请先核对请求与消费')
          const img=result.data?.[0]
          let source=job.kind==='chat'?result.choices?.[0]?.message?.content||'':img?.url||''
          if(job.kind==='image'&&img?.b64_json){const bytes=Uint8Array.from(atob(img.b64_json.slice(0,16)),x=>x.charCodeAt(0));const type=detectMaterialMime(bytes);if(type)source='data:'+type+';base64,'+img.b64_json}
          if(!source)throw Error('未取得可识别生成结果')
          const link=target?.stageId?{projectId:target.projectId,stageId:target.stageId}:undefined
          const work:Work={id:workID(),createdAt:Date.now(),kind:job.kind==='chat'?3:1,prompt:job.prompt,source:job.kind==='chat'?source:safeMedia(source,1),...(link?{link}:{})}
          if(!validWork(work))throw Error('返回作品超出本地容量或不支持的格式，先核对请求状态')
          const fillSource=job.kind==='image'&&target?.slotKind&&target.slotKind!=='ecom-variant'?await fitEditorMaterial(work.source):work.source
          let filled=false
          const nextProjects=live.current.projects.map(p=>{
            if(!target||p.id!==target.projectId)return p
            let next=job.kind==='chat'&&target.slotKind==='article-body'&&target.slotId&&target.slotFingerprint
              ?applyEditorResult(p,{slotId:target.slotId,slotKind:'article-body',fingerprint:target.slotFingerprint},work.source)
              :job.kind==='image'&&fillSource?applySlot(p,target,fillSource):p
            filled=next!==p
            const stage=next.stages.find(s=>s.id===target.stageId)
            if(stage)next=updateProjectStage(next,stage.id,{workIds:[...new Set([...stage.workIds,work.id])]})
            return next
          })
          const nextWorks=[work,...live.current.works]
          live.current={...live.current,works:nextWorks,projects:nextProjects}
          if(filled)setEditorReload(n=>n+1)
          save(nextWorks);setProjects(nextProjects);changeQueue(settleBatchJob(queueRef.current,job.id,{workId:work.id},attempt))
          await persist();say(filled?'已归档并自动回填编辑器':'已归档到素材库，未覆盖编辑器内容')
        }catch(e){
          changeQueue(interruptBatchJob(queueRef.current,job.id,e instanceof Error?e.message:'请求结果未知，请核对后再试',attempt))
          await persist().catch(()=>{})
          say('队列暂停：请求或本地保存结果未知，请核对状态与费用；不会自动重试');break
        }
      }
    }catch(e){say(e instanceof Error?e.message:'队列已停止')}finally{locked.current=false;wait(false);setBatchRunning(false);pauseBatch.current=false}
  }
  async function archiveBatchVideo(job:BatchJob,source:string){
    if(live.current.works.length>=maxWorks)throw Error('素材库已满，保留上游任务ID')
    const target=job.target,link=target?.stageId?{projectId:target.projectId,stageId:target.stageId}:undefined
    const work:Work={id:workID(),createdAt:Date.now(),kind:2,prompt:job.prompt,source:safeMedia(source,2),...(link?{link}:{})}
    if(!validWork(work))throw Error('视频超过本地容量或格式不支持，保留上游任务ID')
    let filled=false
    const projects=live.current.projects.map(p=>{
      if(!target||p.id!==target.projectId)return p
      let next=target.slotId&&target.slotKind==='storyboard-clip'&&target.slotFingerprint?applyStoryboardVideoResult(p,{slotId:target.slotId,slotKind:'storyboard-clip',fingerprint:target.slotFingerprint},work.id):p
      filled=next!==p
      const stage=next.stages.find(s=>s.id===target.stageId)
      if(stage)next=updateProjectStage(next,stage.id,{workIds:[...new Set([...stage.workIds,work.id])]})
      return next
    })
    const nextWorks=[work,...live.current.works]
    const current=queueRef.current.find(j=>j.id===job.id);if(!current||current.status!=='waiting'&&current.status!=='running')return
    const nextQueue=current.remoteId?settleBatchVideo(queueRef.current,current.id,current.remoteId,{workId:work.id}):settleBatchJob(queueRef.current,current.id,{workId:work.id},current.attempt)
    if(nextQueue===queueRef.current)throw Error('视频状态尚未确认完成')
    if(filled)setEditorReload(n=>n+1)
    live.current={...live.current,works:nextWorks,projects};save(nextWorks);setProjects(projects);changeQueue(nextQueue)
    await persistWorkspace({...live.current,batchQueue:queueRef.current})
    say(filled?'视频已归档到目标分镜':'视频结果已归档到作品库，原槽位缺失或发生修改未覆盖')
  }
  async function acceptVideoStatus(job:BatchJob,result:Result){
    if(!job.remoteId)throw Error('找不到已预存的远端ID')
    if(result.id&&result.id!==job.remoteId)throw Error('上游响应任务标识不一致')
    if(result.error)throw Error('本次上游查询未获得有效状态，不会重发')
    const source=result.video_url||result.url||result.data?.[0]?.url
    const status=(result.status||job.remoteStatus||'queued').toLowerCase()
    const terminal=['failed','error','canceled','cancelled','expired','rejected'].includes(status)
    const nextStatus=terminal?status:source?'completed':status
    changeQueue(updateBatchVideoStatus(queueRef.current,job.id,job.remoteId,nextStatus))
    await persistWorkspace({...live.current,batchQueue:queueRef.current})
    if(terminal){changeQueue(settleBatchVideo(queueRef.current,job.id,job.remoteId,{error:'服务已确认任务终止'}));await persistWorkspace({...live.current,batchQueue:queueRef.current});return}
    if(source||completedStatus(status)){
      const file=source||(await send({op:'content',key,id:job.remoteId})).url
      if(!file)throw Error('视频尚未取回；只保留远端ID等待查询')
      await archiveBatchVideo(job,file)
    }
  }
  async function queryBatchVideos(){
    if(locked.current||!key||!loaded||hostBlocked.current||(deviceOnly.current&&!deviceApproved))return
    const jobs=queueRef.current.filter(j=>j.status==='waiting'&&j.kind==='video'&&j.remoteId)
    if(!jobs.length){setBatchPolling(false);return}
    locked.current=true;wait(true)
    try{
      for(const job of jobs){
        if(hostBlocked.current)break
        try{await acceptVideoStatus(job,await send({op:'status',key,id:job.remoteId}))}
        catch{setBatchPolling(false);say('本次视频查询或保存失败，已保留原远端任务ID，不重复提交');break}
      }
    }finally{locked.current=false;wait(false)}
  }
  useEffect(()=>{
    if((deviceOnly.current&&!deviceApproved)||!batchPolling||!loaded||!key||busy||hostBlocked.current||!batchQueue.some(j=>j.status==='waiting'))return
    const timer=setTimeout(()=>void queryBatchVideos(),8000)
    return ()=>clearTimeout(timer)
  },[batchPolling,batchQueue,busy,key,loaded,deviceApproved])
  function navItem(i:number,label=titles[i]){
    const Icon=icons[i]
    return <button disabled={busy} key={i} className={!gallery&&page===i?'sel':''} onClick={()=>open(i)}><Icon size={20}/><span>{label}</span></button>
  }
  const show=current?.kind===page?current:undefined
  const templates=(small=false)=><div className={small?'ks-strip':'ks-grid'}>{[2,1,4,3,0,5].map(i=>
    <button key={i} disabled={busy} onClick={()=>apply(i,small?page:undefined)}>
      <Artwork index={i}/>{!small&&<b>{presets[i][0]}</b>}
    </button>)}</div>
  const submit=page===2&&task
  function openWork(w:Work){
    if(w.kind===3){
      if(dirty){say('请先在写作页另存编辑中的正文');return}
      loadDraft(w)
    }
    open(w.kind);view(w);write(old=>({...old,[w.kind]:w.prompt}));setStageLink(w.link)}
  function changeAssetRef(projectId:string,stageId:string,workId:string,mode:StageAssetMode){
    if(!loaded||!storageReady||busy||hostBlocked.current)throw Error('工作区暂不可写')
    const before=live.current
    const next=changeStageAssetReference(before.projects,before.works,projectId,stageId,workId,mode)
    live.current={...before,projects:next};setProjects(next)
  }
  function removeWork(w:Work){
    const versions=live.current.projects.filter(p=>checkpointWorkIds(p).has(w.id))
    if(versions.length){say('作品仍被以下工程的版本历史引用：'+versions.slice(0,3).map(p=>p.title).join('、')+'。请保留原件或先清理相关版本。');return}
    const impact=assetDeletionImpact({...live.current,batchQueue:queueRef.current},w.id)
    if(impact.blocked){say(impact.message);return}
    if(!window.confirm('仅删除此设备中的作品记录？'))return
    save(old=>old.filter(x=>x.id!==w.id));if(current?.id===w.id)view(undefined)

  }
  function exportWork(w:Work){
    const android=(window as Window & {StudioAndroid?:{save:(s:string)=>void}}).StudioAndroid
    const file=new Blob([w.source],{type:'text/plain'})
    const reader=new FileReader()
    function download(uri:string){
      if(/^https:\/\//i.test(uri)){say('远程媒体请打开作品后复制链接保存');return}
      if(android)return android.save(uri)
      const a=document.createElement('a')
      a.href=uri
      const ext=w.kind===1?(uri.startsWith('data:image/jpeg')?'.jpg':uri.startsWith('data:image/webp')?'.webp':'.png'):w.kind===2?'.mp4':'.txt'
      a.download='Studio-'+Date.now()+ext
      a.click()
    }
    if(w.kind!==3)return download(w.source)
    reader.onload=()=>download(String(reader.result))
    reader.onerror=()=>say('无法导出文本')
    reader.readAsDataURL(file)
  }
  const exportButton=show&&(show.source.startsWith('https:')&&isMediaPage?
    <input aria-label="复制作品链接" value={show.source} readOnly onFocus={e=>e.target.select()}/>:
    <button onClick={()=>exportWork(show)}>保存到本地</button>)
  const spec=clipSpec(model)
  const form=<div className="ks-form">
    <div className="ks-inspector-title"><span>创作参数</span><small>WORKSPACE</small></div>
    {activeProject&&activeStage&&<button className="ks-context" disabled={busy} onClick={()=>{setActiveId(activeProject.id);open(6)}}>项目：{activeProject.title} / {activeStage.title} <CaretRight/></button>}
    <label>创作内容<textarea value={prompt} disabled={busy||!!submit} onChange={e=>write(old=>({...old,[page]:e.target.value}))} placeholder="请输入要创作的内容。" /></label>
    {[1,2,3].includes(page)&&<button disabled={busy||!!submit} onClick={galleryOpen}>提示词库</button>}
    {models.length?<><label>模型<select value={model} disabled={busy||!!submit} onChange={e=>choose({...chosen,[page]:e.target.value})}><option value="">选择可用模型</option>{visibleModels.map(m=><option value={m} key={m}>{m}{modelKind(m)==='unknown'?'（未分类，请确认）':''}</option>)}</select></label>
    <label className="ks-inline"><input type="checkbox" checked={allModels} disabled={busy||!!submit} onChange={e=>{setAllModels(e.target.checked);choose(old=>({...old,[page]:''}))}}/> 显示所有模型（分类由名称推断）</label></>:<button className="ks-action" onClick={connect}><Key/>连接 Kejicode</button>}
    {models.length>0&&!submit&&<button className="ks-action" disabled={!loaded||busy||!prompt.trim()||!model} onClick={()=>void run('generate')}><Lightning/>{busy?'处理中…':page===1&&references.length?'编辑图片':'生成'+titles[page]}</button>}
    <small>生成只在点击后发送请求，将使用账户额度。</small>
  </div>
  const history=logs.filter(l=>(!logFilter||l.status===logFilter)&&(!logQuery||[l.prompt,l.model].some(x=>x.toLowerCase().includes(logQuery.toLowerCase()))))
  const projectArchivePanel=<ProjectTransferPanel workspace={{works,projects,logs,task,batchQueue}} activeProjectId={activeId} disabled={!loaded||!storageReady||busy||batchRunning||batchPolling||tracking||!!task||hostBlocked.current} onCommit={async(next,selected)=>{
        if(locked.current||batchRunning||batchPolling||tracking||live.current.task||hostBlocked.current)throw Error('请在工作区空闲时重试，未写入')
        const before=live.current;if(before.works!==works||before.projects!==projects)throw Error('项目已变化，请重新预检')
        locked.current=true;wait(true)
        try{await persistWorkspace({...before,works:next.works,projects:next.projects,batchQueue:queueRef.current});save(next.works);setProjects(next.projects);if(selected)setActiveId(selected);else if(activeId&&!next.projects.some(p=>p.id===activeId))setActiveId('')}
        finally{locked.current=false;wait(false)}
      }}/>
  async function changeProjectHistory(fn:(ws:Workspace)=>StudioProject[]){
    if(!loaded||!storageReady||hostBlocked.current||locked.current||busy||batchRunning||batchPolling||tracking||live.current.task)throw Error('请在工作区空闲且可写时再操作；未更改项目')
    const before=live.current,ws={...before,batchQueue:queueRef.current},next={...ws,projects:fn(ws)}
    if(!historyWorkspaceFits(next))throw Error('保存后将超出本机工作区容量；请先整理或备份')
    locked.current=true;wait(true)
    try{await persistWorkspace(next);live.current={...before,projects:next.projects};setProjects(next.projects)}
    finally{locked.current=false;wait(false)}
  }
  const selectedProject=projectOf(activeId)
  const projectTools:ProjectTool[]=[{key:'archive',label:'工程文件：备份 / 恢复',content:projectArchivePanel}]
  if(selectedProject)projectTools.push({key:'delivery',label:'交付核对',content:<DeliveryDesk project={selectedProject} workspace={{projects,works,logs,task,batchQueue}} onOpen={openWork} onTasks={()=>open(7)}/>})
  if(selectedProject)projectTools.push({key:'history',label:'版本历史',content:<ProjectHistoryPanel project={selectedProject} projects={projects} works={works} disabled={!loaded||!storageReady||busy||hostBlocked.current||batchRunning||batchPolling||tracking||!!task}
    onAdd={(id,c)=>changeProjectHistory(w=>putCheckpoint(w.projects,id,c))} onRemove={(id,c)=>changeProjectHistory(w=>removeCheckpoint(w.projects,id,c))}
    onRestore={r=>changeProjectHistory(w=>addHistoryCopy(w,r).projects)} onUndo={r=>changeProjectHistory(w=>undoHistoryCopy(w,r).projects)}/>})
  projectTools.push({key:'manifest',label:'大素材交接',content:<MaterialHandoffPanel workspace={{projects,works,logs,task,batchQueue}} activeProjectId={activeId} disabled={!loaded||busy}/>})
  const nativeView=<div className="pa-root ks ks-pro kc-studio">
    <style>{css+mediaStyle}</style>
    <header className="ks-top"><strong><i>K</i> Kejicode Studio</strong><button className="ks-menu-button" aria-label="打开工作台导航" onClick={()=>setMobileMenu(!mobileMenu)}><CirclesFour/></button>
      <div className="ks-crumb"><span>工作空间</span><CaretRight size={13}/><b>{gallery?'提示词中心':titles[page]}</b></div>
      <nav className="kc-nav">{navItem(0)}<button className={isMediaPage&&!gallery?'sel':''} disabled={busy} onClick={()=>open(isMediaPage?page:1)}>创作台</button>{navItem(6)}{navItem(3)}<button disabled={busy} onClick={galleryOpen}>提示词中心</button>{navItem(4)}{navItem(7,'任务')}</nav>
      <span className="ks-top-spacer"/>{localWeb&&page===0&&!gallery&&<a className="kc-get" href="#downloads">下载</a>}
      <span className="ks-connection-badge"><i className={models.length?'on':''}/>{models.length?models.length+' 个模型':'未连接'}</span>
      {legacy&&<button disabled={busy} onClick={()=>legacy()}>原版工坊</button>}
      <button disabled={busy} onClick={connect}><Key/>{models.length?'已连接':'连接'}</button>
    </header>
    <div className="ks-shell">
      <aside className={'ks-sidebar'+(mobileMenu?' is-mobile-open':'')}><div className="ks-sidebar-brand"><div className="ks-brand-mark">K</div><div><b>创作工作区</b><small>KEJICODE STUDIO</small></div></div>
        <nav><div className="ks-nav-label">工作台</div>{navItem(0,'首页')}{navItem(6,'项目工坊')}
          <div className="ks-nav-label">创作引擎</div>{navItem(1,'图片')}{navItem(2,'视频')}{navItem(3,'写作')}
          <button disabled={busy} className={gallery?'sel':''} onClick={galleryOpen}><BookOpen size={20}/><span>提示词中心</span></button>
          <div className="ks-nav-label">工作管理</div>{navItem(4,'作品')}{navItem(7,'任务中心')}{navItem(5,'设置与模型')}
        </nav><div className="ks-sidebar-foot"><span className="ks-dot"/> 本地工作空间<small>作品和项目保存在当前设备</small></div>
      </aside>
      <div className="ks-content">
    {deviceOnly.current&&<div className="ks-context" role="status">
      <span>{deviceApproved?'本机队列 · 仅保存在当前浏览器':'此 DSH 版本不支持 Host 工作区。项目保存在当前浏览器，切换地址或清理数据前请先导出。'}</span>
      {!deviceApproved&&<button disabled={!storageReady||busy} onClick={()=>approveDevice(true)}>使用本机队列</button>}
    </div>}
    {storageWarning&&<div role="status">{storageWarning}</div>}
    {notice&&<div role="status">{notice}</div>}
    <main key={gallery?'gallery':page}>
    {gallery?<PromptGallery onApply={text=>{const target=[1,2,3].includes(page)?page:1
      write(old=>({...old,[target]:text}));go(target);showGallery(false)}} onClose={()=>showGallery(false)} hostCatalog={!!legacy}/>:<>
    {page===0&&<div className="ks-home ks-dashboard">

      <section className="ks-hero"><Artwork index={featured[hero]}/><div><small>KEJICODE STUDIO　 /　0{hero+1}</small>
      <h1>{['追光，去雪峰之巅','驶向蔚蓝海岸','打造云朵舞台'][hero]}</h1>
      <p>创作图片、视频和文字，或从精选模板开始。</p><div className="kc-hero-actions"><button onClick={()=>open(1)}>开始创作 <ArrowRight/></button> <button onClick={()=>apply(featured[hero])}>使用提示词 <ArrowRight/></button></div></div>
      <aside>{featured.map((i,j)=><button aria-label={presets[i][0]} key={i} className={hero===j?'sel':''} onClick={()=>slide(j)}/>)}</aside></section>
      <BriefDesk disabled={!loaded||busy||projects.length>=maxProjects} onCreate={p=>{if(!loaded||busy||projects.length>=maxProjects){say('项目暂不可写或数量已达上限');return false}setProjects(old=>[p,...old]);setActiveId(p.id);open(6);say('已按简报创建项目，各阶段已带入交付要求');return true}}/>
      <div className="ks-section-head"><h2>开始创作</h2><button disabled={!loaded} onClick={()=>open(6)}><Plus/>新建项目</button></div>
      <div className="kc-launch">{[{page:1,title:'图片生成',copy:'从提示词或参考图开始',art:2},{page:2,title:'视频生成',copy:'写下镜头里的动作与运镜',art:3},{page:3,title:'写作编辑',copy:'撰写正文，检查表达',art:5},{page:0,title:'提示词中心',copy:'挑选灵感，编辑后使用',art:4}].map(t=>
        <button key={t.title} onClick={()=>t.page?open(t.page):galleryOpen()}><Artwork index={t.art}/><span><b>{t.title}</b><small>{t.copy}</small></span><ArrowRight/></button>)}</div>
      {localWeb&&<section className="kc-download" id="downloads"><div><h3>客户端与插件</h3><small>本地开发版 · 项目保存在各端，尚未跨设备同步</small></div>
        <a download href="/download/windows">Windows 便携包</a><a download href="/download/android">Android 调试包</a><a download href="/download/dsh">DSH 插件</a>
      </section>}
      {loaded&&(projects.length+works.length+models.length>0)&&<><div className="ks-metrics">{[[SquaresFour,'创作项目',projects.length,6],[Folder,'本地作品',works.length,4],[ListChecks,'未完成任务',task?1:0,7],[ChartBar,'可用模型',models.length,5]].map(([I,l,n,p])=>{const Icon=I as typeof House;return <button key={String(l)} onClick={()=>open(Number(p))}><Icon size={22}/><div><small>{String(l)}</small><b>{String(n)}</b></div><CaretRight size={14}/></button>})}</div></>}
      <div className="ks-section-head"><div><h2>专业创作工坊</h2><p>把多个生成环节串成可保存、可追踪的项目。</p></div><button onClick={()=>open(6)}>全部工作流 <ArrowRight/></button></div>
      <div className="ks-workflow-cards">{workflowTemplates.map((w,i)=>{const Icon=workflowIcons[i%workflowIcons.length];return <button className="ks-workflow-card" disabled={!loaded||busy} key={w.type} onClick={()=>{open(6);setActiveId('');createProject(w.type,w.title+' '+(projects.filter(p=>p.type===w.type).length+1))}}><span className="ks-workflow-icon" style={{background:workflowColors[i%workflowColors.length]+'16',color:workflowColors[i%workflowColors.length]}}><Icon size={25}/></span><div><b>{w.title}</b><p>{w.description}</p><small>{w.stages.length} 个阶段 · 本地项目</small></div><ArrowRight size={18}/></button>})}</div>

      <div className="ks-section-head"><h2>最近项目</h2><button onClick={()=>open(6)}>查看项目 <ArrowRight/></button></div>
      <div className="ks-recent">{projects.length?projects.slice(0,4).map(p=><button key={p.id} onClick={()=>{setActiveId(p.id);open(6)}}><Folder size={20}/><span><b>{p.title}</b><small>{p.stages.filter(s=>s.status==='done').length}/{p.stages.length} 阶段 · {when(p.updatedAt)}</small></span><CaretRight/></button>):<div className="ks-empty-mini">还没有项目。选择上方工坊，创建第一个工作流。</div>}</div>
      <div className="ks-section-head"><h2>精选模板</h2><button onClick={galleryOpen}>完整提示词库 <ArrowRight/></button></div>{templates()}
    </div>}
    {page===6&&<ProjectToolShelf tools={projectTools}/>}
    {page===6&&legacy&&projectOf(activeId)&&<button className="ks-context" disabled={busy} title="原版工坊使用独立项目与后端设置" onClick={()=>legacy(projectOf(activeId)?.type)}>进入原版{workflowTemplates.find(w=>w.type===projectOf(activeId)?.type)?.title} · 独立项目 <ArrowRight/></button>}
    {page===6&&editorMaterial&&<section className="ks-manager"><button onClick={()=>setEditorMaterial(undefined)}>返回编辑器</button><h3>选择回填素材：{editorMaterial.target.label}</h3><MaterialPicker works={works} projects={projects} activeProjectId={editorMaterial.projectId} disabled={busy} onImport={archiveMaterial} onSelect={useEditorMaterial}/></section>}
    {page===6&&<ProjectWorkspace projects={projects} works={works} assetRefsDisabled={!loaded||!storageReady||busy||hostBlocked.current} onAssetRef={changeAssetRef} activeId={activeId} editorReload={editorReload} onBatch={prepareProjectBatch} onPickMaterial={prepareEditorMaterial} onOpenClip={id=>{const w=works.find(w=>w.id===id&&w.kind===2);if(w)openWork(w);else say('作品已从素材库移除')}} onSelect={setActiveId} onCreate={createProject}
      onDocument={(id,document)=>setProjects(old=>old.map(p=>p.id===id?updateProjectDocument(p,document):p))}
      onRename={(id,title)=>setProjects(old=>old.map(p=>p.id===id?{...p,title,updatedAt:Date.now()}:p))}
      onPrompt={(id,stageId,text)=>changeStage(id,stageId,{prompt:text})}
      onRun={runStage} onMarkDone={(id,stageId)=>{const s=projectOf(id)?.stages.find(x=>x.id===stageId);if(s)changeStage(id,stageId,{status:s.status==='done'?'todo':'done'})}}
      onDelete={id=>{setProjects(old=>old.filter(p=>p.id!==id));if(activeId===id)setActiveId('')}} onBack={()=>open(0)}/>}
    {isMediaPage&&<MediaPanel key={page} page={page} model={model} models={visibleModels} connected={!!models.length}
      busy={busy} pending={!!submit} all={allModels} prompt={prompt} change={text=>write(old=>({...old,[page]:text}))}
      select={id=>{choose({...chosen,[page]:id});setVideo(defaultVideo);setQuality('')}} toggle={()=>setAllModels(v=>!v)}
      connect={connect} open={open} gallery={galleryOpen} clear={()=>{
        if((prompt||page===1&&references.length)&&!window.confirm('清空当前输入并开始新创作？'))return
        write(old=>({...old,[page]:''}));if(page===1)setReferences([]);setMaterialPicking(false);open(page)
      }}
      summary={page===1?size:spec?(video.seconds||spec.max)+' 秒 · '+spec.tier:model==='wan3.0-video'?[video.ratio,video.seconds&&video.seconds+' 秒',video.resolution].filter(Boolean).join(' · ')||'视频参数':'视频参数'}
      parameters={<>{page===1?<><label>尺寸<select value={size} onChange={e=>setSize(e.target.value)}>{['1536x1024','1024x1024','1024x1536'].map(x=><option key={x}>{x}</option>)}</select></label>
        {/^gpt-image-/i.test(model)&&<label>图片质量<select value={quality} onChange={e=>setQuality(e.target.value)}>
        <option value="">模型默认</option><option value="low">低</option><option value="medium">中</option><option value="high">高</option></select></label>}</>:
        spec?<><label>视频时长<select value={video.seconds||String(spec.max)} onChange={e=>setVideo({...video,seconds:e.target.value})}>
          {Array.from({length:spec.max-spec.min+1},(_,i)=>spec.min+i).map(n=><option value={n} key={n}>{n} 秒</option>)}</select></label>
          <p>{spec.tier} · 指定按条计费线路缩短时长不降低单价。</p></>:
        model==='wan3.0-video'?<VideoControls value={video} change={setVideo} disabled={busy||!!submit}/>:<p>{model?'此模型沿用服务端默认参数。':'请先连接并选择视频模型。'}</p>}</>}
      action={<>{models.length>0&&!submit&&<button className="ks-action" disabled={!loaded||busy||!prompt.trim()||!model} onClick={()=>void run('generate')}><Lightning/>{busy?'处理中…':page===1&&references.length?'编辑图片':'生成'+titles[page]}</button>}</>} context={<>{activeProject&&activeStage&&<button className="ks-context" disabled={busy} onClick={()=>{setActiveId(activeProject.id);open(6)}}>项目：{activeProject.title} / {activeStage.title} <CaretRight/></button>}
          {submit&&<div className="ks-jobbox"><small>任务 {submit.id} · {submit.status}</small>
      <button className="ks-action" disabled={busy||!key||!models.length} onClick={()=>void run('check')}>{tracking?'立即查询':'恢复查询'}</button>
      {tracking?<button disabled={busy} onClick={()=>{setTracking(false);if(task.logId)updateLog(task.logId,{status:'paused'});say('已暂停自动查询，服务器端任务不会被取消。')}}>暂停自动查询</button>:<button disabled={busy} onClick={()=>{if(window.confirm('忘记此任务不会取消服务端生成及可能产生的费用。确定继续吗？')){if(task.logId)updateLog(task.logId,{status:'interrupted'});setTask(null);say('已停止追踪，未取消服务端任务。')}}}>忘记本地任务</button>}
    </div>}
</>}
      references={references} files={files=>void chooseReferences(files)} remove={i=>setReferences(old=>old.filter((_,j)=>i!==j))}
      picker={<>{page===1&&materialPicking&&<MaterialPicker works={works} projects={projects} activeProjectId={activeId} disabled={busy} onImport={archiveMaterial} onSelect={w=>{const ref=materialReference(w);if(ref){setReferences([ref]);setMaterialPicking(false);say('已选择参考素材')}}}/>}</>} pick={()=>setMaterialPicking(v=>!v)}
      result={show&&<div className="kc-result">{page===1?<img src={show.source} alt="生成作品"/>:<video controls src={show.source}/>}{exportButton}</div>}
      logs={logs} works={works} resume={openWork} status={statusLabels} date={when}/>}
    {page===3&&<div className="ks-write"><div className="ks-paper">
      <WritingDesk text={draft} edit={setDraft} dirty={dirty} save={saveDraft} disabled={busy||!loaded} notify={say}/>
      <DraftRecoveryPanel recovery={draftRecovery} disabled={busy||!loaded} onRestore={text=>{setDraft(text);setOriginal('');setDraftOrigin(undefined);view(undefined)}}/>
      {(draft||draftOrigin)&&<button disabled={busy} onClick={()=>{
        if(dirty&&!window.confirm('放弃未保存的修改并新建正文？'))return
        setDraft('');setOriginal('');setDraftOrigin(undefined);view(undefined)
      }}>新建正文</button>}
    </div>{form}</div>}
    {page===4&&<div className="ks-manager"><MaterialPicker works={works} projects={projects} activeProjectId={activeId} disabled={busy||works.length>=maxWorks} onImport={archiveMaterial} onSelect={w=>{open(1);const ref=materialReference(w);if(ref)setReferences([ref])}}/><div className="ks-section-head"><div><small>ASSET LIBRARY</small><h2>本地作品库</h2><p>跨项目浏览、筛选及导出；媒体链接可能过期。</p></div><button className="ks-action" onClick={()=>open(6)}><Plus/>新建项目</button></div>
      <AssetLibraryDesk works={works} projects={projects} loaded={loaded} onOpen={openWork} onExport={exportWork} onDelete={removeWork}/></div>}
    {page===7&&<div className="ks-manager"><BatchPanel queue={batchQueue} draft={batchDraft} models={models} works={works} projects={projects} running={batchRunning} busy={busy} onEnqueue={enqueueDraft} onClear={()=>setBatchDraft([])} polling={batchPolling} onQuery={()=>void queryBatchVideos()} onTogglePolling={()=>setBatchPolling(v=>!v)} onStart={()=>void runBatchQueue()} onPause={()=>{pauseBatch.current=true;setBatchPolling(false);say('当前请求结束后停止派发')}} onCancel={id=>changeQueue(cancelBatchJob(queueRef.current,id))} onRetry={id=>{if(window.confirm('先核对上一次请求及费用，明确确认后重新入队？不会立即提交。'))changeQueue(retryBatchJob(queueRef.current,id))}} onRecover={()=>{if(window.confirm('确认其他工作台均已关闭、没有活跃提交，并已核对远端结果？将本地运行中记录转为结果未知，不会自动重发。'))changeQueue(recoverBatchQueue(queueRef.current))}} onRemove={id=>changeQueue(removeBatchJob(queueRef.current,id))} onOpen={openWork} onImport={archiveMaterial} onConnect={connect}/><div className="ks-section-head"><div><small>TASK MONITOR</small><h2>生成任务中心</h2><p>本地请求日志与待恢复的视频任务；不包含账单或真实上游余额。</p></div><button onClick={()=>open(2)}>视频工作台 <ArrowRight/></button></div>
      {task&&<div className="ks-active-job"><VideoCamera size={28}/><div><b>待完成视频任务</b><small>{task.id} · {task.status} · {tracking?'轮询中':'暂停'}</small></div><button className="ks-action" onClick={()=>open(2)}>查看 / 恢复</button></div>}
      <div className="ks-filterbar"><label><MagnifyingGlass/><input aria-label="搜索任务" placeholder="搜索提示词或模型" value={logQuery} onChange={e=>setLogQuery(e.target.value)}/></label><select aria-label="任务状态" value={logFilter} onChange={e=>setLogFilter(e.target.value)}><option value="">全部状态</option>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
      {!history.length&&<div className="ks-empty"><ListChecks size={48}/><h3>暂无任务记录</h3><p>每次显式发送生成请求后，这里将记录实际处理状态。</p></div>}
      {history.map(l=><div className="ks-log-row" key={l.id}><span className={'ks-tag '+l.status}>{statusLabels[l.status]}</span><div><b>{l.prompt.slice(0,80)}</b><small>{titles[l.kind]} · {l.model} · {when(l.createdAt)}{l.link?' · '+(projectOf(l.link.projectId)?.title||'已删除项目'):''}</small>{l.message&&<p>{l.message}</p>}</div>{l.workId&&works.some(w=>w.id===l.workId)&&<button onClick={()=>openWork(works.find(w=>w.id===l.workId)!)}>结果 <ArrowRight/></button>}</div>)}</div>}
    {page===5&&<div className="ks-manager ks-settings"><button disabled={busy} onClick={()=>open(back,true)}><ArrowLeft/>返回</button><div className="ks-section-head"><div><small>CONNECTION & MODELS</small><h2>连接 Kejicode</h2><p>统一网关 · 模型分类 · 会话密钥</p></div></div>
      <PlatformCapabilities workspace={{loaded,storageReady,hostConfigured:!!workspaceHost,hostBlocked:hostBlocked.current,deviceOnly:deviceOnly.current,saveWarning:!!storageWarning}} accountHost={accountHost} endpointConfigured={!!endpoint} disabled={busy}/>
      <AccountPanel disabled={busy} dsh={accountHost} onPickCatalog={choice=>{
        if(!loaded||!storageReady||busy||hostBlocked.current||projects.length>=maxProjects){say('当前工作区无法创建草稿；请先恢复可写状态或整理项目');return}
        try{const p=projectForCatalog(choice);setProjects(old=>[p,...old]);setActiveId(p.id);open(6);say('已存为本机工坊草稿；未绑定 API Key、未生成、未扣费。')}catch(e){say(e instanceof Error?e.message:'无法创建目录草稿')}
      }}/>
      {projectArchivePanel}
      {workspaceHost&&!deviceOnly.current&&<section className="ks-settings-panel"><h3>Host 工作区存储</h3><p>{hostBlocked.current?'Host 版本冲突或不可用；批量收费请求暂停，仍保留独立浏览器恢复副本。':'现有认证 Host 的版本化 SQLite 存储。浏览器旧工作区保留。'}</p><button disabled={busy} onClick={()=>void loadWorkspace('host-recovery').then(w=>downloadEditorFile(new Blob([JSON.stringify(w)],{type:'application/json'}),'KejicodeStudio-host-recovery.json')).catch(()=>say('无法导出恢复副本'))}>导出本地 Host 恢复副本 JSON</button><small>该副本只供人工核对和恢复，不自动覆盖 Host 数据。</small></section>}
      <div className="ks-settings-panel"><b>网关接入</b><p>{endpoint||'构建未设置网关地址'}</p>
      <label>API Key<input type="password" disabled={busy} autoComplete="off" value={key} onChange={e=>{setKey(e.target.value.trim());setModels([]);choose({});setTracking(false);say('')}}/></label>
      {key&&<button disabled={busy} onClick={()=>{setKey('');choose({});setTracking(false);setModels([]);say('已清除会话密钥')}}>清除密钥</button>}
      <p>密钥只在当前会话使用；验证连接仅获取模型列表，不调用生成接口。</p>
      <button className="ks-action" disabled={!key||busy||!endpoint||!loaded} onClick={()=>models.length?open(back,true):void run('models')}>{busy?'处理中…':models.length?'进入创作':'验证连接'}</button></div>
      {models.length>0&&<div className="ks-model-list"><h3>可用模型 · {models.length}</h3>{models.map(id=><div key={id}><b>{id}</b><span>{({chat:'文本',image:'图像',video:'视频',unknown:'未分类'} as const)[modelKind(id)]}</span></div>)}</div>}
    </div>}
    </>}
    </main></div></div>
    <footer>{[0,6,4,7].map(i=>navItem(i,i===6?'项目':i===7?'任务':titles[i]))}<button onClick={()=>setMobileMenu(v=>!v)}><CirclesFour size={20}/><span>更多</span></button></footer>
  </div>
  function navigateWebTool(r:WebRoute){
    if(r==='inspiration'){galleryOpen();return}
    const map:Partial<Record<WebRoute,number>>={drama:6,projects:6,tasks:7,write:3,assets:4,settings:5}
    const target=map[r];if(target===undefined)return
    if(r==='drama'){const existing=projects.find(p=>p.type==='video');setActiveId(existing?.id||'')}
    open(target)
  }
  async function copyWebAsset(w:Work,target?:import('./web/webWorkAssets').WorkTarget){
    if(!webSurface||!loaded||!storageReady||hostBlocked.current||locked.current||busy||batchRunning||batchPolling||tracking||live.current.task)throw Error('请在本机工作区可写且空闲时复制。')
    locked.current=true;wait(true)
    try{const {addAssetCopy}=await import('./web/webWorkAssets'),before=live.current,next=addAssetCopy({...before,batchQueue:queueRef.current},w,target)
      await persistWorkspace(next);live.current={...before,works:next.works,projects:next.projects};save(next.works);setProjects(next.projects);if(target)setActiveId(target.projectId)
    }finally{locked.current=false;wait(false)}
  }
  async function restoreWebProject(archive:ProjectArchive){
    if(!webSurface||!loaded||!storageReady||hostBlocked.current||locked.current||busy||batchRunning||batchPolling||tracking||live.current.task)throw Error('请在本机工作区可写且空闲时恢复。')
    locked.current=true;wait(true)
    try{const before=live.current,result=applyProjectArchive({...before,batchQueue:queueRef.current},archive,'copy')
      if(!result.receipt||!historyWorkspaceFits(result.workspace))throw Error('本机空间不足，原工程未变。')
      await persistWorkspace(result.workspace);live.current={...before,works:result.workspace.works,projects:result.workspace.projects}
      save(result.workspace.works);setProjects(result.workspace.projects);setActiveId(result.receipt.project.id)
    }finally{locked.current=false;wait(false)}
  }
  return webSurface?<Suspense fallback={<div role="status">正在打开创作空间…</div>}><WebStudioSurface onCopyAsset={copyWebAsset} onRestore={restoreWebProject} workspace={{works,projects,logs,task,batchQueue}} existing={nativeView} onTool={navigateWebTool} onOpenProject={id=>{if(!loaded||!storageReady||hostBlocked.current||locked.current||!live.current.projects.some(p=>p.id===id))return false;setActiveId(id);return true}} onProject={p=>{if(!loaded||!storageReady||hostBlocked.current||locked.current||busy||live.current.projects.length>=maxProjects)return false;const next=[p,...live.current.projects];live.current={...live.current,projects:next};setProjects(next);setActiveId(p.id);return true}}/></Suspense>:nativeView
}