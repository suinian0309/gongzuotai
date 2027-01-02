import {lazy,Suspense,useEffect,useMemo,useRef,useState} from 'react'
import {ArrowRight,CheckCircle,FilmStrip,FolderOpen,Images,ListBullets,MagnifyingGlass,Plus,SquaresFour,Star,TextT,ClockCounterClockwise,Stack,Monitor} from '@phosphor-icons/react'
import {buildWebOrderDraft,estimateModelPrice,filterWebModels,groupWebModels,initialCreatorOptions,kindNames,modelPrice,projectWebCatalog,validCreatorPrefill,type CreatorKind,type CreatorOptions,type ModelFilter,type WebCreatorDeskProps,type WebModel} from './webCreatorModel'
export type {WebModel,WebOrderDraft,WebCreatorDeskProps,WebCreatorRoute,WebLocalReference,WebReferenceAsset} from './webCreatorModel'
import {useWebAuthorizedCatalog} from './useWebAuthorizedCatalog'
import WebPromptToolbar from './WebPromptToolbar'
import WebModelSpecifications from './WebModelSpecifications'
import {WebMediaPreflight} from './WebMediaPreflightPanel'
import {addLocalReference,insertLocalMarker,referenceNumbers,type WebLocalReference} from './webPromptTools'
import type {Work} from '../workspace'
import {roleSummary,type LocalInputSlot} from './webInputRoleModel'
export {createDemoWebCatalog} from './webCreatorModel'
import './webCreatorDesk.css'
import './webAuthorizedCatalog.css'

const WebImageWorkshop=lazy(()=>import('./WebImageWorkshop'))
const WebReferenceSlotsDesk=lazy(()=>import('./WebReferenceSlotsDesk'))
const kinds=['image','video','text'] as const
const allMarketKinds=['all',...kinds,'unknown'] as const
const kindIcon={image:Images,video:FilmStrip,text:TextT,unknown:Stack}
const emptyOptions:CreatorOptions={ratio:'',seconds:'',resolution:''}
const defaultFilters:ModelFilter={query:'',kind:'all',vendor:'',favoritesOnly:false,availableOnly:false,verifiedOnly:false,referenceFilter:'all',sort:'catalog'}
const favoriteKey='kejicode.web-creator.favorites.v1'
const modelPageSize=24
// Event identities only: prevent repeat delivery even when the parent remounts the route.
const handledPrefillIds=new Set<string>()
function readFavorites(){
 try{const raw=JSON.parse(sessionStorage.getItem(favoriteKey)||'[]');return new Set<string>(Array.isArray(raw)?raw.filter((v:unknown)=>typeof v==='string'&&v.length<=180).slice(0,250):[])}catch{return new Set<string>()}
}
function Badge({model}:{model:WebModel}){
 return <span className={'kc-wc-status'+(model.invokable&&model.evidence==='gateway'?' is-live':'')}>{model.evidence==='demo'?(model.invokable?'本机演示':'演示 · 未授权'):model.invokable?'目录已授权':model.specObservedAt?'已核对规格':'仅可浏览'}</span>
}
const capLabel=(m:WebModel)=>m.capability?.length?m.capability.join(' · '):'未提供能力说明'
export default function WebCreatorDesk({mode,catalog,authorizedCatalog=false,onReview,onNavigate,onCanvasDraft,onModeChange,prefill,assets=[],imageWorks=[],onSaveImageWork}:WebCreatorDeskProps){
 const site=useWebAuthorizedCatalog(authorizedCatalog)
 const models=projectWebCatalog(authorizedCatalog?site.rows:catalog)
 const [tab,setTab]=useState(mode)
 useEffect(()=>setTab(mode),[mode])
 const setMode=(view:'create'|'models')=>{setTab(view);onModeChange?.(view)}
 const [kind,setKind]=useState<CreatorKind>('image'),[vendor,setVendor]=useState(''),[selected,setSelected]=useState('')
 const [prompt,setPrompt]=useState(''),[opts,setOptions]=useState<CreatorOptions>(emptyOptions),[notice,setNotice]=useState('')
 const promptEditor=useRef<HTMLTextAreaElement>(null),[references,setReferences]=useState<WebLocalReference[]>([]),[imageWorkshop,setImageWorkshop]=useState(false),[roleSlots,setRoleSlots]=useState<LocalInputSlot[]>([]),[showRoleSlots,setShowRoleSlots]=useState(false)
 const [pendingPrefill,setPendingPrefill]=useState<{id:string;text:string}>(),[prefillNotice,setPrefillNotice]=useState('')
 useEffect(()=>{
  if(!prefill||handledPrefillIds.has(prefill.id))return
  // Deduplicate by identity even when the parent rerenders, remounts or changes an event's text.
  handledPrefillIds.add(prefill.id)
  setTab('create');onModeChange?.('create');setPendingPrefill(undefined)
  if(!validCreatorPrefill(prefill)){setPrefillNotice('外部草稿为空、过长或标识无效；当前提示词未改变。');return}
  if(!prompt.trim()){setPrompt(prefill.text);setReferences([]);setPrefillNotice('外部草稿已载入可编辑提示词，未请求报价或生成。');return}
  if(prompt===prefill.text){setPrefillNotice('外部草稿与当前提示词一致。');return}
  setPendingPrefill({...prefill});setPrefillNotice('已有提示词。请明确选择替换或保留，当前内容未被覆盖。')
 },[prefill?.id,prefill?.text,prompt,onModeChange])
 const [demoFavorites,setDemoFavorites]=useState(readFavorites),[privateFavorites,setPrivateFavorites]=useState<Set<string>>(new Set()),[compared,setCompared]=useState<string[]>([]),[filters,setFilters]=useState(defaultFilters),[layout,setLayout]=useState<'cards'|'list'>('cards'),[marketPage,setMarketPage]=useState(0)
 const favorites=authorizedCatalog?privateFavorites:demoFavorites,setFavorites=authorizedCatalog?setPrivateFavorites:setDemoFavorites
 useEffect(()=>{if(!authorizedCatalog)try{sessionStorage.setItem(favoriteKey,JSON.stringify([...demoFavorites].slice(0,250)))}catch{/* demo preference only */}},[demoFavorites,authorizedCatalog])
 useEffect(()=>{setPrivateFavorites(new Set());setCompared([]);if(authorizedCatalog){setFilters(defaultFilters);setMarketPage(0)}},[site.version,authorizedCatalog])
 const groups=useMemo(()=>groupWebModels(models.filter(m=>m.kind===kind)),[models,kind])
 const candidates=groups.find(g=>g.vendor===vendor)?.models||[]
 const chosen=authorizedCatalog?models.find(m=>m.id===site.selectedId):candidates.find(m=>m.id===selected)
 const estimate=chosen&&estimateModelPrice(chosen,opts.seconds)
 const actualKind=chosen?.kind||kind
 const bindState=useRef({prompt,references,chosen,pendingPrefill});bindState.current={prompt,references,chosen,pendingPrefill}
 function bindEditedImage(work:Work){
  const now=bindState.current
  if(now.pendingPrefill)return '已另存新作品；当前有待确认的外部草稿，请解决冲突后从本机素材引用。'
  try{
   const active=referenceNumbers(now.prompt),limit=now.chosen?.inputLimits?.maxReferences
   if(limit!==undefined&&active.length>=limit)throw Error('当前模型明确的参考数量上限已满。')
   const {references:next,reference}=addLocalReference(now.references,{id:work.id,label:work.prompt.slice(0,120),kind:'image'},now.prompt)
   const result=insertLocalMarker(now.prompt,reference.index,now.prompt.length)
   setReferences(next);setPrompt(result.text);setNotice('编辑副本已保存并绑定 @素材'+reference.index+'；未上传内容。')
   return '已另存 '+work.prompt+' 并插入 @素材'+reference.index+'。原图和已有提示词保留，未上传给模型。'
  }catch(e){return '已另存新作品，尚未插入引用：'+(e instanceof Error?e.message:'请手动引用此作品。')}
 }

 const vendors=useMemo(()=>groupWebModels(models.filter(m=>filters.kind==='all'||filters.kind===m.kind)),[models,filters.kind])
 const visible=useMemo(()=>filterWebModels(models,filters,favorites),[models,filters,favorites])
 const pageCount=Math.max(1,Math.ceil(visible.length/modelPageSize)),safePage=Math.min(marketPage,pageCount-1),pageRows=visible.slice(safePage*modelPageSize,(safePage+1)*modelPageSize)
 const authGroups=useMemo(()=>[...new Map(models.filter(m=>m.groupId!==undefined&&(filters.kind==='all'||m.kind===filters.kind)).map(m=>[m.groupId!,m.vendor])).entries()],[models,filters.kind])
 const comparison=compared.flatMap(id=>models.find(m=>m.id===id)||[])
 const patchFilter=(p:Partial<ModelFilter>)=>{setFilters(f=>({...f,...p}));setMarketPage(0)}
 const toggleFavorite=(id:string)=>setFavorites(old=>{const next=new Set(old);if(next.has(id))next.delete(id);else if(next.size<250)next.add(id);return next})
 const toggleCompared=(id:string)=>setCompared(old=>old.includes(id)?old.filter(x=>x!==id):old.length<3?[...old,id]:old)
 const chooseKind=(k:CreatorKind)=>{if(k===kind)return;setKind(k);setVendor('');setSelected('');setOptions(emptyOptions);setNotice('')}
 const chooseModel=(model:WebModel)=>{if(authorizedCatalog){site.selectRow(model.id);setMode('create');return}setKind(model.kind);setVendor(model.vendor);setSelected(model.id);setOptions(initialCreatorOptions(model));setNotice('');setMode('create')}
 const quoteAnchor=useRef<HTMLDivElement>(null)
 const inspectModel=(m:WebModel)=>{if(m.specObservedAt){site.selectRow(m.id);requestAnimationFrame(()=>quoteAnchor.current?.scrollIntoView({block:'start'}));return}void site.readRow(m.id).then(()=>requestAnimationFrame(()=>quoteAnchor.current?.scrollIntoView({block:'start'})))}
 const newDraft=()=>{if((prompt.trim()||roleSlots.length)&&!window.confirm('清空当前未确认的提示词及本机参考组合并新建草稿？已明确保存的素材组合不受影响。'))return;if(authorizedCatalog)site.invalidate();setPrompt('');setReferences([]);setRoleSlots([]);setShowRoleSlots(false);setPendingPrefill(undefined);setPrefillNotice('');setSelected('');setVendor('');setOptions(emptyOptions);setNotice('');setMode('create')}
 let draftError=''
 try{buildWebOrderDraft(chosen,prompt,opts,references,assets,roleSlots.map(roleSummary))}catch(e){draftError=e instanceof Error?e.message:'草稿无效'}
 if(pendingPrefill)draftError='请先选择保留或替换外部草稿'
 const review=()=>{try{if(authorizedCatalog)throw Error('正式创建仍未开放；本机核对不授权提交。');if(pendingPrefill)throw Error('请先解决外部草稿冲突');onReview(buildWebOrderDraft(chosen,prompt,opts,references,assets,roleSlots.map(roleSummary)));setNotice('草稿已交付下一步确认，本站未发出生成请求。')}catch(e){setNotice(e instanceof Error?e.message:'草稿未进入确认')}}
 const patchOpt=(k:keyof CreatorOptions,v:string)=>{setOptions(old=>({...old,[k]:v}));setNotice('')}
 const catalogEmpty=site.availableGroups===undefined
  ?{title:'尚未读取获准目录',detail:'先核对独立目录授权，再按需读取自己的原组；不会自动向模型发请求。'}
  :site.availableGroups===0?{title:'没有获准的可见分组',detail:'独立只读授权已核对，但本站没有返回当前账户可见的原组范围。'}
  :site.loadedGroups===0?{title:'请选择获准原组',detail:'已有授权分组尚未逐个读取。未选中的分组不会自动请求。'}
  :{title:'已读原组没有可见模型',detail:'请检查分组范围，或在需要时重新读取授权目录。'}
 const demoCount=models.filter(m=>m.evidence==='demo').length
 return <section className="kc-wc" aria-label="Web 创作工作台">
  <aside className="kc-wc-rail" aria-label="创作导航">
   <button type="button" className="kc-wc-new" onClick={newDraft}><Plus size={18}/><span>新建创作</span></button>
   <span className="kc-wc-rail-label">创作空间</span>
   <button type="button" aria-current={tab==='create'?'page':undefined} onClick={()=>setMode('create')}><SquaresFour size={19}/><span>创作台</span></button>
   <button type="button" aria-current={tab==='models'?'page':undefined} onClick={()=>setMode('models')}><Stack size={19}/><span>模型广场</span></button>
   <span className="kc-wc-rail-label">我的工作</span>
   <button type="button" onClick={()=>onNavigate('tasks')}><ClockCounterClockwise size={19}/><span>创作记录</span></button>
   <button type="button" onClick={()=>onNavigate('assets')}><FolderOpen size={19}/><span>我的素材</span></button>
   <button type="button" onClick={()=>onNavigate('projects')}><ListBullets size={19}/><span>专业工作流</span></button>
   <div className="kc-wc-rail-note"><span className="kc-wc-dot"/> 当前为本机创作草稿<small>正式生成需另行核对权限和价格</small></div>
  </aside>
  <main className="kc-wc-content">
   {tab==='create'?<>
    <header className="kc-wc-title"><div><small>CREATIVE STUDIO</small><h2>让创意进入工作流</h2><p>挑选类型与模型，再确认提示词、规格和计费。</p></div><div className="kc-wc-shortcuts"><button type="button" className="kc-wc-secondary" onClick={()=>onNavigate('drama')}><FilmStrip size={16}/>拍片工作台</button>{onSaveImageWork&&<button type="button" className="kc-wc-secondary" onClick={()=>setImageWorkshop(true)}><Images size={16}/>本地图像后期</button>}<button type="button" className="kc-wc-secondary" onClick={()=>onNavigate('reference')}><Images size={16}/>本机参考片段</button><button type="button" className="kc-wc-secondary" onClick={()=>onNavigate('status')}><Monitor size={16}/>窗口状态</button><button type="button" className="kc-wc-secondary" onClick={()=>setMode('models')}>模型广场 <ArrowRight size={16}/></button></div></header>
    <div className="kc-wc-create-grid">
     <section className="kc-wc-sheet">
      {!authorizedCatalog&&<div className="kc-wc-kind-tabs" aria-label="创作类型">{kinds.map(k=>{const I=kindIcon[k];return <button key={k} type="button" aria-pressed={kind===k} onClick={()=>chooseKind(k)}><I size={19}/>{kindNames[k]}创作</button>})}</div>}
      <div className="kc-wc-step"><span>01</span><div><h3>确定创作模型</h3><small>{authorizedCatalog?'仅在独立授权后读取原组模型；不是生成权限。':'按厂商分层选择，权限来自当前目录。'}</small></div></div>
      {authorizedCatalog?site.controls:<div className="kc-wc-fields kc-wc-pickers"><label>厂商 / 系列<select aria-label="创作厂商" value={groups.some(g=>g.vendor===vendor)?vendor:''} onChange={e=>{setVendor(e.target.value);setSelected('');setOptions(emptyOptions);setNotice('')}}><option value="">选择厂商</option>{groups.map(g=><option key={g.vendor} value={g.vendor}>{g.vendor}（{g.models.length}）</option>)}</select></label>
       <label>模型<select aria-label="创作模型" value={chosen?.id||''} disabled={!candidates.length} onChange={e=>{const m=candidates.find(v=>v.id===e.target.value);if(m)chooseModel(m);else{setSelected('');setOptions(emptyOptions)}}}><option value="">选择模型</option>{candidates.map(m=><option key={m.id} value={m.id}>{m.label}{!m.invokable?' · 未授权':''}</option>)}</select></label></div>}
      {chosen?<div className="kc-wc-selected"><b>{chosen.label}</b><Badge model={chosen}/><p>{chosen.description||'目录没有提供模型简介。'}</p><small>{capLabel(chosen)}</small><WebModelSpecifications model={{...chosen,observedQuote:undefined}}/></div>:<p className="kc-wc-empty-note">{authorizedCatalog?'请先核对独立目录授权，再选择获准原组和具体模型。已核对规格仅用于本机草稿及只读报价。':groups.length?'先选择厂商和模型。':'目录没有此类型的模型，当前不可创建此类任务。'}</p>}
      <div className="kc-wc-step"><span>02</span><div><h3>描述你的创意</h3><small>提示词会进入待确认草稿，不会立刻生成。</small></div></div>
      {prefillNotice&&<p className="kc-wc-prefill-note" role="status">{prefillNotice}</p>}
      {pendingPrefill&&<section className="kc-wc-prefill" aria-label="外部提示词冲突"><h4>是否替换当前提示词？</h4><p>来自其他工坊的可编辑草稿。选择之前，这里的已有内容不会改变。</p><pre aria-label="传入提示词预览">{pendingPrefill.text}</pre><div><button type="button" className="kc-wc-primary" onClick={()=>{setPrompt(pendingPrefill.text);setReferences([]);setPendingPrefill(undefined);setPrefillNotice('已替换为外部草稿，仍可继续编辑；未发送请求。')}}>替换当前提示词</button><button type="button" className="kc-wc-secondary" onClick={()=>{setPendingPrefill(undefined);setPrefillNotice('已保留当前提示词，外部草稿没有覆盖。')}}>保留当前提示词</button></div></section>}
      <label className="kc-wc-prompt"><span>创作提示词</span><textarea ref={promptEditor} aria-label="创作提示词" rows={4} value={prompt} maxLength={16000} placeholder={actualKind==='video'?'例如：清晨的工业厂房，镜头平稳向前，冷色调；保持主体一致。':actualKind==='image'?'例如：一张简约的科技产品形象海报，干净背景与专业光线。':'例如：为新产品写一份清楚的分段提纲。'} onChange={e=>{setPrompt(e.target.value);setNotice('')}}/><small>{prompt.length} / 16000</small></label>
      {onCanvasDraft&&<button type="button" disabled={!prompt.trim()||!!pendingPrefill} onClick={()=>{if((referenceNumbers(prompt).length||roleSlots.length)&&!window.confirm('只交接可编辑文字，素材编号会变为待重绑占位；图片、角色组合和首尾帧不会随行。需保留本机角色组合请先保存。继续？'))return;onCanvasDraft(prompt)}}>将当前文稿带到画布</button>}
      <WebPromptToolbar prompt={prompt} onPrompt={text=>{setPrompt(text);setNotice('')}} assets={assets} references={references} onReferences={setReferences} editor={promptEditor} onAssets={()=>onNavigate('assets')} preferredTemplate={(chosen?.kind||kind)==='video'?'video':(chosen?.kind||kind)==='text'?'writing':'visual'}/>
      <button type="button" className="kc-wc-secondary" aria-expanded={showRoleSlots} onClick={()=>setShowRoleSlots(v=>!v)}>参考素材角色装配{roleSlots.length?'（'+roleSlots.length+'）':''}</button>
      {showRoleSlots&&<Suspense fallback={<p role="status">正在打开本机角色装配…</p>}><WebReferenceSlotsDesk slots={roleSlots} onSlots={next=>{setRoleSlots(next);setNotice('')}} works={imageWorks} limits={chosen?.inputLimits} existingReferenceCount={references.length}/></Suspense>}
      {chosen?.evidence==='demo'&&<p className="kc-wc-empty-note">本机生成流程演示最多 2000 字；长稿仍可完整编辑并保留，不会截断。</p>}
      <div className="kc-wc-step"><span>03</span><div><h3>确认输出规格</h3><small>仅列出该模型当前目录明示的规格，不创造缺失参数。</small></div></div>
      {authorizedCatalog?(site.quotePanel||<p className="kc-wc-empty-note">读取所选模型的视频规格后，可按授权查询其分组售价。</p>):chosen?<div className="kc-wc-parameters">
       {chosen.ratios.length>0&&<label>画面比例<select aria-label="画面比例" value={chosen.ratios.includes(opts.ratio)?opts.ratio:''} onChange={e=>patchOpt('ratio',e.target.value)}><option value="">请选择</option>{chosen.ratios.map(r=><option key={r}>{r}</option>)}</select></label>}
       {chosen.durations.length>0&&<label>片长（秒）<select aria-label="片长" value={chosen.durations.includes(Number(opts.seconds))?opts.seconds:''} onChange={e=>patchOpt('seconds',e.target.value)}><option value="">请选择</option>{chosen.durations.map(d=><option key={d} value={d}>{d} 秒</option>)}</select></label>}
       {chosen.resolutions.length>0&&<label>分辨率<select aria-label="分辨率" value={chosen.resolutions.includes(opts.resolution)?opts.resolution:''} onChange={e=>patchOpt('resolution',e.target.value)}><option value="">请选择</option>{chosen.resolutions.map(r=><option key={r}>{r}</option>)}</select></label>}
       {!chosen.ratios.length&&!chosen.durations.length&&!chosen.resolutions.length&&<p className="kc-wc-empty-note">目录未暴露可选输出参数；不会猜测或提交空规格。</p>}
      </div>:<p className="kc-wc-empty-note">选择模型后展示真实可选参数。</p>}
      {authorizedCatalog&&<WebMediaPreflight context={site.preflightContext} prompt={prompt} referenceCount={references.length+roleSlots.length} pendingPrefill={!!pendingPrefill} onOpenTasks={()=>onNavigate('tasks')}/>}
      <footer className="kc-wc-footer"><div><small>参考金额 · 最终以确认页为准</small><strong>{authorizedCatalog?'仅支持只读报价':estimate??'报价待确认'}</strong>{chosen&&<small>{chosen.evidence==='demo'?'本机演示，不产生真实费用':modelPrice(chosen)||'当前目录未提供可核实价格'}</small>}</div><button type="button" className="kc-wc-primary" disabled={authorizedCatalog||!!draftError} onClick={review}>进入生成确认 <ArrowRight size={18}/></button></footer>
      {draftError&&<p className="kc-wc-empty-note">{authorizedCatalog?'当前没有生成授权。本页不发送提示词、不开单或扣费。':draftError}</p>}{notice&&<p role="status" className="kc-wc-note">{notice}</p>}
     </section>
     <aside className="kc-wc-steps"><div className="kc-wc-guide"><div className="kc-wc-guide-mark"><SquaresFour size={24}/></div><h3>从想法到交付</h3><p>每次创作都先经过明确确认，再查看自己的任务和素材。</p><ol>
      <li><span>1</span><div><b>写好提示词</b><small>主体、构图、动作、风格</small></div></li>
      <li><span>2</span><div><b>确定规格和费用</b><small>依据当前授权模型与报价</small></div></li>
      <li><span>3</span><div><b>进入确认与任务记录</b><small>确认后再由正式入口执行</small></div></li>
     </ol><button type="button" className="kc-wc-secondary" onClick={()=>onNavigate('tasks')}>查看创作记录 <ArrowRight size={15}/></button></div><div className="kc-wc-guide kc-wc-compact"><CheckCircle size={22}/><b>不自动发送请求</b><p>模型、报价、授权缺失时不会冒充实时信息；演示目录只用于本地流程。</p></div></aside>
    </div>
   </>:<>
    <header className="kc-wc-title"><div><small>MODEL EXPLORER</small><h2>模型广场</h2><p>搜索、收藏和比较当前目录中的模型，选定后回填创作。</p></div><button type="button" className="kc-wc-secondary" onClick={()=>setMode('create')}>返回创作台 <ArrowRight size={17}/></button></header>
    {authorizedCatalog&&<div ref={quoteAnchor} className="kc-wc-market-reads">{site.controls}{site.quotePanel}</div>}
    <div className="kc-wc-filter">
     <label className="kc-wc-search"><MagnifyingGlass size={20}/><input aria-label="搜索模型" value={filters.query} placeholder="搜索名称、系列或能力" onChange={e=>patchFilter({query:e.target.value})}/></label>
     <div className="kc-wc-filter-tabs" aria-label="模型类型">{(authorizedCatalog?allMarketKinds:allMarketKinds.filter(k=>k!=='unknown')).map(k=><button type="button" key={k} aria-pressed={filters.kind===k} onClick={()=>patchFilter({kind:k,vendor:'',groupId:undefined})}>{k==='all'?'全部':kindNames[k]}</button>)}</div>
     <div className="kc-wc-filter-fields">{authorizedCatalog?<label>已读授权分组<select aria-label="筛选厂商" value={filters.groupId||''} onChange={e=>patchFilter({groupId:Number(e.target.value)||undefined,vendor:''})}><option value="">全部已读分组</option>{authGroups.map(([id,name])=><option key={id} value={id}>{name} · #{id}</option>)}</select></label>:<label>厂商 / 系列<select aria-label="筛选厂商" value={filters.vendor} onChange={e=>patchFilter({vendor:e.target.value})}><option value="">全部厂商</option>{vendors.map(g=><option key={g.vendor}>{g.vendor}</option>)}</select></label>}
      <label>排序<select aria-label="模型排序" value={filters.sort} onChange={e=>patchFilter({sort:e.target.value as ModelFilter['sort']})}><option value="catalog">目录顺序</option><option value="name">名称</option><option value="vendor">厂商</option><option value="authorized">{authorizedCatalog?'已核对规格优先':'已授权优先'}</option></select></label>
      <label className="kc-wc-check"><input type="checkbox" checked={filters.favoritesOnly} onChange={e=>patchFilter({favoritesOnly:e.target.checked})}/>只看收藏</label>{authorizedCatalog?<label className="kc-wc-check"><input type="checkbox" checked={!!filters.verifiedOnly} onChange={e=>patchFilter({verifiedOnly:e.target.checked})}/>仅已核对规格</label>:<label className="kc-wc-check"><input type="checkbox" checked={filters.availableOnly} onChange={e=>patchFilter({availableOnly:e.target.checked})}/>可进入确认</label>}
      <label>参考能力<select aria-label="筛选参考能力" value={filters.referenceFilter||'all'} onChange={e=>patchFilter({referenceFilter:e.target.value as ModelFilter['referenceFilter']})}><option value="all">不限</option><option value="known">目录明确提供</option><option value="start">明示支持首帧</option><option value="end">明示支持尾帧</option></select></label>
      <div className="kc-wc-layout-buttons" aria-label="展示方式"><button aria-label="卡片模式" type="button" aria-pressed={layout==='cards'} onClick={()=>setLayout('cards')}><SquaresFour size={19}/></button><button aria-label="列表模式" type="button" aria-pressed={layout==='list'} onClick={()=>setLayout('list')}><ListBullets size={19}/></button></div>
     </div>
    </div>
    <div className="kc-wc-count"><b>{visible.length} 个模型</b><span>{demoCount>0?models.length+' 个目录条目（含 '+demoCount+' 个本机演示）':models.length+' 个本会话已读模型条目'}</span></div>
    {<p className="kc-wc-disclaimer">{demoCount?'演示项为本机示例，不代表真实模型可用性或站点价格。':'不同分组同名模型分别核对；未读取的输入能力、厂商、报价留空。报价仅本次会话的指定规格快照，需重新查价才能确认。'} 目录未提供有效近12小时性能样本，不生成虚构数字。</p>}
    {!visible.length?<div className="kc-wc-no-models"><Stack size={34}/><h3>{models.length?'没有匹配的模型':authorizedCatalog?catalogEmpty.title:'尚未获得模型目录'}</h3><p>{models.length?'调整搜索词、类型和收藏筛选后重试。':authorizedCatalog?catalogEmpty.detail:'等待本机演示目录。'}</p>{models.length>0&&<button type="button" className="kc-wc-secondary" onClick={()=>{setFilters(defaultFilters);setMarketPage(0)}}>清除筛选</button>}</div>:<div className={'kc-wc-model-grid'+(layout==='list'?' is-list':'')}>
     {pageRows.map(m=>{const I=kindIcon[m.kind],fav=favorites.has(m.id),compare=compared.includes(m.id);return <article key={m.id} className="kc-wc-model-card" aria-label={m.label+' · '+m.vendor} data-model-row-id={m.id}>
      <div className="kc-wc-model-top"><div className={'kc-wc-model-icon kind-'+m.kind}><I size={25}/></div><Badge model={m}/><button type="button" className="kc-wc-star" aria-label={(fav?'取消收藏 ':'收藏 ')+m.label+(m.groupId?' · '+m.vendor:'')} aria-pressed={fav} onClick={()=>toggleFavorite(m.id)}><Star size={21} weight={fav?'fill':'regular'}/></button></div>
      <div className="kc-wc-model-heading"><h3>{m.label}</h3><small>{m.vendor} · {kindNames[m.kind]}创作</small></div>
      <p className="kc-wc-description">{m.description||'目录未提供简介。'}</p>
      <div className="kc-wc-tags">{m.capability?.slice(0,4).map(c=><span key={c}>{c}</span>)}</div>
      <WebModelSpecifications model={m}/>
      <div className="kc-wc-model-actions">{authorizedCatalog&&<button type="button" className="kc-wc-secondary" disabled={!site.canReadSpec&&!m.specObservedAt} onClick={()=>inspectModel(m)}>{m.specObservedAt?'查看规格及报价':'读取规格'}</button>}<button type="button" className="kc-wc-secondary" aria-pressed={compare} disabled={!compare&&comparison.length>=3} onClick={()=>toggleCompared(m.id)}>{compare?'已加入对比':'加入对比'}</button><button type="button" className="kc-wc-primary" onClick={()=>chooseModel(m)}>{m.invokable?'使用模型':'查看参数'} <ArrowRight size={14}/></button></div>
     </article>})}
    </div>}
    {pageCount>1&&<div className="kc-wc-market-pages" aria-label="模型目录分页"><button type="button" disabled={!safePage} onClick={()=>setMarketPage(safePage-1)}>上一页模型</button><span>第 {safePage+1} / {pageCount} 页 · {visible.length} 条</span><button type="button" disabled={safePage>=pageCount-1} onClick={()=>setMarketPage(safePage+1)}>下一页模型</button></div>}
    {!!comparison.length&&<section className="kc-wc-compare" aria-label="模型对比"><header><div><h3>规格对比 · {comparison.length}/3</h3><p>同名模型按授权分组区分；快照的原币、时长、分辨率、时间都可核对。不同规格或计费单位不可直接比价。切换到创作时重新确认。</p></div><button type="button" className="kc-wc-secondary" onClick={()=>setCompared([])}>清空对比</button></header><div className="kc-wc-compare-grid">{comparison.map(m=><article key={m.id}><h4>{m.label}</h4><small>{m.vendor}</small><WebModelSpecifications model={m} compare/>{authorizedCatalog&&<button type="button" className="kc-wc-secondary" disabled={!site.canReadSpec&&!m.specObservedAt} onClick={()=>inspectModel(m)}>核对规格与售价</button>}<button type="button" className="kc-wc-secondary" onClick={()=>chooseModel(m)}>带入创作</button><button type="button" className="kc-wc-secondary" onClick={()=>toggleCompared(m.id)}>移出对比</button></article>)}</div></section>}
   </>}
  </main>
  {imageWorkshop&&onSaveImageWork&&<Suspense fallback={<p role="status">正在打开本地图像后期…</p>}><WebImageWorkshop works={imageWorks} onSave={onSaveImageWork} onBind={bindEditedImage} onClose={()=>setImageWorkshop(false)}/></Suspense>}
 </section>
}
