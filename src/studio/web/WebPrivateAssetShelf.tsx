import {useEffect,useMemo,useState} from 'react'
import {ImageSquare,FilmStrip,FileText,ShieldCheck} from '@phosphor-icons/react'
import type {AssetHead} from './webAssetClient'
import {fileSize,filterShelf,kindOf,kinds,sorts,type Peek,type ShelfKind,type ShelfSort} from './webAssetShelfModel'
import './webAssetShelf.css'
type Props={rows:AssetHead[];selected:string;pick:(id:string)=>void;busy:boolean;peek?:Peek;open:(h:AssetHead)=>void;close:()=>void}
const icons={图片:ImageSquare,视频:FilmStrip,文本:FileText,全部:FileText}
function Preview({p,close}:{p:Peek;close:()=>void}){
 const [url,setUrl]=useState(''),[bad,failed]=useState(false)
 useEffect(()=>{failed(false);if(!p.blob){setUrl('');return}const u=URL.createObjectURL(p.blob);setUrl(u);return()=>URL.revokeObjectURL(u)},[p])
 return <figure className="kw-private-preview" aria-label="临时只读预览"><figcaption><strong>{p.name}</strong><button type="button" onClick={close}>关闭预览</button></figcaption>
 {bad?<p role="status">浏览器不能解码此文件。可关闭预览并下载原文件。</p>:p.mime==='text/plain'?<><pre>{p.text}</pre>{p.shortened&&<small>只展示开头，下载可取得完整文件。</small>}</>:p.mime==='video/mp4'?url&&<video aria-label="账户视频预览" src={url} controls playsInline preload="metadata" onError={()=>failed(true)}/>:url&&<img alt={'账户图片预览：'+p.name} src={url} onError={()=>failed(true)}/>}
 <small>仅当前页面暂时打开，不另存为本机作品，不发给模型。</small></figure>
}
export function WebPrivateAssetShelf({rows,selected,pick,busy,peek,open,close}:Props){
 const [q,query]=useState(''),[kind,choose]=useState<ShelfKind>('全部'),[order,sort]=useState<ShelfSort>('最近保存'),[page,to]=useState(0)
 const results=useMemo(()=>filterShelf(rows,q,kind,order),[rows,q,kind,order]),pages=Math.max(1,Math.ceil(results.length/6)),index=Math.min(page,pages-1),visible=results.slice(index*6,index*6+6),h=results.find(x=>x.id===selected)
 const changed=()=>{pick('');to(0)}
 return <section className="kw-private-shelf" aria-label="浏览私有文件"><header><div><small>PRIVATE LIBRARY</small><h3>浏览私有文件</h3></div><span><ShieldCheck aria-hidden="true" size={16}/> 仅当前账户</span></header>
 <div className="kw-private-filter"><label>查找文件<input aria-label="搜索账户素材" type="search" value={q} onChange={e=>{query(e.target.value);changed()}} maxLength={100} disabled={busy}/></label><label>排序<select aria-label="账户素材排序" value={order} disabled={busy} onChange={e=>{sort(e.target.value as ShelfSort);to(0)}}>{sorts.map(s=><option key={s}>{s}</option>)}</select></label></div>
 <div className="kw-private-kinds" aria-label="素材类型">{kinds.map(k=><button key={k} disabled={busy} aria-label={'筛选素材类型：'+k} aria-pressed={k===kind} onClick={()=>{choose(k);changed()}}>{k} <span>{k==='全部'?rows.length:rows.filter(x=>kindOf(x)===k).length}</span></button>)}</div>
 <div className="kw-private-list">{visible.map(x=>{const k=kindOf(x),Icon=icons[k];return <button key={x.id} disabled={busy} aria-label={'选择文件：'+x.name} aria-pressed={selected===x.id} onClick={()=>pick(x.id)}><Icon size={23} aria-hidden="true"/><span><strong>{x.name}</strong><small>{k} · {fileSize(x.bytes)} · {new Date(x.savedAt).toLocaleDateString()}</small></span></button>})}</div>
 {!results.length&&<p>{rows.length?'没有符合筛选条件的素材。':'这里还没有私有文件。可从下方选择一个自有文件。'}</p>}{pages>1&&<div className="kw-private-paging"><button disabled={busy||index===0} onClick={()=>to(index-1)}>上一页</button><small>{index+1} / {pages} 页</small><button disabled={busy||index===pages-1} onClick={()=>to(index+1)}>下一页</button></div>}
 <label className="kw-private-select">从全部匹配文件选择<select aria-label="选择账户素材" disabled={busy} value={h?.id||''} onChange={e=>pick(e.target.value)}><option value="">选择一个文件</option>{results.map(x=><option key={x.id} value={x.id}>{x.name} · {fileSize(x.bytes)}</option>)}</select></label>
 {h&&!peek&&<button disabled={busy} onClick={()=>open(h)}>只读预览所选文件</button>}{h&&peek?.id===h.id&&<Preview key={h.id} p={peek} close={close}/>}
 </section>
}
