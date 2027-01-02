import {useEffect,useMemo,useState} from 'react'
import type {StudioProject} from './workflows'
import type {Work} from './workspace'
import {assetBodyLimit,assetKindLabels,assetLibraryRows,assetPromptLimit,assetQueryLimit,assetStorageLabels,defaultAssetFilter,filterAssetRows,matchAssetRow,normalizedAssetQuery,type AssetFilter,type AssetLibraryRow,type AssetMatch,type AssetStorage} from './AssetLibraryIndex'
import './AssetLibraryDesk.css'

type Found={row:AssetLibraryRow;match?:AssetMatch}
type Props={works:Work[];projects:StudioProject[];loaded:boolean;onOpen:(work:Work)=>void;onExport:(work:Work)=>void;onDelete:(work:Work)=>void|Promise<void>}
const kindIcon={1:'▧',2:'▷',3:'≡'}
function timeOf(n:number){const date=new Date(n);return Number.isFinite(date.valueOf())?date.toLocaleString('zh-CN',{hour12:false}):'时间未知'}
export function AssetLibraryDesk({works,projects,loaded,onOpen,onExport,onDelete}:Props){
 const [query,setQuery]=useState(''),[filter,setFilter]=useState<AssetFilter>({...defaultAssetFilter})
 const [results,setResults]=useState<{request:object;found:Found[]}|null>(null)
 const rows=useMemo(()=>assetLibraryRows(works,projects),[works,projects])
 const candidates=useMemo(()=>filterAssetRows(rows,filter),[rows,filter])
 const request=useMemo(()=>({candidates,search:normalizedAssetQuery(query)}),[candidates,query])
 useEffect(()=>{
  if(!request.search.active)return
  if(!request.search.needle){setResults({request,found:[]});return}
  let canceled=false,i=0,timer:ReturnType<typeof setTimeout>
  const found:Found[]=[]
  function batch(){
   if(canceled)return
   const until=performance.now()+8
   let count=0
   do{
    if(i>=request.candidates.length)break
    const row=request.candidates[i++],match=matchAssetRow(row,request.search);if(match)found.push({row,match})
    count++
   }while(count<4&&performance.now()<until)
   if(i<request.candidates.length)timer=setTimeout(batch,0)
   else if(!canceled)setResults({request,found})
  }
  timer=setTimeout(batch,100)
  return ()=>{canceled=true;clearTimeout(timer)}
 },[request])
 const searching=request.search.active&&results?.request!==request
 const visible:Found[]=request.search.active?(searching?[]:results?.found||[]):candidates.map(row=>({row}))
 const limited=candidates.filter(r=>r.limited).length
 const changed=query!==''||filter.kind!==0||!!filter.project||!!filter.storage||filter.sort!==defaultAssetFilter.sort
 function patch<K extends keyof AssetFilter>(key:K,value:AssetFilter[K]){setFilter(old=>({...old,[key]:value}))}
 return <section className="ks-asset-library" aria-label="本机作品素材库">
  <div className="ks-library-controls">
   <label className="ks-library-search">搜索作品<input aria-label="搜索作品" type="search" value={query} maxLength={assetQueryLimit} onChange={e=>setQuery(e.target.value)} placeholder="搜索标题、提示词或文稿正文"/></label>
   <label>作品类型<select aria-label="作品类型" value={filter.kind} onChange={e=>patch('kind',Number(e.target.value) as AssetFilter['kind'])}><option value={0}>全部类型</option><option value={1}>图片</option><option value={2}>视频</option><option value={3}>文稿</option></select></label>
   <label>关联工程<select aria-label="关联工程" value={filter.project} onChange={e=>patch('project',e.target.value)}><option value="">全部工程</option>{projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}{filter.project&&!projects.some(p=>p.id===filter.project)&&<option value={filter.project}>原筛选工程已删除</option>}</select></label>
   <label>素材形态<select aria-label="素材形态" value={filter.storage} onChange={e=>patch('storage',e.target.value as ''|AssetStorage)}><option value="">全部形态</option>{Object.entries(assetStorageLabels).map(([key,name])=><option value={key} key={key}>{name}</option>)}</select></label>
   <label>时间排序<select aria-label="时间排序" value={filter.sort} onChange={e=>patch('sort',e.target.value==='oldest'?'oldest':'newest')}><option value="newest">最新创建优先</option><option value="oldest">最早创建优先</option></select></label>
   <button type="button" disabled={!changed} onClick={()=>{setQuery('');setFilter({...defaultAssetFilter})}}>清空筛选</button>
  </div>
  <p className="ks-library-hint">仅在本机检索。标题取提示词首行或文稿首行；提示词前 {assetPromptLimit/1024}K 字符、正文前 {assetBodyLimit/1024}K 字符参与搜索。媒体内容、外链和疑似凭据片段不参与搜索，不会下载媒体。{limited>0&&'当前筛选范围内 '+limited+' 项超出文字检索范围，未全文检索。'}</p>
  {!loaded?<p role="status">正在读取本地作品…</p>:searching?<p role="status">正在本机查找…</p>:<>
   <p role="status" className="ks-library-count">{visible.length} 项作品 · 本机记录总计 {works.length} 项</p>
   {visible.length===0?<div className="ks-empty"><span aria-hidden="true" className="ks-library-empty-icon">▢</span><h3>{!works.length?'素材库还没有作品':'没有符合条件的作品'}</h3><p>{!works.length?'从创作或工坊开始，保存的作品会出现在这里。':request.search.active&&!request.search.needle?'当前输入没有可检索的文字；链接与疑似凭据不参与搜索。':'试试其他关键词，或清空筛选条件。请注意正文检索范围。'}</p>{changed&&<button type="button" onClick={()=>{setQuery('');setFilter({...defaultAssetFilter})}}>恢复全部作品</button>}</div>:
   <div className="ks-library-results">{visible.map(({row,match})=>{
    const w=row.work
    return <article className="ks-work-row ks-library-row" key={w.id} data-asset-id={w.id}>
     <button className="ks-asset-preview ks-library-open" type="button" onClick={()=>onOpen(w)} aria-label={'打开作品 '+row.title}>
      <span aria-hidden="true" className="ks-library-icon">{kindIcon[w.kind]}</span><span><b>{row.title}</b>
      <small>{assetKindLabels[w.kind]} · {assetStorageLabels[row.storage]} · {timeOf(w.createdAt)}</small>
      <small>来源：{row.origin}{row.otherProjects.length?' · 另关联 '+row.otherProjects.join('、'):''}</small>
      {match&&<span className="ks-library-excerpt"><strong>{match.field}匹配：</strong>{match.excerpt}</span>}
      {row.limited&&<small>文本超出检索范围</small>}</span>
     </button>
     <div className="ks-library-actions"><button type="button" onClick={()=>onExport(w)}>导出</button><button type="button" onClick={()=>void onDelete(w)}>删除</button></div>
    </article>
   })}</div>}
  </>}
 </section>
}