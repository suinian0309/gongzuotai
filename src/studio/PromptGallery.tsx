import {useEffect, useMemo, useRef, useState} from 'react'
import type {GalleryEntry,GallerySource} from './promptGalleryData'
import {filterGallery,galleryCategories,IMPORT_MAX_BYTES,normalizeGalleryEntries,withPromptDefaults} from './promptGalleryData'
import {fetchPromptCatalogPage} from '../client/app/hostClient/catalogs'

const PAGE_SIZE=30
const GALLERY_FILES=[
  ['architecture','建筑空间'],['product','产品摄影'],['poster','海报'],['illustration','插画'],
  ['anime','动漫'],['game','游戏'],['styles','风格'],['portrait','人像'],
  ['snapshot','随拍'],['vehicle','载具'],['other','其他']
] as const
const galleryRoot='https://raw.githubusercontent.com/lukaizj/prompt-gallery/main/data'
let importedSession:GalleryEntry[]=[]

const labels:Record<GallerySource,string>={
  prompts:'原版通用提示词','gpt-image-2':'GPT-Image-2 案例','prompt-gallery':'Prompt Gallery 导入'
}
type CatalogWindow = Window & {__studioPromptCatalog?: {prompts:GalleryEntry[];'gpt-image-2':GalleryEntry[]}}
let libraryPromise:Promise<NonNullable<CatalogWindow['__studioPromptCatalog']>>|undefined
function loadLocalCatalog() {
  if (libraryPromise) return libraryPromise
  libraryPromise=new Promise((resolve,reject)=>{
    const w=window as CatalogWindow
    if(w.__studioPromptCatalog){resolve(w.__studioPromptCatalog);return}
    const script=document.createElement('script')
    script.src='./assets/studio-prompts.js'
    script.async=true
    script.onload=()=>{
      if(w.__studioPromptCatalog)resolve(w.__studioPromptCatalog)
      else reject(new Error('本地提示词目录无效'))
      script.remove()
    }
    script.onerror=()=>{script.remove();reject(new Error('无法加载本地提示词目录'))}
    document.head.appendChild(script)
  })
  libraryPromise.catch(()=>{libraryPromise=undefined})
  return libraryPromise
}

export function PromptGallery({onApply,onClose,hostCatalog=false}:{
  onApply:(prompt:string)=>void
  onClose:()=>void
  hostCatalog?:boolean
}){
  const [source,setSource]=useState<GallerySource>('prompts')
  const [query,setQuery]=useState(''),[category,setCategory]=useState(''),[page,setPage]=useState(0)
  const [catalog,setCatalog]=useState<GalleryEntry[]>([]),[external,setExternal]=useState<GalleryEntry[]>(()=>importedSession)
  const [serverEntries,setServerEntries]=useState<GalleryEntry[]>([]),[serverTotal,setServerTotal]=useState(0)
  const [serverCategories,setServerCategories]=useState<string[]>([])
  const [loading,setLoading]=useState(false),[error,setError]=useState('')
  const [importNotice,setImportNotice]=useState('')
  const [downloadCategory,setDownloadCategory]=useState('architecture')
  const downloadUrl=downloadCategory==='all'?galleryRoot+'/works.json':galleryRoot+'/by-category/'+downloadCategory+'.json'
  const [selected,setSelected]=useState<GalleryEntry>(),[editor,setEditor]=useState('')
  const request=useRef(0)
  // Reset selected prompt and all filters when changing providers.
  function choose(next:GallerySource){
    request.current++
    setSource(next);setQuery('');setCategory('');setPage(0);setSelected(undefined);setEditor('')
    setError('');setServerEntries([]);setServerCategories([]);setServerTotal(0)
  }
  useEffect(()=>{
    if(source==='prompt-gallery'){setLoading(false);return}
    const number=++request.current
    let timer:ReturnType<typeof setTimeout>|undefined
    setLoading(true);setError('')
    const task=async()=>{
      try {
        if(hostCatalog){
          const result=await fetchPromptCatalogPage({collection:source,q:query,
            category:source==='gpt-image-2'?category:undefined,offset:page*PAGE_SIZE,limit:PAGE_SIZE})
          if(number!==request.current)return
          const normalized=normalizeGalleryEntries(result.items,source).entries
          setServerEntries(normalized);setServerTotal(result.total)
          setServerCategories(result.categories.map(item=>item.label))
        } else{
          const local=await loadLocalCatalog()
          if(number===request.current)setCatalog(local[source])
        }
      }catch(cause){
        if(number===request.current)setError(cause instanceof Error?cause.message:'无法读取提示词')
      }finally{if(number===request.current)setLoading(false)}
    }
    timer=setTimeout(()=>{void task()},hostCatalog?180:0)
    return ()=>{clearTimeout(timer);request.current++}
  },[source,hostCatalog,query,category,page])
  const local=source==='prompt-gallery'?external:catalog
  const server=hostCatalog&&source!=='prompt-gallery'
  const filtered=useMemo(()=>server?serverEntries:filterGallery(local,query,category),[server,serverEntries,local,query,category])
  const categories=useMemo(()=>server?(source==='gpt-image-2'?serverCategories:[]):galleryCategories(local),[server,source,serverCategories,local])
  const total=server?serverTotal:filtered.length
  const rows=server?filtered:filtered.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE)
  const count=Math.max(1,Math.ceil(total/PAGE_SIZE))
  function select(entry:GalleryEntry){
    setSelected(entry);setEditor(withPromptDefaults(entry.prompts[0]||''))
  }
  async function importFile(file:File|undefined){
    if(!file)return
    setImportNotice('')
    if(file.size>IMPORT_MAX_BYTES){setImportNotice('文件过大，请选择不超过 24MB 的官方分类 JSON。');return}
    try {
      const result=normalizeGalleryEntries(JSON.parse(await file.text()),'prompt-gallery')
      if(!result.entries.length)throw new Error('未找到有效的标题及提示词。')
      importedSession=result.entries;setExternal(result.entries);choose('prompt-gallery')
      setImportNotice(`已载入 ${result.entries.length} 条提示词（跳过 ${result.skipped} 条无效、重复或超限记录）。本次应用会话内有效。`)
    }catch(cause){
      setImportNotice(cause instanceof Error?cause.message:'读取失败，请选择 JSON 文件。')
    }
  }
  return <div className="ks-paper" role="region" aria-label="提示词库" style={{maxWidth:1100,width:'100%',boxSizing:'border-box'}}>
    <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12}}>
      <div><h2>提示词库</h2><small>从原版案例或本地 Prompt Gallery 导入选择灵感；不会自动生成或扣费。</small></div>
      <button type="button" onClick={onClose}>关闭</button>
    </header>
    <div role="group" aria-label="提示词来源" style={{display:'flex',gap:8,flexWrap:'wrap',margin:'14px 0'}}>
      {(['prompts','gpt-image-2','prompt-gallery'] as const).map(s=>
        <button key={s} type="button" aria-pressed={s===source} className={s===source?'sel':''} onClick={()=>choose(s)}>{labels[s]}</button>)}
    </div>
    {source==='prompt-gallery'&&<div style={{padding:12,border:'1px solid var(--line)',borderRadius:8}}>
      <strong>导入第三方提示词（仅文字）</strong>
      <p>从 <span style={{overflowWrap:'anywhere'}}>https://github.com/lukaizj/prompt-gallery/tree/main/data/by-category</span> 下载所需分类 JSON 后选择文件。也可导入 data/works.json。来源：lukaizj/prompt-gallery。原仓库说明材料来自收集整理，商用或再分发前请自行核验相关权利；本应用不打包第三方图片，也不会自动联网。</p>
      <label>官方分类下载<select value={downloadCategory} onChange={e=>setDownloadCategory(e.currentTarget.value)}>
        {GALLERY_FILES.map(([value,label])=><option key={value} value={value}>{label}</option>)}
        <option value="all">完整文字目录 works.json</option>
      </select></label>
      <a href={downloadUrl} target="_blank" rel="noopener noreferrer" download style={{display:'inline-block',margin:'8px 0'}}>打开官方 JSON 下载地址</a>
      <input aria-label="官方 JSON 下载地址" readOnly value={downloadUrl} onFocus={e=>e.currentTarget.select()}/>
      <small>若客户端禁止打开外部浏览器，复制上方网址后在浏览器保存 JSON。</small>
      <label>选择本地 JSON
        <input type="file" accept=".json,application/json,text/plain" onChange={e=>{void importFile(e.currentTarget.files?.[0]);e.currentTarget.value=''}}/>
      </label>
      {importNotice&&<p role="status">{importNotice}</p>}
    </div>}
    <div style={{display:'flex',gap:12,flexWrap:'wrap',margin:'10px 0'}}>
      <label style={{flex:'1 1 240px'}}>搜索<input type="search" value={query} placeholder="标题、分类、模型、提示词内容" onChange={e=>{setQuery(e.currentTarget.value);setPage(0)}}/></label>
      <label style={{flex:'1 1 180px'}}>分类<select value={category} onChange={e=>{setCategory(e.currentTarget.value);setPage(0)}}><option value="">全部分类</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
    </div>
    {error&&<p role="alert">{error}</p>}
    <p role="status">{loading?'正在加载…':`共 ${total} 条 · 第 ${page+1}/${count} 页`}</p>
    {!loading&&!rows.length&&<p>未找到提示词{source==='prompt-gallery'?'，请先选择 JSON 文件。':'，试试其他搜索关键词。'}</p>}
    <ul style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(220px,100%),1fr))',gap:8,padding:0,listStyle:'none'}}>
      {rows.map(entry=><li key={entry.source+entry.id}>
        <button type="button" style={{display:'block',width:'100%',textAlign:'left',padding:12,border:'1px solid var(--line)',borderRadius:8,whiteSpace:'normal',height:'100%'}} onClick={()=>select(entry)}>
          <strong>{entry.title}</strong><br/><small>{entry.category}{entry.model?' · '+entry.model:''}</small>
          <div style={{marginTop:8,overflow:'hidden',display:'-webkit-box',WebkitLineClamp:3,WebkitBoxOrient:'vertical'}}>{entry.prompts[0]}</div>
        </button>
      </li>)}
    </ul>
    <div style={{display:'flex',justifyContent:'center',gap:10}}>
      <button type="button" disabled={page<=0||loading} onClick={()=>setPage(p=>p-1)}>上一页</button>
      <button type="button" disabled={page+1>=count||loading} onClick={()=>setPage(p=>p+1)}>下一页</button>
    </div>
    {selected&&<section aria-label="提示词详情" style={{border:'1px solid var(--line)',padding:14,marginTop:14,borderRadius:10}}>
      <h3>{selected.title}</h3><small>{labels[selected.source]} · {selected.category}</small>
      {selected.prompts.length>1&&<label>选择提示词版本<select onChange={e=>setEditor(withPromptDefaults(selected.prompts[Number(e.currentTarget.value)]||''))}>
        {selected.prompts.map((_,i)=><option key={i} value={i}>版本 {i+1}</option>)}
      </select></label>}
      <label>预览与编辑<textarea aria-label="预览与编辑提示词" style={{width:'100%',minHeight:180,boxSizing:'border-box'}} value={editor} onChange={e=>setEditor(e.currentTarget.value)}/></label>
      <div style={{display:'flex',gap:8,marginTop:12}}>
        <button className="ks-action" type="button" disabled={!editor.trim()} onClick={()=>onApply(editor)}>使用此提示词</button>
        <button type="button" onClick={()=>setSelected(undefined)}>收起详情</button>
      </div>
    </section>}
  </div>
}
