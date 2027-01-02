import {useEffect,useMemo,useRef,useState} from 'react'
import type {GalleryEntry,GallerySource,GalleryFilters,GalleryOrder,Orientation} from './promptGalleryData'
import {filterGallery,galleryCategories,galleryValues,galleryKey,IMPORT_MAX_BYTES,normalizeGalleryEntries,
  mergeGallery,parseGalleryCsv,orderGallery,relatedGallery,promptVariables,renderPromptVariables,orientationOf} from './promptGalleryData'
import {loadGalleryLocal,saveGalleryImports,saveGalleryPreferences,EMPTY_GALLERY_PREFERENCES,toggleGalleryFavorite,recordGalleryRecent,type GalleryPreferences} from './promptGalleryStorage'
import {fetchPromptCatalogPage} from '../client/app/hostClient/catalogs'

const PAGE_SIZE=30
const GALLERY_FILES=[
  ['catalog.csv','全量轻量目录 · 27,036 条（仅元数据）'],
  ['works.json','精选原库全文 · 7,564 条'],
  ...(['architecture','product','poster','illustration','anime','game','styles','portrait','snapshot','vehicle','other'] as const).map((v,i)=>['by-category/'+v+'.json',['建筑空间','产品电商','海报设计','插画艺术','动漫','游戏','画风图鉴','人像','随手拍','车辆机械','其他'][i]]),
  ...[1,2,3,4].map(i=>['opennana/part-'+i+'.json','OpenNana 扩展全文分片 '+i])
] as const
const galleryRoot='https://raw.githubusercontent.com/lukaizj/prompt-gallery/main/data'
const labels:Record<GallerySource,string>={prompts:'原版通用提示词','gpt-image-2':'GPT-Image-2 案例','prompt-gallery':'Prompt Gallery 导入'}
const orientationLabels:Record<Orientation,string>={all:'全部画幅',landscape:'横图',portrait:'竖图',square:'方图',unknown:'未知'}
type CatalogWindow=Window&{__studioPromptCatalog?:{prompts:GalleryEntry[];'gpt-image-2':GalleryEntry[]}}
let libraryPromise:Promise<NonNullable<CatalogWindow['__studioPromptCatalog']>>|undefined
let importedSession:GalleryEntry[]=[]
let prefsSession:GalleryPreferences=EMPTY_GALLERY_PREFERENCES
const hostPromises=new Map<string,Promise<GalleryEntry[]>>()
function loadLocalCatalog(){
  if(libraryPromise)return libraryPromise
  libraryPromise=new Promise((resolve,reject)=>{
    const w=window as CatalogWindow
    if(w.__studioPromptCatalog){resolve(w.__studioPromptCatalog);return}
    const script=document.createElement('script')
    script.src='./assets/studio-prompts.js';script.async=true
    script.onload=()=>{if(w.__studioPromptCatalog)resolve(w.__studioPromptCatalog);else reject(Error('本地提示词目录无效'));script.remove()}
    script.onerror=()=>{script.remove();reject(Error('无法加载本地提示词目录'))}
    document.head.appendChild(script)
  })
  libraryPromise.catch(()=>{libraryPromise=undefined});return libraryPromise
}
function loadHostCatalog(source:'prompts'|'gpt-image-2'){
  const old=hostPromises.get(source);if(old)return old
  // All original text comes from the existing local Host, in its native pages.
  // Fetch only once when entering a source; no external network or credentials.
  const pending=(async()=>{
    let offset=0,total=1,all:GalleryEntry[]=[]
    while(offset<total){
      const r=await fetchPromptCatalogPage({collection:source,offset,limit:100})
      if(r.total>4000)throw Error('原版目录超出本地筛选容量，请通过原版工作台浏览。')
      total=r.total
      if(!r.items.length&&offset<total)throw Error('原版目录分页中断。')
      all.push(...normalizeGalleryEntries(r.items,source).entries)
      offset+=r.items.length
    }
    return all
  })().catch(e=>{hostPromises.delete(source);throw e})
  hostPromises.set(source,pending);return pending
}
function readDataUrl(file:Blob):Promise<string>{
  return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=()=>reject(Error('无法读取文件'));r.readAsDataURL(file)})
}
async function localPreview(file:File):Promise<string>{
  if(file.size>8*1024*1024)throw Error('本地预览仅支持 8 MB 以内图像。')
  const a=new Uint8Array(await file.slice(0,12).arrayBuffer())
  const png=a[0]===137&&a[1]===80&&a[2]===78&&a[3]===71&&a[4]===13&&a[5]===10&&a[6]===26&&a[7]===10
  const jpg=a[0]===255&&a[1]===216&&a[2]===255
  const webp=a[0]===82&&a[1]===73&&a[2]===70&&a[3]===70&&a[8]===87&&a[9]===69&&a[10]===66&&a[11]===80
  if(!png&&!jpg&&!webp)throw Error('请选择有合法 PNG/JPEG/WebP 文件头的本地图像。')
  return readDataUrl(new Blob([file],{type:png?'image/png':jpg?'image/jpeg':'image/webp'}))
}
async function exportText(value:string){
  const uri=await readDataUrl(new Blob([value],{type:'text/plain'}))
  const android=(window as Window&{StudioAndroid?:{save:(s:string)=>void}}).StudioAndroid
  if(android){android.save(uri);return}
  const a=document.createElement('a');a.href=uri;a.download='Kejicode-Prompts-'+Date.now()+'.txt';a.click()
}
const cellStyle={flex:'1 1 155px',minWidth:0}
const rowStyle={display:'flex',flexWrap:'wrap' as const,gap:10,alignItems:'end'}
const panelStyle={padding:12,border:'1px solid var(--line)',borderRadius:10,marginBottom:12,overflowWrap:'anywhere' as const}
export function PromptGallery({onApply,onClose,hostCatalog=false}:{onApply:(prompt:string)=>void;onClose:()=>void;hostCatalog?:boolean}){
  const [source,setSource]=useState<GallerySource>('prompts')
  const [query,setQuery]=useState(''),[filters,setFilters]=useState<GalleryFilters>({})
  const [page,setPage]=useState(0),[order,setOrder]=useState<GalleryOrder>('sequence'),[seed,setSeed]=useState(1)
  const [view,setView]=useState<'all'|'favorite'|'recent'>('all')
  const [catalog,setCatalog]=useState<GalleryEntry[]>([]),[external,setExternal]=useState<GalleryEntry[]>(()=>importedSession)
  const [prefs,setPrefs]=useState<GalleryPreferences>(()=>prefsSession)
  const [storageReady,setStorageReady]=useState(false),[storageAvailable,setStorageAvailable]=useState(false),[storageWarning,setStorageWarning]=useState('')
  const [loading,setLoading]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [importing,setImporting]=useState(false),[importOpen,setImportOpen]=useState(true),[confirmClear,setConfirmClear]=useState(false)
  const [downloadFile,setDownloadFile]=useState('by-category/architecture.json')
  const downloadUrl=galleryRoot+'/'+downloadFile
  const [selected,setSelected]=useState<GalleryEntry>(),[editor,setEditor]=useState(''),[version,setVersion]=useState(0)
  const [variableValues,setVariableValues]=useState<Record<string,string>>({}),[preview,setPreview]=useState('')
  const [randomHistory,setRandomHistory]=useState<string[]>([]),[historyPos,setHistoryPos]=useState(-1)
  const searchRef=useRef<HTMLInputElement>(null)
  useEffect(()=>{
    function focusSearch(e:KeyboardEvent){
      if(e.key!=='/'||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||e.defaultPrevented)return
      if(e.target instanceof HTMLElement&&(e.target.isContentEditable||e.target.closest('input,select,textarea,[role="textbox"]')))return
      if(!searchRef.current?.getClientRects().length)return
      e.preventDefault();searchRef.current.focus()
    }
    window.addEventListener('keydown',focusSearch)
    return ()=>window.removeEventListener('keydown',focusSearch)
  },[])
  const editorRef=useRef<HTMLTextAreaElement>(null),detailRef=useRef<HTMLElement>(null),lastPrefs=useRef(prefsSession),previewRequest=useRef(0)
  const alive=useRef(true)
  useEffect(()=>{
    alive.current=true
    void loadGalleryLocal().then(r=>{
      if(!alive.current)return
      importedSession=mergeGallery(r.entries,importedSession);setExternal(importedSession)
      prefsSession=r.preferences;lastPrefs.current=r.preferences;setPrefs(r.preferences);setStorageAvailable(true)
    }).catch(()=>{if(alive.current)setStorageWarning('本地持久化不可用，导入及收藏将在本次应用会话保留。')})
      .finally(()=>{if(alive.current)setStorageReady(true)})
    return()=>{alive.current=false}
  },[])
  function preferences(next:GalleryPreferences){
    prefsSession=next;lastPrefs.current=next;setPrefs(next)
    if(storageAvailable)saveGalleryPreferences(next).catch(()=>setStorageWarning('本地收藏/历史保存失败，会话内仍可使用。'))
  }
  function choose(next:GallerySource){
    setSource(next);setQuery('');setFilters({});setPage(0);setSelected(undefined);setEditor('');setPreview('')
    setView('all');setError('');setCatalog([]);setRandomHistory([]);setHistoryPos(-1)
  }
  useEffect(()=>{
    if(source==='prompt-gallery'){setLoading(false);return}
    let active=true;setLoading(true);setError('')
    const task=async()=>{
      try{const list=hostCatalog?await loadHostCatalog(source):(await loadLocalCatalog())[source];if(active)setCatalog(list)}
      catch(cause){if(active)setError(cause instanceof Error?cause.message:'无法读取提示词')}
      finally{if(active)setLoading(false)}
    }
    void task();return()=>{active=false}
  },[source,hostCatalog])
  const local=source==='prompt-gallery'?external:catalog
  const favorites=useMemo(()=>new Set(prefs.favorites),[prefs.favorites])
  const favoriteCount=useMemo(()=>local.filter(e=>favorites.has(galleryKey(e))).length,[local,favorites])
  const recentMap=useMemo(()=>new Map(prefs.recent.map((k,i)=>[k,i])),[prefs.recent])
  const visible=useMemo(()=>{
    const filtered=filterGallery(local,query,filters).filter(e=>view==='all'||(view==='favorite'?favorites.has(galleryKey(e)):recentMap.has(galleryKey(e))))
    return view==='recent'?filtered.sort((a,b)=>recentMap.get(galleryKey(a))!-recentMap.get(galleryKey(b))!):orderGallery(filtered,order,seed)
  },[local,query,filters,view,favorites,recentMap,order,seed])
  const categories=useMemo(()=>galleryCategories(local),[local])
  const subcategories=useMemo(()=>galleryValues(local.filter(e=>!filters.category||e.category===filters.category),'subcategory'),[local,filters.category])
  const models=useMemo(()=>galleryValues(local,'model'),[local])
  const origins=useMemo(()=>galleryValues(local,'origin'),[local])
  const count=Math.max(1,Math.ceil(visible.length/PAGE_SIZE)),safePage=Math.min(page,count-1)
  const rows=visible.slice(safePage*PAGE_SIZE,(safePage+1)*PAGE_SIZE)
  const selectedPrompt=selected?.prompts[version]??''
  const variables=useMemo(()=>promptVariables(selectedPrompt),[selectedPrompt])
  const related=useMemo(()=>selected?relatedGallery(local,selected):[],[local,selected])
  function pickVersion(entry:GalleryEntry,i:number){
    setVersion(i);const prompt=entry.prompts[i]||''
    setVariableValues(Object.fromEntries(promptVariables(prompt).map(v=>[v.name,v.defaultValue])))
    setEditor(renderPromptVariables(prompt))
  }
  function select(entry:GalleryEntry){previewRequest.current++;setSelected(entry);pickVersion(entry,0);setPreview('');setNotice('');window.requestAnimationFrame(()=>detailRef.current?.scrollIntoView({block:'nearest'}))}
  function setFilter(key:keyof GalleryFilters,value:string){
    setFilters(old=>({...old,[key]:value,...(key==='category'?{subcategory:''}:{})}));setPage(0)
  }
  function toggleFavorite(entry:GalleryEntry){preferences(toggleGalleryFavorite(lastPrefs.current,galleryKey(entry)))}
  function randomOne(){
    if(!visible.length)return
    const entry=visible[Math.floor(Math.random()*visible.length)]
    const history=[...randomHistory.slice(0,historyPos+1),galleryKey(entry)].slice(-30)
    setRandomHistory(history);setHistoryPos(history.length-1);select(entry)
  }
  function rewind(step:number){
    const p=historyPos+step;if(p<0||p>=randomHistory.length)return
    const entry=local.find(e=>galleryKey(e)===randomHistory[p]);if(entry){setHistoryPos(p);select(entry)}
  }
  async function importFiles(files:File[],online=false){
    if((!online&&!files.length)||importing)return
    setNotice('');setImporting(true)
    try{
      if(online){
        if(!GALLERY_FILES.some(([path])=>path===downloadFile))throw Error('无效分类')
        setNotice('正在读取官方文字目录…')
        const response=await fetch(downloadUrl,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(90000)})
        if(!response.ok||!response.body)throw Error('目录下载失败 HTTP '+response.status)
        const reader=response.body.getReader(),parts:BlobPart[]=[]
        let bytes=0
        while(true){
          const {done,value}=await reader.read()
          if(done)break
          bytes+=value.byteLength
          if(bytes>IMPORT_MAX_BYTES){await reader.cancel();throw Error('目录超过 24 MB，请按分类导入')}
          parts.push(new Uint8Array(value))
        }
        files=[new File(parts,downloadFile.split('/').pop()!)]
      }
      let next=external,added=0,skipped=0,success=0,failed=0
      for(const file of files){
        try{
          if(file.size>IMPORT_MAX_BYTES)throw Error('文件超出 24 MB 限制。')
          const text=await file.text()
          const result=/\.csv$/i.test(file.name)?parseGalleryCsv(text):normalizeGalleryEntries(JSON.parse(text),'prompt-gallery')
          if(!result.entries.length)throw Error('未找到有效记录。')
          next=mergeGallery(next,result.entries);added+=result.entries.length;skipped+=result.skipped;success++
        }catch{failed++}
      }
      if(!success)throw Error('导入失败：请选择 24 MB 以内且符合官方结构的 JSON/CSV；合并目录最多 30,000 条。')
      importedSession=next;setExternal(next);choose('prompt-gallery')
      setNotice(`合并 ${success} 个文件 · 处理 ${added} 条 · 现有 ${next.length} 条（去重后）· 跳过 ${skipped} 条${failed?' · '+failed+' 个文件未导入':''}。`)
      if(storageAvailable)await saveGalleryImports(next).catch(()=>setStorageWarning('目录保存在本次会话，写入磁盘失败。'))
    }catch(cause){setNotice(cause instanceof Error?cause.message:'导入失败')}
    finally{setImporting(false)}
  }
  async function clearImports(){
    setConfirmClear(false);importedSession=[];setExternal([]);setSelected(undefined);setPreview('');setPage(0)
    const next={favorites:lastPrefs.current.favorites.filter(k=>!k.startsWith('prompt-gallery:')),recent:lastPrefs.current.recent.filter(k=>!k.startsWith('prompt-gallery:'))}
    preferences(next)
    if(storageAvailable)await saveGalleryImports([]).catch(()=>setStorageWarning('清除本地缓存失败；本会话目录已清空。'))
    setNotice('已清空当前导入目录及对应收藏/历史。')
  }
  async function copy(){
    try{await navigator.clipboard.writeText(editor);setNotice('提示词已复制。')}
    catch{editorRef.current?.focus();editorRef.current?.select();try{if(document.execCommand('copy')){setNotice('提示词已复制。');return}}catch{}setNotice('已选中提示词，请使用系统复制命令。')}
  }
  async function saveText(value:string){
    try{await exportText(value);setNotice('已请求保存 TXT。')}catch{setNotice('无法保存 TXT，请复制提示词。')}
  }
  const missing=source==='prompt-gallery'?external.filter(e=>e.metadataOnly).length:0
  return <div className="ks-paper ks-gallery" role="region" aria-label="提示词库" style={{maxWidth:1200,width:'100%',boxSizing:'border-box'}}>
    <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12}}>
      <div><h2>灵感工作台 · 提示词库</h2><small>分类发现、变量编辑、收藏与本地导入；不会自动生成或扣费。</small></div><button type="button" onClick={onClose}>关闭</button>
    </header>
    <div role="group" aria-label="提示词来源" style={{...rowStyle,margin:'14px 0'}}>
      {(['prompts','gpt-image-2','prompt-gallery'] as const).map(s=><button key={s} type="button" aria-pressed={s===source} className={s===source?'sel':''} onClick={()=>choose(s)}>{hostCatalog||s==='prompt-gallery'?labels[s]:s==='prompts'?'Studio 创作示例':'Studio 视觉示例'}</button>)}
    </div>
    {storageWarning&&<p role="alert">{storageWarning}</p>}
    {source==='prompt-gallery'&&<section style={panelStyle}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><strong>第三方文字目录 · {external.length} 条 / {missing} 条尚无全文</strong><button type="button" onClick={()=>setImportOpen(v=>!v)}>{importOpen?'收起导入':'导入更多'}</button></div>
      {importOpen&&<>
        <p>来源：lukaizj/prompt-gallery。官方目录 27,036 条包括 7,564 条精选原库与 19,472 条扩展库。CSV 只有目录元数据，补充匹配的 JSON 全文后方可使用。图片、提示词和元数据来自收集整理，商用/再分发须核验相关权利。本应用不自动联网，不打包第三方图片。</p>
        <div style={rowStyle}><label style={{flex:'1 1 260px'}}>官方分类下载<select value={downloadFile} onChange={e=>setDownloadFile(e.currentTarget.value)}>{GALLERY_FILES.map(([file,label])=><option key={file} value={file}>{label}</option>)}</select></label>
        <button type="button" disabled={!storageReady||importing} onClick={()=>void importFiles([],true)}>在线导入所选目录</button>
        <a href={downloadUrl} target="_blank" rel="noopener noreferrer" download>打开官方下载地址</a></div>
        <input aria-label="官方 JSON 下载地址" readOnly value={downloadUrl} onFocus={e=>e.currentTarget.select()}/>
        <small>客户端如禁止外部打开，可复制地址到浏览器后保存。完整目录可以先导入 CSV，再分批导入 4 个扩展 JSON 与精选全文。</small>
        <label>选择本地 JSON 或 CSV<input type="file" multiple accept=".json,.csv,application/json,text/csv,text/plain" disabled={!storageReady||importing} onChange={e=>{void importFiles(Array.from(e.currentTarget.files??[]));e.currentTarget.value=''}}/></label>
        <p><small>{importing?'正在解析和合并…':storageAvailable?'导入仅保存在本设备当前浏览器的数据区，不上传。':'导入仅保留当前应用会话。'}</small></p>
        {external.length>0&&<div style={rowStyle}>{!confirmClear?<button type="button" disabled={importing} onClick={()=>setConfirmClear(true)}>清空导入</button>:<><span>这将清除本地第三方目录及对应收藏、历史。</span><button type="button" onClick={()=>void clearImports()}>确认清空</button><button type="button" onClick={()=>setConfirmClear(false)}>取消</button></>}</div>}
      </>}
    </section>}
    <section style={panelStyle}>
      <div className="ks-gallery-filters" style={rowStyle}><label style={{flex:'2 1 260px'}}>搜索（/）<input ref={searchRef} type="search" value={query} placeholder="标题、分类、模型、全文；支持常用中英同义词" onChange={e=>{setQuery(e.currentTarget.value);setPage(0)}}/></label>
      <label style={cellStyle}>分类<select value={filters.category||''} onChange={e=>setFilter('category',e.currentTarget.value)}><option value="">全部分类</option>{categories.map(v=><option key={v}>{v}</option>)}</select></label>
      <label style={cellStyle}>子类<select value={filters.subcategory||''} onChange={e=>setFilter('subcategory',e.currentTarget.value)}><option value="">全部子类</option>{subcategories.map(v=><option key={v}>{v}</option>)}</select></label>
      <label style={cellStyle}>适用模型<select value={filters.model||''} onChange={e=>setFilter('model',e.currentTarget.value)}><option value="">全部模型</option>{models.map(v=><option key={v}>{v}</option>)}</select></label>
      <label style={cellStyle}>画幅<select value={filters.orientation||'all'} onChange={e=>setFilter('orientation',e.currentTarget.value)}>{Object.entries(orientationLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      {origins.length>0&&<label style={cellStyle}>原始来源<select value={filters.origin||''} onChange={e=>setFilter('origin',e.currentTarget.value)}><option value="">全部来源</option>{origins.map(v=><option key={v}>{v}</option>)}</select></label>}
      <label style={cellStyle}>排序<select value={order} onChange={e=>{setOrder(e.currentTarget.value as GalleryOrder);setPage(0)}}><option value="sequence">收录顺序</option><option value="popular">热度</option><option value="newest">最新</option><option value="random">随机漫游</option></select></label>
      <button type="button" onClick={()=>{setQuery('');setFilters({});setOrder('sequence');setView('all');setPage(0)}}>重置筛选</button></div>
      <div role="group" aria-label="收藏和浏览模式" style={{...rowStyle,marginTop:12}}>
        {(['all','favorite','recent'] as const).map(v=><button key={v} aria-pressed={v===view} type="button" onClick={()=>{setView(v);setPage(0)}}>{v==='all'?'全部':v==='favorite'?`收藏 ${favoriteCount}`:'最近使用'}</button>)}
        <button type="button" disabled={!visible.length} onClick={()=>{setOrder('random');setSeed(n=>n+1);setPage(0)}}>换一批</button>
        <button type="button" disabled={!visible.length} onClick={randomOne}>随机抽取</button>
        <button type="button" disabled={historyPos<=0} onClick={()=>rewind(-1)}>回看抽取</button>
        <button type="button" disabled={historyPos>=randomHistory.length-1||historyPos<0} onClick={()=>rewind(1)}>下一次抽取</button>
        <button type="button" disabled={!favoriteCount} onClick={()=>void saveText(local.filter(e=>favorites.has(galleryKey(e))).map(e=>e.title+'\n'+e.prompts.join('\n\n')).join('\n\n---\n\n'))}>导出当前来源收藏 TXT</button>
      </div>
    </section>
    {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
    <p role="status">{loading?'正在加载…':`共 ${visible.length} 条 · 第 ${safePage+1}/${count} 页`}</p>
    {!loading&&!rows.length&&<p>未找到提示词{source==='prompt-gallery'?'，可先选择官方文件。':'，试试其他搜索关键词。'}</p>}
    <ul className="ks-gallery-cards" style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(216px,100%),1fr))',gap:10,padding:0,listStyle:'none'}}>
      {rows.map(entry=><li key={galleryKey(entry)} style={{border:'1px solid var(--line)',borderRadius:12,padding:10,minWidth:0,display:'flex',flexDirection:'column'}}>
        <button className="ks-gallery-card-main" type="button" style={{width:'100%',textAlign:'left',whiteSpace:'normal',flex:'1',padding:4,overflowWrap:'anywhere'}} onClick={()=>select(entry)}>
          <small>{entry.category}{entry.subcategory?' / '+entry.subcategory:''}</small><br/><strong>{entry.title}</strong>
          <div style={{marginTop:8,display:'-webkit-box',WebkitLineClamp:3,WebkitBoxOrient:'vertical',overflow:'hidden'}}>{entry.metadataOnly?'仅目录，尚未导入匹配全文':entry.prompts[0]}</div>
          <small>{[entry.model,entry.width&&entry.height?entry.width+'×'+entry.height:undefined,entry.likes!==undefined?'热度 '+entry.likes:undefined].filter(Boolean).join(' · ')}</small>
        </button>
        <button type="button" style={{marginTop:5}} aria-label={favorites.has(galleryKey(entry))?'取消收藏 '+entry.title:'收藏 '+entry.title} aria-pressed={favorites.has(galleryKey(entry))} disabled={!storageReady} onClick={()=>toggleFavorite(entry)}>{favorites.has(galleryKey(entry))?'★ 已收藏':'☆ 收藏'}</button>
      </li>)}
    </ul>
    <div style={{display:'flex',justifyContent:'center',gap:10}}><button type="button" disabled={safePage<=0||loading} onClick={()=>setPage(safePage-1)}>上一页</button><button type="button" disabled={safePage+1>=count||loading} onClick={()=>setPage(safePage+1)}>下一页</button></div>
    {selected&&<section ref={detailRef} aria-label="提示词详情" style={{...panelStyle,marginTop:14}}>
      <div style={{display:'flex',justifyContent:'space-between',gap:10}}><h3>{selected.title}</h3><button type="button" onClick={()=>{previewRequest.current++;setSelected(undefined);setPreview('')}}>收起详情</button></div>
      <small>{labels[selected.source]} · {selected.category}{selected.subcategory?' / '+selected.subcategory:''}{selected.origin?' · '+selected.origin:''}{selected.width&&selected.height?' · '+orientationLabels[orientationOf(selected)]:''}</small>
      {selected.metadataOnly?<p>此记录来自 CSV，尚无提示词全文。导入同 ID 的精选 JSON 或扩展分片后即可使用。</p>:<>
        {selected.prompts.length>1&&<label>选择提示词版本<select value={version} onChange={e=>pickVersion(selected,Number(e.currentTarget.value))}>{selected.prompts.map((_,i)=><option key={i} value={i}>版本 {i+1}</option>)}</select></label>}
        {variables.length>0&&<div style={panelStyle}><strong>模板变量</strong><div style={rowStyle}>{variables.map(v=><label key={v.name} style={cellStyle}>{v.name}<input value={variableValues[v.name]??v.defaultValue} onChange={e=>{const value=e.currentTarget.value.slice(0,1000);setVariableValues(old=>({...old,[v.name]:value}))}}/></label>)}</div>
          <button type="button" onClick={()=>setEditor(renderPromptVariables(selectedPrompt,variableValues))}>应用变量到编辑区</button></div>}
        <label>预览与编辑<textarea ref={editorRef} aria-label="预览与编辑提示词" style={{width:'100%',minHeight:180,boxSizing:'border-box'}} value={editor} onChange={e=>setEditor(e.currentTarget.value)}/></label>
        <div style={rowStyle}><button className="ks-action" type="button" disabled={!editor.trim()||!storageReady} onClick={()=>{preferences(recordGalleryRecent(lastPrefs.current,galleryKey(selected)));onApply(editor)}}>使用此提示词</button>
          <button type="button" disabled={!editor.trim()} onClick={()=>void copy()}>复制提示词</button><button type="button" disabled={!editor.trim()} onClick={()=>void saveText(editor)}>保存 TXT</button></div>
      </>}
      <div style={{marginTop:12}}><label>本地安全预览（可选，不上传、不保存原图）<input type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(f){const generation=++previewRequest.current;void localPreview(f).then(uri=>{if(generation===previewRequest.current)setPreview(uri)}).catch(cause=>{if(generation===previewRequest.current)setNotice(String(cause))})}}}/></label>
        {preview&&<div><img src={preview} alt="用户选择的本地参考图" style={{maxWidth:'100%',maxHeight:320,objectFit:'contain'}}/><button type="button" onClick={()=>{previewRequest.current++;setPreview('')}}>移除预览</button></div>}
      </div>
      {related.length>0&&<div style={{marginTop:12}}><strong>同类灵感推荐</strong><div style={rowStyle}>{related.map(e=><button type="button" key={galleryKey(e)} onClick={()=>select(e)}>{e.title}</button>)}</div></div>}
    </section>}
  </div>
}
