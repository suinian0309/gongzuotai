import {useEffect,useMemo,useRef,useState} from 'react'
import type {Work} from './workspace'
import type {StudioProject} from './workflows'
import {filterMaterials,importMaterial,materialReference} from './materials'
import css from './materialPicker.css?raw'

export type MaterialPickerProps={
 works:readonly Work[]
 projects?:readonly Pick<StudioProject,'id'|'title'>[]
 activeProjectId?:string
 onSelect:(work:Work)=>void
 onImport?:(work:Work)=>void
 disabled?:boolean
}

export function MaterialPicker({works,projects=[],activeProjectId,onSelect,onImport,disabled}:MaterialPickerProps){
 const [query,setQuery]=useState(''),[project,setProject]=useState(''),[loading,setLoading]=useState(false)
 const [notice,setNotice]=useState('');const alive=useRef(true),input=useRef<HTMLInputElement>(null),pending=useRef(false)
 const state=useRef({disabled,onSelect,onImport});state.current={disabled,onSelect,onImport}
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 const items=useMemo(()=>filterMaterials(works,query,project),[works,query,project])
 const validItems=useMemo(()=>items.map(work=>({work,reusable:!!materialReference(work)})),[items])
 async function chooseFile(file:File|undefined){
  if(!file||pending.current||disabled)return
  pending.current=true;setLoading(true);setNotice('')
  try{
    const selected=await importMaterial(file)
    if(!alive.current||state.current.disabled)return
    state.current.onImport?.(selected);state.current.onSelect(selected)
    setNotice('已导入本地素材')
  }catch(error){if(alive.current)setNotice(error instanceof Error?error.message:'素材导入失败')}
  finally{pending.current=false;if(alive.current){setLoading(false);if(input.current)input.current.value=''}}
 }
 return <section className="ks-material-picker" aria-label="选择本地素材"><style>{css}</style>
   <div className="ks-material-heading"><div><strong>选择已有素材</strong><small>从本地素材库选择图片，或导入新的本地文件</small></div><button type="button" disabled={disabled||loading} onClick={()=>input.current?.click()}>{loading?'正在导入…':'导入图片'}</button><input ref={input} type="file" accept="image/png,image/jpeg,image/webp" aria-label="导入本地素材" style={{display:'none'}} hidden disabled={disabled||loading} onChange={e=>void chooseFile(e.target.files?.[0])}/></div>
   <div className="ks-material-filters"><label><span>搜索素材</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="输入文件名或提示词" aria-label="搜索素材"/></label><label><span>所属项目</span><select aria-label="素材项目筛选" value={project} onChange={e=>setProject(e.target.value)}><option value="">全部项目及未分类</option>{projects.map(p=><option key={p.id} value={p.id}>{p.title}{p.id===activeProjectId?'（当前）':''}</option>)}</select></label></div>
   <p className="ks-material-notice" role="status">{notice||('共 '+items.length+' 张图片 · 本地参考图最多 4 MiB')}</p>
   {validItems.length?<div className="ks-material-grid">{validItems.map(({work,reusable})=><button type="button" className="ks-material-card" key={work.id} disabled={disabled||loading||!reusable} aria-label={'使用素材：'+(work.prompt.slice(0,100)||'图片')} onClick={()=>onSelect(work)}>
     <span className="ks-material-thumb">{reusable?<img src={work.source} alt="" loading="lazy"/>:<span>需本地导入</span>}</span>
     <strong>{work.prompt.slice(0,100)||'未命名图片'}</strong>
     <small>{reusable?(work.link?projects.find(p=>p.id===work.link?.projectId)?.title||'原项目':'未分类'):'非本地图片或格式/大小不符合要求'}</small>
   </button>)}</div>:<p className="ks-material-empty">暂无符合条件的素材，可选择本地图片导入。</p>}
   <small className="ks-material-note">只处理本机图像，不主动访问远程图片，也不会自动调用生成模型。</small>
 </section>
}
export default MaterialPicker
